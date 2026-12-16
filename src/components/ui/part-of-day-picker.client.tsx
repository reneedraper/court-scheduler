"use client";

import { useId } from "react";
import { Radio, RadioGroup } from "react-aria-components";

/** The choice that shows every time. */
export const ANY_TIME = "any";

export type PartOfDayOption = {
  /** morning, afternoon or evening */
  value: string;
  /** Morning */
  label: string;
  /** How many times start in it; 0 shows it as booked up. */
  count: number;
};

type PartOfDayPickerProps = {
  options: PartOfDayOption[];
  /** The chosen part's value, or ANY_TIME. */
  value: string;
  onPartChange?: (value: string) => void;
};

const pill =
  "relative flex min-h-11 min-w-0 cursor-default flex-col items-center justify-center rounded-full border-2 border-line/60 px-1 text-sm leading-tight font-semibold md:flex-row md:gap-2 md:px-4 md:text-base text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-line selected:bg-line selected:text-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line/60 forced-colors:selected:outline-2 forced-colors:disabled:text-[GrayText]";

/**
 * Narrows a long time list to morning, afternoon or evening. Optional:
 * "Any time" is the default, so nothing is hidden until someone asks. A
 * part with no open times stays visible, disabled, so "booked up" reads
 * differently from "already over" (those parts aren't offered at all).
 */
export function PartOfDayPicker({
  options,
  value,
  onPartChange,
}: PartOfDayPickerProps) {
  const labelId = useId();
  return (
    <RadioGroup
      aria-labelledby={labelId}
      orientation="horizontal"
      value={value}
      onChange={onPartChange}
      className="flex flex-col gap-2"
    >
      {/* A plain span, not React Aria's Label component: see DayPicker. */}
      <span
        id={labelId}
        className="font-display text-sm font-bold tracking-widest text-line/80 uppercase max-md:sr-only"
      >
        Time of day
      </span>
      {/* Phones: one row of four; two rows below 360px, where "Afternoon"
          doesn't fit a quarter of the row. */}
      <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4 md:flex md:flex-wrap">
        <Radio value={ANY_TIME} className={pill}>
          Any time
        </Radio>
        {options.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            isDisabled={option.count === 0}
            aria-label={
              option.count === 0
                ? `${option.label}, booked up`
                : `${option.label}, ${option.count} ${option.count === 1 ? "time" : "times"}`
            }
            className={pill}
          >
            {option.label}
            <span className="text-xs font-medium tabular-nums opacity-80">
              {option.count}
            </span>
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}
