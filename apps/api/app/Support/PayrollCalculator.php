<?php

namespace App\Support;

/**
 * Payroll arithmetic as a pure function (ported from payroll-service's
 * calculation.ts), so it can be tested without a database.
 *
 * Everything is integer: cents, basis points, minutes. Rounding happens per
 * line and the lines are then summed, so a printed payslip always adds up to
 * its printed total.
 *
 * No statutory tax is computed and there is no placeholder for it: a
 * DEDUCTION is withheld only because the workspace configured it.
 */
final class PayrollCalculator
{
    public const PERIODS_PER_YEAR = ['WEEKLY' => 52, 'BIWEEKLY' => 26, 'SEMIMONTHLY' => 24, 'MONTHLY' => 12];

    public const BASE_PAY_KEY = 'base-pay';

    /** One period's base pay from an annual figure, rounded to whole cents. */
    public static function periodBaseCents(int $baseAnnualCents, string $frequency): int
    {
        return self::divRound($baseAnnualCents, self::PERIODS_PER_YEAR[$frequency]);
    }

    /**
     * @param  array{base_annual_cents: int, hourly_rate_cents: ?int, pay_frequency: string}  $compensation
     * @param  list<array{id: ?string, key: string, name: string, type: string, calculation: string, amount_cents: ?int, percent_bp: ?int, sort_order: int}>  $components
     * @return array{base_cents: int, gross_cents: int, deductions_cents: int, net_cents: int, employer_cost_cents: int, lines: list<array<string, mixed>>, warnings: list<string>}
     */
    public static function payslip(array $compensation, array $components, int $minutesWorked): array
    {
        $warnings = [];
        $base = self::periodBaseCents($compensation['base_annual_cents'], $compensation['pay_frequency']);
        $lines = [[
            'component_id' => null, 'component_key' => self::BASE_PAY_KEY, 'component_name' => 'Base pay', 'type' => 'EARNING',
            'calculation' => 'FIXED_AMOUNT', 'quantity_minutes' => null, 'rate_cents' => null, 'percent_bp' => null,
            'amount_cents' => $base, 'sort_order' => -1,
        ]];

        usort($components, fn ($a, $b) => [$a['sort_order'], $a['key']] <=> [$b['sort_order'], $b['key']]);
        foreach ($components as $c) {
            $quantity = $rate = $percent = null;
            switch ($c['calculation']) {
                case 'FIXED_AMOUNT':
                    if ($c['amount_cents'] === null) {
                        $warnings[] = "Component \"{$c['name']}\" is a fixed amount with no amount set — treated as 0.";
                    }
                    $rate = $c['amount_cents'];
                    $amount = $c['amount_cents'] ?? 0;
                    break;
                case 'PERCENT_OF_BASE':
                    if ($c['percent_bp'] === null) {
                        $warnings[] = "Component \"{$c['name']}\" is a percentage with no percent set — treated as 0.";
                    }
                    $percent = $c['percent_bp'] ?? 0;
                    $amount = self::divRound($base * $percent, 10000);
                    break;
                default: // PER_HOUR: the component's own rate wins; else the employee's hourly rate.
                    $rate = $c['amount_cents'] ?? $compensation['hourly_rate_cents'];
                    if ($rate === null) {
                        $warnings[] = "Component \"{$c['name']}\" is per-hour but neither it nor the employee has an hourly rate — treated as 0.";
                    }
                    $rate ??= 0;
                    $quantity = $minutesWorked;
                    $amount = self::divRound($minutesWorked * $rate, 60);
            }
            $lines[] = [
                'component_id' => $c['id'], 'component_key' => $c['key'], 'component_name' => $c['name'], 'type' => $c['type'],
                'calculation' => $c['calculation'], 'quantity_minutes' => $quantity, 'rate_cents' => $rate, 'percent_bp' => $percent,
                'amount_cents' => $amount, 'sort_order' => $c['sort_order'],
            ];
        }

        $sum = fn (string $type) => array_sum(array_map(fn ($l) => $l['type'] === $type ? $l['amount_cents'] : 0, $lines));
        $gross = $sum('EARNING');
        $deductions = $sum('DEDUCTION');
        $net = $gross - $deductions;
        if ($net < 0) {
            $warnings[] = 'Deductions exceed gross pay — net is negative. Approval is blocked until this is resolved.';
        }

        return [
            'base_cents' => $base,
            'gross_cents' => $gross,
            'deductions_cents' => $deductions,
            'net_cents' => $net,
            'employer_cost_cents' => $gross + $sum('EMPLOYER_CONTRIBUTION'),
            'lines' => $lines,
            'warnings' => $warnings,
        ];
    }

    /** Integer division rounded half up, exact for any size the columns hold. */
    private static function divRound(int $numerator, int $divisor): int
    {
        return intdiv(2 * $numerator + $divisor, 2 * $divisor);
    }
}
