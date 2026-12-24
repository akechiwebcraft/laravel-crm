"use client";

/**
 * Doc 21 — locale switcher for a user menu. Deliberately dumb/controlled: no
 * next-intl or fetch dependency inside @rocketcrm/ui (same "framework stays
 * out of the package" rule as the rest of doc 21's UI work) — the consuming
 * app passes the supported locales, the current one, and an onChange handler
 * that does the actual cookie/profile update + router.refresh().
 */
import * as React from "react";
import { Check, Globe } from "lucide-react";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "../ui/dropdown-menu";

export interface LocaleOption {
  code: string;
  label: string;
}

export interface LocaleSwitcherProps {
  locales: LocaleOption[];
  value: string;
  onChange: (locale: string) => void;
  label?: string;
  disabled?: boolean;
}

/** Radio-style locale list meant to sit inside an existing DropdownMenuContent. */
export function LocaleSwitcherMenu({ locales, value, onChange, label = "Language", disabled }: LocaleSwitcherProps) {
  return (
    <>
      <DropdownMenuLabel className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
        <Globe className="size-3.5" aria-hidden="true" />
        {label}
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
        {locales.map((locale) => (
          <DropdownMenuRadioItem key={locale.code} value={locale.code} disabled={disabled}>
            {locale.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

/** Fallback simple item-list form for menus that don't use a radio group elsewhere. */
export function LocaleSwitcherItems({ locales, value, onChange, disabled }: LocaleSwitcherProps) {
  return (
    <>
      {locales.map((locale) => (
        <DropdownMenuItem key={locale.code} onSelect={() => onChange(locale.code)} disabled={disabled}>
          <Check className={locale.code === value ? "size-4 opacity-100" : "size-4 opacity-0"} aria-hidden="true" />
          {locale.label}
        </DropdownMenuItem>
      ))}
    </>
  );
}
