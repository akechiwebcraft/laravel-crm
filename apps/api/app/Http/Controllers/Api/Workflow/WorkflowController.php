<?php

namespace App\Http\Controllers\Api\Workflow;

use App\Http\Controllers\Api\ApiController;
use App\Models\WorkflowApproval;
use App\Models\WorkflowApprovalAction;
use App\Models\WorkflowDefinition;
use App\Models\WorkflowInstance;
use App\Models\WorkflowInstanceEvent;
use App\Support\ApiResponse;
use App\Support\Pagination;
use App\Support\WorkflowEngine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Approval workflows, ported from services/workflow-service.
 *
 * workflow.manage designs definitions; workflow.request starts requests from
 * active ones; anybody named as an approver on a step can decide on it
 * (checked per request, not by permission). A request is visible to its
 * requester, its approvers and workflow.manage — to anyone else it is a 404.
 */
class WorkflowController extends ApiController
{
    public const FIELD_TYPES = ['text', 'textarea', 'number', 'date'];

    // ── Definitions ────────────────────────────────────────────────────────

    public function definitions(): JsonResponse
    {
        $defs = WorkflowDefinition::withCount('instances')->orderBy('name')->get();

        return ApiResponse::ok($defs->map(self::presentDefinition(...))->values());
    }

    /** Active definitions a requester can start, with the form they fill in. */
    public function available(): JsonResponse
    {
        $defs = WorkflowDefinition::where('is_active', true)->orderBy('name')->get();

        return ApiResponse::ok($defs->map(fn (WorkflowDefinition $d) => [
            'id' => $d->id, 'key' => $d->key, 'name' => $d->name, 'description' => $d->description, 'fields' => $d->fields ?? [],
            'steps' => collect($d->steps)->map(fn ($s) => ['type' => $s['type'], 'name' => $s['name']])->values(),
        ])->values());
    }

    public function showDefinition(string $id): JsonResponse
    {
        return ApiResponse::ok(self::presentDefinition(WorkflowDefinition::withCount('instances')->findOrFail($id)));
    }

    public function storeDefinition(Request $request): JsonResponse
    {
        $data = $request->validate($this->definitionRules(null));
        $def = WorkflowDefinition::create([
            'key' => $data['key'], 'name' => trim($data['name']), 'description' => $data['description'] ?? null,
            'entity_type' => $data['entityType'] ?? 'request', 'is_active' => $data['isActive'] ?? false,
            'steps' => WorkflowEngine::validateSteps($data['steps']), 'fields' => self::validateFields($data['fields'] ?? []),
            'created_by' => $request->user()->id,
        ]);
        $this->audit->record('workflow', 'workflow.definition', $def->id, 'CREATE');

        return ApiResponse::created(self::presentDefinition($def->refresh()->loadCount('instances')), 'Workflow created');
    }

    /** Changing the steps or form bumps the version; running requests keep the steps they started with. */
    public function updateDefinition(Request $request, string $id): JsonResponse
    {
        $def = WorkflowDefinition::findOrFail($id);
        $this->assertNotStale($def, $request);
        $data = $request->validate($this->definitionRules($def));
        $columns = $this->toColumns($data, ['name' => 'name', 'description' => 'description', 'entityType' => 'entity_type', 'isActive' => 'is_active']);
        if (array_key_exists('steps', $data)) {
            $columns['steps'] = WorkflowEngine::validateSteps($data['steps']);
        }
        if (array_key_exists('fields', $data)) {
            $columns['fields'] = self::validateFields($data['fields'] ?? []);
        }
        $def->fill($columns);
        if ($def->isDirty(['steps', 'fields'])) {
            $def->version = $def->version + 1;
        }
        $def->save();
        $this->audit->record('workflow', 'workflow.definition', $def->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentDefinition($def->loadCount('instances')), 'Workflow saved');
    }

    public function destroyDefinition(string $id): JsonResponse
    {
        $def = WorkflowDefinition::withCount('instances')->findOrFail($id);
        if ($def->instances_count > 0) {
            throw new ConflictHttpException('This workflow has requests on record. Deactivate it instead.');
        }
        $def->delete();
        $this->audit->record('workflow', 'workflow.definition', $def->id, 'DELETE');

        return ApiResponse::ok(null, 'Workflow deleted');
    }

    // ── Requests ───────────────────────────────────────────────────────────

    public function requests(Request $request): JsonResponse
    {
        $query = WorkflowInstance::with('definition:id,name');
        if ($request->query('scope') === 'all') {
            if (! $this->allows('workflow.manage')) {
                throw new NotFoundHttpException('Not found.');
            }
        } else {
            $query->where('requested_by', $request->user()->id);
        }
        $status = strtoupper((string) $request->query('status'));
        if ($status !== '') {
            $query->where('status', $status);
        }
        $query->latest('created_at');
        [$items, $meta] = Pagination::paginate($query, $request, self::presentInstance(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function start(Request $request): JsonResponse
    {
        $data = $request->validate([
            'definitionId' => ['required', 'uuid'],
            'title' => ['required', 'string', 'min:3', 'max:200'],
            'payload' => ['sometimes', 'array'],
        ]);
        $def = WorkflowDefinition::where('is_active', true)->find($data['definitionId']);
        if (! $def) {
            throw ValidationException::withMessages(['definitionId' => 'Pick an active workflow.']);
        }
        $payload = self::validatePayload($def->fields ?? [], $data['payload'] ?? []);
        $instance = DB::transaction(function () use ($def, $data, $payload, $request) {
            $instance = WorkflowInstance::create([
                'definition_id' => $def->id, 'version' => $def->version, 'steps' => $def->steps, 'title' => trim($data['title']),
                'payload' => $payload, 'requested_by' => $request->user()->id, 'requested_by_name' => $request->user()->name,
            ]);
            WorkflowInstanceEvent::create(['instance_id' => $instance->id, 'kind' => 'started', 'message' => "Started {$def->name} v{$def->version}", 'actor_name' => $request->user()->name]);
            WorkflowEngine::advance($instance);

            return $instance;
        });
        $this->audit->record('workflow', 'workflow.instance', $instance->id, 'START', ['definitionId' => $def->id]);

        return $this->showRequest($request, $instance->id)->setStatusCode(201);
    }

    public function showRequest(Request $request, string $id): JsonResponse
    {
        $instance = $this->visible($request, $id);
        $instance->load(['definition:id,name,fields', 'approvals.actions', 'events']);
        $me = $request->user()->id;

        return ApiResponse::ok(self::presentInstance($instance) + [
            'payload' => $instance->payload,
            'fields' => $instance->definition?->fields ?? [],
            'steps' => collect($instance->steps)->map(fn ($s, $i) => [
                'index' => $i, 'type' => $s['type'], 'name' => $s['name'],
                'state' => match (true) {
                    $i < $instance->current_step => 'done',
                    $i === $instance->current_step => strtolower($instance->status),
                    in_array($instance->status, ['RUNNING', 'WAITING'], true) => 'upcoming',
                    default => 'skipped',
                },
            ])->values(),
            'approvals' => $instance->approvals->map(fn (WorkflowApproval $a) => [
                'id' => $a->id, 'stepIndex' => $a->step_index, 'stepName' => $a->step_name, 'mode' => $a->mode, 'status' => strtolower($a->status),
                'approverCount' => count($a->approvers),
                'canDecide' => $a->status === 'PENDING' && in_array($me, $a->approvers, true) && ! $a->actions->contains('actor_id', $me),
                'actions' => $a->actions->map(fn (WorkflowApprovalAction $x) => ['actorName' => $x->actor_name, 'decision' => strtolower($x->decision), 'comment' => $x->comment, 'createdAt' => $x->created_at?->toIso8601String()])->values(),
            ])->values(),
            'events' => $instance->events->map(fn (WorkflowInstanceEvent $e) => ['kind' => $e->kind, 'message' => $e->message, 'actorName' => $e->actor_name, 'createdAt' => $e->created_at?->toIso8601String()])->values(),
        ]);
    }

    public function cancel(Request $request, string $id): JsonResponse
    {
        $instance = $this->visible($request, $id);
        if ($instance->requested_by !== $request->user()->id && ! $this->allows('workflow.manage')) {
            throw new NotFoundHttpException('Request not found.');
        }
        if (! in_array($instance->status, ['RUNNING', 'WAITING'], true)) {
            throw new ConflictHttpException('This request has already finished.');
        }
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:500']]);
        DB::transaction(function () use ($instance, $data, $request) {
            WorkflowApproval::where('instance_id', $instance->id)->where('status', 'PENDING')->update(['status' => 'CANCELLED', 'decided_at' => now()]);
            $instance->forceFill(['status' => 'CANCELLED', 'cancel_reason' => $data['reason'] ?? null, 'completed_at' => now()])->save();
            WorkflowInstanceEvent::create(['instance_id' => $instance->id, 'kind' => 'cancelled', 'message' => 'Cancelled'.(($data['reason'] ?? null) ? ": {$data['reason']}" : ''), 'actor_name' => $request->user()->name]);
        });
        $this->audit->record('workflow', 'workflow.instance', $instance->id, 'CANCEL');

        return $this->showRequest($request, $instance->id);
    }

    public function decide(Request $request, string $approvalId): JsonResponse
    {
        $data = $request->validate([
            'decision' => ['required', Rule::in(['approve', 'reject'])],
            'comment' => ['required_if:decision,reject', 'nullable', 'string', 'max:1000'],
        ], ['comment.required_if' => 'Say why you are rejecting it.']);
        $approval = WorkflowApproval::with('instance')->findOr($approvalId, fn () => throw new NotFoundHttpException('Approval not found.'));
        $me = $request->user();
        if (! in_array($me->id, $approval->approvers, true)) {
            throw new NotFoundHttpException('Approval not found.');
        }
        if ($approval->status !== 'PENDING' || $approval->instance->status !== 'WAITING') {
            throw new ConflictHttpException('This step has already been decided.');
        }
        if (WorkflowApprovalAction::where('approval_id', $approval->id)->where('actor_id', $me->id)->exists()) {
            throw new ConflictHttpException('You have already decided on this step.');
        }
        WorkflowEngine::decide($approval, $me, strtoupper($data['decision']), $data['comment'] ?? null);
        $this->audit->record('workflow', 'workflow.approval', $approval->id, strtoupper($data['decision']), ['instanceId' => $approval->instance_id]);

        return $this->showRequest($request, $approval->instance_id);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function visible(Request $request, string $id): WorkflowInstance
    {
        $instance = WorkflowInstance::findOr($id, fn () => throw new NotFoundHttpException('Request not found.'));
        $me = $request->user()->id;
        $isApprover = WorkflowApproval::where('instance_id', $instance->id)->get(['approvers'])->contains(fn ($a) => in_array($me, $a->approvers, true));
        if ($instance->requested_by !== $me && ! $isApprover && ! $this->allows('workflow.manage')) {
            throw new NotFoundHttpException('Request not found.');
        }

        return $instance;
    }

    /** @return array<string, mixed> */
    private function definitionRules(?WorkflowDefinition $def): array
    {
        $req = $def ? 'sometimes' : 'required';

        return [
            'key' => [$def ? 'prohibited' : 'required', 'string', 'max:60', 'regex:/^[a-z0-9][a-z0-9_-]*$/', Rule::unique('workflow_definitions', 'key')->where('tenant_id', $this->tenantId())],
            'name' => [$req, 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'entityType' => ['sometimes', 'string', 'max:40'],
            'isActive' => ['sometimes', 'boolean'],
            'steps' => [$req, 'array'],
            'fields' => ['sometimes', 'nullable', 'array', 'max:20'],
        ];
    }

    /** @return list<array{key: string, label: string, type: string, required: bool}> */
    private static function validateFields(array $fields): array
    {
        $out = [];
        $seen = [];
        foreach (array_values($fields) as $i => $f) {
            $n = $i + 1;
            $key = is_array($f) ? ($f['key'] ?? null) : null;
            if (! is_string($key) || ! preg_match('/^[a-z][a-z0-9_]{0,39}$/', $key) || isset($seen[$key])) {
                throw ValidationException::withMessages(['fields' => "Field {$n}: key must be unique, lower-case letters, digits and _."]);
            }
            if (! in_array($f['type'] ?? 'text', self::FIELD_TYPES, true) || ! is_string($f['label'] ?? null) || trim($f['label']) === '') {
                throw ValidationException::withMessages(['fields' => "Field {$n}: needs a label and a type (text, textarea, number, date)."]);
            }
            $seen[$key] = true;
            $out[] = ['key' => $key, 'label' => mb_substr(trim($f['label']), 0, 80), 'type' => $f['type'] ?? 'text', 'required' => (bool) ($f['required'] ?? false)];
        }

        return $out;
    }

    /** Keep only the definition's fields, typed. */
    private static function validatePayload(array $fields, array $payload): array
    {
        $clean = [];
        $errors = [];
        foreach ($fields as $f) {
            $v = $payload[$f['key']] ?? null;
            if ($v === null || $v === '') {
                if ($f['required']) {
                    $errors["payload.{$f['key']}"] = "{$f['label']} is required.";
                }

                continue;
            }
            if ($f['type'] === 'number') {
                if (! is_numeric($v)) {
                    $errors["payload.{$f['key']}"] = "{$f['label']} must be a number.";

                    continue;
                }
                $v = $v + 0;
            } elseif ($f['type'] === 'date') {
                if (! is_string($v) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) || ! strtotime($v)) {
                    $errors["payload.{$f['key']}"] = "{$f['label']} must be a date.";

                    continue;
                }
            } else {
                $v = mb_substr((string) $v, 0, $f['type'] === 'textarea' ? 5000 : 500);
            }
            $clean[$f['key']] = $v;
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $clean;
    }

    /** @return array<string, mixed> */
    private static function presentDefinition(WorkflowDefinition $d): array
    {
        return [
            'id' => $d->id, 'key' => $d->key, 'name' => $d->name, 'description' => $d->description, 'entityType' => $d->entity_type,
            'isActive' => $d->is_active, 'version' => $d->version, 'steps' => $d->steps, 'fields' => $d->fields ?? [],
            'requestCount' => $d->instances_count ?? null, 'updatedAt' => $d->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentInstance(WorkflowInstance $i): array
    {
        return [
            'id' => $i->id, 'title' => $i->title, 'definitionId' => $i->definition_id, 'definitionName' => $i->definition?->name,
            'version' => $i->version, 'status' => strtolower($i->status), 'currentStep' => $i->current_step, 'stepCount' => count($i->steps),
            'requestedByName' => $i->requested_by_name, 'cancelReason' => $i->cancel_reason,
            'createdAt' => $i->created_at?->toIso8601String(), 'completedAt' => $i->completed_at?->toIso8601String(),
        ];
    }
}
