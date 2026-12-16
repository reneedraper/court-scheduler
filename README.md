# Deuce

Book a tennis or pickleball court at two racquet clubs, Northside Racquet
Club and Riverside Sports Center, from one app. Each club runs its own
vendor booking API; Deuce shows one merged list of open times, books the
best court at either club, and matches you to your member record there (or
creates one).

Live demo: <https://court-scheduler-one.vercel.app>. Why things are built
the way they are is in [decisions.md](decisions.md).

> [!WARNING]
> The live demo shows sign-in codes on screen instead of texting them, so
> phone verification proves nothing there. Anyone who types a person's name
> and phone number can sign in as them, see their bookings and cancel them.
> Bookings are real: they go to the real club APIs. Texting real codes
> (Twilio) closes this; the demo leaves it off so anyone can try it.

Built with Next.js (App Router), Supabase (Postgres and phone sign-in),
Drizzle, React Aria Components and Tailwind, hosted on Vercel.

## Run it locally

Needs Node 24 and Docker (for the Supabase local stack).

```bash
npm install
cp .env.example .env.local   # optional secrets; the defaults work as-is
npm run db:start             # Supabase local stack: database and sign-in
npm run clubs:seed-local     # point the local clubs table at the fake clubs
npm run fake-clubs           # in its own terminal: fake Northside and Riverside
npm run dev
```

Open <http://localhost:3000>. `npm run dev` uses the local stack, with its
settings in the committed `.env.development` (well-known local defaults, not
secrets). Locally, the app talks to the fake clubs, not the real APIs.

Sign-in codes appear on screen instead of being texted (the demo panel), so
you can sign in as any US number. Set `CODE_SENDER=twilio` and the
`TWILIO_*` variables in `.env.local` to text real codes.

To stop the local stack: `npm run db:stop`. To wipe and re-apply every
migration: `npm run db:reset`.

### Against the real club APIs

Put the club API key in `.env.local` as `CLUB_API_KEY`, set your own
`CLUB_KEY_ENCRYPTION_KEY` there, then save the key into the local clubs
table:

```bash
npm run club:upsert -- --target local --id northside \
  --name "Northside Racquet Club" --adapter northside-v1 \
  --base-url https://club-a-production.up.railway.app --timezone America/Denver
npm run club:upsert -- --target local --id riverside \
  --name "Riverside Sports Center" --adapter riverside-v1 \
  --base-url https://club-b-production.up.railway.app --timezone America/Denver
```

`npm run clubs:seed-local` points them back at the fake clubs.

Keys are stored encrypted in the `clubs` table, never in code or
migrations.

### Staging: the hosted project, from your machine

```bash
cp .env.staging.example .env.staging.local   # hosted URLs and keys
npm run dev:staging
```

This runs the same dev server against the hosted Supabase project, the one
production uses. **The data is real**: bookings and sign-ins here are real.
`npm run db:push` and `npm run club:upsert -- --target remote` read their
hosted settings from `.env.staging.local` too, and nowhere else.

## Tests

With the local stack running (`npm run db:start`):

| Command            | What it runs                                                 |
| ------------------ | ------------------------------------------------------------ |
| `npm test`         | Unit tests (pure logic, adapters against recorded responses) |
| `npm run test:db`  | Database and concurrency tests on the local stack            |
| `npm run test:e2e` | Playwright, desktop and phone, against the fake clubs        |
| `npm run test:all` | All of the above (about a minute)                            |

Playwright starts the fake clubs and `npm run dev` itself, and stops them
afterwards. If they're already running it reuses them, so stop a dev server
you don't want it to use.

Checks CI also runs: `npm run lint`, `npm run typecheck`,
`npm run format:check`.

## Production build

A production build doesn't read `.env.development`, so give it the local
database the way CI does:

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres npm run build
```

## Deploying

Vercel deploys `main` to production. Its environment needs `DATABASE_URL`
(the hosted transaction pooler), `CLUB_KEY_ENCRYPTION_KEY`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
`SEND_SMS_HOOK_SECRETS`. The hosted Supabase project has phone sign-in on,
with its Send SMS hook pointed at `/api/auth/send-sms`.

Database changes go out before the code that needs them:

```bash
npm run db:push        # applies new migrations to the hosted database
```

## Project layout

| Path                   | What's there                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `src/app/`             | Pages and routes                                                                                   |
| `src/clubs/`           | One folder per club API (client and adapter), behind one shared model                              |
| `src/features/`        | Availability, booking and identity: pure logic, `*-service.ts` files for I/O, and their components |
| `src/components/ui/`   | The design system (see `/design` in the app)                                                       |
| `src/db/`              | Drizzle schema and client                                                                          |
| `supabase/migrations/` | Every database migration                                                                           |
| `fake-clubs/`          | Stateful fakes of both club APIs, for local runs and tests                                         |
| `e2e/`                 | Playwright tests                                                                                   |
