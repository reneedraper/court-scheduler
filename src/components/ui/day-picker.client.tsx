"use client";

import { Label, Radio, RadioGroup } from "react-aria-components";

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
  defaultValue?: string;
  onDayChange?: (value: string) => void;
};

export function DayPicker({ days, defaultValue, onDayChange }: DayPickerProps) {
  return (
    <RadioGroup
      orientation="horizontal"
      defaultValue={defaultValue ?? days[0]?.value}
      onChange={onDayChange}
      className="flex flex-col gap-2"
    >
      <Label className="font-display text-sm font-bold tracking-widest text-line/80 uppercase">
        Day
      </Label>
      <div className="-mx-1 flex snap-x scrollbar-thin scrollbar-thumb-line/40 scrollbar-track-transparent gap-2 overflow-x-auto px-1 pb-2">
        {days.map((day) => (
          <Radio
            key={day.value}
            value={day.value}
            aria-label={day.fullLabel}
            className="flex min-w-14 shrink-0 cursor-default snap-start flex-col items-center rounded-court border-2 border-line/60 px-2 py-2 text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-line selected:bg-line selected:text-ink forced-colors:selected:outline-2"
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
