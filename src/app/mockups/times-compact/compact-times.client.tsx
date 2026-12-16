"use client";

import Link from "next/link";
import { useState } from "react";
import { Radio, RadioGroup } from "react-aria-components";

import { buttonStyles } from "@/components/ui/button-styles";
import { CourtPanel } from "@/components/ui/app-shell";
import { DayPicker } from "@/components/ui/day-picker.client";
import { FilterSelect } from "@/components/ui/filter-select.client";

import { DAYS } from "../_data";
import {
  clock,
  fakeSlots,
  LENGTHS,
  PARTS,
  range,
  type MockPart,
  type MockSport,
} from "../_fake-times";

// Mockup only: the compact time list from the 2026-12-16 research (rec.us,
// Playtomic, Cal.com). Sport, length and time of day share one row of
// dropdowns, and each time shows only its start, so three fit across a
// phone. Fake data; nothing here talks to a club.

type Sport = MockSport;
type Part = MockPart;

export function CompactTimes() {
  const [sport, setSport] = useState<Sport>("pickleball");
  const [length, setLength] = useState(45);
  const [part, setPart] = useState<Part | "any">("any");
  const [day, setDay] = useState(DAYS[1]!.value);
  const [picked, setPicked] = useState<string | null>(null);

  const slots = fakeSlots(sport, length);
  const counts = new Map(
    PARTS.map((p) => [p.id, slots.filter((s) => s.part === p.id).length]),
  );
  const groups = PARTS.filter((p) => part === "any" || p.id === part)
    .map((p) => ({ ...p, slots: slots.filter((s) => s.part === p.id) }))
    .filter((g) => g.slots.length > 0);
  const selected = groups
    .flatMap((g) => g.slots)
    .find((s) => String(s.start) === picked);

  return (
    <>
      <div className="flex flex-col gap-3">
        {/* One row: the three filters people set once, as dropdowns. */}
        <div className="flex flex-wrap gap-2">
          <FilterSelect
            label="Sport"
            value={sport}
            onChange={(next) => {
              const s = next as Sport;
              setSport(s);
              setLength(LENGTHS[s][0]!);
              setPicked(null);
            }}
            options={[
              { id: "tennis", label: "Tennis" },
              { id: "pickleball", label: "Pickleball" },
            ]}
          />
          {/* Always shown, so people see how long a booking is and the row
              doesn't jump between sports; disabled when there's one length. */}
          <FilterSelect
            label="Length"
            isDisabled={LENGTHS[sport].length < 2}
            value={String(length)}
            onChange={(next) => {
              setLength(Number(next));
              setPicked(null);
            }}
            options={LENGTHS[sport].map((m) => ({
              id: String(m),
              label: `${m} min`,
            }))}
          />
          <FilterSelect
            label="Time of day"
            value={part}
            onChange={(next) => setPart(next as Part | "any")}
            options={[
              { id: "any", label: "Any time" },
              ...PARTS.map((p) => ({
                id: p.id,
                label: p.label,
                count: counts.get(p.id) ?? 0,
              })),
            ]}
          />
        </div>
        {/* Day stays visible: it's what people change most. */}
        <div className="max-w-full min-w-0">
          <DayPicker
            days={DAYS}
            value={day}
            onDayChange={(next) => {
              setDay(next);
              setPicked(null);
            }}
          />
        </div>
      </div>

      <CourtPanel>
        <div className="@container/times">
          <RadioGroup
            aria-label="Time"
            value={picked}
            onChange={setPicked}
            className="grid gap-5 @xl/times:auto-cols-fr @xl/times:grid-flow-col"
          >
            {groups.map((group) => (
              <div
                key={group.id}
                role="presentation"
                className="flex min-w-0 flex-col gap-2"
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
                {/* Start times only: three across a phone. */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-2">
                  {group.slots.map((slot) => (
                    <Radio
                      key={slot.start}
                      value={String(slot.start)}
                      aria-label={`${group.label}, ${range(slot)}, ${length} minutes`}
                      className="relative flex min-h-11 cursor-default items-center justify-center rounded-full border-2 border-line/60 px-1 text-line transition-colors hover:border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball selected:border-ball selected:bg-ball selected:text-ink forced-colors:selected:outline-2"
                    >
                      <span className="text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums">
                        {clock(slot.start)}
                      </span>
                    </Radio>
                  ))}
                </div>
              </div>
            ))}
          </RadioGroup>
        </div>
      </CourtPanel>

      <div className="sticky bottom-4 md:flex md:justify-end">
        {selected ? (
          <Link
            href="/mockups/book"
            className={buttonStyles({
              size: "lg",
              fullWidth: true,
              className: "md:w-auto",
            })}
          >
            {/* The end time lives here now that the pills show starts. */}
            Book {range(selected)}
          </Link>
        ) : (
          <span
            className={buttonStyles({
              size: "lg",
              fullWidth: true,
              className: "pointer-events-none opacity-50 md:w-auto",
            })}
          >
            Pick a time
          </span>
        )}
      </div>
    </>
  );
}
