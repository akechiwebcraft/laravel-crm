import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConflictException } from '../exceptions/domain.exception';
import { CORRELATION_ID_HEADER, INTERNAL_AUTH_HEADER, TENANT_ID_HEADER } from '../constants/index';
import { RequestContext } from '../context/request-context';

export interface WorkflowClaim {
  claimed: boolean;
  instanceId?: string;
  definitionKey?: string;
}

/**
 * Doc 24 cutover guard.
 *
 * The four hard-coded approval chains (timesheet, deal governance, WBS plan,
 * project request) are being replaced by seeded workflows, and both paths run
 * during the transition. Once a workflow instance is RUNNING for a record, the
 * legacy approve/reject route must not settle it: doing so marks the record
 * approved while the instance waits forever on an approval that will never
 * arrive. `/actions` already hides the duplicate row (P1-39), but that is a UI
 * fix — a detail-page button, a saved link or an API client can still reach
 * the legacy route directly. This is the server-side half.
 *
 * **Fails open by design.** If workflow-service is unreachable this permits
 * the legacy action and logs a warning. The guard protects consistency, not
 * authorization: making every approval in the platform unavailable whenever
 * one service is down would turn a workflow-service outage into a company-wide
 * work stoppage, which is strictly worse than the rare split it prevents.
 */
@Injectable()
export class WorkflowClaimClient {
  private readonly logger = new Logger(WorkflowClaimClient.name);
  private readonly baseUrl: string;
  private readonly internalAuthSecret?: string;

  constructor(@Inject(ConfigService) configService: ConfigService) {
    this.baseUrl = (
      configService.get<string>('workflowServiceUrl') ??
      process.env.WORKFLOW_SERVICE_URL ??
      ''
    ).replace(/\/$/, '');
    this.internalAuthSecret = process.env.INTERNAL_AUTH_SECRET;
  }

  private headers(tenantId: string): Record<string, string> {
    return {
      [TENANT_ID_HEADER]: tenantId,
      [CORRELATION_ID_HEADER]: RequestContext.correlationId ?? '',
      ...(this.internalAuthSecret ? { [INTERNAL_AUTH_HEADER]: this.internalAuthSecret } : {}),
    };
  }

  /** Is a RUNNING workflow instance currently settling this record? */
  async claim(tenantId: string, entityType: string, entityId: string): Promise<WorkflowClaim> {
    if (!this.baseUrl) return { claimed: false };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_000);
    try {
      const query = `entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`;
      const response = await fetch(`${this.baseUrl}/api/v1/workflows/instances/claim?${query}`, {
        method: 'GET',
        headers: this.headers(tenantId),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`workflow-service responded ${response.status}`);
      const json = (await response.json()) as { data?: WorkflowClaim };
      return json.data ?? { claimed: false };
    } catch (err) {
      // Fail open — see the class comment.
      this.logger.warn(`workflow claim lookup failed (${entityType}/${entityId}): ${String(err)}`);
      return { claimed: false };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Throw `ConflictException` when a workflow owns this record's approval.
   * The message names the instance so the caller can go find it rather than
   * being told only that they may not proceed.
   */
  async assertNotClaimed(tenantId: string, entityType: string, entityId: string): Promise<void> {
    // The seeded workflows settle their records by *calling these very routes*
    // (the timesheet workflow's second step is an action invoking
    // `timesheet.approve`). Freezing unconditionally would therefore block the
    // workflow from completing the approval it is waiting on — the instance
    // would deadlock against itself. `x-workflow-actor` travels only on
    // workflow-service's internal calls, which `InternalAuthMiddleware`
    // already authenticates, so it is a safe discriminator.
    if (RequestContext.workflowActor) return;

    const claim = await this.claim(tenantId, entityType, entityId);
    if (!claim.claimed) return;
    throw new ConflictException(
      `This record is being approved by workflow "${claim.definitionKey ?? 'unknown'}" ` +
        `(instance ${claim.instanceId ?? 'unknown'}). Approve or reject it from My Actions instead — ` +
        `settling it here would leave that workflow waiting on an approval that never arrives.`,
    );
  }
}
