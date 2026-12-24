<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PayrollTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-16 10:00:00');
    }

    public function test_a_run_from_setup_to_paid_and_who_can_see_payslips(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $dev = $this->makeMember($tenant, 'member');
        $contractor = $this->makeMember($tenant, 'member');
        $nobody = $this->makeMember($tenant, 'member');

        // Approved hours: dev 8h, nobody (no compensation) 2h.
        foreach ([[$dev, 480], [$nobody, 120]] as [$user, $minutes]) {
            $this->actingInTenant($user, $tenant);
            $this->postJson('/api/v1/timesheets/entries', ['date' => '2026-12-14', 'minutes' => $minutes])->assertCreated();
            $sheet = $this->getJson('/api/v1/timesheets/week')->json('data.id');
            $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertOk();
            $this->actingInTenant($admin, $tenant);
            $this->postJson("/api/v1/timesheets/{$sheet}/approve")->assertOk();
        }

        $this->actingInTenant($admin, $tenant);
        $devEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Dev', 'userId' => $dev->id])->json('data.id');
        $conEmp = $this->postJson('/api/v1/hr/employees', ['name' => 'Contractor', 'userId' => $contractor->id])->json('data.id');

        $this->postJson('/api/v1/payroll/components', ['key' => 'pf', 'name' => 'Provident fund', 'type' => 'deduction', 'calculation' => 'percent_of_base'])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'percentBp');
        $this->postJson('/api/v1/payroll/components', ['key' => 'base-pay', 'name' => 'x', 'type' => 'earning', 'calculation' => 'fixed_amount', 'amountCents' => 1])->assertUnprocessable();
        $pf = $this->postJson('/api/v1/payroll/components', ['key' => 'pf', 'name' => 'Provident fund', 'type' => 'deduction', 'calculation' => 'percent_of_base', 'percentBp' => 1200])
            ->assertCreated()->json('data.id');
        $this->postJson('/api/v1/payroll/components', ['key' => 'hours', 'name' => 'Hourly pay', 'type' => 'earning', 'calculation' => 'per_hour'])->assertCreated();

        $this->postJson('/api/v1/payroll/compensations', ['employeeId' => $devEmp, 'baseAnnualCents' => 1200000, 'currency' => 'INR', 'effectiveFrom' => '2026-01-01'])->assertCreated();
        // A raise closes the old record the day before.
        $this->postJson('/api/v1/payroll/compensations', ['employeeId' => $devEmp, 'baseAnnualCents' => 2400000, 'hourlyRateCents' => 10000, 'currency' => 'INR', 'effectiveFrom' => '2026-12-01'])->assertCreated();
        $this->postJson('/api/v1/payroll/compensations', ['employeeId' => $devEmp, 'baseAnnualCents' => 1, 'currency' => 'INR', 'effectiveFrom' => '2026-11-01'])->assertUnprocessable();
        $history = $this->getJson("/api/v1/payroll/compensations?employeeId={$devEmp}")->json('data');
        $this->assertSame('2026-11-30', $history[1]['effectiveTo']);
        $this->postJson('/api/v1/payroll/compensations', ['employeeId' => $conEmp, 'baseAnnualCents' => 6000000, 'currency' => 'USD', 'effectiveFrom' => '2026-01-01'])->assertCreated();

        $run = $this->postJson('/api/v1/payroll/runs', ['reference' => 'PR-2026-12', 'periodStart' => '2026-12-01', 'periodEnd' => '2026-12-31', 'payDate' => '2026-12-31', 'currency' => 'inr'])
            ->assertCreated()->assertJsonPath('data.status', 'draft')->json('data.id');
        $this->postJson('/api/v1/payroll/runs', ['reference' => 'PR-2026-12', 'periodStart' => '2026-12-01', 'periodEnd' => '2026-12-31', 'payDate' => '2026-12-31', 'currency' => 'INR'])->assertUnprocessable();
        $this->postJson("/api/v1/payroll/runs/{$run}/approve")->assertConflict(); // not calculated

        $calc = $this->postJson("/api/v1/payroll/runs/{$run}/calculate")->assertOk()->json('data');
        $this->assertSame('calculated', $calc['status']);
        $this->assertSame(1, $calc['employeeCount']);
        // Dev: base 200000 + 8h × 100.00 = 80000; PF 12% of base = 24000.
        $this->assertSame(280000, $calc['grossCents']);
        $this->assertSame(24000, $calc['deductionsCents']);
        $this->assertSame(256000, $calc['netCents']);
        $this->assertSame(480, $calc['totalMinutes']);
        $reasons = array_column($calc['skipped'], 'reason');
        $this->assertCount(2, $reasons);
        $this->assertStringContainsString('USD', $reasons[0]);
        $this->assertStringContainsString('no compensation record', $reasons[1]);

        // Recalculation replaces, never duplicates.
        $slip = $this->postJson("/api/v1/payroll/runs/{$run}/calculate")->assertOk()->assertJsonCount(1, 'data.payslips')->json('data.payslips.0.id');

        // Before approval the employee cannot see it.
        $this->actingInTenant($dev, $tenant);
        $this->getJson('/api/v1/payroll/payslips')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/payroll/payslips/{$slip}")->assertNotFound();
        $this->getJson('/api/v1/payroll/runs')->assertForbidden();

        $this->actingInTenant($admin, $tenant);
        $this->postJson("/api/v1/payroll/runs/{$run}/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->postJson("/api/v1/payroll/runs/{$run}/calculate")->assertConflict();
        $this->patchJson("/api/v1/payroll/runs/{$run}", ['note' => 'x'])->assertConflict();
        $this->deleteJson("/api/v1/payroll/components/{$pf}")->assertConflict();
        $this->postJson("/api/v1/payroll/runs/{$run}/paid")->assertOk()->assertJsonPath('data.status', 'paid');
        $this->postJson("/api/v1/payroll/runs/{$run}/cancel")->assertConflict();

        $this->actingInTenant($dev, $tenant);
        $this->getJson('/api/v1/payroll/payslips')->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'paid');
        $detail = $this->getJson("/api/v1/payroll/payslips/{$slip}")->assertOk()->json('data');
        $this->assertSame(['base-pay', 'hours', 'pf'], array_column($detail['lines'], 'componentKey'));
        $this->assertSame(256000, $detail['netCents']);
        $this->getJson('/api/v1/payroll/payslips?scope=all')->assertNotFound();

        $this->actingInTenant($contractor, $tenant);
        $this->getJson("/api/v1/payroll/payslips/{$slip}")->assertNotFound();
        $this->getJson('/api/v1/notifications')->assertJsonCount(0, 'data');
    }

    public function test_negative_payslips_block_approval_and_edits_force_recalculation(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $this->actingInTenant($admin, $tenant);
        $emp = $this->postJson('/api/v1/hr/employees', ['name' => 'Low earner'])->json('data.id');
        $this->postJson('/api/v1/payroll/compensations', ['employeeId' => $emp, 'baseAnnualCents' => 120000, 'currency' => 'USD', 'effectiveFrom' => '2026-01-01'])->assertCreated();
        $loan = $this->postJson('/api/v1/payroll/components', ['key' => 'loan', 'name' => 'Loan', 'type' => 'deduction', 'calculation' => 'fixed_amount', 'amountCents' => 50000])->json('data.id');
        $run = $this->postJson('/api/v1/payroll/runs', ['reference' => 'R1', 'periodStart' => '2026-12-01', 'periodEnd' => '2026-12-31', 'payDate' => '2026-12-31', 'currency' => 'USD'])->json('data.id');

        $this->postJson("/api/v1/payroll/runs/{$run}/calculate")->assertOk()->assertJsonPath('data.netCents', -40000)->assertJsonCount(1, 'data.warnings');
        $this->postJson("/api/v1/payroll/runs/{$run}/approve")->assertConflict();

        $this->patchJson("/api/v1/payroll/components/{$loan}", ['isActive' => false])->assertOk();
        $this->patchJson("/api/v1/payroll/runs/{$run}", ['payDate' => '2027-01-02'])->assertOk()->assertJsonPath('data.status', 'draft');
        $this->postJson("/api/v1/payroll/runs/{$run}/calculate")->assertOk()->assertJsonPath('data.netCents', 10000);
        $this->postJson("/api/v1/payroll/runs/{$run}/approve")->assertOk();
        $this->postJson("/api/v1/payroll/runs/{$run}/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.payslips.0.status', 'draft');
    }
}
