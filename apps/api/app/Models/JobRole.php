<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class JobRole extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['name', 'level', 'description', 'required_skills'];

    protected function casts(): array
    {
        return ['required_skills' => 'array'];
    }

    public function employees(): HasMany
    {
        return $this->hasMany(Employee::class);
    }
}
