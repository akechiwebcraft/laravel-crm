<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TimesheetActivity extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    protected $table = 'timesheet_activity';

    protected $fillable = ['timesheet_id', 'action', 'actor_id', 'actor_name', 'note'];
}
