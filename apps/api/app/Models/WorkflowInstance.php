<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowInstance extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['definition_id', 'version', 'steps', 'title', 'payload', 'requested_by', 'requested_by_name'];

    protected $attributes = ['status' => 'RUNNING', 'current_step' => 0];

    protected function casts(): array
    {
        return ['steps' => 'array', 'payload' => 'array', 'version' => 'integer', 'current_step' => 'integer', 'completed_at' => 'datetime'];
    }

    public function definition(): BelongsTo
    {
        return $this->belongsTo(WorkflowDefinition::class);
    }

    public function approvals(): HasMany
    {
        return $this->hasMany(WorkflowApproval::class, 'instance_id')->orderBy('step_index');
    }

    public function events(): HasMany
    {
        return $this->hasMany(WorkflowInstanceEvent::class, 'instance_id')->orderBy('created_at')->orderBy('id');
    }
}
