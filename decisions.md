# Decisions

The short version. Reasons, rejected options and research live in the Notion Knowledge Base page "Court scheduler take-home: discovery & decisions so far".

Status: **Decided**, **Proposed** (waiting for approval) or **Open**.

## Product

| Decision                                                                                                                                      | Status  | Why, briefly                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------- |
| Anyone can book, member or not; create the member at the booked club if needed                                                                | Decided | Confirmed with the graders                                                              |
| Browse first: pick day and sport, see times without signing in                                                                                | Decided | The time list doesn't depend on who you are                                             |
| Verify the phone with a one-time code before any booking                                                                                      | Decided | Makes the phone a strong identity signal; stops fake-number bookings                    |
| Nothing is held for unverified people                                                                                                         | Decided | Holding for fake numbers lets anyone block every court                                  |
| Never show other members' names or details                                                                                                    | Decided | The demo's dev panel lets anyone "verify" any phone                                     |
| Phone field formats as you type `(303) 555-0142` and won't submit an invalid US number; the server checks again                               | Decided | Fewer typos reach the clubs; browsers can't be trusted                                  |
| Merge slots only on an identical time range; different lengths are separate rows                                                              | Decided | The brief says so                                                                       |
| Club choice: existing member, then single-sport courts, then least wasted gap, then a stable tiebreaker                                       | Decided | No new member records; keeps Riverside's shared courts free                             |
| No buffer between bookings                                                                                                                    | Decided | Seen in live data                                                                       |
| Booked screen: club and court, sport, local time, member number                                                                               | Decided | The brief requires showing the club                                                     |
| Optional sign-in: people can sign in, or just book with a code; sessions end 1 hour after sign-in, active or not                              | Decided | Returning members get one-tap booking; a short session limits a shared or stolen device |
| Always say "we sent a code" and look nothing up until verified                                                                                | Decided | Nobody can find out who is a member by trying names and phones                          |
| Time list: every open time as a pill, grouped Morning / Afternoon / Evening (stacked on phones, side-by-side columns when wide)               | Decided | Matches the `/mockups/times` design; one scan finds a time without a show-all toggle    |
| When a club has the same person twice, book under the record whose birth date matches the other club, then the most complete, then the oldest | Decided | Birth dates match across clubs; picks Riverside #20007 for Kevin O'Brien                |

## Architecture

| Decision                                                                                                                | Status  | Why, briefly                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------- |
| Next.js on Vercel, functions pinned to `iad1`                                                                           | Decided | Next to the database. Changed from `sfo1`: the Supabase project already existed in `us-east-1` |
| Supabase Postgres, dedicated project in `us-east-1`                                                                     | Decided | Range-exclusion constraints; already paid for                                                  |
| Drizzle with `postgres` v3.4 on the transaction pooler (`prepare: false`, tiny pool)                                    | Decided | Booking logic stays readable TypeScript; v4 is too new to trust with Drizzle                   |
| Never hold a DB transaction open across a club API call                                                                 | Decided | A slow club would tie up pooled connections                                                    |
| Only transaction-level advisory locks                                                                                   | Decided | Session locks don't survive the transaction pooler                                             |
| Supabase Auth phone sign-in; codes go through our sender (dev panel, or Twilio when keys are set)                       | Decided | Security-sensitive code stays out of our hands                                                 |
| Hybrid code layout: `src/clubs/` per club, `src/features/` per feature                                                  | Decided | Booking story in one place; club #3 is one new folder                                          |
| Lint guards: import boundaries, `server-only`, `process.env` only in `env.ts`                                           | Decided | Catch layering mistakes at build time                                                          |
| `temporal-polyfill` for dates                                                                                           | Decided | Types keep UTC and club-local time apart                                                       |
| `clubs` table with app-encrypted API keys (AES-256-GCM)                                                                 | Decided | A leaked database alone reveals no keys; adding a club needs no redeploy                       |
| Security headers on every page: `frame-ancestors 'none'`, `nosniff`, strict referrer, no `X-Powered-By`; full CSP later | Decided | Stops clickjacking a booking; a full CSP needs the real pages                                  |

## Club integration

| Decision                                                                                                                                             | Status            | Why, briefly                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| One `ClubAdapter` interface; business outcomes are results, club failures are typed `ClubError`s                                                     | Decided           | Callers must handle every outcome; failures flow to one place                                     |
| A timeout or 5xx on any write is `unknown_outcome`, never shown as booked or failed until checked                                                    | Decided           | No idempotency keys at either club                                                                |
| Riverside open times computed in a pure function (hours, schedule, lengths, 15-minute starts)                                                        | Decided           | Riverside has no availability endpoint                                                            |
| Riverside activity → sport from a small code map; unknown codes skipped                                                                              | Decided           | Activities have no sport field; label parsing is fragile                                          |
| Riverside members synced right before each match, no cron; no lock: fetch outside any transaction, then idempotent upserts and a forward-only cursor | Decided           | Changed 2026-12-15: an advisory lock needs an open transaction, which can't span a club call      |
| Call clubs in parallel with a ~3 s deadline; skip and label a failing club                                                                           | Decided           | One vendor's bad day doesn't block the other                                                      |
| Zod checks only the fields we use; unknown values count as "taken"                                                                                   | Decided           | Tolerant reader; safe-side defaults                                                               |
| Circuit breaker state stored in Postgres                                                                                                             | Decided           | Serverless instances share no memory                                                              |
| Booking is a saga: hold → club → confirm, with an undo per step                                                                                      | Decided           | The club can refuse after we hold                                                                 |
| Test booking + double-booking + cancel at each club as Dana Whitfield                                                                                | Done (2026-12-15) | Northside refuses a double booking (`409`); **Riverside accepts double and overlapping bookings** |
| Riverside: re-read the schedule before booking, and again after; if an earlier `reservationId` overlaps ours, cancel ours and fall back              | Decided           | Riverside never refuses a conflict, so we must detect it ourselves                                |
| If the check after a Riverside booking fails, keep the booking                                                                                       | Decided           | The booking did succeed; a race is unlikely in that window                                        |
| Club reads time out at 3 s, writes at 8 s                                                                                                            | Decided           | Browsing must stay fast; a booking is worth a short wait                                          |
| Club responses never go into Next's fetch cache (`no-store`)                                                                                         | Decided           | Browse caching will be a deliberate layer, not an accident                                        |
| Club error messages name the path only, never the query string                                                                                       | Decided           | Errors reach logs; a member search puts the phone in the query                                    |

## Database

| Decision                                                                                                                                | Status  | Why, briefly                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| Tables: `clubs`, `people`, `club_members`, `bookings`                                                                                   | Decided | One person links each club's own member records                                                        |
| Exclusion constraints: no overlapping active bookings per court, or per person                                                          | Decided | Postgres refuses double bookings however many requests race                                            |
| Half-open time ranges `[start, end)`                                                                                                    | Decided | Back-to-back bookings are allowed                                                                      |
| Expired holds cleared when a new hold is inserted                                                                                       | Decided | A constraint can't use "now"; no cron needed                                                           |
| "Max 3 upcoming bookings" checked in app code under a per-person lock                                                                   | Decided | Constraints can't count rows                                                                           |
| RLS on every table, no policies                                                                                                         | Decided | Locks Supabase's public table API; the server bypasses RLS                                             |
| Link people to Supabase Auth users: `people.auth_user_id` (many people per phone account) plus `session_people`, one person per session | Decided | One phone can be several people; a per-session person means one sign-in never changes another device's |
| Revoke EXECUTE on Supabase's `rls_auto_enable()` from anon and authenticated                                                            | Decided | Clears the advisor warning; the event trigger still fires                                              |

## Tooling

| Decision                                                                                                                            | Status  | Why, briefly                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| drizzle-kit generates SQL into `supabase/migrations/`; hand-written SQL for what Drizzle can't express; the Supabase CLI applies it | Decided | One migration folder, one tool applying it                                                               |
| Supabase CLI as a dev dependency                                                                                                    | Decided | Same version for everyone, including CI                                                                  |
| Local stack on ports 553xx                                                                                                          | Decided | Another project uses the default ports                                                                   |
| Vercel env vars set by hand (Production and Preview)                                                                                | Decided | The marketplace integration uses its own variable names                                                  |
| No git hooks; agents run lint, typecheck and format checks; CI runs everything                                                      | Decided | Hooks are easy to skip anyway; CI is the backstop                                                        |
| Tests: Vitest (+ fast-check, MSW), DB tests on the local stack, Playwright against fake clubs                                       | Decided | Concurrency needs a real Postgres; fake clubs make E2E deterministic                                     |
| Adapter tests replay recorded real responses through MSW, with unmocked requests failing                                            | Decided | Real data, deterministic, no club calls                                                                  |
| Web Vitals from real visitors: Vercel Speed Insights in the root layout                                                             | Decided | Real LCP, INP and CLS from real browsers                                                                 |
| Lighthouse CI on every push, with performance budgets that fail the build                                                           | Decided | Lab scores catch regressions before release; waits on the CI workflow and the first real pages           |
| Load tests with k6 against the fake clubs only, never the real ones                                                                 | Decided | Shows time-list speed and pooler limits under booking bursts; waits on the fake clubs and booking routes |
