"use client";

import * as React from "react";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../ui/command";

export interface UserAvatarPickerOption {
  id: string;
  name: string;
  avatarUrl?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

function UserOptionRow({ option, size = "size-6" }: { option: UserAvatarPickerOption; size?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className={size}>
        {option.avatarUrl && <AvatarImage src={option.avatarUrl} alt="" />}
        <AvatarFallback className="text-[10px]">{initials(option.name)}</AvatarFallback>
      </Avatar>
      <span className="truncate">{option.name}</span>
    </span>
  );
}

interface BaseProps {
  options: UserAvatarPickerOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

export type UserAvatarPickerProps = BaseProps &
  (
    | { mode?: "single"; value?: string | null; onChange?: (value: string | null) => void }
    | { mode: "multi"; value?: string[]; onChange?: (value: string[]) => void }
  );

/**
 * Combobox for selecting one (assignee) or many (recipients) users, each
 * rendered with an avatar (initials fallback) + name. Caller supplies
 * `options` — this component makes no network calls (doc 20 §8-10).
 */
function UserAvatarPicker(props: UserAvatarPickerProps) {
  const {
    options,
    placeholder = "Select a person…",
    searchPlaceholder = "Search people…",
    emptyText = "No matches.",
    disabled = false,
    className,
  } = props;
  const [open, setOpen] = React.useState(false);
  const isMulti = props.mode === "multi";

  const selectedIds = React.useMemo<string[]>(() => {
    if (isMulti) return (props as { value?: string[] }).value ?? [];
    const v = (props as { value?: string | null }).value;
    return v ? [v] : [];
  }, [isMulti, props]);

  const selectedOptions = options.filter((o) => selectedIds.includes(o.id));

  function toggle(id: string) {
    if (isMulti) {
      const current = (props as { value?: string[] }).value ?? [];
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      (props as { onChange?: (v: string[]) => void }).onChange?.(next);
    } else {
      const current = (props as { value?: string | null }).value;
      (props as { onChange?: (v: string | null) => void }).onChange?.(current === id ? null : id);
      setOpen(false);
    }
  }

  function remove(id: string) {
    if (isMulti) {
      const current = (props as { value?: string[] }).value ?? [];
      (props as { onChange?: (v: string[]) => void }).onChange?.(current.filter((x) => x !== id));
    } else {
      (props as { onChange?: (v: string | null) => void }).onChange?.(null);
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn("w-[240px] justify-between font-normal", selectedOptions.length === 0 && "text-muted-foreground")}
          >
            {selectedOptions.length === 0 ? (
              <span className="truncate">{placeholder}</span>
            ) : isMulti ? (
              <span className="truncate">{selectedOptions.length} selected</span>
            ) : (
              <UserOptionRow option={selectedOptions[0]} />
            )}
            <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[240px] p-0" align="start">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => {
                  const isSelected = selectedIds.includes(option.id);
                  return (
                    <CommandItem key={option.id} value={option.name} onSelect={() => toggle(option.id)}>
                      <UserOptionRow option={option} />
                      <CheckIcon
                        className={cn("ms-auto size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                        aria-hidden="true"
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {isMulti && selectedOptions.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected people">
          {selectedOptions.map((option) => (
            <li
              key={option.id}
              className="flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 ps-1 pe-1.5 text-xs"
            >
              <UserOptionRow option={option} size="size-4" />
              <button
                type="button"
                onClick={() => remove(option.id)}
                aria-label={`Remove ${option.name}`}
                className="rounded-full p-0.5 hover:bg-muted"
              >
                <XIcon className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { UserAvatarPicker };
