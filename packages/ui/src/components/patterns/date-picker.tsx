"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";

import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

function useControllableState<T>(
  controlled: T | undefined,
  defaultValue: T,
): [T, (next: T) => void, boolean] {
  const isControlled = controlled !== undefined;
  const [internal, setInternal] = React.useState<T>(defaultValue);
  const value = isControlled ? (controlled as T) : internal;
  const setValue = React.useCallback(
    (next: T) => {
      if (!isControlled) setInternal(next);
    },
    [isControlled],
  );
  return [value, setValue, isControlled];
}

export interface DatePickerProps {
  value?: Date;
  defaultValue?: Date;
  onValueChange?: (date: Date | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Date format string for the trigger label. */
  dateFormat?: string;
  className?: string;
  /** Accessible label for the trigger. */
  "aria-label"?: string;
}

function DatePicker({
  value,
  defaultValue,
  onValueChange,
  placeholder = "Pick a date",
  disabled,
  dateFormat = "PPP",
  className,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = useControllableState<Date | undefined>(
    value,
    defaultValue,
  );

  const handleSelect = React.useCallback(
    (date: Date | undefined) => {
      setSelected(date);
      onValueChange?.(date);
      if (date) setOpen(false);
    },
    [onValueChange, setSelected],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder}
          data-slot="date-picker-trigger"
          className={cn(
            "w-[240px] justify-start text-left font-normal",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon className="size-4" aria-hidden="true" />
          {selected ? format(selected, dateFormat) : <span>{placeholder}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={handleSelect}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}

export interface DateRangePickerProps {
  value?: DateRange;
  defaultValue?: DateRange;
  onValueChange?: (range: DateRange | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  dateFormat?: string;
  /** Number of months shown in the calendar. */
  numberOfMonths?: number;
  className?: string;
  "aria-label"?: string;
}

function DateRangePicker({
  value,
  defaultValue,
  onValueChange,
  placeholder = "Pick a date range",
  disabled,
  dateFormat = "LLL dd, y",
  numberOfMonths = 2,
  className,
  "aria-label": ariaLabel,
}: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = useControllableState<DateRange | undefined>(
    value,
    defaultValue,
  );

  const handleSelect = React.useCallback(
    (range: DateRange | undefined) => {
      setSelected(range);
      onValueChange?.(range);
    },
    [onValueChange, setSelected],
  );

  const label = React.useMemo(() => {
    if (!selected?.from) return <span>{placeholder}</span>;
    if (!selected.to) return format(selected.from, dateFormat);
    return `${format(selected.from, dateFormat)} – ${format(
      selected.to,
      dateFormat,
    )}`;
  }, [selected, placeholder, dateFormat]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder}
          data-slot="date-range-picker-trigger"
          className={cn(
            "w-[300px] justify-start text-left font-normal",
            !selected?.from && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon className="size-4" aria-hidden="true" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          selected={selected}
          onSelect={handleSelect}
          numberOfMonths={numberOfMonths}
          defaultMonth={selected?.from}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker, DateRangePicker };
