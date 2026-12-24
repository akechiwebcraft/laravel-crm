import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode, type ErrorCodeValue } from '../constants';

/**
 * Base class for all AKechi CRM domain errors. Carries a stable error `code`
 * alongside the HTTP status so the exception filter can render a consistent
 * envelope. Throw these from services rather than raw HttpExceptions.
 */
export class DomainException extends HttpException {
  readonly code: ErrorCodeValue | string;
  readonly field?: string;

  constructor(
    code: ErrorCodeValue | string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    field?: string,
  ) {
    super({ code, message, field }, status);
    this.code = code;
    this.field = field;
  }
}

export class ValidationException extends DomainException {
  constructor(message = 'Validation failed', field?: string) {
    super(ErrorCode.VALIDATION_ERROR, message, HttpStatus.UNPROCESSABLE_ENTITY, field);
  }
}

export class UnauthorizedException extends DomainException {
  constructor(message = 'Unauthorized', code: ErrorCodeValue = ErrorCode.UNAUTHORIZED) {
    super(code, message, HttpStatus.UNAUTHORIZED);
  }
}

export class ForbiddenException extends DomainException {
  constructor(message = 'Forbidden') {
    super(ErrorCode.FORBIDDEN, message, HttpStatus.FORBIDDEN);
  }
}

export class NotFoundException extends DomainException {
  constructor(message = 'Resource not found') {
    super(ErrorCode.NOT_FOUND, message, HttpStatus.NOT_FOUND);
  }
}

export class ConflictException extends DomainException {
  constructor(message = 'Resource conflict') {
    super(ErrorCode.CONFLICT, message, HttpStatus.CONFLICT);
  }
}

export class InvalidCredentialsException extends UnauthorizedException {
  constructor(message = 'Invalid email or password') {
    super(message, ErrorCode.INVALID_CREDENTIALS);
  }
}

export class MfaRequiredException extends DomainException {
  constructor(message = 'Multi-factor authentication required') {
    super(ErrorCode.MFA_REQUIRED, message, HttpStatus.UNAUTHORIZED);
  }
}

export class AccountLockedException extends DomainException {
  // 423 Locked (not present in Nest's HttpStatus enum).
  constructor(message = 'Account is locked. Try again later') {
    super(ErrorCode.ACCOUNT_LOCKED, message, 423 as HttpStatus);
  }
}
