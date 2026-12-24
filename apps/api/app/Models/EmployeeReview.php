<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class EmployeeReview extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['employee_id', 'period', 'rating', 'goals_met', 'summary', 'reviewer_id', 'reviewer_name'];

    protected function casts(): array
    {
        return ['rating' => 'float', 'goals_met' => 'integer'];
    }
}
