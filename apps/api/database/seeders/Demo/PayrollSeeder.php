<?php

namespace Database\Seeders\Demo;

use App\Http\Controllers\Api\Payroll\PayrollController;
use App\Models\EmployeeCompensation;
use App\Models\PayComponent;
use App\Models\PayrollRun;
use Illuminate\Database\Seeder;
use Illuminate\Http\Request;

/** Pay components, salaries, two paid months and a draft for this month. */
class PayrollSeeder extends Seeder
{
    private const SALARIES = [
        'owner' => 72_000_00, 'priya' => 54_000_00, 'arjun' => 30_000_00, 'neha' => 57_600_00,
        'rohan' => 36_000_00, 'sara' => 21_600_00, 'vikram' => 33_600_00, 'meera' => 39_000_00,
    ];

    public function run(DemoWorld $world): void
    {
        $components = [
            ['travel-allowance', 'Travel allowance', 'EARNING', 'FIXED_AMOUNT', 60_00, null],
            ['health-insurance', 'Health insurance', 'DEDUCTION', 'FIXED_AMOUNT', 25_00, null],
            ['retirement', 'Retirement saving', 'DEDUCTION', 'PERCENT_OF_BASE', null, 500],
            ['retirement-employer', 'Retirement saving (employer)', 'EMPLOYER_CONTRIBUTION', 'PERCENT_OF_BASE', null, 500],
        ];
        foreach ($components as $i => [$key, $name, $type, $calculation, $amount, $percent]) {
            PayComponent::create(['key' => $key, 'name' => $name, 'type' => $type, 'calculation' => $calculation, 'amount_cents' => $amount, 'percent_bp' => $percent, 'sort_order' => ($i + 1) * 10]);
        }

        foreach (self::SALARIES as $who => $annual) {
            EmployeeCompensation::create([
                'employee_id' => $world->employees[$who]->id, 'employee_name' => $world->employees[$who]->name, 'base_annual_cents' => $annual,
                'currency' => 'USD', 'effective_from' => $world->employees[$who]->joined_at,
            ]);
        }

        // The app's own payroll code works the runs out, so the figures always add up.
        $payroll = app(PayrollController::class);
        $asOwner = Request::create('/');
        $asOwner->setUserResolver(fn () => $world->users['owner']);

        foreach ([2, 1, 0] as $monthsAgo) {
            $start = $world->today->startOfMonth()->subMonths($monthsAgo);
            $end = $start->endOfMonth()->startOfDay();
            $run = PayrollRun::create([
                'reference' => 'PAY-'.$start->format('Y-m'), 'period_start' => $start, 'period_end' => $end, 'pay_date' => $end, 'currency' => 'USD', 'created_by' => $world->id('owner'),
            ]);
            if ($monthsAgo === 0) {
                continue; // this month is still running: a draft to calculate yourself
            }
            $payroll->calculate($run->id);
            $payroll->approve($asOwner, $run->id);
            $payroll->markPaid($run->id);
            $run->refresh()->forceFill([
                'created_at' => $end->subDays(3)->setTime(10, 0), 'calculated_at' => $end->subDays(3)->setTime(10, 0),
                'approved_at' => $end->subDays(2)->setTime(10, 0), 'paid_at' => $end->setTime(9, 0),
            ])->save();
        }
    }
}
