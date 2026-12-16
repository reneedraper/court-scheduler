This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting started

Needs Node 24 and Docker.

```bash
npm install
cp .env.example .env.local   # club API key; see the comments
npm run db:start             # Supabase local stack: database and sign-in
npm run clubs:seed-local      # point the local clubs table at the fake clubs
npm run fake-clubs            # in its own terminal: fake Northside and Riverside
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `npm run dev` uses the
local stack, with its settings in the committed `.env.development`. Sign-in
codes appear on screen instead of being texted (the dev panel), so you can
sign in as any US number.

A production build doesn't read `.env.development`, so give it the local
database the way CI does:
`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres npm run build`.

### Staging: the hosted project, from your machine

```bash
cp .env.staging.example .env.staging.local   # hosted URLs and keys
npm run dev:staging
```

This runs the same dev server against the hosted Supabase project, the one
production uses. **The data is real**: bookings and sign-ins here are real.
`npm run db:push` and `npm run club:upsert -- --target remote` read their
hosted settings from `.env.staging.local` too, and nowhere else.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
