/**
 * Lightweight, framework-free domain errors for the tenant module.
 *
 * Mirrors the semantics of `services/tenant-service`'s `NotFoundException` /
 * `ConflictException` / `ValidationException` (which extend `@rocketcrm/common`'s
 * `DomainException`, itself a NestJS `HttpException`) — without any NestJS
 * dependency, per this port's constraint of "plain exported async functions
 * operating on prisma directly, no NestJS classes/decorators".
 *
 * Route handlers under `src/app/api/tenant/**` catch these (see `./http.ts`)
 * and map them onto the standard `ApiResponse` envelope + matching HTTP status.
 */
export class TenantDomainError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = 'TenantDomainError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export class NotFoundError extends TenantDomainError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends TenantDomainError {
  constructor(message = 'Resource conflict') {
    super(409, 'CONFLICT', message);
  }
}

export class ValidationError extends TenantDomainError {
  constructor(message = 'Validation failed', field?: string) {
    super(422, 'VALIDATION_ERROR', message, field);
  }
}
