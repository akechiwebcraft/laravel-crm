<?php

namespace Database\Seeders\Demo;

use App\Models\Plan;
use Illuminate\Database\Seeder;

/** Pricing plans shown on the public site. Platform-wide, not per workspace. */
class PlanSeeder extends Seeder
{
    public function run(DemoWorld $world): void
    {
        if (Plan::withTrashed()->exists()) {
            return;
        }

        // The same three plans the pricing page falls back to.
        $plans = [
            ['starter', 'Starter', 'For small teams getting started.', 'MONTH', 2900, 5, 14, ['Up to 5 users', 'Core CRM', 'Email support']],
            ['pro', 'Pro', 'For growing businesses that need more.', 'MONTH', 9900, 50, 14, ['Up to 50 users', 'Projects & WBS', 'Priority support', 'Analytics']],
            ['enterprise', 'Enterprise', 'Custom scale, SSO and a dedicated CSM.', 'YEAR', 1_200_000, null, 0, ['Unlimited users', 'SSO/SAML', 'Dedicated CSM', 'SLA', 'Audit & compliance']],
        ];
        foreach ($plans as $i => [$code, $name, $description, $interval, $price, $seats, $trial, $features]) {
            Plan::create([
                'code' => $code, 'name' => $name, 'description' => $description, 'tier' => strtoupper($code),
                'interval' => $interval, 'price_cents' => $price, 'currency' => 'USD', 'features' => $features,
                'seats' => $seats, 'trial_days' => $trial, 'is_public' => true, 'status' => 'ACTIVE', 'sort_order' => ($i + 1) * 10,
            ]);
        }
    }
}
