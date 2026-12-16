"use client";

import { Radio, RadioGroup } from "react-aria-components";

export type TimeSlotOption = {
  id: string;
  /** Club-local range, for screen readers and the Book button: 9:00–10:00 AM */
  label: string;
  /** What the pill shows: 9:00 AM */
  startLabel: string;
  durationMinutes: number;
};

export type TimeSlotGroup = {
  /** Morning, Afternoon or Evening */
  label: string;
  slots: TimeSlotOption[];
};

type TimeSlotPickerProps = {
  groups: TimeSlotGroup[];
  /** Controlled: the selected slot id, or null for none. */
  value?: string | null;
  defaultValue?: string;
  onSlotChange?: (id: string) => void;
};

/**
 * Adapts to its own width, not the screen's (container queries): narrow,
 * groups stack and pills go 1 or 2 across; wide, Morning, Afternoon and
 * Evening sit side by side as columns.
 */
export function TimeSlotPicker({
  groups,
  value,
  defaultValue,
  onSlotChange,
}: TimeSlotPickerProps) {
  return (
    <div className="@container/times">
      {/* aria-label, not a visually hidden Label: see DayPicker. */}
      <RadioGroup
        aria-label="Time"
        value={value}
        defaultValue={defaultValue}
        onChange={onSlotChange}
        className="grid gap-5 @xl/times:auto-cols-fr @xl/times:grid-flow-col"
      >
        {groups.map((group) => (
          <div
            key={group.label}
            role="presentation"
            className="@container flex min-w-0 flex-col gap-2"
          >
            <p
              aria-hidden="true"
              className="font-display text-sm font-bold tracking-widest text-line/80 uppercase"
            >
              {group.label}
              <span className="ml-2 font-sans font-medium tracking-normal tabular-nums opacity-80">
                {group.slots.length}
              </span>
            </p>
            {/* Start times only, as many 5.25rem columns as fit: three on a
                phone, two per group when the groups sit side by side. */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2">
              {group.slots.map((slot) => (
                <Radio
                  key={slot.id}
                  value={slot.id}
                  aria-label={`${group.label}, ${slot.label}, ${slot.durationMinutes} minutes`}
                  className="relative flex min-h-11 cursor-default items-center justify-center rounded-full border-2 border-line/60 px-1 py-2 text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-ball selected:bg-ball selected:text-ink forced-colors:selected:outline-2"
                >
                  {/* The start only: the length picker shows the length and
                      the Book button the range. Screen readers hear both. */}
                  <span className="text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums md:text-base">
                    {slot.startLabel}
                  </span>
                </Radio>
              ))}
            </div>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}
