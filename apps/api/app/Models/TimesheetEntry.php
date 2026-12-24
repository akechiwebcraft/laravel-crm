<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TimesheetEntry extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['timesheet_id', 'user_id', 'date', 'project_id', 'project_name', 'task_id', 'task_key', 'task_title', 'minutes', 'billable', 'note'];

    protected function casts(): array
    {
        return ['date' => 'date', 'minutes' => 'integer', 'billable' => 'boolean'];
    }

    public function timesheet(): BelongsTo
    {
        return $this->belongsTo(Timesheet::class);
    }
}
