/**
 * Shared privacy endpoint types for DSR (Data Subject Request) handlers.
 *
 * Every business service that holds PII exposes two internal endpoints:
 *   POST /<service>/privacy/export  — returns a JSON snapshot of all data
 *                                     owned by the subject email
 *   POST /<service>/privacy/erase   — anonymizes or deletes PII in-place
 *                                     (never deletes audit-trail rows — uses
 *                                      crypto-shredding or tombstones)
 *
 * Both are gated by @Internal() (x-internal-auth, doc 05) and called by
 * audit-service's ComplianceService when processing a DSR.
 */

export interface PrivacyExportInput {
  /** Subject's email address — the identifier used to locate data. */
  subjectEmail: string;
  /** DSR request id for correlation. */
  dsrRequestId: string;
  /** Requesting tenant id. */
  tenantId: string;
}

export interface PrivacyExportResult {
  /** Service that produced this export. */
  service: string;
  /** All records owned by / about the subject. Service-defined shape. */
  records: Record<string, unknown[]>;
  /** Number of records found across all entity types. */
  totalRecords: number;
}

export interface PrivacyEraseInput {
  /** Subject's email address. */
  subjectEmail: string;
  /** DSR request id for correlation. */
  dsrRequestId: string;
  /** Requesting tenant id. */
  tenantId: string;
}

export interface PrivacyEraseResult {
  /** Service that performed the erasure. */
  service: string;
  /** Map of entity type → number of records anonymized/deleted. */
  erased: Record<string, number>;
  /** Any fields that could not be erased (e.g. audit-immutability constraints). */
  deferred: { entity: string; reason: string }[];
}
