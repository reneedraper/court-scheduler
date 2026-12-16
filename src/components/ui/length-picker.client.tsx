"use client";

import { useId } from "react";
import { Radio, RadioGroup } from "react-aria-components";

type LengthPickerProps = {
  /** Minutes, shortest first: [45, 90] */
  lengths: number[];
  value: number;
  onLengthChange?: (minutes: number) => void;
  /** One length (tennis): shown so people see it, but can't be changed. */
  isDisabled?: boolean;
};

/**
 * Pickleball has two lengths, so the time list holds one at a time instead
 * of ~110 pills. Tennis has one: shown disabled, so people see how long a
 * booking is and the filters don't jump between sports.
 */
export function LengthPicker({
  lengths,
  value,
  onLengthChange,
  isDisabled = false,
}: LengthPickerProps) {
  const labelId = useId();
  return (
    <RadioGroup
      aria-labelledby={labelId}
      orientation="horizontal"
      value={String(value)}
      isDisabled={isDisabled}
      onChange={(next) => onLengthChange?.(Number(next))}
      className="flex flex-col gap-2"
    >
      {/* A plain span, not React Aria's Label component: when Next hides
          this page (Back keeps it alive in <Activity>), the Label's ref
          detaches and React Aria warns that the group has no label. */}
      <span
        id={labelId}
        className="font-display text-sm font-bold tracking-widest text-line/80 uppercase max-md:sr-only"
      >
        Length
      </span>
      <div className="flex flex-wrap gap-2">
        {lengths.map((minutes) => (
          <Radio
            key={minutes}
            value={String(minutes)}
            aria-label={`${minutes} minutes`}
            className="relative flex min-h-11 cursor-default items-center rounded-full border-2 border-line/60 px-4 font-semibold text-line tabular-nums transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball disabled:cursor-default disabled:border-line/30 disabled:text-line/70 selected:border-line selected:bg-line selected:text-ink selected:disabled:border-line/30 selected:disabled:bg-transparent selected:disabled:text-line/70 forced-colors:selected:outline-2"
          >
            {minutes} min
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}
