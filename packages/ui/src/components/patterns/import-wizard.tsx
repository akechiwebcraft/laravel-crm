"use client";

/**
 * ImportWizard (doc 18) — a self-contained CSV import stepper:
 *   Upload → Map → Validate → Review → Done.
 *
 * The component owns wizard state and reads the file as text in the browser;
 * the host supplies async callbacks for each backend step (stage/map/validate/
 * commit) so the component stays transport-agnostic. Per-row errors are
 * downloadable via `errorsCsvHref`.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Label } from "../ui/label";

export interface ImportWizardField {
  key: string;
  label: string;
  required?: boolean;
}

export interface ImportStageResult {
  jobId: string;
  sourceColumns: string[];
  detectedMapping: Record<string, string>;
  sample: Record<string, string>[];
  duplicatesInFile: number;
}

export interface ImportValidateSummary {
  total: number;
  valid: number;
  invalid: number;
  dryRun: { creates: number; updates: number; skips: number };
}

export interface ImportCommitSummary {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
}

export interface ImportWizardProps {
  /** Target fields the source columns map onto. */
  fields: ImportWizardField[];
  /** Stage an uploaded file (parse + persist rows). */
  onStage: (file: { filename: string; content: string }) => Promise<ImportStageResult>;
  /** Persist the chosen mapping + dedupe strategy. */
  onMap: (jobId: string, mapping: Record<string, string>, dedupeStrategy: "update" | "skip") => Promise<void>;
  /** Validate staged rows and return a dry-run summary. */
  onValidate: (jobId: string) => Promise<ImportValidateSummary>;
  /** Commit valid rows. */
  onCommit: (jobId: string) => Promise<ImportCommitSummary>;
  /** Link to download the per-row error report. */
  errorsCsvHref?: (jobId: string) => string;
  /** Called after a successful commit (e.g. to refresh the list). */
  onDone?: () => void;
}

type Step = "upload" | "map" | "validate" | "review" | "done";
const STEPS: { key: Step; label: string }[] = [
  { key: "upload", label: "Upload" },
  { key: "map", label: "Map" },
  { key: "validate", label: "Validate" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
];

export function ImportWizard({
  fields,
  onStage,
  onMap,
  onValidate,
  onCommit,
  errorsCsvHref,
  onDone,
}: ImportWizardProps) {
  const [step, setStep] = React.useState<Step>("upload");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [stage, setStage] = React.useState<ImportStageResult | null>(null);
  // targetKey -> sourceHeader (the wizard's editing shape; inverted on submit).
  const [fieldToSource, setFieldToSource] = React.useState<Record<string, string>>({});
  const [dedupe, setDedupe] = React.useState<"update" | "skip">("skip");
  const [summary, setSummary] = React.useState<ImportValidateSummary | null>(null);
  const [result, setResult] = React.useState<ImportCommitSummary | null>(null);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onFile = (file: File) =>
    guard(async () => {
      const content = await file.text();
      const staged = await onStage({ filename: file.name, content });
      setStage(staged);
      // Seed the editing map from the detected mapping (source→target inverted).
      const seed: Record<string, string> = {};
      for (const [source, target] of Object.entries(staged.detectedMapping)) seed[target] = source;
      setFieldToSource(seed);
      setStep("map");
    });

  const missingRequired = fields.filter((f) => f.required && !fieldToSource[f.key]);

  const submitMapping = () =>
    guard(async () => {
      if (!stage) return;
      const mapping: Record<string, string> = {};
      for (const [target, source] of Object.entries(fieldToSource)) {
        if (source) mapping[source] = target;
      }
      await onMap(stage.jobId, mapping, dedupe);
      const s = await onValidate(stage.jobId);
      setSummary(s);
      setStep("review");
    });

  const commit = () =>
    guard(async () => {
      if (!stage) return;
      const r = await onCommit(stage.jobId);
      setResult(r);
      setStep("done");
      onDone?.();
    });

  const activeIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="flex flex-col gap-4" data-slot="import-wizard">
      {/* Stepper */}
      <ol className="flex items-center gap-2 text-sm" aria-label="Import steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs",
                i <= activeIndex
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input text-muted-foreground",
              )}
              aria-current={s.key === step ? "step" : undefined}
            >
              {i + 1}
            </span>
            <span className={cn(i === activeIndex ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
            {i < STEPS.length - 1 ? <span className="text-muted-foreground">→</span> : null}
          </li>
        ))}
      </ol>

      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {step === "upload" ? (
        <div className="flex flex-col gap-3">
          <Label htmlFor="import-file">Choose a CSV file</Label>
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
            className="text-sm"
          />
          <p className="text-xs text-muted-foreground">
            The first row must be a header. Up to 10MB. Columns are matched to fields on the next step.
          </p>
        </div>
      ) : null}

      {step === "map" && stage ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Detected {stage.sourceColumns.length} column(s)
            {stage.duplicatesInFile > 0 ? `, ${stage.duplicatesInFile} duplicate row(s) will be skipped` : ""}. Map each
            field to a source column.
          </p>
          <div className="flex flex-col gap-2">
            {fields.map((f) => (
              <div key={f.key} className="flex items-center gap-3">
                <Label className="w-40 shrink-0" htmlFor={`map-${f.key}`}>
                  {f.label}
                  {f.required ? <span className="text-destructive"> *</span> : null}
                </Label>
                <select
                  id={`map-${f.key}`}
                  className="h-9 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                  value={fieldToSource[f.key] ?? ""}
                  onChange={(e) =>
                    setFieldToSource((prev) => ({ ...prev, [f.key]: e.target.value }))
                  }
                >
                  <option value="">— Not mapped —</option>
                  {stage.sourceColumns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Label className="w-40 shrink-0" htmlFor="dedupe">
              On duplicate (by email)
            </Label>
            <select
              id="dedupe"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={dedupe}
              onChange={(e) => setDedupe(e.target.value as "update" | "skip")}
            >
              <option value="skip">Skip the row</option>
              <option value="update">Update the existing record</option>
            </select>
          </div>
          {missingRequired.length > 0 ? (
            <p className="text-xs text-destructive">
              Map required field(s): {missingRequired.map((f) => f.label).join(", ")}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStep("upload")} disabled={busy}>
              Back
            </Button>
            <Button onClick={submitMapping} disabled={busy || missingRequired.length > 0}>
              {busy ? "Validating…" : "Validate"}
            </Button>
          </div>
        </div>
      ) : null}

      {step === "review" && summary && stage ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat label="Rows" value={summary.total} />
            <Stat label="Valid" value={summary.valid} />
            <Stat label="Invalid" value={summary.invalid} tone={summary.invalid > 0 ? "warn" : undefined} />
            <Stat label="Will create" value={summary.dryRun.creates} />
          </div>
          <p className="text-sm text-muted-foreground">
            {summary.dryRun.creates} to create, {summary.dryRun.updates} to update, {summary.dryRun.skips} to skip.
          </p>
          {summary.invalid > 0 && errorsCsvHref ? (
            <a className="text-sm text-primary underline" href={errorsCsvHref(stage.jobId)}>
              Download the {summary.invalid}-row error report
            </a>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStep("map")} disabled={busy}>
              Back
            </Button>
            <Button onClick={commit} disabled={busy || summary.valid === 0}>
              {busy ? "Importing…" : `Import ${summary.valid} row${summary.valid === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      ) : null}

      {step === "done" && result ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Import complete.</p>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat label="Created" value={result.created} />
            <Stat label="Updated" value={result.updated} />
            <Stat label="Skipped" value={result.skipped} />
            <Stat label="Failed" value={result.failed} tone={result.failed > 0 ? "warn" : undefined} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="rounded-md border border-input px-3 py-2">
      <div className={cn("text-lg font-semibold", tone === "warn" ? "text-destructive" : undefined)}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
