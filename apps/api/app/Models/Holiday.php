<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Holiday extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['name', 'date', 'is_optional'];

    protected function casts(): array
    {
        return ['date' => 'date', 'is_optional' => 'boolean'];
    }
}
