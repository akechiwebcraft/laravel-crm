"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

export interface MentionCandidate {
  id: string;
  label: string;
}

export interface MentionInputProps
  extends Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "onSelect"> {
  value: string;
  onValueChange: (value: string) => void;
  /** Called when the caller picks a candidate from the popover — the id/label to notify/mention. */
  onMention: (candidate: MentionCandidate) => void;
  /** Look up candidates for the text typed after the most recent unresolved "@". */
  searchUsers: (query: string) => Promise<MentionCandidate[]>;
}

/**
 * A simple single-line "@name" typeahead for surfaces that don't need full
 * rich text (e.g. a plain assignee/recipient context). Debounces lookups,
 * keyboard-navigable (arrow up/down + enter + escape), same `searchUsers`
 * data-source contract `RichTextEditor`'s mention extension uses, so callers
 * can share one lookup function across both (doc 20 §8-10).
 */
function MentionInput({ value, onValueChange, onMention, searchUsers, className, ...props }: MentionInputProps) {
  const [candidates, setCandidates] = React.useState<MentionCandidate[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const requestId = React.useRef(0);

  const activeQuery = React.useMemo(() => {
    const match = /@([^\s@]*)$/.exec(value);
    return match ? match[1] : null;
  }, [value]);

  React.useEffect(() => {
    if (activeQuery === null) {
      setOpen(false);
      setCandidates([]);
      return;
    }
    const id = ++requestId.current;
    searchUsers(activeQuery).then((results) => {
      if (requestId.current !== id) return; // stale response
      setCandidates(results);
      setActiveIndex(0);
      setOpen(results.length > 0);
    });
  }, [activeQuery, searchUsers]);

  function selectCandidate(candidate: MentionCandidate) {
    const nextValue = value.replace(/@([^\s@]*)$/, `@${candidate.label} `);
    onValueChange(nextValue);
    onMention(candidate);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || candidates.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % candidates.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + candidates.length) % candidates.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectCandidate(candidates[activeIndex]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <Input
        {...props}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open ? "mention-input-listbox" : undefined}
        className={cn(className)}
      />
      {open && (
        <ul
          id="mention-input-listbox"
          role="listbox"
          aria-label="Mention suggestions"
          className="absolute z-50 mt-1 max-h-48 w-full min-w-[180px] overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md"
        >
          {candidates.map((candidate, index) => (
            <li
              key={candidate.id}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault(); // keep input focus
                selectCandidate(candidate);
              }}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-1.5",
                index === activeIndex && "bg-accent text-accent-foreground",
              )}
            >
              {candidate.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { MentionInput };
