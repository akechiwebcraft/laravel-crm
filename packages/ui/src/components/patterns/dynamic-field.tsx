"use client";

/**
 * DynamicField / DynamicFieldSection (doc 23) — renders one input per custom
 * field definition, driven entirely by metadata-service's compiled shape.
 * Deliberately SDK-agnostic (this package has no dependency on
 * @rocketcrm/sdk) — callers pass whatever definition object they have as
 * long as it matches `DynamicFieldDefinition`'s shape; the SDK's
 * `FieldDefinition` type satisfies it structurally.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";

export type DynamicFieldType =
  | "TEXT"
  | "NUMBER"
  | "DECIMAL"
  | "DATE"
  | "DATETIME"
  | "BOOLEAN"
  | "PICKLIST_SINGLE"
  | "PICKLIST_MULTI"
  | "EMAIL"
  | "URL"
  | "PHONE"
  | "USER_REFERENCE";

export interface DynamicFieldOption {
  value: string;
  label: string;
  active: boolean;
}

export interface DynamicFieldDefinition {
  key: string;
  label: string;
  helpText?: string | null;
  type: DynamicFieldType;
  required: boolean;
  archived?: boolean;
  picklist?: { values: DynamicFieldOption[] } | null;
}

export interface DynamicFieldProps {
  definition: DynamicFieldDefinition;
  value: unknown;
  onChange: (key: string, value: unknown) => void;
  /** Field-level error message from the last server validation response. */
  error?: string;
  disabled?: boolean;
  /** Render inputs only (no label/help text) — used by table optional columns. */
  bare?: boolean;
}

/** Single input for one field definition, chosen by `definition.type`. */
function DynamicField({ definition, value, onChange, error, disabled, bare }: DynamicFieldProps) {
  const id = `cf-${definition.key}`;
  const options = (definition.picklist?.values ?? []).filter((o) => o.active);

  const input = (() => {
    switch (definition.type) {
      case "BOOLEAN":
        return (
          <div className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={Boolean(value)}
              disabled={disabled}
              onCheckedChange={(checked) => onChange(definition.key, checked === true)}
            />
            {bare ? null : <Label htmlFor={id}>{definition.label}</Label>}
          </div>
        );
      case "PICKLIST_SINGLE":
        return (
          <select
            id={id}
            aria-label={definition.label}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={typeof value === "string" ? value : ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          >
            <option value="">—</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case "PICKLIST_MULTI": {
        const selected = Array.isArray(value) ? (value as string[]) : [];
        return (
          <select
            id={id}
            multiple
            aria-label={definition.label}
            className="min-h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={selected}
            disabled={disabled}
            onChange={(e) =>
              onChange(
                definition.key,
                Array.from(e.target.selectedOptions).map((o) => o.value),
              )
            }
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      }
      case "NUMBER":
      case "DECIMAL":
        return (
          <Input
            id={id}
            type="number"
            aria-label={definition.label}
            value={typeof value === "number" ? value : (value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value === "" ? undefined : Number(e.target.value))}
          />
        );
      case "DATE":
        return (
          <Input
            id={id}
            type="date"
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "DATETIME":
        return (
          <Input
            id={id}
            type="datetime-local"
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "EMAIL":
        return (
          <Input
            id={id}
            type="email"
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "URL":
        return (
          <Input
            id={id}
            type="url"
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "PHONE":
        return (
          <Input
            id={id}
            type="tel"
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "USER_REFERENCE":
        // v1: a plain user-id text input. A picker (doc 8's UserAvatarPicker)
        // is a natural follow-up once a per-tenant user list is threaded in.
        return (
          <Input
            id={id}
            aria-label={definition.label}
            placeholder="User id"
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
      case "TEXT":
      default:
        return definition.helpText && definition.helpText.length > 80 ? (
          <Textarea
            id={id}
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        ) : (
          <Input
            id={id}
            aria-label={definition.label}
            value={(value as string) ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(definition.key, e.target.value || undefined)}
          />
        );
    }
  })();

  if (bare) return input;

  return (
    <div className="flex flex-col gap-1.5" data-slot="dynamic-field">
      {definition.type !== "BOOLEAN" ? (
        <Label htmlFor={id}>
          {definition.label}
          {definition.required ? <span className="text-destructive"> *</span> : null}
        </Label>
      ) : null}
      {input}
      {definition.helpText ? <p className="text-xs text-muted-foreground">{definition.helpText}</p> : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

export interface DynamicFieldSectionProps {
  definitions: DynamicFieldDefinition[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  title?: string;
  className?: string;
}

/**
 * Renders a full set of custom-field definitions in a 2-column responsive
 * grid. Layout sectioning (doc 23's `Layout` model) is a follow-up — v1
 * renders every non-archived definition in `order`.
 */
function DynamicFieldSection({
  definitions,
  values,
  onChange,
  errors,
  disabled,
  title = "Custom fields",
  className,
}: DynamicFieldSectionProps) {
  const visible = definitions.filter((d) => !d.archived);
  if (visible.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-3", className)} data-slot="dynamic-field-section">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {visible.map((def) => (
          <DynamicField
            key={def.key}
            definition={def}
            value={values[def.key]}
            onChange={onChange}
            error={errors?.[def.key]}
            disabled={disabled}
          />
        ))}
      </div>
    </div>
  );
}

export { DynamicField, DynamicFieldSection };
