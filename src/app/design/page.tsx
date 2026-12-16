import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { BookingCard } from "@/components/ui/booking-card";
import { Button } from "@/components/ui/button.client";
import { CodeField } from "@/components/ui/code-field.client";
import { DayPicker } from "@/components/ui/day-picker.client";
import { HeaderLink } from "@/components/ui/header-link";
import { NetDivider } from "@/components/ui/net";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import { Wordmark } from "@/components/ui/wordmark";
import { CancelBookingDemo } from "../mockups/_components/cancel-booking.client";
import { DAYS, TIME_GROUPS } from "../mockups/_data";
import { FilterDemos } from "./filter-demos.client";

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
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Wordmark />
            <nav
              aria-label="Header example"
              className="flex items-center gap-x-2 sm:gap-x-4"
            >
              <HeaderLink href="/mockups/my-bookings">My bookings</HeaderLink>
              <div className="flex items-center gap-x-1">
                <span className="sr-only text-sm sm:not-sr-only" translate="no">
                  Pat L.
                </span>
                <Button variant="ghost">Sign out</Button>
              </div>
            </nav>
          </div>
          <NetDivider />
        </div>
        <p className="text-sm text-pretty text-line/80">
          Every page&rsquo;s header sits above the home court&rsquo;s net.
          Signed out, the name and Sign out become a Sign in link. On phones the
          name is for screen readers only. On My bookings, My bookings becomes
          Book a court.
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
            Figtree for body text, times and details. 9:00–10:00 AM.
          </p>
          <p className="text-sm text-line/80">Small print in line at 80%.</p>
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Book 9:00–10:00 AM</Button>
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
          <FilterDemos />
          <DayPicker days={DAYS} defaultValue="2026-12-17" />
          <div className="rounded-court border-2 border-line bg-court p-5">
            <TimeSlotPicker groups={TIME_GROUPS} defaultValue="0900-60" />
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
            9:00–9:45 AM on Wednesday, December 16 just got booked. Nothing was
            held for you.
          </Banner>
          <Banner tone="info" title="Riverside isn’t answering">
            Its times are missing for now, so the list shows the other club
            only.
          </Banner>
          <Banner title="Demo mode: no texts">
            Your code is{" "}
            <span className="font-display text-lg font-extrabold tracking-widest tabular-nums">
              482915
            </span>
            . Only this browser sees it.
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
          timeLabel="9:00–10:00 AM"
          memberNumber="20018"
          isNewMember
        >
          <CancelBookingDemo summary="Riverside, Court 3, Thursday, December 17, 9:00–10:00 AM" />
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
