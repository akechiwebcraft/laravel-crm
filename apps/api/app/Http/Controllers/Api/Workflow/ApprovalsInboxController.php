<?php

namespace App\Http\Controllers\Api\Workflow;

use App\Http\Controllers\Api\ApiController;
use App\Models\AttendanceRegularization;
use App\Models\ExpenseReport;
use App\Models\LeaveRequest;
use App\Models\PayrollRun;
use App\Models\Timesheet;
use App\Models\User;
use App\Models\WbsPlan;
use App\Models\WorkflowApproval;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * One inbox of everything waiting on the caller (the portal's /actions,
 * doc 13): workflow steps they are named on, plus each module's pending
 * items they hold the approve permission for. Never their own items.
 * Deciding happens in each module, through its own checked endpoint.
 */
class ApprovalsInboxController extends ApiController
{
    public function __invoke(Request $request): JsonResponse
    {
        $items = $this->collect($request);
        $counts = [];
        foreach ($items as $i) {
            $counts[$i['module']] = ($counts[$i['module']] ?? 0) + 1;
        }

        return ApiResponse::ok(['items' => $items, 'counts' => $counts, 'total' => count($items)]);
    }

    /**
     * Everything waiting on the caller, oldest first. Also feeds the
     * dashboard's "Pending approvals" card and list.
     *
     * @return list<array<string, mixed>>
     */
    public function collect(Request $request): array
    {
        $me = $request->user()->id;
        $items = [];

        foreach (WorkflowApproval::with('instance')->where('status', 'PENDING')->get() as $a) {
            if (in_array($me, $a->approvers, true) && ! $a->actions()->where('actor_id', $me)->exists() && $a->instance?->status === 'WAITING') {
                $items[] = self::item('workflow', $a->id, $a->instance->title, $a->step_name, $a->instance->requested_by_name, $a->created_at, "/workflows/requests/{$a->instance_id}");
            }
        }
        if ($this->allows('timesheet.approve')) {
            foreach (Timesheet::where('status', 'SUBMITTED')->where('user_id', '!=', $me)->orderBy('submitted_at')->limit(100)->get() as $t) {
                $items[] = self::item('timesheet', $t->id, "Timesheet {$t->period_start->format('M j')} – {$t->period_end->format('M j')}", round($t->total_minutes / 60, 1).' h logged', $t->owner_name, $t->submitted_at, '/timesheets/approvals');
            }
        }
        if ($this->allows('leave.request.approve')) {
            foreach (LeaveRequest::with('leaveType')->where('status', 'PENDING')->where('user_id', '!=', $me)->orderBy('created_at')->limit(100)->get() as $l) {
                $items[] = self::item('leave', $l->id, ($l->leaveType?->name ?? 'Leave').': '.$l->start_date->format('M j').($l->end_date->ne($l->start_date) ? ' – '.$l->end_date->format('M j') : ''), ($l->days_halves / 2).' day(s)', $l->owner_name, $l->created_at, '/leave/approvals');
            }
        }
        if ($this->allows('attendance.record.approve')) {
            foreach (AttendanceRegularization::where('status', 'PENDING')->where('user_id', '!=', $me)->orderBy('created_at')->limit(100)->get() as $r) {
                $items[] = self::item('attendance', $r->id, 'Attendance correction for '.$r->date->format('M j'), $r->reason, $r->owner_name, $r->created_at, '/attendance/team');
            }
        }
        if ($this->allows('wbs.approve')) {
            foreach (WbsPlan::with('project:id,name')->where('status', 'IN_REVIEW')->where(fn ($q) => $q->whereNull('submitted_by')->orWhere('submitted_by', '!=', $me))->orderBy('submitted_at')->limit(100)->get() as $p) {
                $submitter = $p->submitted_by ? User::whereKey($p->submitted_by)->value('name') : null;
                $items[] = self::item('wbs', $p->id, "WBS plan: {$p->name}", $p->project?->name, $submitter, $p->submitted_at, "/wbs/{$p->id}");
            }
        }
        if ($this->allows('payroll.approve')) {
            foreach (PayrollRun::where('status', 'CALCULATED')->orderBy('pay_date')->limit(50)->get() as $r) {
                $items[] = self::item('payroll', $r->id, "Payroll run {$r->reference}", "{$r->employee_count} payslip(s)", null, $r->calculated_at, "/payroll/runs/{$r->id}");
            }
        }

        if ($this->allows('workplace.expense.approve')) {
            foreach (ExpenseReport::where('status', 'SUBMITTED')->where('user_id', '!=', $me)->orderBy('submitted_at')->limit(100)->get() as $x) {
                $items[] = self::item('expense', $x->id, "Expenses: {$x->title}", number_format($x->total_cents / 100, 2).' '.$x->currency, $x->owner_name, $x->submitted_at, "/workplace/expenses/{$x->id}");
            }
        }

        usort($items, fn ($a, $b) => strcmp((string) $a['requestedAt'], (string) $b['requestedAt']));

        return $items;
    }

    /** @return array<string, mixed> */
    private static function item(string $module, string $id, string $title, ?string $subtitle, ?string $requestedBy, ?\DateTimeInterface $at, string $link): array
    {
        return ['module' => $module, 'id' => $id, 'title' => $title, 'subtitle' => $subtitle, 'requestedBy' => $requestedBy, 'requestedAt' => $at?->format(DATE_ATOM), 'link' => $link];
    }
}
