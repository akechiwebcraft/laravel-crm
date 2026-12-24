<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Notification extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    public const CATEGORIES = ['task', 'ticket', 'timesheet', 'leave', 'attendance', 'kb', 'performance', 'recruitment', 'learning', 'payroll', 'wbs', 'workflow', 'workplace'];

    protected $fillable = ['user_id', 'category', 'title', 'body', 'link', 'actor_name'];

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }
}
