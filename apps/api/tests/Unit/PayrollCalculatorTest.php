<?php

namespace Tests\Unit;

use App\Support\PayrollCalculator;
use PHPUnit\Framework\TestCase;

class PayrollCalculatorTest extends TestCase
{
    private function component(string $key, string $type, string $calc, ?int $amount = null, ?int $bp = null, int $order = 0): array
    {
        return ['id' => $key, 'key' => $key, 'name' => ucfirst($key), 'type' => $type, 'calculation' => $calc, 'amount_cents' => $amount, 'percent_bp' => $bp, 'sort_order' => $order];
    }

    public function test_period_base_rounds_to_whole_cents(): void
    {
        $this->assertSame(833333, PayrollCalculator::periodBaseCents(9999999, 'MONTHLY')); // 833333.25
        $this->assertSame(192308, PayrollCalculator::periodBaseCents(10000000, 'WEEKLY'));  // 192307.69
        $this->assertSame(1, PayrollCalculator::periodBaseCents(18, 'BIWEEKLY'));          // 0.69
    }

    public function test_lines_round_individually_and_add_up(): void
    {
        $slip = PayrollCalculator::payslip(
            ['base_annual_cents' => 6000000, 'hourly_rate_cents' => 2500, 'pay_frequency' => 'MONTHLY'],
            [
                $this->component('pf', 'DEDUCTION', 'PERCENT_OF_BASE', bp: 1200, order: 2),
                $this->component('overtime', 'EARNING', 'PER_HOUR', order: 1),          // employee's rate
                $this->component('meal', 'EARNING', 'FIXED_AMOUNT', amount: 10000),
                $this->component('employer-pf', 'EMPLOYER_CONTRIBUTION', 'PERCENT_OF_BASE', bp: 1250, order: 3),
            ],
            minutesWorked: 125, // 2h05m at 25.00 = 52.083 → 5208
        );

        $this->assertSame(500000, $slip['base_cents']);
        $this->assertSame(['base-pay', 'meal', 'overtime', 'pf', 'employer-pf'], array_column($slip['lines'], 'component_key'));
        $amounts = array_column($slip['lines'], 'amount_cents', 'component_key');
        $this->assertSame(5208, $amounts['overtime']);
        $this->assertSame(60000, $amounts['pf']);
        $this->assertSame(62500, $amounts['employer-pf']);
        $this->assertSame(500000 + 10000 + 5208, $slip['gross_cents']);
        $this->assertSame(60000, $slip['deductions_cents']);
        $this->assertSame($slip['gross_cents'] - 60000, $slip['net_cents']);
        $this->assertSame($slip['gross_cents'] + 62500, $slip['employer_cost_cents']);
        $this->assertSame([], $slip['warnings']);
    }

    public function test_misconfiguration_warns_and_negative_net_is_flagged(): void
    {
        $slip = PayrollCalculator::payslip(
            ['base_annual_cents' => 120000, 'hourly_rate_cents' => null, 'pay_frequency' => 'MONTHLY'],
            [
                $this->component('hourly', 'EARNING', 'PER_HOUR'),
                $this->component('loan', 'DEDUCTION', 'FIXED_AMOUNT', amount: 50000),
            ],
            minutesWorked: 600,
        );
        $this->assertSame(-40000, $slip['net_cents']);
        $this->assertCount(2, $slip['warnings']);
        $this->assertStringContainsString('neither it nor the employee', $slip['warnings'][0]);
        $this->assertStringContainsString('negative', $slip['warnings'][1]);
    }
}
