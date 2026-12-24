"use client";

import * as React from "react";
import { AlertCircle, UploadCloud } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export interface FileUploadQueueItem {
  id: string;
  file: File;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

export interface FileUploadProps {
  /**
   * Performs the actual upload (transport-agnostic — the caller decides
   * fetch/XHR/SDK). Call `onProgress(pct)` as bytes are sent if the caller's
   * transport supports it (e.g. XHR's `upload.onprogress`); a plain `fetch`
   * caller can skip it and progress stays at 0 until it resolves.
   */
  onUpload: (file: File, onProgress: (pct: number) => void) => Promise<void>;
  /** MIME types accepted, e.g. `["application/pdf", "image/png"]`. Empty/undefined = no client-side restriction (server still enforces its allowlist). */
  accept?: string[];
  /** Max bytes per file, purely a client-side UX check — the server enforces the real limit. */
  maxSizeBytes?: number;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Drag-drop + click-to-browse file upload (doc 19). Multi-file, per-file
 * progress + error state. Never fetches internally — `onUpload` is supplied
 * by the page, which POSTs to its module's `/<entity>/:id/attachments`
 * endpoint (the BFF catch-all proxy relays the multipart body untouched).
 */
export function FileUpload({
  onUpload,
  accept,
  maxSizeBytes,
  multiple = true,
  disabled = false,
  className,
}: FileUploadProps) {
  const [queue, setQueue] = React.useState<FileUploadQueueItem[]>([]);
  const [dragActive, setDragActive] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const acceptAttr = accept && accept.length > 0 ? accept.join(",") : undefined;

  const validate = (file: File): string | undefined => {
    if (maxSizeBytes && file.size > maxSizeBytes) {
      return `${file.name} exceeds the ${(maxSizeBytes / (1024 * 1024)).toFixed(0)}MB limit`;
    }
    if (accept && accept.length > 0 && !accept.includes(file.type)) {
      return `${file.name} is not an allowed file type`;
    }
    return undefined;
  };

  const enqueue = React.useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      for (const file of list) {
        const id = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const invalidReason = validate(file);
        setQueue((prev) => [
          ...prev,
          {
            id,
            file,
            progress: 0,
            status: invalidReason ? "error" : "uploading",
            error: invalidReason,
          },
        ]);
        if (invalidReason) continue;

        void onUpload(file, (pct) => {
          setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, progress: pct } : q)));
        })
          .then(() => {
            setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, progress: 100, status: "done" } : q)));
          })
          .catch((err: unknown) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === id ? { ...q, status: "error", error: err instanceof Error ? err.message : "Upload failed" } : q,
              ),
            );
          });
      }
    },
    [onUpload, accept, maxSizeBytes],
  );

  return (
    <div className={cn("space-y-3", className)} data-slot="file-upload">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (disabled) return;
          if (e.dataTransfer.files.length > 0) enqueue(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors",
          dragActive ? "border-primary bg-primary/5" : "border-border",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-primary/60",
        )}
      >
        <UploadCloud className="size-6 text-muted-foreground" aria-hidden="true" />
        <span>
          <span className="font-medium text-foreground">Click to upload</span>{" "}
          <span className="text-muted-foreground">or drag and drop</span>
        </span>
        {maxSizeBytes ? (
          <span className="text-xs text-muted-foreground">
            Up to {(maxSizeBytes / (1024 * 1024)).toFixed(0)}MB per file
          </span>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          multiple={multiple}
          accept={acceptAttr}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) enqueue(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {queue.length > 0 ? (
        <ul className="space-y-1.5" aria-label="Upload progress">
          {queue.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
              {item.status === "uploading" ? (
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              ) : item.status === "error" ? (
                <span className="flex items-center gap-1 text-xs text-destructive">
                  <AlertCircle className="size-3.5" aria-hidden="true" />
                  {item.error ?? "Upload failed"}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Uploaded</span>
              )}
              {item.status === "error" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                >
                  Dismiss
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
