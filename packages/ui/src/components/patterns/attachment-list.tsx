"use client";

import * as React from "react";
import { Download, FileText, Loader2, ShieldAlert, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export interface AttachmentListItem {
  id: string;
  displayName: string;
  sizeBytes: number;
  contentType?: string | null;
  scanStatus: "PENDING" | "CLEAN" | "INFECTED";
  uploadedBy?: string | null;
  createdAt: string;
}

export interface AttachmentListProps {
  attachments: AttachmentListItem[];
  /** Resolves a short-lived signed download URL; the caller opens it (e.g. `window.open`). */
  onDownload: (id: string) => Promise<string>;
  /** Omit to make the list read-only (no delete affordance rendered at all). */
  onDelete?: (id: string) => Promise<void>;
  /** Per-row delete gate (e.g. "own upload or module manage permission"). Defaults to always-allowed when `onDelete` is provided. */
  canDelete?: (item: AttachmentListItem) => boolean;
  emptyLabel?: string;
  className?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Scan-status chip — honest states, never a fabricated "clean" while pending/infected. */
function ScanStatusChip({ status }: { status: AttachmentListItem["scanStatus"] }) {
  if (status === "CLEAN") {
    return <span className="text-xs text-muted-foreground">Ready</span>;
  }
  if (status === "INFECTED") {
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-destructive">
        <ShieldAlert className="size-3.5" aria-hidden="true" />
        Infected — quarantined
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      Scanning…
    </span>
  );
}

/**
 * Attachment list (doc 19): download via a short-lived signed URL, delete for
 * an uploader's own file or with module `manage`. Never renders a download
 * link for a PENDING or INFECTED file — those states are honestly
 * undownloadable (mirrors the server's own `getDownloadUrl` guard).
 */
export function AttachmentList({
  attachments,
  onDownload,
  onDelete,
  canDelete,
  emptyLabel = "No files attached yet.",
  className,
}: AttachmentListProps) {
  const [busyId, setBusyId] = React.useState<string | null>(null);

  if (attachments.length === 0) {
    return <p className={cn("text-sm text-muted-foreground", className)}>{emptyLabel}</p>;
  }

  return (
    <ul className={cn("space-y-1.5", className)} data-slot="attachment-list">
      {attachments.map((item) => {
        const downloadable = item.scanStatus === "CLEAN";
        const deletable = Boolean(onDelete) && (canDelete ? canDelete(item) : true);
        return (
          <li
            key={item.id}
            className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm"
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{item.displayName}</div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{formatBytes(item.sizeBytes)}</span>
                <ScanStatusChip status={item.scanStatus} />
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              disabled={!downloadable || busyId === item.id}
              aria-label={`Download ${item.displayName}`}
              title={downloadable ? "Download" : "Not downloadable yet"}
              onClick={async () => {
                setBusyId(item.id);
                try {
                  const url = await onDownload(item.id);
                  window.open(url, "_blank", "noopener,noreferrer");
                } finally {
                  setBusyId(null);
                }
              }}
            >
              <Download className="size-4" aria-hidden="true" />
            </Button>
            {deletable ? (
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-destructive hover:text-destructive"
                disabled={busyId === item.id}
                aria-label={`Delete ${item.displayName}`}
                onClick={async () => {
                  setBusyId(item.id);
                  try {
                    await onDelete?.(item.id);
                  } finally {
                    setBusyId(null);
                  }
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
