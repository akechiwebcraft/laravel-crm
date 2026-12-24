<?php

namespace App\Support;

use App\Models\Employee;
use App\Models\User;
use App\Models\WorkflowApproval;
use App\Models\WorkflowApprovalAction;
use App\Models\WorkflowInstance;
use App\Models\WorkflowInstanceEvent;
use App\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Runs workflow instances (ported from workflow-service's engine, approval,
 * notify and condition steps only).
 *
 * Steps run top to bottom until an approval step waits for people or the
 * list ends. Everything happens synchronously inside the request that moved
 * the instance, so there is no queue to lose work in.
 */
final class WorkflowEngine
{
    public const STEP_TYPES = ['condition', 'approval', 'notify'];

    public const OPERATORS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'contains', 'exists', 'empty'];

    public const STRATEGIES = ['users', 'role', 'manager-of-requester', 'tenant-owner'];

    /**
     * Validate a definition's steps; throws a field-addressed ValidationException.
     *
     * @param  mixed  $steps
     * @return list<array<string, mixed>>
     */
    public static function validateSteps($steps): array
    {
        $fail = fn (string $msg) => throw ValidationException::withMessages(['steps' => $msg]);
        if (! is_array($steps) || $steps === [] || ! array_is_list($steps)) {
            $fail('A workflow needs at least one step.');
        }
        if (count($steps) > 20) {
            $fail('A workflow can have at most 20 steps.');
        }
        $hasApproval = false;
        foreach ($steps as $i => $step) {
            $n = $i + 1;
            if (! is_array($step) || ! in_array($step['type'] ?? null, self::STEP_TYPES, true)) {
                $fail("Step {$n}: type must be condition, approval or notify.");
            }
            if (! is_string($step['name'] ?? null) || trim($step['name']) === '' || mb_strlen($step['name']) > 120) {
                $fail("Step {$n}: give it a name.");
            }
            $config = $step['config'] ?? [];
            if (! is_array($config)) {
                $fail("Step {$n}: config must be an object.");
            }
            switch ($step['type']) {
                case 'condition':
                    foreach ($config['predicates'] ?? [] as $p) {
                        if (! is_array($p) || ! is_string($p['field'] ?? null) || ! in_array($p['op'] ?? null, self::OPERATORS, true)) {
                            $fail("Step {$n}: every condition needs a field and a valid operator.");
                        }
                    }
                    if (! in_array($config['match'] ?? 'all', ['all', 'any'], true) || ! in_array($config['onFalse'] ?? 'stop', ['stop', 'continue'], true)) {
                        $fail("Step {$n}: match is all|any and onFalse is stop|continue.");
                    }
                    break;
                case 'approval':
                    $hasApproval = true;
                    $a = $config['approvers'] ?? null;
                    if (! is_array($a) || ! in_array($a['strategy'] ?? null, self::STRATEGIES, true)) {
                        $fail("Step {$n}: approvers.strategy must be users, role, manager-of-requester or tenant-owner.");
                    }
                    if ($a['strategy'] === 'users' && (empty($a['userIds']) || ! is_array($a['userIds']))) {
                        $fail("Step {$n}: pick at least one approver.");
                    }
                    if ($a['strategy'] === 'role' && empty($a['roleSlug'])) {
                        $fail("Step {$n}: pick the approving role.");
                    }
                    if (! in_array($config['mode'] ?? 'ANY', ['ANY', 'ALL'], true) || ! in_array($config['onReject'] ?? 'stop', ['stop', 'continue'], true)) {
                        $fail("Step {$n}: mode is ANY|ALL and onReject is stop|continue.");
                    }
                    break;
                case 'notify':
                    if (empty($config['recipients']) || ! is_array($config['recipients'])) {
                        $fail("Step {$n}: who should be notified?");
                    }
                    break;
            }
        }
        if (! $hasApproval) {
            $fail('A workflow needs at least one approval step.');
        }

        return $steps;
    }

    /** Run from the current step until something waits or the list ends. */
    public static function advance(WorkflowInstance $instance): void
    {
        $steps = $instance->steps;
        while ($instance->current_step < count($steps)) {
            $i = $instance->current_step;
            $step = $steps[$i];
            $config = $step['config'] ?? [];

            if ($step['type'] === 'condition') {
                $pass = self::evaluate($config, $instance->payload);
                self::log($instance, $i, 'condition', "{$step['name']}: ".($pass ? 'met' : 'not met'));
                if (! $pass && ($config['onFalse'] ?? 'stop') === 'stop') {
                    self::finish($instance, 'COMPLETED', 'Stopped: a condition was not met, so no further steps ran.');

                    return;
                }
            } elseif ($step['type'] === 'notify') {
                $message = self::render($config['message'] ?? $step['name'], $instance);
                foreach (self::recipients($config['recipients'], $instance) as $userId) {
                    Notifier::send($userId, 'workflow', $message, $instance->title, "/workflows/requests/{$instance->id}");
                }
                self::log($instance, $i, 'notify', "{$step['name']}: notified");
            } else {
                $approvers = array_values(array_diff(self::approvers($config['approvers'], $instance), [$instance->requested_by]));
                if ($approvers === []) {
                    self::finish($instance, 'FAILED', "{$step['name']}: nobody can approve this step (the requester cannot approve their own request).");

                    return;
                }
                WorkflowApproval::create(['instance_id' => $instance->id, 'step_index' => $i, 'step_name' => $step['name'], 'mode' => $config['mode'] ?? 'ANY', 'approvers' => $approvers]);
                $instance->forceFill(['status' => 'WAITING'])->save();
                self::log($instance, $i, 'approval', "{$step['name']}: waiting for ".count($approvers).' approver(s)');
                foreach ($approvers as $userId) {
                    Notifier::send($userId, 'workflow', "Approval needed: {$instance->title}", $step['name'], '/approvals');
                }

                return;
            }
            $instance->forceFill(['current_step' => $i + 1, 'status' => 'RUNNING'])->save();
        }
        self::finish($instance, 'COMPLETED', 'All steps done.');
    }

    /** Record a decision; moves the instance on when the step is settled. */
    public static function decide(WorkflowApproval $approval, User $actor, string $decision, ?string $comment): void
    {
        DB::transaction(function () use ($approval, $actor, $decision, $comment) {
            $approval = WorkflowApproval::lockForUpdate()->findOrFail($approval->id);
            $instance = WorkflowInstance::lockForUpdate()->findOrFail($approval->instance_id);
            WorkflowApprovalAction::create(['approval_id' => $approval->id, 'actor_id' => $actor->id, 'actor_name' => $actor->name, 'decision' => $decision, 'comment' => $comment]);
            self::log($instance, $approval->step_index, 'decision', "{$actor->name} ".($decision === 'APPROVE' ? 'approved' : 'rejected').($comment ? ": {$comment}" : ''), $actor->name);

            $outcome = self::tally($approval->mode, $approval->approvers, $approval->actions()->get()->map(fn ($a) => [$a->actor_id, $a->decision])->all());
            if ($outcome === 'PENDING') {
                return;
            }
            $approval->forceFill(['status' => $outcome, 'decided_at' => now()])->save();
            $onReject = $instance->steps[$approval->step_index]['config']['onReject'] ?? 'stop';
            if ($outcome === 'REJECTED' && $onReject === 'stop') {
                self::finish($instance, 'REJECTED', "{$approval->step_name}: rejected.");

                return;
            }
            $instance->forceFill(['current_step' => $approval->step_index + 1, 'status' => 'RUNNING'])->save();
            self::advance($instance);
        });
    }

    /**
     * ANY: first approval wins. ALL: everyone must approve. A reject from any
     * approver rejects the step; a person's latest decision counts.
     *
     * @param  list<string>  $approvers
     * @param  list<array{0: string, 1: string}>  $actions
     */
    public static function tally(string $mode, array $approvers, array $actions): string
    {
        $latest = [];
        foreach ($actions as [$actor, $decision]) {
            $latest[$actor] = $decision;
        }
        foreach ($approvers as $a) {
            if (($latest[$a] ?? null) === 'REJECT') {
                return 'REJECTED';
            }
        }
        $approved = array_filter($approvers, fn ($a) => ($latest[$a] ?? null) === 'APPROVE');
        if ($mode === 'ANY') {
            return $approved ? 'APPROVED' : 'PENDING';
        }

        return $approvers !== [] && count($approved) === count($approvers) ? 'APPROVED' : 'PENDING';
    }

    /** @param array<string, mixed> $payload */
    public static function evaluate(array $config, array $payload): bool
    {
        $predicates = $config['predicates'] ?? [];
        if ($predicates === []) {
            return true;
        }
        $results = array_map(fn ($p) => self::predicate($p, $payload), $predicates);

        return ($config['match'] ?? 'all') === 'any' ? in_array(true, $results, true) : ! in_array(false, $results, true);
    }

    /** @param array<string, mixed> $payload */
    private static function predicate(array $p, array $payload): bool
    {
        $actual = data_get($payload, $p['field']);
        $expected = $p['value'] ?? null;
        $num = fn ($v) => is_numeric($v) ? (float) $v : NAN;

        return match ($p['op']) {
            'eq' => is_numeric($actual) && is_numeric($expected) ? $num($actual) == $num($expected) : $actual === $expected,
            'ne' => is_numeric($actual) && is_numeric($expected) ? $num($actual) != $num($expected) : $actual !== $expected,
            'gt' => $num($actual) > $num($expected),
            'gte' => $num($actual) >= $num($expected),
            'lt' => $num($actual) < $num($expected),
            'lte' => $num($actual) <= $num($expected),
            'in' => is_array($expected) && in_array($actual, $expected, false),
            'nin' => is_array($expected) && ! in_array($actual, $expected, false),
            'contains' => is_string($actual) ? str_contains($actual, (string) $expected) : (is_array($actual) && in_array($expected, $actual, false)),
            'exists' => $actual !== null,
            'empty' => $actual === null || $actual === '' || $actual === [],
            default => false,
        };
    }

    /** @return list<string> */
    private static function approvers(array $spec, WorkflowInstance $instance): array
    {
        $tenant = app(CurrentTenant::class)->id();
        $active = fn ($q) => $q->whereIn('users.id', DB::table('tenant_user')->where('tenant_id', $tenant)->where('status', 'active')->select('user_id'));

        return match ($spec['strategy']) {
            'users' => User::query()->whereIn('id', $spec['userIds'])->where($active)->pluck('id')->all(),
            'role' => self::roleMembers($spec['roleSlug']),
            'tenant-owner' => self::roleMembers('owner'),
            'manager-of-requester' => array_filter([
                Employee::with('manager')->where('user_id', $instance->requested_by)->first()?->manager?->user_id,
            ]),
            default => [],
        };
    }

    /** @return list<string> */
    private static function roleMembers(string $slug): array
    {
        return DB::table('user_roles')->join('roles', 'roles.id', '=', 'user_roles.role_id')
            ->join('tenant_user', fn ($j) => $j->on('tenant_user.user_id', '=', 'user_roles.user_id')->on('tenant_user.tenant_id', '=', 'user_roles.tenant_id'))
            ->where('user_roles.tenant_id', app(CurrentTenant::class)->id())->where('roles.slug', $slug)->where('tenant_user.status', 'active')
            ->distinct()->pluck('user_roles.user_id')->all();
    }

    /** @return list<string> */
    private static function recipients(array $specs, WorkflowInstance $instance): array
    {
        $ids = [];
        foreach ($specs as $spec) {
            if ($spec === 'requester') {
                $ids[] = $instance->requested_by;
            } elseif (is_string($spec) && str_starts_with($spec, 'role:')) {
                array_push($ids, ...self::roleMembers(substr($spec, 5)));
            } elseif (is_string($spec)) {
                $ids[] = $spec;
            }
        }

        return array_values(array_unique(array_filter($ids)));
    }

    /** "{{title}}", "{{requester}}" and "{{payload.field}}" in a notify message. */
    private static function render(string $template, WorkflowInstance $instance): string
    {
        return mb_substr(preg_replace_callback('/\{\{\s*([\w.]+)\s*\}\}/', function ($m) use ($instance) {
            return match (true) {
                $m[1] === 'title' => $instance->title,
                $m[1] === 'requester' => (string) $instance->requested_by_name,
                str_starts_with($m[1], 'payload.') => (string) (is_scalar($v = data_get($instance->payload, substr($m[1], 8))) ? $v : ''),
                default => '',
            };
        }, $template), 0, 200);
    }

    private static function finish(WorkflowInstance $instance, string $status, string $message): void
    {
        $instance->forceFill(['status' => $status, 'completed_at' => now()])->save();
        self::log($instance, null, strtolower($status), $message);
        Notifier::send($instance->requested_by, 'workflow', "Your request \"{$instance->title}\" is ".strtolower($status), $message, "/workflows/requests/{$instance->id}");
    }

    private static function log(WorkflowInstance $instance, ?int $step, string $kind, string $message, ?string $actor = null): void
    {
        WorkflowInstanceEvent::create(['instance_id' => $instance->id, 'step_index' => $step, 'kind' => $kind, 'message' => mb_substr($message, 0, 1000), 'actor_name' => $actor]);
    }
}
