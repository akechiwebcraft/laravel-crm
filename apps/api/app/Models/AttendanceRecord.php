<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AttendanceRecord extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['user_id', 'owner_name', 'date', 'check_in', 'check_out', 'work_minutes', 'notes', 'regularized'];

    protected $attributes = ['work_minutes' => 0, 'regularized' => false];

    protected function casts(): array
    {
        return ['date' => 'date', 'check_in' => 'datetime', 'check_out' => 'datetime', 'work_minutes' => 'integer', 'regularized' => 'boolean'];
    }
}
