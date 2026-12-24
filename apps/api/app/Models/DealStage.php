<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DealStage extends Model
{
    use BelongsToTenant, HasUuids;

    /** Product defaults, same as services/sales-service deal-stages.ts. */
    public const DEFAULTS = [
        ['key' => 'lead', 'label' => 'Lead', 'probability' => 10, 'color' => '#94a3b8', 'sort_order' => 10],
        ['key' => 'qualified', 'label' => 'Qualified', 'probability' => 30, 'color' => '#0ea5e9', 'sort_order' => 20],
        ['key' => 'proposal', 'label' => 'Proposal', 'probability' => 50, 'color' => '#a78bfa', 'sort_order' => 30],
        ['key' => 'negotiation', 'label' => 'Negotiation', 'probability' => 75, 'color' => '#f59e0b', 'sort_order' => 40],
        ['key' => 'won', 'label' => 'Won', 'probability' => 100, 'color' => '#22c55e', 'sort_order' => 50, 'is_won' => true],
        ['key' => 'lost', 'label' => 'Lost', 'probability' => 0, 'color' => '#ef4444', 'sort_order' => 60, 'is_lost' => true],
    ];

    protected $fillable = ['tenant_id', 'key', 'label', 'probability', 'color', 'sort_order', 'is_won', 'is_lost'];

    protected function casts(): array
    {
        return ['probability' => 'integer', 'sort_order' => 'integer', 'is_won' => 'boolean', 'is_lost' => 'boolean'];
    }

    /** OPEN / WON / LOST implied by this stage. */
    public function status(): string
    {
        return $this->is_won ? 'WON' : ($this->is_lost ? 'LOST' : 'OPEN');
    }
}
