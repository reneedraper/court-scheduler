"use client";

import Link from "next/link";
import { useState } from "react";

import { CourtPanel } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { DayPicker } from "@/components/ui/day-picker.client";
import { LengthPicker } from "@/components/ui/length-picker.client";
import { LabelledFilterSelect } from "@/components/ui/filter-select.client";
import { ANY_TIME } from "@/components/ui/part-of-day-picker.client";
import { SPORT_LABEL } from "@/components/ui/sport";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";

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

// Mockup only: the two-pane desktop time list from the 2026-12-16 desktop
// research (Cal.com's details | calendar | times card; rec.us's list beside
// a sticky side column). Filters stay visible on the left with a "Your
// booking" summary that holds the Book button; the day strip and the time
// columns get the rest of the width. Fake data.

export function DesktopTimes() {
  const [sport, setSport] = useState<MockSport>("pickleball");
  const [length, setLength] = useState(45);
  const [part, setPart] = useState<MockPart | typeof ANY_TIME>(ANY_TIME);
  const [day, setDay] = useState(DAYS[1]!.value);
  const [picked, setPicked] = useState<string | null>(null);

  const slots = fakeSlots(sport, length);
  const groups = PARTS.filter((p) => part === ANY_TIME || p.id === part)
    .map((p) => ({
      label: p.label,
      slots: slots
        .filter((s) => s.part === p.id)
        .map((s) => ({
          id: String(s.start),
          label: range(s),
          startLabel: clock(s.start),
          durationMinutes: length,
        })),
    }))
    .filter((g) => g.slots.length > 0);
  const selected = slots.find(
    (s) => String(s.start) === picked && (part === ANY_TIME || s.part === part),
  );
  const dayLabel = DAYS.find((d) => d.value === day)?.fullLabel ?? day;

  const book = selected ? (
    <Link
      href="/mockups/book"
      className={buttonStyles({
        size: "lg",
        fullWidth: true,
        // One line even for "11:45 AM–12:30 PM" in the 17.5rem side panel.
        className: "px-5 text-lg whitespace-nowrap",
      })}
    >
      Book {range(selected)}
    </Link>
  ) : (
    <span
      className={buttonStyles({
        size: "lg",
        fullWidth: true,
        className: "pointer-events-none opacity-50",
      })}
    >
      Pick a time
    </span>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[17.5rem_minmax(0,1fr)] md:items-start lg:gap-10">
      {/* Left: what you're booking. Sticky, so the Book button stays in
          reach while the times scroll. */}
      <aside className="flex flex-col items-start gap-6 md:sticky md:top-6">
        <SportPicker
          sport={sport}
          onSportChange={(next) => {
            setSport(next);
            setLength(LENGTHS[next][0]!);
            setPicked(null);
          }}
        />
        <LengthPicker
          lengths={LENGTHS[sport]}
          value={length}
          onLengthChange={(next) => {
            setLength(next);
            setPicked(null);
          }}
          isDisabled={LENGTHS[sport].length < 2}
        />
        {/* A dropdown here too, so phones and desktops share one control. */}
        <LabelledFilterSelect
          label="Time of day"
          value={part}
          onChange={(next) => setPart(next as MockPart | typeof ANY_TIME)}
          options={[
            { id: ANY_TIME, label: "Any time" },
            ...PARTS.map((p) => ({
              id: p.id,
              label: p.label,
              count: slots.filter((s) => s.part === p.id).length,
            })),
          ]}
        />
        <section
          aria-labelledby="your-booking"
          className="flex flex-col gap-4 self-stretch rounded-court border-2 border-line p-4 max-md:hidden"
        >
          <h2
            id="your-booking"
            className="font-display text-sm font-bold tracking-widest text-line/80 uppercase"
          >
            Your booking
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-line/70">Sport</dt>
            <dd className="font-semibold">{SPORT_LABEL[sport]}</dd>
            <dt className="text-line/70">Day</dt>
            <dd className="font-semibold">{dayLabel}</dd>
            <dt className="text-line/70">Time</dt>
            <dd className="font-semibold tabular-nums">
              {selected ? range(selected) : "Not picked yet"}
            </dd>
            <dt className="text-line/70">Length</dt>
            <dd className="font-semibold">{length} min</dd>
          </dl>
          {book}
        </section>
      </aside>

      {/* Right: the day and its times, side by side by part of day. */}
      <div className="flex min-w-0 flex-col gap-6">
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
        <CourtPanel>
          <TimeSlotPicker
            groups={groups}
            value={picked}
            onSlotChange={setPicked}
          />
        </CourtPanel>
      </div>

      {/* Phones get the compact layout in the real page; this keeps the
          mockup usable there. */}
      <div className="sticky bottom-4 md:hidden">{book}</div>
    </div>
  );
}
