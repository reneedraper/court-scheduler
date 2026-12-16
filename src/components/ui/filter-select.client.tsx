"use client";

import { useId } from "react";
import {
  Button,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from "react-aria-components";

export type FilterOption = {
  id: string;
  label: string;
  /** Shown in the menu; 0 lists the option as booked up and disabled. */
  count?: number;
};

type FilterSelectProps = {
  /** Read by screen readers: "Sport", "Length", "Time of day". */
  label: string;
  value: string;
  onChange?: (value: string) => void;
  options: FilterOption[];
  /** Shows the value as a pill that can't be changed, without the arrow. */
  isDisabled?: boolean;
};

/**
 * A button that opens a short list, so a phone's filters fit in one row
 * (rec.us's "Today ▾ Activities ▾ Time of day ▾"). Square-ish corners
 * (the court radius, like its menu) and the arrow set it apart from the
 * round choice pills. Every row in the list is a full 44px target.
 */
export function FilterSelect({ label, ...props }: FilterSelectProps) {
  return <FilterSelectControl aria-label={label} {...props} />;
}

/** FilterSelect with `label` shown as a heading above the pill. */
export function LabelledFilterSelect({ label, ...props }: FilterSelectProps) {
  const labelId = useId();
  return (
    <div className="flex flex-col items-start gap-2">
      {/* A plain span, not React Aria's Label component: see DayPicker. */}
      <span
        id={labelId}
        className="font-display text-sm font-bold tracking-widest text-line/80 uppercase"
      >
        {label}
      </span>
      <FilterSelectControl aria-labelledby={labelId} {...props} />
    </div>
  );
}

type FilterSelectControlProps = Omit<FilterSelectProps, "label"> &
  ({ "aria-label": string } | { "aria-labelledby": string });

function FilterSelectControl({
  value,
  onChange,
  options,
  isDisabled = false,
  ...labelling
}: FilterSelectControlProps) {
  return (
    <Select
      {...labelling}
      value={value}
      onChange={(next) => {
        if (next !== null) onChange?.(String(next));
      }}
      disabledKeys={options
        .filter((option) => option.count === 0)
        .map((option) => option.id)}
      isDisabled={isDisabled}
    >
      <Button className="flex min-h-11 cursor-default items-center gap-1 rounded-court border-2 border-line/60 px-3 text-sm font-semibold text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball disabled:border-line/30 disabled:text-line/70 disabled:hover:border-line/30 md:text-base pressed:bg-line/10">
        {/* Just the name: the count is in the menu and in the group
            heading right below, and leaving it off keeps one row at 360px. */}
        <SelectValue>{({ selectedText }) => selectedText}</SelectValue>
        {isDisabled ? null : (
          <svg
            aria-hidden="true"
            viewBox="0 0 12 12"
            className="size-3 fill-none stroke-current"
            strokeWidth="2"
          >
            <path d="M2.5 4.5 6 8l3.5-3.5" />
          </svg>
        )}
      </Button>
      <Popover
        placement="bottom start"
        offset={6}
        className="min-w-(--trigger-width) rounded-court border-2 border-line bg-court p-1 shadow-xl"
      >
        <ListBox className="flex flex-col outline-none">
          {options.map((option) => (
            <ListBoxItem
              key={option.id}
              id={option.id}
              textValue={option.label}
              className="flex min-h-11 cursor-default items-center justify-between gap-6 rounded-[2px] px-3 font-semibold text-line outline-none focus:bg-line/15 disabled:opacity-50 selected:bg-line selected:text-ink"
            >
              <span>{option.label}</span>
              {option.count !== undefined ? (
                <span className="text-xs font-medium tabular-nums opacity-80">
                  {option.count === 0 ? "Booked up" : option.count}
                </span>
              ) : null}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
