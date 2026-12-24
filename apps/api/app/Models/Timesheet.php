<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Timesheet extends Model
{
    use BelongsToTenant, HasUuids;

    /** Entries can be added or changed only in these states. */
    public const EDITABLE = ['DRAFT', 'REJECTED'];

    public const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'];

    protected $fillable = ['user_id', 'owner_name', 'period_start', 'period_end', 'target_minutes'];

    protected $attributes = ['status' => 'DRAFT', 'total_minutes' => 0, 'billable_minutes' => 0, 'target_minutes' => 2400];

    protected function casts(): array
    {
        return [
            'period_start' => 'date',
            'period_end' => 'date',
            'total_minutes' => 'integer',
            'billable_minutes' => 'integer',
            'target_minutes' => 'integer',
            'submitted_at' => 'datetime',
            'decided_at' => 'datetime',
        ];
    }

    public function entries(): HasMany
    {
        return $this->hasMany(TimesheetEntry::class)->orderBy('date')->orderBy('created_at');
    }

    public function activity(): HasMany
    {
        return $this->hasMany(TimesheetActivity::class);
    }

    public function isEditable(): bool
    {
        return in_array($this->status, self::EDITABLE, true);
    }

    /** Recompute the minute roll-ups from the entries. */
    public function recompute(): void
    {
        $this->forceFill([
            'total_minutes' => (int) $this->entries()->sum('minutes'),
            'billable_minutes' => (int) $this->entries()->where('billable', true)->sum('minutes'),
        ])->save();
    }
}
