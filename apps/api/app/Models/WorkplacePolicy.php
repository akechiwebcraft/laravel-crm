<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkplacePolicy extends Model
{
    use BelongsToTenant, HasUuids;

    protected $guarded = ['id', 'tenant_id'];

    protected function casts(): array
    {
        return ['requires_ack' => 'boolean', 'published_at' => 'datetime', 'effective_at' => 'date', 'version' => 'integer'];
    }

    public function acks(): HasMany
    {
        return $this->hasMany(PolicyAck::class, 'policy_id');
    }
}
