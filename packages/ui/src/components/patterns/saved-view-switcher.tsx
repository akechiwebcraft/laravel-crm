"use client";

/**
 * SavedViewSwitcher (doc 18) — a dropdown of saved list views (personal +
 * shared) with a "Save current view" affordance. Applying a view is delegated
 * to the host (which navigates to the view's serialized URL, per doc 12), so
 * this component stays router-agnostic.
 */
import * as React from "react";
import { Check, ChevronDown, Star, Trash2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Checkbox } from "../ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";

export interface SavedViewSummary {
  id: string;
  name: string;
  shared: boolean;
  isDefault: boolean;
  personal: boolean;
}

export interface SavedViewSwitcherProps {
  views: SavedViewSummary[];
  /** Id of the currently-applied view, if any. */
  activeId?: string;
  onApply: (view: SavedViewSummary) => void;
  /** Save the list's current state as a new view. */
  onSaveCurrent: (input: { name: string; shared: boolean }) => Promise<void> | void;
  onDelete?: (view: SavedViewSummary) => Promise<void> | void;
  /** Whether the caller may create/edit tenant-wide shared views. */
  canShare?: boolean;
}

export function SavedViewSwitcher({
  views,
  activeId,
  onApply,
  onSaveCurrent,
  onDelete,
  canShare = false,
}: SavedViewSwitcherProps) {
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [shared, setShared] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const active = views.find((v) => v.id === activeId);
  const sharedViews = views.filter((v) => v.shared);
  const personal = views.filter((v) => !v.shared);

  const save = async () => {
    if (name.trim() === "") return;
    setBusy(true);
    try {
      await onSaveCurrent({ name: name.trim(), shared });
      setSaveOpen(false);
      setName("");
      setShared(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            {active ? active.name : "Views"}
            <ChevronDown className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {views.length === 0 ? (
            <DropdownMenuLabel className="text-muted-foreground">No saved views yet</DropdownMenuLabel>
          ) : null}
          {personal.length > 0 ? <DropdownMenuLabel>Personal</DropdownMenuLabel> : null}
          {personal.map((v) => (
            <ViewRow key={v.id} view={v} active={v.id === activeId} onApply={onApply} onDelete={onDelete} />
          ))}
          {sharedViews.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Shared</DropdownMenuLabel>
              {sharedViews.map((v) => (
                <ViewRow
                  key={v.id}
                  view={v}
                  active={v.id === activeId}
                  onApply={onApply}
                  onDelete={canShare ? onDelete : undefined}
                />
              ))}
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSaveOpen(true)}>Save current view…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save current view</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="view-name">Name</Label>
              <Input
                id="view-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Hot leads this quarter"
              />
            </div>
            {canShare ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={shared} onCheckedChange={(v) => setShared(v === true)} />
                <Users className="size-4 text-muted-foreground" aria-hidden="true" />
                Share with the whole team
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || name.trim() === ""}>
              {busy ? "Saving…" : "Save view"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ViewRow({
  view,
  active,
  onApply,
  onDelete,
}: {
  view: SavedViewSummary;
  active: boolean;
  onApply: (v: SavedViewSummary) => void;
  onDelete?: (v: SavedViewSummary) => Promise<void> | void;
}) {
  return (
    <DropdownMenuItem
      className={cn("flex items-center justify-between gap-2", active && "font-medium")}
      onSelect={() => onApply(view)}
    >
      <span className="flex items-center gap-2 truncate">
        {active ? <Check className="size-4" aria-hidden="true" /> : <span className="size-4" />}
        {view.isDefault ? <Star className="size-3.5 text-amber-500" aria-hidden="true" /> : null}
        <span className="truncate">{view.name}</span>
      </span>
      {onDelete ? (
        <button
          type="button"
          aria-label={`Delete ${view.name}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void onDelete(view);
          }}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </DropdownMenuItem>
  );
}
