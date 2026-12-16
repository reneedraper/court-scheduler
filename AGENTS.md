<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project rules

### Writing tests

Load the `writing-tests` skill before writing or changing any test: unit, adapter, database or Playwright. Follow its naming, assertion, edge-case and Playwright guidance.

### Commit each chunk of work

Commit as you go: when a chunk of work is done (one feature, fix or change that makes sense on its own), commit it before starting the next. Keep each chunk's changes together in one commit, and don't mix unrelated chunks into the same commit or let finished work pile up uncommitted.

### Before every commit

Run these and fix every failure before committing:

1. `npm run lint` (ESLint)
2. `npm run typecheck` (`tsc --noEmit`)
3. `npm run format:check` (Prettier). If it fails, run `npm run format` and review the changes.
4. Run the `vercel-react-best-practices` skill on the changes and fix what it finds.
5. `npm run test:all` (unit, adapter, fake-club and DB tests, then Playwright). It needs the local stack (`npm run db:start`); Playwright starts the fake clubs and `npm run dev` itself, or reuses ones already running. Run it before every push too, even when the commits were checked one by one.
6. If the commit changes UI (React components, pages, layouts or styles), run the `web-design-guidelines` skill on those changes and fix what it finds. Skip it for commits with no UI changes.
