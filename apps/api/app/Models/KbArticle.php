<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class KbArticle extends Model
{
    use BelongsToTenant, HasUuids, SoftDeletes;

    public const STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];

    protected $fillable = ['title', 'slug', 'summary', 'body', 'status', 'category_id', 'tags', 'is_featured', 'author_id', 'author_name'];

    protected $attributes = ['status' => 'DRAFT', 'is_featured' => false, 'views' => 0, 'helpful_count' => 0, 'not_helpful_count' => 0];

    protected function casts(): array
    {
        return [
            'tags' => 'array', 'is_featured' => 'boolean', 'views' => 'integer',
            'helpful_count' => 'integer', 'not_helpful_count' => 'integer', 'published_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(KbCategory::class);
    }
}
