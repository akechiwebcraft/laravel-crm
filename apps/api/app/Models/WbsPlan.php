<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class WbsPlan extends Model
{
    use BelongsToTenant, HasUuids, SoftDeletes;

    public const STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED'];

    protected $fillable = ['project_id', 'name', 'version', 'currency', 'start_date', 'end_date', 'created_by'];

    protected $attributes = ['status' => 'DRAFT'];

    protected function casts(): array
    {
        return ['start_date' => 'date', 'end_date' => 'date', 'submitted_at' => 'datetime', 'decided_at' => 'datetime'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(WbsTask::class, 'plan_id')->orderBy('sort_order')->orderBy('created_at');
    }

    public function milestones(): HasMany
    {
        return $this->hasMany(WbsMilestone::class, 'plan_id')->orderBy('sort_order')->orderBy('due_date');
    }

    public function dependencies(): HasMany
    {
        return $this->hasMany(WbsDependency::class, 'plan_id');
    }

    public function baselines(): HasMany
    {
        return $this->hasMany(WbsBaseline::class, 'plan_id')->latest('created_at');
    }

    public function events(): HasMany
    {
        return $this->hasMany(WbsEvent::class, 'plan_id')->latest('created_at')->latest('id');
    }
}
