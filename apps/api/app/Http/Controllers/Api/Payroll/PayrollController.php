<?php

namespace App\Http\Controllers\Api\Payroll;

use App\Http\Controllers\Api\ApiController;
use App\Models\Employee;
use App\Models\EmployeeCompensation;
use App\Models\PayComponent;
use App\Models\PayrollRun;
use App\Models\Payslip;
use App\Models\PayslipLine;
use App\Models\TimesheetEntry;
use App\Support\ApiResponse;
use App\Support\Notifier;
use App\Support\Pagination;
use App\Support\PayrollCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Payroll, ported from services/payroll-service.
 *
 * Run lifecycle: DRAFT → (calculate, repeatable) CALCULATED → APPROVED → PAID;
 * anything before PAID may be cancelled. Approval refuses negative payslips,
 * empty runs, and runs that have not been recalculated since a change.
 * Employees see only their own ISSUED or PAID payslips.
 */
class PayrollController extends ApiController
{
    // ── Components ─────────────────────────────────────────────────────────

    public function components(): JsonResponse
    {
        return ApiResponse::ok(PayComponent::orderBy('sort_order')->orderBy('key')->get()->map(self::presentComponent(...))->values());
    }

    public function storeComponent(Request $request): JsonResponse
    {
        $this->normalizeEnums($request, ['type', 'calculation']);
        $data = $request->validate($this->componentRules(null));
        $this->assertComponentShape($data);
        $component = PayComponent::create($this->componentColumns($data));
        $this->audit->record('payroll', 'payroll.component', $component->id, 'CREATE');

        return ApiResponse::created(self::presentComponent($component->refresh()), 'Component added');
    }

    public function updateComponent(Request $request, string $id): JsonResponse
    {
        $component = PayComponent::findOrFail($id);
        $this->normalizeEnums($request, ['type', 'calculation']);
        $data = $request->validate($this->componentRules($component));
        $this->assertComponentShape($data + ['calculation' => $component->calculation, 'amountCents' => $component->amount_cents, 'percentBp' => $component->percent_bp]);
        $component->update($this->componentColumns($data));
        $this->audit->record('payroll', 'payroll.component', $component->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentComponent($component), 'Component saved');
    }

    public function destroyComponent(string $id): JsonResponse
    {
        $component = PayComponent::findOrFail($id);
        if (PayslipLine::where('component_id', $component->id)->exists()) {
            throw new ConflictHttpException('This component is on payslips already. Deactivate it instead.');
        }
        $component->delete();
        $this->audit->record('payroll', 'payroll.component', $component->id, 'DELETE');

        return ApiResponse::ok(null, 'Component deleted');
    }

    // ── Compensation ───────────────────────────────────────────────────────

    public function compensations(Request $request): JsonResponse
    {
        $query = EmployeeCompensation::query()->with('employee:id,name,user_id');
        if ($employee = $request->query('employeeId')) {
            $query->where('employee_id', $employee);
        } else {
            // Current records only: started, not ended.
            $today = now()->toDateString();
            $query->whereDate('effective_from', '<=', $today)->where(fn ($q) => $q->whereNull('effective_to')->orWhereDate('effective_to', '>=', $today));
        }
        $rows = $query->orderBy('employee_name')->latest('effective_from')->limit(500)->get();

        return ApiResponse::ok($rows->map(self::presentCompensation(...))->values());
    }

    /** A new record closes the previous open one the day before it starts. History is never rewritten. */
    public function storeCompensation(Request $request): JsonResponse
    {
        $this->normalizeEnums($request, ['payFrequency']);
        $data = $request->validate([
            'employeeId' => ['required', 'uuid', $this->inTenant('employees')],
            'baseAnnualCents' => ['required', 'integer', 'min:0', 'max:100000000000'],
            'hourlyRateCents' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'currency' => ['required', 'string', 'size:3'],
            'payFrequency' => ['sometimes', Rule::in(EmployeeCompensation::FREQUENCIES)],
            'effectiveFrom' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $employee = Employee::findOrFail($data['employeeId']);
        $latest = EmployeeCompensation::where('employee_id', $employee->id)->latest('effective_from')->first();
        if ($latest && $latest->effective_from->toDateString() >= $data['effectiveFrom']) {
            throw ValidationException::withMessages(['effectiveFrom' => 'The current record starts on '.$latest->effective_from->toDateString().'; a change must start after it.']);
        }
        $record = DB::transaction(function () use ($latest, $data, $employee) {
            if ($latest && ($latest->effective_to === null || $latest->effective_to->toDateString() >= $data['effectiveFrom'])) {
                $latest->forceFill(['effective_to' => Carbon::parse($data['effectiveFrom'])->subDay()->toDateString()])->save();
            }

            return EmployeeCompensation::create([
                'employee_id' => $employee->id, 'employee_name' => $employee->name,
                'base_annual_cents' => $data['baseAnnualCents'], 'hourly_rate_cents' => $data['hourlyRateCents'] ?? null,
                'currency' => strtoupper($data['currency']), 'pay_frequency' => $data['payFrequency'] ?? 'MONTHLY',
                'effective_from' => $data['effectiveFrom'], 'note' => $data['note'] ?? null,
            ]);
        });
        $this->audit->record('payroll', 'payroll.compensation', $record->id, 'CREATE', ['employeeId' => $employee->id]);

        return ApiResponse::created(self::presentCompensation($record->load('employee')), 'Compensation recorded');
    }

    // ── Runs ───────────────────────────────────────────────────────────────

    public function runs(Request $request): JsonResponse
    {
        $query = PayrollRun::query();
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, PayrollRun::STATUSES, true)) {
            $query->where('status', $status);
        }
        Pagination::applySort($query, $request->query('sort') ?: '-periodStart', ['periodStart' => 'period_start', 'payDate' => 'pay_date', 'reference' => 'reference']);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentRun(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function showRun(string $id): JsonResponse
    {
        $run = PayrollRun::with('payslips')->findOrFail($id);

        return ApiResponse::ok(self::presentRun($run) + [
            'payslips' => $run->payslips->map(self::presentPayslip(...))->values(),
        ]);
    }

    public function storeRun(Request $request): JsonResponse
    {
        $this->normalizeEnums($request, ['frequency']);
        $data = $request->validate($this->runRules(null));
        $run = PayrollRun::create($this->runColumns($data) + ['created_by' => $request->user()->id]);
        $this->audit->record('payroll', 'payroll.run', $run->id, 'CREATE');

        return ApiResponse::created(self::presentRun($run->refresh()), 'Payroll run created');
    }

    public function updateRun(Request $request, string $id): JsonResponse
    {
        $run = PayrollRun::findOrFail($id);
        if (! in_array($run->status, ['DRAFT', 'CALCULATED'], true)) {
            throw new ConflictHttpException('A '.strtolower($run->status).' run cannot be edited.');
        }
        $this->normalizeEnums($request, ['frequency']);
        $data = $request->validate($this->runRules($run));
        $run->fill($this->runColumns($data));
        if ($run->isDirty() && $run->status === 'CALCULATED') {
            // Its payslips no longer match the run: force a recalculation before approval.
            $run->status = 'DRAFT';
        }
        $run->save();
        $this->audit->record('payroll', 'payroll.run', $run->id, 'UPDATE', $this->auditMeta($request));

        return $this->showRun($run->id);
    }

    /** Idempotent: replaces the run's payslips. Only DRAFT and CALCULATED runs. */
    public function calculate(string $id): JsonResponse
    {
        $run = PayrollRun::findOrFail($id);
        if (! in_array($run->status, ['DRAFT', 'CALCULATED'], true)) {
            throw new ConflictHttpException('This run is '.strtolower($run->status).' and can no longer be recalculated — its payslips are the record of what was paid.');
        }
        $start = $run->period_start->toDateString();
        $end = $run->period_end->toDateString();

        $components = PayComponent::where('is_active', true)->get()->map(fn (PayComponent $c) => [
            'id' => $c->id, 'key' => $c->key, 'name' => $c->name, 'type' => $c->type, 'calculation' => $c->calculation,
            'amount_cents' => $c->amount_cents, 'percent_bp' => $c->percent_bp, 'sort_order' => $c->sort_order,
        ])->all();

        // Latest record in force during the period, per employee.
        $effective = EmployeeCompensation::with('employee')
            ->whereDate('effective_from', '<=', $end)
            ->where(fn ($q) => $q->whereNull('effective_to')->orWhereDate('effective_to', '>=', $start))
            ->latest('effective_from')->get()
            ->filter(fn (EmployeeCompensation $c) => $c->employee !== null)
            ->unique('employee_id');

        // Approved minutes per user in the period.
        $minutes = TimesheetEntry::query()
            ->whereHas('timesheet', fn ($q) => $q->where('status', 'APPROVED'))
            ->whereDate('date', '>=', $start)->whereDate('date', '<=', $end)
            ->selectRaw('user_id, SUM(minutes) as total, SUM(CASE WHEN billable THEN minutes ELSE 0 END) as billable')
            ->groupBy('user_id')->get()->keyBy('user_id');

        $skipped = [];
        $warnings = [];
        $slips = [];
        foreach ($effective as $comp) {
            $employee = $comp->employee;
            if ($comp->currency !== $run->currency) {
                // Converting would need an FX rate nobody gave us.
                $skipped[] = ['employeeId' => $employee->id, 'employeeName' => $employee->name, 'reason' => "Paid in {$comp->currency}, but this run pays in {$run->currency}."];

                continue;
            }
            $worked = (int) ($employee->user_id ? ($minutes[$employee->user_id]->total ?? 0) : 0);
            $result = PayrollCalculator::payslip(
                ['base_annual_cents' => $comp->base_annual_cents, 'hourly_rate_cents' => $comp->hourly_rate_cents, 'pay_frequency' => $comp->pay_frequency],
                $components,
                $worked,
            );
            foreach ($result['warnings'] as $w) {
                $warnings[] = "{$employee->name}: {$w}";
            }
            $slips[] = [$employee, $comp, $worked, (int) ($employee->user_id ? ($minutes[$employee->user_id]->billable ?? 0) : 0), $result];
        }
        // Someone with approved hours but no compensation is not paid by this run: say so.
        $paidUsers = $effective->map(fn ($c) => $c->employee->user_id)->filter()->all();
        foreach ($minutes as $userId => $row) {
            if (! in_array($userId, $paidUsers, true)) {
                $who = Employee::where('user_id', $userId)->value('name') ?? DB::table('users')->where('id', $userId)->value('name');
                $skipped[] = ['employeeId' => null, 'employeeName' => $who, 'reason' => 'Logged '.round($row->total / 60, 2).' approved hours but has no compensation record.'];
            }
        }

        DB::transaction(function () use ($run, $slips, $skipped, $warnings) {
            Payslip::where('run_id', $run->id)->delete(); // lines cascade
            $totals = ['gross_cents' => 0, 'deductions_cents' => 0, 'net_cents' => 0, 'employer_cost_cents' => 0, 'total_minutes' => 0];
            foreach ($slips as [$employee, $comp, $worked, $billable, $r]) {
                $slip = Payslip::create([
                    'run_id' => $run->id, 'employee_id' => $employee->id, 'user_id' => $employee->user_id, 'employee_name' => $employee->name,
                    'currency' => $comp->currency, 'compensation_id' => $comp->id, 'base_annual_cents' => $comp->base_annual_cents,
                    'base_cents' => $r['base_cents'], 'minutes_worked' => $worked, 'billable_minutes' => $billable,
                    'gross_cents' => $r['gross_cents'], 'deductions_cents' => $r['deductions_cents'], 'net_cents' => $r['net_cents'],
                    'employer_cost_cents' => $r['employer_cost_cents'],
                ]);
                foreach ($r['lines'] as $line) {
                    PayslipLine::create($line + ['payslip_id' => $slip->id]);
                }
                foreach (['gross_cents', 'deductions_cents', 'net_cents', 'employer_cost_cents'] as $k) {
                    $totals[$k] += $r[$k];
                }
                $totals['total_minutes'] += $worked;
            }
            $run->forceFill($totals + [
                'status' => 'CALCULATED', 'employee_count' => count($slips), 'calculated_at' => now(),
                'skipped' => $skipped ?: null, 'warnings' => $warnings ?: null,
            ])->save();
        });
        $this->audit->record('payroll', 'payroll.run', $run->id, 'CALCULATE', ['employees' => count($slips), 'netCents' => $run->net_cents]);

        return $this->showRun($run->id);
    }

    public function approve(Request $request, string $id): JsonResponse
    {
        $run = PayrollRun::findOrFail($id);
        if ($run->status !== 'CALCULATED') {
            throw new ConflictHttpException($run->status === 'DRAFT' ? 'Calculate this run before approving it.' : 'This run is already '.strtolower($run->status).'.');
        }
        $negative = Payslip::where('run_id', $run->id)->where('net_cents', '<', 0)->pluck('employee_name');
        if ($negative->isNotEmpty()) {
            throw new ConflictHttpException("{$negative->count()} payslip(s) would pay a negative amount: {$negative->join(', ')}. Fix the components or compensation and recalculate.");
        }
        if (! Payslip::where('run_id', $run->id)->exists()) {
            throw new ConflictHttpException('This run has no payslips — nothing to approve.');
        }
        DB::transaction(function () use ($run, $request) {
            Payslip::where('run_id', $run->id)->update(['status' => 'ISSUED']);
            $run->forceFill(['status' => 'APPROVED', 'approved_at' => now(), 'approved_by' => $request->user()->id])->save();
        });
        foreach (Payslip::where('run_id', $run->id)->whereNotNull('user_id')->get(['id', 'user_id']) as $slip) {
            Notifier::send($slip->user_id, 'payroll', "Your payslip for {$run->reference} is ready", 'Pay date '.$run->pay_date->format('M j, Y'), "/payroll/payslips/{$slip->id}");
        }
        $this->audit->record('payroll', 'payroll.run', $run->id, 'APPROVE');

        return $this->showRun($run->id);
    }

    public function markPaid(string $id): JsonResponse
    {
        $run = PayrollRun::findOrFail($id);
        if ($run->status !== 'APPROVED') {
            throw new ConflictHttpException('Only an approved run can be marked paid — this one is '.strtolower($run->status).'.');
        }
        DB::transaction(function () use ($run) {
            Payslip::where('run_id', $run->id)->update(['status' => 'PAID']);
            $run->forceFill(['status' => 'PAID', 'paid_at' => now()])->save();
        });
        $this->audit->record('payroll', 'payroll.run', $run->id, 'PAID', ['netCents' => $run->net_cents]);

        return $this->showRun($run->id);
    }

    public function cancel(string $id): JsonResponse
    {
        $run = PayrollRun::findOrFail($id);
        if ($run->status === 'PAID') {
            throw new ConflictHttpException('A paid run cannot be cancelled — issue a correcting run instead.');
        }
        if ($run->status !== 'CANCELLED') {
            DB::transaction(function () use ($run) {
                // Issued payslips are withdrawn: nobody should read them as a statement of pay.
                Payslip::where('run_id', $run->id)->update(['status' => 'DRAFT']);
                $run->forceFill(['status' => 'CANCELLED', 'cancelled_at' => now()])->save();
            });
            $this->audit->record('payroll', 'payroll.run', $run->id, 'CANCEL');
        }

        return $this->showRun($run->id);
    }

    // ── Payslips ───────────────────────────────────────────────────────────

    /** Mine (default; issued and paid only), or any with payroll.manage. */
    public function payslips(Request $request): JsonResponse
    {
        $query = Payslip::query()->with('run:id,reference,period_start,period_end,pay_date');
        if ($request->query('scope') === 'all' || $request->query('runId') || $request->query('employeeId')) {
            if (! $this->allows('payroll.manage')) {
                throw new NotFoundHttpException('Not found.');
            }
            foreach (['runId' => 'run_id', 'employeeId' => 'employee_id'] as $param => $column) {
                if ($v = $request->query($param)) {
                    $query->where($column, $v);
                }
            }
        } else {
            $query->where('user_id', $request->user()->id)->whereIn('status', ['ISSUED', 'PAID']);
        }
        $query->latest('created_at');
        [$items, $meta] = Pagination::paginate($query, $request, self::presentPayslip(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** 404 (never 403) for someone else's payslip: even its existence is private. */
    public function showPayslip(Request $request, string $id): JsonResponse
    {
        $query = Payslip::with(['lines', 'run']);
        if (! $this->allows('payroll.manage')) {
            $query->where('user_id', $request->user()->id)->whereIn('status', ['ISSUED', 'PAID']);
        }
        $slip = $query->findOr($id, fn () => throw new NotFoundHttpException('Payslip not found.'));

        return ApiResponse::ok(self::presentPayslip($slip) + [
            'lines' => $slip->lines->map(fn (PayslipLine $l) => [
                'componentKey' => $l->component_key, 'componentName' => $l->component_name, 'type' => strtolower($l->type),
                'calculation' => strtolower($l->calculation), 'quantityMinutes' => $l->quantity_minutes, 'rateCents' => $l->rate_cents,
                'percentBp' => $l->percent_bp, 'amountCents' => $l->amount_cents,
            ])->values(),
        ]);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** @param list<string> $keys */
    private function normalizeEnums(Request $request, array $keys): void
    {
        foreach ($keys as $key) {
            if (is_string($request->input($key))) {
                $request->merge([$key => strtoupper(str_replace([' ', '-'], '_', trim($request->input($key))))]);
            }
        }
    }

    /** @return array<string, mixed> */
    private function componentRules(?PayComponent $c): array
    {
        $req = $c ? 'sometimes' : 'required';

        return [
            'key' => [$req, 'string', 'max:40', 'regex:/^[a-z0-9][a-z0-9-]*$/', 'not_in:'.PayrollCalculator::BASE_PAY_KEY,
                Rule::unique('pay_components', 'key')->where('tenant_id', $this->tenantId())->ignore($c?->id)],
            'name' => [$req, 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'type' => [$req, Rule::in(PayComponent::TYPES)],
            'calculation' => [$req, Rule::in(PayComponent::CALCULATIONS)],
            'amountCents' => ['nullable', 'integer', 'min:0', 'max:100000000000'],
            'percentBp' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'taxable' => ['sometimes', 'boolean'],
            'isActive' => ['sometimes', 'boolean'],
            'sortOrder' => ['sometimes', 'integer', 'between:-1000,1000'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function assertComponentShape(array $data): void
    {
        $calc = $data['calculation'] ?? null;
        if ($calc === 'FIXED_AMOUNT' && ($data['amountCents'] ?? null) === null) {
            throw ValidationException::withMessages(['amountCents' => 'A fixed-amount component needs an amount.']);
        }
        if ($calc === 'PERCENT_OF_BASE' && ($data['percentBp'] ?? null) === null) {
            throw ValidationException::withMessages(['percentBp' => 'A percentage component needs a percentage.']);
        }
    }

    /** @param array<string, mixed> $data */
    private function componentColumns(array $data): array
    {
        $columns = [];
        foreach (['key' => 'key', 'name' => 'name', 'description' => 'description', 'type' => 'type', 'calculation' => 'calculation', 'amountCents' => 'amount_cents', 'percentBp' => 'percent_bp', 'taxable' => 'taxable', 'isActive' => 'is_active', 'sortOrder' => 'sort_order'] as $in => $out) {
            if (array_key_exists($in, $data)) {
                $columns[$out] = $data[$in];
            }
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private function runRules(?PayrollRun $run): array
    {
        $req = $run ? 'sometimes' : 'required';

        return [
            'reference' => [$req, 'string', 'max:40', Rule::unique('payroll_runs', 'reference')->where('tenant_id', $this->tenantId())->ignore($run?->id)],
            'periodStart' => [$req, 'date_format:Y-m-d'],
            'periodEnd' => [$req, 'date_format:Y-m-d', Rule::when(! $run, 'after_or_equal:periodStart')],
            'payDate' => [$req, 'date_format:Y-m-d'],
            'frequency' => ['sometimes', Rule::in(EmployeeCompensation::FREQUENCIES)],
            'currency' => [$req, 'string', 'size:3'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function runColumns(array $data): array
    {
        $columns = [];
        foreach (['reference' => 'reference', 'periodStart' => 'period_start', 'periodEnd' => 'period_end', 'payDate' => 'pay_date', 'frequency' => 'frequency', 'currency' => 'currency', 'note' => 'note'] as $in => $out) {
            if (array_key_exists($in, $data)) {
                $columns[$out] = $out === 'currency' ? strtoupper($data[$in]) : $data[$in];
            }
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private static function presentComponent(PayComponent $c): array
    {
        return [
            'id' => $c->id, 'key' => $c->key, 'name' => $c->name, 'description' => $c->description,
            'type' => strtolower($c->type), 'calculation' => strtolower($c->calculation),
            'amountCents' => $c->amount_cents, 'percentBp' => $c->percent_bp,
            'taxable' => $c->taxable, 'isActive' => $c->is_active, 'sortOrder' => $c->sort_order,
        ];
    }

    /** @return array<string, mixed> */
    private static function presentCompensation(EmployeeCompensation $c): array
    {
        return [
            'id' => $c->id, 'employeeId' => $c->employee_id, 'employeeName' => $c->employee?->name ?? $c->employee_name,
            'baseAnnualCents' => $c->base_annual_cents, 'hourlyRateCents' => $c->hourly_rate_cents, 'currency' => $c->currency,
            'payFrequency' => strtolower($c->pay_frequency), 'effectiveFrom' => self::date($c->effective_from),
            'effectiveTo' => self::date($c->effective_to), 'note' => $c->note,
        ];
    }

    /** @return array<string, mixed> */
    private static function presentRun(PayrollRun $r): array
    {
        return [
            'id' => $r->id, 'reference' => $r->reference,
            'periodStart' => self::date($r->period_start), 'periodEnd' => self::date($r->period_end), 'payDate' => self::date($r->pay_date),
            'frequency' => strtolower($r->frequency), 'status' => strtolower($r->status), 'currency' => $r->currency,
            'employeeCount' => $r->employee_count, 'grossCents' => $r->gross_cents, 'deductionsCents' => $r->deductions_cents,
            'netCents' => $r->net_cents, 'employerCostCents' => $r->employer_cost_cents, 'totalMinutes' => $r->total_minutes,
            'skipped' => $r->skipped ?? [], 'warnings' => $r->warnings ?? [], 'note' => $r->note,
            'calculatedAt' => $r->calculated_at?->toIso8601String(), 'approvedAt' => $r->approved_at?->toIso8601String(),
            'paidAt' => $r->paid_at?->toIso8601String(), 'cancelledAt' => $r->cancelled_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentPayslip(Payslip $p): array
    {
        return [
            'id' => $p->id, 'runId' => $p->run_id, 'runReference' => $p->run?->reference,
            'periodStart' => self::date($p->run?->period_start), 'periodEnd' => self::date($p->run?->period_end), 'payDate' => self::date($p->run?->pay_date),
            'employeeId' => $p->employee_id, 'employeeName' => $p->employee_name, 'currency' => $p->currency,
            'baseCents' => $p->base_cents, 'minutesWorked' => $p->minutes_worked, 'billableMinutes' => $p->billable_minutes,
            'grossCents' => $p->gross_cents, 'deductionsCents' => $p->deductions_cents, 'netCents' => $p->net_cents,
            'employerCostCents' => $p->employer_cost_cents, 'status' => strtolower($p->status),
        ];
    }
}
