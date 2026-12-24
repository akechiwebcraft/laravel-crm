<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class CustomFieldDefinition extends Model
{
    use BelongsToTenant, HasUuids;

    protected $guarded = ['id', 'tenant_id'];

    public const ENTITIES = ['lead', 'contact', 'company'];

    public const TYPES = ['text', 'textarea', 'number', 'date', 'boolean', 'select', 'multiselect', 'email', 'url'];

    protected function casts(): array
    {
        return ['required' => 'boolean', 'archived' => 'boolean', 'options' => 'array', 'sort_order' => 'integer'];
    }
}
