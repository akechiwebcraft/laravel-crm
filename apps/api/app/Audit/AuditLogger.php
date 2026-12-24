<?php

namespace App\Audit;

use App\Models\AuditLog;
use App\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Writes one audit row per mutation / access decision. Auditing never breaks
 * the request it records: a failed write is logged and swallowed.
 *
 * Holds no request state: the request, user and tenant are read at the
 * moment of recording, because callers (cached controllers) may outlive a
 * single request.
 */
final class AuditLogger
{
    /**
     * @param  array<string, mixed>  $metadata
     */
    public function record(
        string $module,
        string $entity,
        ?string $entityId,
        string $action,
        array $metadata = [],
        ?string $userId = null,
        ?string $tenantId = null,
    ): void {
        try {
            $request = request();
            AuditLog::create([
                'tenant_id' => $tenantId ?? app(CurrentTenant::class)->id(),
                'user_id' => $userId ?? $request->user()?->getKey(),
                'module' => $module,
                'entity' => $entity,
                'entity_id' => $entityId,
                'action' => $action,
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
                'metadata' => $metadata ?: null,
            ]);
        } catch (Throwable $e) {
            Log::warning('audit write failed', ['action' => $action, 'error' => $e->getMessage()]);
        }
    }
}
