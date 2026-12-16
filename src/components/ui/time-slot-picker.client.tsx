"use client";

import { Label, Radio, RadioGroup } from "react-aria-components";

export type TimeSlotOption = {
  id: string;
  /** Club-local display: 9:00–10:00 AM */
  label: string;
  durationMinutes: number;
};

export type TimeSlotGroup = {
  /** Morning, Afternoon or Evening */
  label: string;
  slots: TimeSlotOption[];
};

type TimeSlotPickerProps = {
  groups: TimeSlotGroup[];
  defaultValue?: string;
  onSlotChange?: (id: string) => void;
};

export function TimeSlotPicker({
  groups,
  defaultValue,
  onSlotChange,
}: TimeSlotPickerProps) {
  return (
    <RadioGroup
      defaultValue={defaultValue}
      onChange={onSlotChange}
      className="flex flex-col gap-5"
    >
      <Label className="sr-only">Time</Label>
      {groups.map((group) => (
        <div
          key={group.label}
          role="presentation"
          className="@container flex flex-col gap-2"
        >
          <p
            aria-hidden="true"
            className="font-display text-sm font-bold tracking-widest text-line/80 uppercase"
          >
            {group.label}
          </p>
          <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
            {group.slots.map((slot) => (
              <Radio
                key={slot.id}
                value={slot.id}
                aria-label={`${group.label}, ${slot.label}, ${slot.durationMinutes} minutes`}
                className="flex min-h-11 cursor-default items-center justify-between gap-2 rounded-full border-2 border-line/60 px-4 py-2 text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-ball selected:bg-ball selected:text-ink forced-colors:selected:outline-2"
              >
                <span className="font-semibold whitespace-nowrap tabular-nums">
                  {slot.label}
                </span>
                <span className="text-xs font-medium whitespace-nowrap tabular-nums opacity-80">
                  {slot.durationMinutes} min
                </span>
              </Radio>
            ))}
          </div>
        </div>
      ))}
    </RadioGroup>
  );
}
