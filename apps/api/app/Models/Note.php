<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Note extends Model
{
    use BelongsToTenant, HasUuids;

    /** The Node CRM's sticky notes also use 'pink'. */
    public const COLORS = ['amber', 'sky', 'emerald', 'rose', 'violet', 'slate', 'pink'];

    public const STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'DONE'];

    protected $fillable = ['user_id', 'text', 'color', 'category', 'status', 'archived', 'position'];

    protected $attributes = ['color' => 'amber', 'category' => 'General', 'status' => 'NOT_STARTED', 'archived' => false, 'position' => 0];

    protected function casts(): array
    {
        return ['archived' => 'boolean', 'position' => 'integer'];
    }
}
