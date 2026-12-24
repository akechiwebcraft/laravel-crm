<?php

namespace Database\Seeders\Demo;

use App\Models\Deal;
use App\Models\DealActivity;
use App\Models\DealStage;
use Illuminate\Database\Seeder;

/** Deals across the whole pipeline, with won and lost ones for the charts. */
class SalesSeeder extends Seeder
{
    /** key => name, company, stage, amount, owner, source, created (days ago), close offset (days), note */
    private const DEALS = [
        'storefront' => ['Storefront redesign', 'northwind', 'won', 48_000_00, 'priya', 'referral', 150, -95, 'Signed for design and build.'],
        'fleet' => ['Fleet tracking portal', 'bluepeak', 'won', 72_000_00, 'arjun', 'outbound', 120, -60, 'Signed. Kick-off booked.'],
        'booking' => ['Appointment booking system', 'sunrise', 'won', 36_000_00, 'arjun', 'web', 90, -25, 'Signed after the pilot.'],
        'support' => ['Annual support plan', 'northwind', 'negotiation', 18_000_00, 'priya', 'referral', 30, 12, 'Waiting for legal to confirm the notice period.'],
        'onboarding' => ['Digital onboarding platform', 'cobalt', 'proposal', 125_000_00, 'priya', 'event', 45, 35, 'Proposal sent. Security review is running in parallel.'],
        'webshop' => ['Organic web shop', 'greenleaf', 'proposal', 22_000_00, 'arjun', 'web', 20, 20, null],
        'learning' => ['Student learning portal', 'maple', 'qualified', 40_000_00, 'arjun', 'partner', 15, 50, null],
        'mobile' => ['Driver mobile app', 'bluepeak', 'lead', 55_000_00, 'arjun', 'referral', 6, 75, null],
        'reporting' => ['Reporting add-on', 'sunrise', 'qualified', 9_500_00, 'arjun', 'outbound', 10, 28, null],
        'inventory' => ['Inventory system', 'ironworks', 'lost', 64_000_00, 'arjun', 'outbound', 130, -70, 'Chose an off-the-shelf product.'],
    ];

    public function run(DemoWorld $world): void
    {
        $stages = DealStage::all()->keyBy('key');

        foreach (self::DEALS as $key => [$name, $company, $stageKey, $amount, $who, $source, $created, $close, $note]) {
            $stage = $stages[$stageKey];
            $closed = $stage->is_won || $stage->is_lost;
            $deal = Deal::create([
                'name' => $name, 'company_id' => $world->companies[$company]->id, 'account' => $world->companies[$company]->name,
                'contact_name' => $world->contacts[$company]->name, 'stage' => $stage->key,
                'status' => $stage->is_won ? 'WON' : ($stage->is_lost ? 'LOST' : 'OPEN'), 'amount_cents' => $amount, 'currency' => 'USD',
                'probability' => $stage->probability, 'owner_id' => $world->id($who), 'owner_name' => $world->name($who), 'source' => $source,
                'expected_close_date' => $world->day($close), 'won_at' => $stage->is_won ? $world->at($close, 16) : null,
                'lost_at' => $stage->is_lost ? $world->at($close, 16) : null, 'created_by' => $world->id($who), 'created_at' => $world->at(-$created),
            ]);
            $world->deals[$key] = $deal;

            $log = fn (string $action, ?string $detail, $at) => DealActivity::create([
                'deal_id' => $deal->id, 'action' => $action, 'actor_id' => $world->id($who), 'actor_name' => $world->name($who), 'detail' => $detail, 'created_at' => $at,
            ]);
            $log('created', null, $world->at(-$created));
            if ($stage->key !== 'lead') {
                $log('stage_change', "lead → {$stage->key}", $closed ? $world->at($close, 16) : $world->at(-intdiv($created, 2)));
            }
            if ($note) {
                $log('note', $note, $closed ? $world->at($close, 17) : $world->at(-1, 14));
            }
        }
    }
}
