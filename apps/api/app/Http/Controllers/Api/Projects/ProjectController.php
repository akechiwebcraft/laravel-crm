<?php

namespace App\Http\Controllers\Api\Projects;

use App\Http\Controllers\Api\ApiController;
use App\Models\Company;
use App\Models\Project;
use App\Models\ProjectComment;
use App\Models\ProjectMember;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Ported from services/project-service (projects, members, comments). Not
 * ported yet: tags, status catalog, timeline, engagements, requests,
 * attachments, import.
 */
class ProjectController extends ApiController
{
    private const FIELDS = [
        'name' => 'name', 'code' => 'code', 'clientId' => 'client_id', 'description' => 'description',
        'status' => 'status', 'priority' => 'priority', 'progress' => 'progress', 'budgetCents' => 'budget_cents',
        'currency' => 'currency', 'startDate' => 'start_date', 'dueDate' => 'due_date', 'isInternal' => 'is_internal',
    ];

    private const SORTABLE = [
        'name' => 'name', 'code' => 'code', 'status' => 'status', 'priority' => 'priority', 'progress' => 'progress',
        'dueDate' => 'due_date', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
    ];

    public function index(Request $request): JsonResponse
    {
        $query = $this->withTaskCounts(Project::query());

        foreach (['status' => Project::STATUSES, 'priority' => Project::PRIORITIES] as $param => $allowed) {
            $value = strtoupper((string) $request->query($param));
            if (in_array($value, $allowed, true)) {
                $query->where($param, $value);
            }
        }
        if ($clientId = $request->query('clientId')) {
            $query->where('client_id', $clientId);
        }
        if ($request->has('isInternal')) {
            $query->where('is_internal', $request->boolean('isInternal'));
        }
        $this->applySearch($query, $request->query('search'), ['name', 'code', 'client_name']);
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(null));

        $project = DB::transaction(function () use ($data, $request) {
            $project = new Project($this->toColumns($data, self::FIELDS));
            $project->created_by = $request->user()->id;
            $this->snapshotClient($project);
            $project->save();
            // The creator owns the project.
            ProjectMember::create(['project_id' => $project->id, 'user_id' => $request->user()->id, 'role' => 'OWNER']);

            return $project;
        });

        $this->audit->record('project', 'project.project', $project->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(self::present($this->withTaskCounts(Project::query())->findOrFail($project->id)), 'Project created');
    }

    public function show(string $id): JsonResponse
    {
        $project = $this->withTaskCounts(Project::query())->findOrFail($id);

        return ApiResponse::ok(self::present($project) + ['members' => $this->members($project)]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $project = Project::findOrFail($id);
        $data = $request->validate($this->rules($project));
        $this->assertNotStale($project, $request);

        $project->fill($this->toColumns($data, self::FIELDS));
        $this->snapshotClient($project);
        $project->save();
        $this->audit->record('project', 'project.project', $project->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($this->withTaskCounts(Project::query())->findOrFail($id)), 'Project updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $project = Project::findOrFail($id);
        $project->delete();
        $this->audit->record('project', 'project.project', $project->id, 'DELETE');

        return ApiResponse::ok(null, 'Project deleted');
    }

    // ── Members ────────────────────────────────────────────────────────────

    public function addMember(Request $request, string $id): JsonResponse
    {
        $project = Project::findOrFail($id);
        $data = $request->validate([
            'userId' => ['required', 'uuid', $this->tenantMember()],
            'role' => ['sometimes', 'string', Rule::in(array_merge(ProjectMember::ROLES, array_map('strtolower', ProjectMember::ROLES)))],
        ]);

        if ($project->members()->where('user_id', $data['userId'])->exists()) {
            throw new ConflictHttpException('That user is already a member of this project.');
        }
        $member = ProjectMember::create([
            'project_id' => $project->id,
            'user_id' => $data['userId'],
            'role' => strtoupper($data['role'] ?? 'MEMBER'),
        ]);
        $this->audit->record('project', 'project.member', $member->id, 'CREATE', ['projectId' => $project->id, 'userId' => $data['userId']]);

        return ApiResponse::created($this->members($project), 'Member added');
    }

    public function updateMember(Request $request, string $id, string $memberId): JsonResponse
    {
        $project = Project::findOrFail($id);
        $member = $project->members()->findOrFail($memberId);
        $data = $request->validate([
            'role' => ['required', 'string', Rule::in(array_merge(ProjectMember::ROLES, array_map('strtolower', ProjectMember::ROLES)))],
        ]);
        $role = strtoupper($data['role']);
        $this->guardLastOwner($project, $member, $role);

        $member->update(['role' => $role]);
        $this->audit->record('project', 'project.member', $member->id, 'UPDATE', ['role' => $role]);

        return ApiResponse::ok($this->members($project), 'Member updated');
    }

    public function removeMember(string $id, string $memberId): JsonResponse
    {
        $project = Project::findOrFail($id);
        $member = $project->members()->findOrFail($memberId);
        $this->guardLastOwner($project, $member, null);

        $member->delete();
        $this->audit->record('project', 'project.member', $member->id, 'DELETE', ['projectId' => $project->id]);

        return ApiResponse::ok($this->members($project), 'Member removed');
    }

    // ── Comments ───────────────────────────────────────────────────────────

    public function comments(Request $request, string $id): JsonResponse
    {
        $project = Project::findOrFail($id);
        $query = $project->comments()->getQuery()->orderByDesc('created_at')->orderByDesc('id');
        [$items, $meta] = Pagination::paginate($query, $request, self::comment(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function addComment(Request $request, string $id): JsonResponse
    {
        $project = Project::findOrFail($id);
        $data = $request->validate(['body' => ['required', 'string', 'max:10000']]);
        $comment = ProjectComment::create([
            'project_id' => $project->id,
            'author_id' => $request->user()->id,
            'author_name' => $request->user()->name,
            'body' => $data['body'],
        ]);
        $this->audit->record('project', 'project.comment', $comment->id, 'CREATE', ['projectId' => $project->id]);

        return ApiResponse::created(self::comment($comment), 'Comment added');
    }

    /** Authors may delete their own comments; nobody else's. */
    public function deleteComment(Request $request, string $id, string $commentId): JsonResponse
    {
        $project = Project::findOrFail($id);
        $comment = $project->comments()->findOrFail($commentId);
        if ($comment->author_id !== $request->user()->id) {
            throw new AccessDeniedHttpException('You can only delete your own comments.');
        }
        $comment->delete();
        $this->audit->record('project', 'project.comment', $comment->id, 'DELETE', ['projectId' => $project->id]);

        return ApiResponse::ok(null, 'Comment deleted');
    }

    // ── Helpers ────────────────────────────────────────────────────────────

    private function withTaskCounts($query)
    {
        return $query->withCount([
            'tasks',
            'members',
            'tasks as done_tasks_count' => fn ($q) => $q->where('status', 'done'),
        ]);
    }

    /** A project must always keep at least one owner. */
    private function guardLastOwner(Project $project, ProjectMember $member, ?string $newRole): void
    {
        if ($member->role === 'OWNER' && $newRole !== 'OWNER'
            && $project->members()->where('role', 'OWNER')->count() === 1) {
            throw new ConflictHttpException('A project needs at least one owner.');
        }
    }

    private function snapshotClient(Project $project): void
    {
        if ($project->isDirty('client_id')) {
            $project->client_name = $project->client_id ? Company::find($project->client_id)?->name : null;
        }
    }

    private function members(Project $project): array
    {
        return $project->members()->with('user:id,name,email')->orderBy('created_at')->get()
            ->map(fn (ProjectMember $m) => [
                'id' => $m->id,
                'userId' => $m->user_id,
                'name' => $m->user?->name,
                'email' => $m->user?->email,
                'role' => strtolower($m->role),
            ])->all();
    }

    /** @return array<string, mixed> */
    private function rules(?Project $project): array
    {
        $creating = $project === null;

        return [
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'min:1', 'max:160'],
            'code' => ['nullable', 'string', 'max:30', 'regex:/^[A-Za-z0-9_-]+$/',
                Rule::unique('projects', 'code')->where('tenant_id', $this->tenantId())->ignore($project?->id)],
            'clientId' => ['nullable', 'uuid', $this->inTenant('companies')],
            'description' => ['nullable', 'string', 'max:10000'],
            'status' => ['sometimes', 'string', Rule::in(array_merge(Project::STATUSES, array_map('strtolower', Project::STATUSES)))],
            'priority' => ['sometimes', 'string', Rule::in(array_merge(Project::PRIORITIES, array_map('strtolower', Project::PRIORITIES)))],
            'progress' => ['nullable', 'integer', 'min:0', 'max:100'],
            'budgetCents' => ['nullable', 'integer', 'min:0'],
            'currency' => ['nullable', 'string', 'size:3'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'dueDate' => array_filter(['nullable', 'date_format:Y-m-d', request()->filled('startDate') ? 'after_or_equal:startDate' : null]),
            'isInternal' => ['sometimes', 'boolean'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }

    private static function comment(ProjectComment $c): array
    {
        return [
            'id' => $c->id,
            'authorId' => $c->author_id,
            'authorName' => $c->author_name,
            'body' => $c->body,
            'createdAt' => $c->created_at?->toIso8601String(),
        ];
    }

    public static function present(Project $p): array
    {
        return [
            'id' => $p->id,
            'name' => $p->name,
            'code' => $p->code,
            'clientId' => $p->client_id,
            'clientName' => $p->client_name,
            'description' => $p->description,
            'status' => strtolower($p->status),
            'priority' => strtolower($p->priority),
            'progress' => $p->progress,
            'budgetCents' => $p->budget_cents,
            'currency' => $p->currency,
            'startDate' => self::date($p->start_date),
            'dueDate' => self::date($p->due_date),
            'isInternal' => $p->is_internal,
            'taskCount' => $p->tasks_count ?? null,
            'doneTaskCount' => $p->done_tasks_count ?? null,
            'memberCount' => $p->members_count ?? null,
            'createdAt' => $p->created_at?->toIso8601String(),
            'updatedAt' => $p->updated_at?->toIso8601String(),
        ];
    }
}
