/**
 * Ported from
 * `services/tenant-service/src/modules/domains/{domains.service.ts,domains.controller.ts}`.
 * `TenantDomain` CRUD (custom-domain mapping to a tenant), including the DNS
 * TXT-record verification challenge flow, ported verbatim (same token
 * format, same 72h TTL, same `_rocketcrm-verify.<domain>` TXT lookup name).
 */
import { randomBytes } from 'node:crypto';
import { promises as dns } from 'node:dns';
import type { TenantDomain } from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { assertTenantExists, DOMAIN_PATTERN, requireUuid } from '../validation';

/** A verification token is valid for 72 hours. */
const TOKEN_TTL_MS = 72 * 60 * 60 * 1000;

function validateDomain(domain: string): void {
  if (typeof domain !== 'string' || domain.length > 253 || !DOMAIN_PATTERN.test(domain)) {
    throw new ValidationError('domain must be a valid fully-qualified hostname', 'domain');
  }
}

export async function listDomains(tenantId: string): Promise<TenantDomain[]> {
  requireUuid(tenantId, 'tenantId');
  return prisma.tenantDomain.findMany({
    where: { tenantId },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  });
}

export async function addDomain(
  tenantId: string,
  domain: string,
  isPrimary = false,
): Promise<TenantDomain> {
  validateDomain(domain);
  await assertTenantExists(tenantId);

  const taken = await prisma.tenantDomain.findUnique({ where: { domain } });
  if (taken) {
    throw new ConflictError(`Domain "${domain}" is already registered`);
  }

  // Generate a DNS TXT verification challenge token.
  const verificationToken = `rocketcrm-verify=${randomBytes(16).toString('hex')}`;
  const verificationExpiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  return prisma.$transaction(async (tx) => {
    if (isPrimary) {
      await tx.tenantDomain.updateMany({ where: { tenantId }, data: { isPrimary: false } });
    }
    return tx.tenantDomain.create({
      data: { tenantId, domain, isPrimary, verificationToken, verificationExpiresAt },
    });
  });
}

async function getOwnedDomain(tenantId: string, domainId: string): Promise<TenantDomain> {
  requireUuid(tenantId, 'tenantId');
  requireUuid(domainId, 'domainId');
  const domain = await prisma.tenantDomain.findFirst({
    where: { id: domainId, tenantId },
  });
  if (!domain) {
    throw new NotFoundError(`Domain ${domainId} not found for tenant ${tenantId}`);
  }
  return domain;
}

export async function setPrimaryDomain(tenantId: string, domainId: string): Promise<TenantDomain> {
  await getOwnedDomain(tenantId, domainId);
  return prisma.$transaction(async (tx) => {
    await tx.tenantDomain.updateMany({ where: { tenantId }, data: { isPrimary: false } });
    return tx.tenantDomain.update({ where: { id: domainId }, data: { isPrimary: true } });
  });
}

/** Verify domain ownership via the DNS TXT challenge (also used for the `recheck` alias route). */
export async function verifyDomain(tenantId: string, domainId: string): Promise<TenantDomain> {
  const domainRecord = await getOwnedDomain(tenantId, domainId);

  if (domainRecord.verifiedAt) {
    // Already verified — idempotent.
    return domainRecord;
  }

  if (!domainRecord.verificationToken) {
    throw new ConflictError(
      'No verification token found for this domain — re-register to get a new token',
    );
  }

  if (domainRecord.verificationExpiresAt && domainRecord.verificationExpiresAt < new Date()) {
    // Token expired — regenerate it so the user can try again.
    const newToken = `rocketcrm-verify=${randomBytes(16).toString('hex')}`;
    // The write matters (the caller needs the new token persisted before we
    // hand it to them); the returned row does not, since the next statement
    // throws.
    await prisma.tenantDomain.update({
      where: { id: domainId },
      data: {
        verificationToken: newToken,
        verificationExpiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      },
    });
    throw new ConflictError(
      `Verification token had expired — a new token has been issued: ${newToken}. Add it as a TXT record at _rocketcrm-verify.${domainRecord.domain} and call verify again.`,
    );
  }

  // DNS TXT lookup — look for `_rocketcrm-verify.<domain>` TXT record.
  const lookupName = `_rocketcrm-verify.${domainRecord.domain}`;
  let txtRecords: string[][] = [];
  try {
    txtRecords = await dns.resolveTxt(lookupName);
  } catch {
    // DNS lookup failure — treat as not found (record not yet propagated).
  }

  const flat = txtRecords.flat();
  const found = flat.some((r) => r === domainRecord.verificationToken);

  if (!found) {
    throw new ConflictError(
      `DNS TXT record not found. Add a TXT record: _rocketcrm-verify.${domainRecord.domain} = ${domainRecord.verificationToken}`,
    );
  }

  return prisma.tenantDomain.update({
    where: { id: domainId },
    data: { verifiedAt: new Date(), verificationToken: null, verificationExpiresAt: null },
  });
}

export async function removeDomain(tenantId: string, domainId: string): Promise<void> {
  await getOwnedDomain(tenantId, domainId);
  await prisma.tenantDomain.delete({ where: { id: domainId } });
}
