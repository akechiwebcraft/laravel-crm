<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** Written by the API when something about an employee changes; never typed in. */
class EmployeeTimelineEvent extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    protected $table = 'employee_timeline';

    protected $fillable = ['employee_id', 'action', 'title', 'detail', 'date', 'actor_id'];

    protected function casts(): array
    {
        return ['date' => 'date'];
    }
}
