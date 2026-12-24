<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class TicketComment extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['ticket_id', 'author_id', 'author_name', 'body', 'internal'];

    protected function casts(): array
    {
        return ['internal' => 'boolean'];
    }
}
