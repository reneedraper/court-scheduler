"use client";

import { useState } from "react";

import {
  FilterSelect,
  LabelledFilterSelect,
} from "@/components/ui/filter-select.client";
import { LengthPicker } from "@/components/ui/length-picker.client";

/** The time list's time-of-day choices, with counts; 0 is booked up. */
const TIME_OF_DAY = [
  { id: "any", label: "Any time" },
  { id: "morning", label: "Morning", count: 8 },
  { id: "afternoon", label: "Afternoon", count: 12 },
  { id: "evening", label: "Evening", count: 0 },
];

const SPORTS = [
  { id: "tennis", label: "Tennis" },
  { id: "pickleball", label: "Pickleball" },
];

const LENGTHS = [45, 90];

/**
 * The time list's filters, working: the design page is a server
 * component, and these only show a choice when something holds it.
 */
export function FilterDemos() {
  const [length, setLength] = useState(45);
  const [part, setPart] = useState("any");
  const [sport, setSport] = useState("pickleball");

  return (
    <>
      <LengthPicker
        lengths={LENGTHS}
        value={length}
        onLengthChange={setLength}
      />
      <LabelledFilterSelect
        label="Time of day"
        value={part}
        onChange={setPart}
        options={TIME_OF_DAY}
      />
      <div className="flex flex-col gap-2">
        <p className="text-sm text-pretty text-line/80">
          Phones: sport, length and time of day as one row of dropdowns.
          Dropdowns use the court radius and an arrow; choices stay round pills.
        </p>
        <div className="flex flex-wrap gap-2">
          <FilterSelect
            label="Sport"
            value={sport}
            onChange={setSport}
            options={SPORTS}
          />
          <FilterSelect
            label="Length"
            value={String(length)}
            onChange={(next) => setLength(Number(next))}
            options={LENGTHS.map((minutes) => ({
              id: String(minutes),
              label: `${minutes} min`,
            }))}
          />
          <FilterSelect
            label="Time of day"
            value={part}
            onChange={setPart}
            options={TIME_OF_DAY}
          />
        </div>
      </div>
    </>
  );
}
