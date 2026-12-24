import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { INTERNAL_AUTH_HEADER } from '../constants';
import { buildCsv, type CsvColumn, type CsvFormatOptions } from '../csv/csv';

/** Injection token for the export gateway's ops-service wiring. */
export const EXPORT_GATEWAY_OPTIONS = 'EXPORT_GATEWAY_OPTIONS';

export interface ExportGatewayOptions {
  /** Base URL of ops-service (owns the export_jobs registry + storage). */
  opsServiceUrl: string;
  /** Shared internal-auth secret (doc 05) for service-to-service calls. */
  internalAuthSecret?: string;
  /** Row count at/below which an export streams synchronously. Default 5000. */
  syncThreshold?: number;
}

export interface ExportRequest<T> {
  tenantId: string;
  userId?: string;
  /** Entity key, e.g. `crm.lead`. */
  entity: string;
  /** Suggested download filename. */
  filename: string;
  /** The list filter that defined the export set (audited + echoed). */
  filter?: Record<string, unknown>;
  columns: CsvColumn<T>[];
  /** Count matching rows (drives sync vs async). */
  count: () => Promise<number>;
  /** Fetch every matching row (used by both paths). */
  fetchRows: () => Promise<T[]>;
  csvOptions?: CsvFormatOptions;
}

export type ExportOutcome =
  | { mode: 'sync'; content: string; filename: string; rowCount: number }
  | { mode: 'async'; jobId: string; status: string };

/**
 * Shared export dispatcher (doc 17). Streams a CSV synchronously for small
 * result sets; for large sets it registers an async job with ops-service,
 * generates the CSV in the background, and hands the bytes back for storage +
 * notification. One implementation reused by every business service's
 * `GET /<entity>/export` route.
 */
@Injectable()
export class ExportGateway {
  private readonly logger = new Logger(ExportGateway.name);

  constructor(
    @Optional() @Inject(EXPORT_GATEWAY_OPTIONS) private readonly options?: ExportGatewayOptions,
  ) {}

  private get threshold(): number {
    return this.options?.syncThreshold ?? 5000;
  }

  async export<T>(req: ExportRequest<T>): Promise<ExportOutcome> {
    const total = await req.count();
    if (total <= this.threshold) {
      const rows = await req.fetchRows();
      return {
        mode: 'sync',
        content: buildCsv(req.columns, rows, req.csvOptions),
        filename: req.filename,
        rowCount: rows.length,
      };
    }

    // Async: register the job, then generate in the background.
    const job = await this.opsCall<{ id: string; status: string }>('POST', '/api/v1/exports', {
      tenantId: req.tenantId,
      requestedBy: req.userId,
      entity: req.entity,
      filter: req.filter,
      filename: req.filename,
    });

    // Fire-and-forget generation. Interim in-process worker (no per-service
    // BullMQ/Redis wiring); ops-service owns storage + notification + status.
    void this.generateAsync(job.id, req);

    return { mode: 'async', jobId: job.id, status: job.status };
  }

  private async generateAsync<T>(jobId: string, req: ExportRequest<T>): Promise<void> {
    try {
      const rows = await req.fetchRows();
      const content = buildCsv(req.columns, rows, req.csvOptions);
      await this.opsCall('POST', `/api/v1/exports/${jobId}/complete`, {
        content,
        rowCount: rows.length,
      });
    } catch (error) {
      this.logger.error(`async export ${jobId} failed: ${String(error)}`);
      await this.opsCall('POST', `/api/v1/exports/${jobId}/fail`, {
        error: String(error).slice(0, 2000),
      }).catch(() => undefined);
    }
  }

  private async opsCall<R>(method: 'POST', path: string, body: unknown): Promise<R> {
    if (!this.options?.opsServiceUrl) {
      throw new Error('ExportGateway is not configured with an opsServiceUrl');
    }
    const url = `${this.options.opsServiceUrl.replace(/\/$/, '')}${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(this.options.internalAuthSecret
          ? { [INTERNAL_AUTH_HEADER]: this.options.internalAuthSecret }
          : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`ops-service ${method} ${path} responded ${response.status}`);
    }
    const envelope = (await response.json()) as { data?: R };
    return (envelope.data ?? (envelope as R)) as R;
  }
}
