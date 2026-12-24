<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TaskChecklistItem extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['task_id', 'text', 'done', 'position'];

    protected function casts(): array
    {
        return ['done' => 'boolean', 'position' => 'integer'];
    }
}
