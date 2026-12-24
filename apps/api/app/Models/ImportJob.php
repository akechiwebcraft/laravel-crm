<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ImportJob extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'entity', 'filename', 'dedupe', 'mapping', 'total_rows', 'created_count',
        'updated_count', 'skipped_count', 'failed_count', 'errors', 'created_by',
    ];

    protected function casts(): array
    {
        return [
            'mapping' => 'array',
            'errors' => 'array',
            'total_rows' => 'integer',
            'created_count' => 'integer',
            'updated_count' => 'integer',
            'skipped_count' => 'integer',
            'failed_count' => 'integer',
        ];
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
