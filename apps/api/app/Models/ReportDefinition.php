<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ReportDefinition extends Model
{
    use BelongsToTenant, HasUuids;

    protected $guarded = ['id', 'tenant_id'];

    protected $attributes = ['visibility' => 'PERSONAL'];

    protected function casts(): array
    {
        return ['definition' => 'array', 'last_run_at' => 'datetime', 'last_row_count' => 'integer'];
    }

    public function pins(): HasMany
    {
        return $this->hasMany(ReportPin::class, 'report_id');
    }
}
