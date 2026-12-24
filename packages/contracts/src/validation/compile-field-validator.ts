/**
 * `compileFieldValidator` (doc 23) — turns a tenant's compiled custom-field
 * definitions into a plain validate-fn over a `customFields` JSON object.
 *
 * This codebase's DTOs are `class-validator`/`class-transformer` throughout and
 * `packages/contracts` intentionally holds no zod schemas (only enums/events),
 * so — per this doc's design review — the validator is a plain function invoked
 * from the owning service's service layer (where the per-tenant, cache-loaded
 * definitions live), NOT a zod schema baked into a static DTO. It mirrors the
 * shape of a class-validator run: `{ valid, errors: Record<key, message> }`.
 */
import {
  FieldType,
  type CompiledFieldDefinition,
  type FieldValidationRule,
} from './field-types';

export interface FieldValidationResult {
  valid: boolean;
  /** Keyed by field key; empty when `valid`. Unknown keys use their own key. */
  errors: Record<string, string>;
}

export type CompiledFieldValidator = (
  customFields: Record<string, unknown> | null | undefined,
) => FieldValidationResult;

/** Hard cap on a single regex source (ReDoS mitigation, v1). */
export const MAX_REGEX_LENGTH = 200;

/**
 * v1 ReDoS heuristic (NOT a full RE2 engine — documented as a partial
 * mitigation). Rejects patterns that are over the length cap or contain a
 * nested quantifier such as `(a+)+`, `(a*)*`, `(a+)*`, `([ab]+)+` — the classic
 * catastrophic-backtracking shapes. Field-definition creation rejects unsafe
 * patterns up-front; the compiler also skips an unsafe regex defensively.
 */
export function isSafeRegex(pattern: string): boolean {
  if (pattern.length > MAX_REGEX_LENGTH) return false;
  // A quantified group whose body itself ends in a quantifier: (…+)+ / (…*)* …
  const nestedQuantifier = /\((?:[^()]*[+*}])\)[+*]/;
  if (nestedQuantifier.test(pattern)) return false;
  try {
    // eslint-disable-next-line no-new
    new RegExp(pattern);
  } catch {
    return false;
  }
  return true;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+()\-\d\s.]{4,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function checkStringBounds(value: string, rule: FieldValidationRule | null | undefined): string | null {
  if (!rule) return null;
  if (rule.minLength !== undefined && value.length < rule.minLength) {
    return `Must be at least ${rule.minLength} characters`;
  }
  if (rule.maxLength !== undefined && value.length > rule.maxLength) {
    return `Must be at most ${rule.maxLength} characters`;
  }
  if (rule.regex && isSafeRegex(rule.regex)) {
    if (!new RegExp(rule.regex).test(value)) return 'Does not match the required pattern';
  }
  return null;
}

function checkNumberBounds(value: number, rule: FieldValidationRule | null | undefined): string | null {
  if (!rule) return null;
  if (rule.min !== undefined && value < rule.min) return `Must be >= ${rule.min}`;
  if (rule.max !== undefined && value > rule.max) return `Must be <= ${rule.max}`;
  return null;
}

function validateValue(def: CompiledFieldDefinition, value: unknown): string | null {
  const activeOptionValues = (def.options ?? []).filter((o) => o.active).map((o) => o.value);
  switch (def.type) {
    case FieldType.TEXT:
      if (!isString(value)) return 'Must be a string';
      return checkStringBounds(value, def.validation);
    case FieldType.EMAIL:
      if (!isString(value)) return 'Must be a string';
      if (!EMAIL_RE.test(value)) return 'Must be a valid email address';
      return checkStringBounds(value, def.validation);
    case FieldType.URL:
      if (!isString(value)) return 'Must be a string';
      try {
        // eslint-disable-next-line no-new
        new URL(value);
      } catch {
        return 'Must be a valid URL';
      }
      return checkStringBounds(value, def.validation);
    case FieldType.PHONE:
      if (!isString(value)) return 'Must be a string';
      if (!PHONE_RE.test(value)) return 'Must be a valid phone number';
      return checkStringBounds(value, def.validation);
    case FieldType.NUMBER:
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Must be a number';
      if (!Number.isInteger(value)) return 'Must be a whole number';
      return checkNumberBounds(value, def.validation);
    case FieldType.DECIMAL:
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Must be a number';
      return checkNumberBounds(value, def.validation);
    case FieldType.BOOLEAN:
      if (typeof value !== 'boolean') return 'Must be a boolean';
      return null;
    case FieldType.DATE:
    case FieldType.DATETIME:
      if (!isString(value) || Number.isNaN(Date.parse(value))) return 'Must be an ISO date string';
      return null;
    case FieldType.USER_REFERENCE:
      if (!isString(value) || !UUID_RE.test(value)) return 'Must be a user id (uuid)';
      return null;
    case FieldType.PICKLIST_SINGLE:
      if (!isString(value)) return 'Must be a single option value';
      if (!activeOptionValues.includes(value)) return 'Not an allowed option';
      return null;
    case FieldType.PICKLIST_MULTI:
      if (!Array.isArray(value) || !value.every(isString)) return 'Must be a list of option values';
      for (const v of value) {
        if (!activeOptionValues.includes(v)) return `"${v}" is not an allowed option`;
      }
      return null;
    default:
      return 'Unsupported field type';
  }
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * Compile a set of definitions into a reusable validator. Unknown keys are
 * rejected (deny-by-default); a missing required field errors; empty optional
 * fields pass; present values are checked by type + bounds.
 */
export function compileFieldValidator(
  definitions: CompiledFieldDefinition[],
): CompiledFieldValidator {
  const byKey = new Map(definitions.map((d) => [d.key, d]));

  return (customFields) => {
    const errors: Record<string, string> = {};
    const input = customFields ?? {};

    for (const key of Object.keys(input)) {
      if (!byKey.has(key)) errors[key] = 'Unknown custom field';
    }

    for (const def of definitions) {
      const value = (input as Record<string, unknown>)[def.key];
      if (isEmpty(value)) {
        if (def.required && isEmpty(def.defaultValue)) errors[def.key] = 'This field is required';
        continue;
      }
      const message = validateValue(def, value);
      if (message) errors[def.key] = message;
    }

    return { valid: Object.keys(errors).length === 0, errors };
  };
}

/**
 * Merge tenant defaults into an incoming `customFields` payload — applies each
 * definition's `defaultValue` when the caller omitted the key. Returns a new
 * object; unknown keys are preserved for the validator to reject.
 */
export function applyFieldDefaults(
  definitions: CompiledFieldDefinition[],
  customFields: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...(customFields ?? {}) };
  for (const def of definitions) {
    if (isEmpty(merged[def.key]) && !isEmpty(def.defaultValue)) {
      merged[def.key] = def.defaultValue;
    }
  }
  return merged;
}
