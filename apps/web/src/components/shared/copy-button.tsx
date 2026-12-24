'use client';

/**
 * Copy-to-clipboard icon button (the design's copy glyph beside Opportunity
 * IDs). Shows a brief check state after copying. Ported verbatim from
 * apps/portal/src/components/shared/copy-button.tsx.
 */
import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@rocketcrm/ui';

export function CopyButton({ text, label, className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (permissions/insecure context) — nothing to do.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label ?? `Copy ${text}`}
      className={cn(
        'rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        className,
      )}
    >
      {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
    </button>
  );
}
