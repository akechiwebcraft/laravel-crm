"use client";

/**
 * FilterBuilder (doc 18, blueprint §4/§8-6) — compose AND/OR condition groups
 * (field / operator / value). The built filter is a plain serializable object
 * the host encodes into the doc-12 URL convention, making it saveable/shareable
 * as a view like any other list state. Custom-field operands arrive with
 * doc 23; only the provided `fields` are offered here.
 */
import * as React from "react";
import { Plus, X } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export type FilterOperator =
  | "eq"
  | "neq"
  | "contains"
  | "gt"
  | "lt"
  | "gte"
  | "lte"
  | "in";

export interface FilterField {
  key: string;
  label: string;
  /** Operators offered for this field. Defaults to a text-friendly set. */
  operators?: FilterOperator[];
  /** When set, the value input becomes a select of these options. */
  options?: { value: string; label: string }[];
}

export interface FilterCondition {
  field: string;
  operator: FilterOperator;
  value: string;
}

export interface FilterGroup {
  /** Combinator joining the conditions. */
  combinator: "and" | "or";
  conditions: FilterCondition[];
}

export interface FilterBuilderProps {
  fields: FilterField[];
  value: FilterGroup;
  onChange: (group: FilterGroup) => void;
  /** Apply the current filter (host serializes to URL). */
  onApply?: (group: FilterGroup) => void;
  onClear?: () => void;
}

const DEFAULT_OPERATORS: FilterOperator[] = ["eq", "neq", "contains"];
const OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: "is",
  neq: "is not",
  contains: "contains",
  gt: ">",
  lt: "<",
  gte: "≥",
  lte: "≤",
  in: "in",
};

/** Empty group factory. */
export function emptyFilterGroup(): FilterGroup {
  return { combinator: "and", conditions: [] };
}

export function FilterBuilder({ fields, value, onChange, onApply, onClear }: FilterBuilderProps) {
  const update = (next: Partial<FilterGroup>) => onChange({ ...value, ...next });

  const setCondition = (i: number, patch: Partial<FilterCondition>) => {
    const conditions = value.conditions.map((c, idx) => (idx === i ? { ...c, ...patch } : c));
    update({ conditions });
  };

  const addCondition = () => {
    const first = fields[0];
    if (!first) return;
    update({
      conditions: [
        ...value.conditions,
        { field: first.key, operator: (first.operators ?? DEFAULT_OPERATORS)[0], value: "" },
      ],
    });
  };

  const removeCondition = (i: number) => update({ conditions: value.conditions.filter((_, idx) => idx !== i) });

  return (
    <div className="flex flex-col gap-3" data-slot="filter-builder">
      {value.conditions.length > 1 ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Match</span>
          <select
            aria-label="Combinator"
            className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            value={value.combinator}
            onChange={(e) => update({ combinator: e.target.value as "and" | "or" })}
          >
            <option value="and">all (AND)</option>
            <option value="or">any (OR)</option>
          </select>
          <span className="text-muted-foreground">of the following</span>
        </div>
      ) : null}

      {value.conditions.map((cond, i) => {
        const field = fields.find((f) => f.key === cond.field) ?? fields[0];
        const operators = field?.operators ?? DEFAULT_OPERATORS;
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Field"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={cond.field}
              onChange={(e) => setCondition(i, { field: e.target.value })}
            >
              {fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Operator"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={cond.operator}
              onChange={(e) => setCondition(i, { operator: e.target.value as FilterOperator })}
            >
              {operators.map((op) => (
                <option key={op} value={op}>
                  {OPERATOR_LABELS[op]}
                </option>
              ))}
            </select>
            {field?.options ? (
              <select
                aria-label="Value"
                className="h-9 min-w-32 rounded-md border border-input bg-background px-2 text-sm"
                value={cond.value}
                onChange={(e) => setCondition(i, { value: e.target.value })}
              >
                <option value="">—</option>
                {field.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                aria-label="Value"
                className="h-9 w-40"
                value={cond.value}
                onChange={(e) => setCondition(i, { value: e.target.value })}
                placeholder="value"
              />
            )}
            <button
              type="button"
              aria-label="Remove condition"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => removeCondition(i)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={addCondition}>
          <Plus className="size-4" aria-hidden="true" />
          Add condition
        </Button>
        {onApply ? (
          <Button size="sm" onClick={() => onApply(value)}>
            Apply
          </Button>
        ) : null}
        {onClear && value.conditions.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Serialize a filter group to a compact URL-safe string (base64url JSON). */
export function serializeFilterGroup(group: FilterGroup): string {
  const active = { ...group, conditions: group.conditions.filter((c) => c.value !== "") };
  if (active.conditions.length === 0) return "";
  const json = JSON.stringify(active);
  if (typeof btoa === "function") {
    return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return Buffer.from(json, "utf8").toString("base64url");
}

/** Parse a serialized filter group; returns an empty group on any failure. */
export function parseFilterGroup(encoded: string | null | undefined): FilterGroup {
  if (!encoded) return emptyFilterGroup();
  try {
    const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const json =
      typeof atob === "function"
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as FilterGroup;
    if (!parsed || !Array.isArray(parsed.conditions)) return emptyFilterGroup();
    return { combinator: parsed.combinator === "or" ? "or" : "and", conditions: parsed.conditions };
  } catch {
    return emptyFilterGroup();
  }
}
