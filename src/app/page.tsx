import Link from "next/link";
import { AppShell } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { CourtLayout } from "@/components/ui/court-layout";

const STEPS = [
  {
    title: "Pick a time",
    body: "Choose tennis or pickleball, a day and a time. Every open court at both clubs appears in one list, in a perfectly ordinary order.",
  },
  {
    title: "Answer these questions",
    body: "What is your name? What is your phone number? We then text you a code, which is the third question. Get it right and you may cross.",
  },
  {
    title: "We book it",
    body: "Deuce picks the best open court at Northside or Riverside and books it while you watch a small ball being hit back and forth. This is the exciting bit.",
  },
] as const;

const STATS = [
  ["2", "clubs, both real"],
  ["2", "sports, neither of them croquet"],
  ["0", "inquisitions, expected or otherwise"],
] as const;

export default function Home() {
  return (
    <AppShell
      width="full"
      headerAction={
        <Link
          href="/mockups/my-bookings"
          className="min-h-11 content-center text-sm font-semibold underline-offset-4 hover:underline"
        >
          My bookings
        </Link>
      }
    >
      <CourtLayout
        left={
          <div className="flex flex-col gap-6">
            <p className="font-display text-sm font-bold tracking-widest text-ball uppercase">
              Northside Racquet Club · Riverside Sports Center ·{" "}
              <span className="whitespace-nowrap">No relation</span>
            </p>
            <h1 className="font-display text-6xl leading-[0.9] font-black text-balance uppercase lg:text-8xl">
              Two clubs. One court.
            </h1>
            <p className="max-w-prose text-lg text-pretty text-line/90">
              Deuce finds an open tennis or pickleball court at either club and
              books it for you. Nobody has to telephone a front desk, wait on
              hold, or be asked anything about swallows.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/mockups/times"
                className={buttonStyles({ size: "lg" })}
              >
                Book a court
              </Link>
              <Link
                href="/mockups/my-bookings"
                className={buttonStyles({ variant: "line", size: "lg" })}
              >
                My bookings
              </Link>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-4 border-t-2 border-line/40 pt-6">
              {STATS.map(([value, label]) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-sm text-line/80">{label}</dt>
                  <dd className="font-display text-5xl font-black text-ball tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        }
        right={
          <div className="flex flex-col gap-8">
            <section aria-labelledby="how" className="flex flex-col gap-5">
              <h2
                id="how"
                className="font-display text-4xl font-extrabold uppercase"
              >
                How it works
              </h2>
              <ol className="flex flex-col gap-5">
                {STEPS.map((step, index) => (
                  <li key={step.title} className="flex gap-4">
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-ball font-display text-xl font-black text-ink"
                    >
                      {index + 1}
                    </span>
                    <div>
                      <h3 className="font-display text-2xl font-extrabold uppercase">
                        {step.title}
                      </h3>
                      <p className="text-pretty text-line/80">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            <section
              aria-labelledby="about"
              className="flex flex-col gap-2 rounded-court border-2 border-line/60 p-5"
            >
              <h2
                id="about"
                className="font-display text-2xl font-extrabold uppercase"
              >
                About Deuce
              </h2>
              <p className="text-pretty text-line/80">
                Deuce was founded in 2026 by a committee of players who had
                spent eleven years on hold to two front desks. The committee has
                since been dissolved, re-formed as a slightly different
                committee, and asked to leave the clubhouse. Our head office is
                a perfectly respectable shed, and we&rsquo;ll thank you not to
                mention the goat.
              </p>
            </section>
          </div>
        }
      />
      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-line/80">
        <p>Deuce is a demo. The company details on this page are made up.</p>
        <p className="flex gap-4">
          <Link href="/mockups" className="underline underline-offset-4">
            Mockups
          </Link>
          <Link href="/design" className="underline underline-offset-4">
            Design system
          </Link>
        </p>
      </footer>
    </AppShell>
  );
}
