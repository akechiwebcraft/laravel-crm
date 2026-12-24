<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** A request for a new project, decided by an approver (project-service ProjectRequest). */
class ProjectRequest extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED'];

    /** Waiting on a decision. */
    public const PENDING = ['SUBMITTED', 'IN_REVIEW'];

    protected $fillable = [
        'title', 'description', 'status', 'priority', 'department', 'requested_by_id', 'requested_by',
        'budget_cents', 'currency', 'decided_by', 'decided_at', 'decision_note', 'project_id',
    ];

    protected $attributes = ['status' => 'DRAFT', 'currency' => 'USD'];

    protected function casts(): array
    {
        return ['budget_cents' => 'integer', 'decided_at' => 'datetime'];
    }
}
