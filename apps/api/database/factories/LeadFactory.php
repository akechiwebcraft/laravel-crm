<?php

namespace Database\Factories;

use App\Models\Lead;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Test-only. Callers must pass tenant_id.
 *
 * @extends Factory<Lead>
 */
class LeadFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'company' => fake()->company(),
            'email' => fake()->unique()->safeEmail(),
            'status' => 'NEW',
            'source' => 'web',
            'score' => fake()->numberBetween(0, 100),
        ];
    }
}
