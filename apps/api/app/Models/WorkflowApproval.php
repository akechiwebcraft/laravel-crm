<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowApproval extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['instance_id', 'step_index', 'step_name', 'mode', 'approvers'];

    protected $attributes = ['status' => 'PENDING', 'mode' => 'ANY'];

    protected function casts(): array
    {
        return ['approvers' => 'array', 'step_index' => 'integer', 'decided_at' => 'datetime'];
    }

    public function instance(): BelongsTo
    {
        return $this->belongsTo(WorkflowInstance::class);
    }

    public function actions(): HasMany
    {
        return $this->hasMany(WorkflowApprovalAction::class, 'approval_id')->orderBy('created_at');
    }
}
