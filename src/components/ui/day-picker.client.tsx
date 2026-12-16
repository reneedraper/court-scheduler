"use client";

import { useId } from "react";
import { Radio, RadioGroup } from "react-aria-components";

export type DayOption = {
  /** ISO date, club-local: 2026-12-16 */
  value: string;
  /** Short weekday: Wed */
  weekday: string;
  /** Day of month: 16 */
  day: string;
  /** Full label for screen readers: Wednesday, December 16 */
  fullLabel: string;
};

type DayPickerProps = {
  days: DayOption[];
  /** Controlled: the selected ISO date. */
  value?: string;
  defaultValue?: string;
  onDayChange?: (value: string) => void;
};

export function DayPicker({
  days,
  value,
  defaultValue,
  onDayChange,
}: DayPickerProps) {
  const labelId = useId();
  return (
    <RadioGroup
      aria-labelledby={labelId}
      orientation="horizontal"
      value={value}
      defaultValue={defaultValue ?? days[0]?.value}
      onChange={onDayChange}
      className="flex flex-col gap-2"
    >
      {/* A plain span, not React Aria's Label component: when Next hides
          this page (Back keeps it alive in <Activity>), the Label's ref
          detaches and React Aria warns that the group has no label. */}
      <span
        id={labelId}
        className="font-display text-sm font-bold tracking-widest text-line/80 uppercase max-md:sr-only"
      >
        Day
      </span>
      <div className="-mx-1 flex snap-x scrollbar-thin scrollbar-thumb-line/40 scrollbar-track-transparent gap-2 overflow-x-auto px-1 pb-2">
        {days.map((day) => (
          // relative: React Aria's hidden input is absolutely positioned;
          // without this, off-screen days' inputs escape the scroller and
          // widen the page, so phones zoom out.
          <Radio
            key={day.value}
            value={day.value}
            aria-label={day.fullLabel}
            className="relative flex min-w-14 shrink-0 cursor-default snap-start flex-col items-center rounded-court border-2 border-line/60 px-2 py-2 text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-line selected:bg-line selected:text-ink forced-colors:selected:outline-2"
          >
            <span className="text-xs font-semibold uppercase">
              {day.weekday}
            </span>
            <span className="font-display text-2xl leading-none font-extrabold tabular-nums">
              {day.day}
            </span>
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}
