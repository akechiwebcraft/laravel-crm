<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Workflow\ApprovalsInboxController;
use App\Models\AuditLog;
use App\Models\Notification;
use App\Models\Project;
use App\Models\Task;
use App\Models\Timesheet;
use App\Support\ApiResponse;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Everything the home dashboard shows, in one call. Ported from the Node
 * CRM's apps/web/src/lib/dashboard-data.ts, same widgets and same rules:
 *
 *  - KPI cards: active projects, pending approvals, unread notifications,
 *    activity (audit) events.
 *  - Activity over the last 7 days, recent activity, projects by status,
 *    recent projects, tasks assigned to the caller due today, pending
 *    approvals, and this week's timesheet.
 *
 * Each section the caller has no permission for comes back null (projects,
 * tasks, timesheets), so the page shows the widget's empty state. Activity is
 * the whole workspace's for people who can read users (admins); everyone else
 * sees only their own actions. Only module/entity/action names are returned,
 * never the audit metadata.
 */
class DashboardController extends ApiController
{
    public function __invoke(Request $request): JsonResponse
    {
        $me = $request->user()->id;
        $today = CarbonImmutable::today();

        $approvals = app(ApprovalsInboxController::class)->collect($request);

        $audit = fn (): Builder => AuditLog::query()
            ->where('tenant_id', $this->tenantId())
            ->when(! $this->allows('identity.user.read'), fn ($q) => $q->where('user_id', $me));

        $canProjects = $this->allows('project.read');
        $canTasks = $this->allows('task.read');

        return ApiResponse::ok([
            'kpis' => [
                'activeProjects' => $canProjects ? Project::where('status', 'ACTIVE')->count() : null,
                'pendingApprovals' => count($approvals),
                'unreadNotifications' => Notification::where('user_id', $me)->whereNull('read_at')->count(),
                'activityEvents' => $audit()->count(),
            ],
            'activity' => $this->series($audit(), $today),
            'recentActivity' => $audit()->latest('created_at')->orderByDesc('id')->limit(6)->get()
                ->map(fn (AuditLog $l) => [
                    'id' => $l->id,
                    'module' => $l->module,
                    'entity' => $l->entity,
                    'entityId' => $l->entity_id,
                    'action' => $l->action,
                    'createdAt' => $l->created_at?->toIso8601String(),
                ])->all(),
            'projects' => $canProjects ? $this->projects() : null,
            'recentProjects' => $canProjects
                ? Project::latest('updated_at')->orderByDesc('id')->limit(6)->get(['id', 'name', 'code', 'client_name', 'status'])
                    ->map(fn (Project $p) => [
                        'id' => $p->id,
                        'title' => $p->name,
                        'subtitle' => $p->client_name ?? $p->code,
                        'meta' => strtolower($p->status),
                        'href' => "/projects/{$p->id}",
                    ])->all()
                : null,
            'todaysTasks' => $canTasks
                ? Task::where('assignee_id', $me)->whereDate('due_date', $today)->orderBy('position')->limit(6)->get(['id', 'number', 'title', 'status'])
                    ->map(fn (Task $t) => [
                        'id' => $t->id,
                        'title' => $t->title,
                        'subtitle' => "TASK-{$t->number}",
                        'meta' => str_replace('_', ' ', $t->status),
                        'href' => "/tasks?task={$t->id}",
                    ])->all()
                : null,
            'approvals' => array_map(fn (array $a) => [
                'id' => $a['id'],
                'title' => $a['title'],
                'subtitle' => $a['requestedBy'] ? "by {$a['requestedBy']}" : $a['subtitle'],
                'meta' => $a['module'],
                'href' => $a['link'],
            ], array_slice($approvals, 0, 6)),
            'timesheet' => $this->allows('timesheet.read') ? $this->timesheet($me, $today) : null,
        ]);
    }

    /** @return list<array{day: string, events: int}> one point per day, oldest first, zero-filled */
    private function series(Builder $audit, CarbonImmutable $today): array
    {
        $since = $today->subDays(6);
        $counts = [];
        foreach ($audit->where('created_at', '>=', $since)->pluck('created_at') as $at) {
            $day = $at->format('Y-m-d');
            $counts[$day] = ($counts[$day] ?? 0) + 1;
        }
        $points = [];
        for ($d = $since; $d->lte($today); $d = $d->addDay()) {
            $points[] = ['day' => $d->format('Y-m-d'), 'events' => $counts[$d->format('Y-m-d')] ?? 0];
        }

        return $points;
    }

    /** @return array{total: int, byStatus: list<array{status: string, count: int}>}|null */
    private function projects(): ?array
    {
        $byStatus = Project::query()->selectRaw('status, COUNT(*) as aggregate')->groupBy('status')->orderBy('status')->get()
            ->map(fn ($r) => ['status' => strtolower(str_replace('_', ' ', $r->status)), 'count' => (int) $r->aggregate])->all();

        return $byStatus === [] ? null : ['total' => array_sum(array_column($byStatus, 'count')), 'byStatus' => $byStatus];
    }

    /** @return array{weekHours: float, targetHours: float, submitted: bool}|null this week's sheet, null if none yet */
    private function timesheet(string $me, CarbonImmutable $today): ?array
    {
        $sheet = Timesheet::where('user_id', $me)->whereDate('period_start', $today->startOfWeek())->first();

        return $sheet === null ? null : [
            'weekHours' => round($sheet->total_minutes / 60, 1),
            'targetHours' => round($sheet->target_minutes / 60, 1),
            'submitted' => in_array($sheet->status, ['SUBMITTED', 'APPROVED'], true),
        ];
    }
}
