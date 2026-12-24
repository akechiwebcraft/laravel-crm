<?php

namespace App\Support;

use App\Models\Holiday;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;

/**
 * Working-day arithmetic for leave. Amounts are integer half-days.
 * Saturdays, Sundays and the tenant's non-optional holidays are not working days.
 */
final class LeaveDays
{
    /** @return array<string, string> Y-m-d => holiday name, mandatory holidays only */
    public static function holidays(CarbonImmutable $from, CarbonImmutable $to): array
    {
        return Holiday::query()
            ->where('is_optional', false)
            ->whereDate('date', '>=', $from->toDateString())
            ->whereDate('date', '<=', $to->toDateString())
            ->get()
            ->mapWithKeys(fn (Holiday $h) => [$h->date->toDateString() => $h->name])
            ->all();
    }

    public static function isWeekend(CarbonImmutable $day): bool
    {
        return $day->isWeekend();
    }

    /** Working days between two dates inclusive, as half-days (a half day counts 1). */
    public static function countHalves(CarbonImmutable $start, CarbonImmutable $end, bool $halfDay): int
    {
        $holidays = self::holidays($start, $end);
        $days = 0;
        foreach (CarbonPeriod::create($start, $end) as $day) {
            $day = CarbonImmutable::instance($day);
            if (! self::isWeekend($day) && ! isset($holidays[$day->toDateString()])) {
                $days++;
            }
        }

        return $halfDay ? min(1, $days) : $days * 2;
    }

    /** 3 => 1.5 */
    public static function toDays(int $halves): float|int
    {
        return $halves % 2 === 0 ? intdiv($halves, 2) : $halves / 2;
    }

    /** 1.5 => 3; anything not a multiple of 0.5 is refused by the caller's validation. */
    public static function toHalves(float|int|string $days): int
    {
        return (int) round(((float) $days) * 2);
    }
}
