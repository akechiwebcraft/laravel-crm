<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class NotificationMute extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['user_id', 'category'];
}
