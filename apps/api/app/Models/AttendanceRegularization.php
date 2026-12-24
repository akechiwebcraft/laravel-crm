<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AttendanceRegularization extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

    protected $fillable = ['user_id', 'owner_name', 'date', 'requested_check_in', 'requested_check_out', 'reason'];

    protected $attributes = ['status' => 'PENDING'];

    protected function casts(): array
    {
        return ['date' => 'date', 'requested_check_in' => 'datetime', 'requested_check_out' => 'datetime', 'decided_at' => 'datetime'];
    }
}
