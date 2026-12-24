<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class EmployeeFeedback extends Model
{
    use BelongsToTenant, HasUuids;

    public const TYPES = ['PRAISE', 'CONSTRUCTIVE', 'PEER', 'MANAGER'];

    protected $table = 'employee_feedback';

    protected $fillable = ['employee_id', 'type', 'body', 'author_id', 'author_name'];
}
