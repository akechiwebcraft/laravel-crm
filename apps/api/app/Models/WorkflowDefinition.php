<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowDefinition extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['key', 'name', 'description', 'entity_type', 'is_active', 'steps', 'fields', 'created_by'];

    protected $attributes = ['is_active' => false, 'version' => 1, 'entity_type' => 'request'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'version' => 'integer', 'steps' => 'array', 'fields' => 'array'];
    }

    public function instances(): HasMany
    {
        return $this->hasMany(WorkflowInstance::class, 'definition_id');
    }
}
