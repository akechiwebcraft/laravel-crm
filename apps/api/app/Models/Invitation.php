<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An invitation to join a workspace. Accepting it happens before sign-in, so
 * that path reads it with withoutGlobalScopes() by token hash.
 */
class Invitation extends Model
{
    use BelongsToTenant, HasUuids;

    /** Seven days, as in identity-service. */
    public const TTL_DAYS = 7;

    protected $fillable = ['tenant_id', 'email', 'role_ids', 'token_hash', 'status', 'invited_by', 'expires_at', 'accepted_at', 'accepted_user_id', 'revoked_at'];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return [
            'role_ids' => 'array',
            'expires_at' => 'datetime',
            'accepted_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function inviter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'invited_by');
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /** "pending" past its expiry reads as "expired" without a write. */
    public function effectiveStatus(): string
    {
        return $this->status === 'pending' && $this->expires_at->isPast() ? 'expired' : $this->status;
    }
}
