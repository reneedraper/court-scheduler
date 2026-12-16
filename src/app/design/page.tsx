import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { BookingCard } from "@/components/ui/booking-card";
import { Button } from "@/components/ui/button.client";
import { CodeField } from "@/components/ui/code-field.client";
import { DayPicker } from "@/components/ui/day-picker.client";
import {
  FilterSelect,
  LabelledFilterSelect,
} from "@/components/ui/filter-select.client";
import { HeaderLink } from "@/components/ui/header-link";
import { LengthPicker } from "@/components/ui/length-picker.client";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import { Wordmark } from "@/components/ui/wordmark";
import { CancelBookingDemo } from "../mockups/_components/cancel-booking.client";
import { DAYS, TIME_GROUPS } from "../mockups/_data";

export const metadata = { title: "Design system · Deuce" };

const COLORS = [
  {
    name: "court",
    hex: "#2858A0",
    use: "Panels, cards, the playing surface",
    swatch: "bg-court",
  },
  {
    name: "court-deep",
    hex: "#1A3D73",
    use: "Info banners, pickleball paddles",
    swatch: "bg-court-deep",
  },
  {
    name: "surround",
    hex: "#3B7548",
    use: "Page background",
    swatch: "bg-surround",
  },
  {
    name: "line",
    hex: "#FFFFFF",
    use: "Text, borders, selected day",
    swatch: "bg-line",
  },
  {
    name: "ball",
    hex: "#DCF24B",
    use: "Primary actions, selected time, focus ring",
    swatch: "bg-ball",
  },
  {
    name: "ink",
    hex: "#0F2340",
    use: "Text on ball and line",
    swatch: "bg-ink",
  },
  {
    name: "out",
    hex: "#B2442A",
    use: "Errors, taken times, cancel",
    swatch: "bg-out",
  },
] as const;

/** The time list's time-of-day choices, with counts; 0 is booked up. */
const TIME_OF_DAY = [
  { id: "any", label: "Any time" },
  { id: "morning", label: "Morning", count: 8 },
  { id: "afternoon", label: "Afternoon", count: 12 },
  { id: "evening", label: "Evening", count: 0 },
];

export default function DesignPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-12 px-4 py-8">
      <header className="flex flex-col gap-3">
        <Wordmark />
        <h1 className="font-display text-6xl leading-none font-black text-balance uppercase">
          Hard court design system
        </h1>
        <p className="max-w-prose text-pretty text-line/80">
          Court things (panels, cards, inputs) are sharp rectangles. Ball things
          (times, badges, the primary button) are round pills. Keyboard focus is
          always a ball-yellow ring.{" "}
          <Link
            href="/mockups"
            className="font-semibold text-line underline underline-offset-4"
          >
            See the mockups
          </Link>
          .
        </p>
      </header>

      <Section title="Header">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-court border-2 border-line/60 p-4">
          <Wordmark />
          <nav
            aria-label="Header example"
            className="flex items-center gap-x-4"
          >
            <HeaderLink href="/my-bookings">My bookings</HeaderLink>
            <span className="text-sm">Pat L.</span>
            <Button variant="ghost">Sign out</Button>
          </nav>
        </div>
        <p className="text-sm text-pretty text-line/80">
          Signed out, the name and Sign out become a Sign in link. On phones the
          name is for screen readers only.
        </p>
      </Section>

      <Section title="Color">
        <ul role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {COLORS.map((color) => (
            <li key={color.name} className="flex items-center gap-3">
              <span
                className={`size-14 shrink-0 rounded-court border-2 border-line ${color.swatch}`}
              />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {color.name}{" "}
                  <span className="font-normal text-line/80 tabular-nums">
                    {color.hex}
                  </span>
                </span>
                <span className="block text-sm text-pretty text-line/80">
                  {color.use}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type">
        <div className="flex flex-col gap-3">
          <p className="font-display text-6xl leading-none font-black uppercase">
            Big Shoulders
          </p>
          <p className="font-display text-3xl font-extrabold uppercase">
            Headings, labels, buttons
          </p>
          <p className="text-lg">
            Figtree for body text, times and details. 9:00–10:30 AM.
          </p>
          <p className="text-sm text-line/80">Small print in line at 80%.</p>
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Book 9:00 AM</Button>
          <Button variant="line">My bookings</Button>
          <Button variant="out">Cancel booking</Button>
          <Button variant="ghost">Send a new code</Button>
          <Button isDisabled>Disabled</Button>
          <Button isPending>Booking…</Button>
        </div>
      </Section>

      <Section title="Pickers">
        <div className="flex flex-col gap-6">
          <SportPicker />
          <LengthPicker lengths={[45, 90]} value={45} />
          <LabelledFilterSelect
            label="Time of day"
            value="any"
            options={TIME_OF_DAY}
          />
          <div className="flex flex-col gap-2">
            <p className="text-sm text-pretty text-line/80">
              Phones: sport, length and time of day as one row of dropdowns.
              Dropdowns use the court radius and an arrow; choices stay round
              pills.
            </p>
            <div className="flex flex-wrap gap-2">
              <FilterSelect
                label="Sport"
                value="pickleball"
                options={[
                  { id: "tennis", label: "Tennis" },
                  { id: "pickleball", label: "Pickleball" },
                ]}
              />
              <FilterSelect
                label="Length"
                value="45"
                options={[
                  { id: "45", label: "45 min" },
                  { id: "90", label: "90 min" },
                ]}
              />
              <FilterSelect
                label="Time of day"
                value="any"
                options={TIME_OF_DAY}
              />
            </div>
          </div>
          <DayPicker days={DAYS} defaultValue="2026-12-17" />
          <div className="rounded-court border-2 border-line bg-court p-5">
            <TimeSlotPicker groups={TIME_GROUPS} defaultValue="0900-90" />
          </div>
        </div>
      </Section>

      <Section title="Fields">
        <div className="grid gap-4 rounded-court border-2 border-line bg-court p-5 sm:grid-cols-2">
          <TextField label="First name" placeholder="Dana…" />
          <PhoneField
            label="Mobile phone"
            defaultValue="555-01"
            isInvalid
            errorMessage="Enter a 10-digit US number."
          />
          <TextField
            label="Member number (optional)"
            description="From Northside or Riverside."
          />
          <CodeField description="It expires in 5 minutes." />
        </div>
      </Section>

      <Section title="Feedback">
        <div className="flex flex-col gap-3">
          <Banner tone="out" title="Someone beat you to it">
            That time just got booked. Here are the nearest open times.
          </Banner>
          <Banner tone="info" title="Riverside isn’t answering">
            Its times are missing for now, so the list shows the other club
            only.
          </Banner>
          <div className="flex flex-wrap gap-2">
            <Badge status="booked" />
            <Badge status="pending" />
            <Badge status="cancelled" />
          </div>
        </div>
      </Section>

      <Section title="Rally loader">
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-court border-2 border-line bg-court p-6">
            <RallyLoader sport="tennis" label="Booking…" />
          </div>
          <div className="rounded-court border-2 border-line bg-court p-6">
            <RallyLoader
              sport="pickleball"
              label="Confirming with Riverside…"
            />
          </div>
        </div>
      </Section>

      <Section title="Booking ticket and dialog">
        <BookingCard
          headingLevel={3}
          clubName="Riverside"
          courtName="Court 3"
          sport="tennis"
          dateLabel="Thursday, December 17"
          timeLabel="9:00–10:30 AM"
          memberNumber="20018"
          isNewMember
        >
          <CancelBookingDemo summary="Riverside, Court 3, Thursday, December 17, 9:00–10:30 AM" />
        </BookingCard>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="border-b-2 border-line pb-1 font-display text-3xl font-extrabold uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}
