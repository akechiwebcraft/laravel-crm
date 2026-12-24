/**
 * Custom-field type system (doc 23). Shared between metadata-service (which
 * owns the definitions) and every owning service (crm-service etc.) that
 * stores + validates `customFields` JSONB against the compiled definitions.
 *
 * Kept as a const object + string-union (the repo convention for cross-service
 * enums — see ./enums) so it never couples to a single ORM. metadata-service's
 * Prisma `FieldType` enum mirrors these exact values.
 */
export const FieldType = {
  TEXT: 'TEXT',
  NUMBER: 'NUMBER',
  DECIMAL: 'DECIMAL',
  DATE: 'DATE',
  DATETIME: 'DATETIME',
  BOOLEAN: 'BOOLEAN',
  PICKLIST_SINGLE: 'PICKLIST_SINGLE',
  PICKLIST_MULTI: 'PICKLIST_MULTI',
  EMAIL: 'EMAIL',
  URL: 'URL',
  PHONE: 'PHONE',
  USER_REFERENCE: 'USER_REFERENCE',
} as const;
export type FieldType = (typeof FieldType)[keyof typeof FieldType];

export const FIELD_TYPES = Object.values(FieldType) as FieldType[];

/** Numeric/length/pattern bounds a definition can pin on a field. */
export interface FieldValidationRule {
  /** Regex source (validated against the ReDoS heuristic + length cap). */
  regex?: string;
  /** Inclusive numeric minimum (NUMBER/DECIMAL). */
  min?: number;
  /** Inclusive numeric maximum (NUMBER/DECIMAL). */
  max?: number;
  /** Minimum string length (TEXT/EMAIL/URL/PHONE). */
  minLength?: number;
  /** Maximum string length (TEXT/EMAIL/URL/PHONE). */
  maxLength?: number;
}

/** A picklist option offered by a PICKLIST_SINGLE / PICKLIST_MULTI field. */
export interface CompiledPicklistOption {
  value: string;
  label: string;
  active: boolean;
}

/**
 * The minimal, denormalised definition an owning service needs to validate a
 * value. metadata-service compiles its `FieldDefinition` rows down to this
 * shape and serves it from `GET /internal/metadata/:entity/compiled`.
 */
export interface CompiledFieldDefinition {
  key: string;
  type: FieldType;
  required: boolean;
  defaultValue?: unknown;
  validation?: FieldValidationRule | null;
  /** Present for PICKLIST_SINGLE / PICKLIST_MULTI. */
  options?: CompiledPicklistOption[];
}
