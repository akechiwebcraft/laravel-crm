<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TaskComment extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['task_id', 'author_id', 'author_name', 'body'];
}
