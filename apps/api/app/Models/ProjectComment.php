<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class ProjectComment extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['project_id', 'author_id', 'author_name', 'body'];
}
