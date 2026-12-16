// npm run clubs:seed-local: points the local clubs table at the fake
// clubs. The work is in local-clubs.ts, which Playwright also loads.
import { FAKE_CLUBS, seedLocalClubs } from "./local-clubs.ts";

await seedLocalClubs();
console.log(
  `Pointed ${FAKE_CLUBS.map((c) => c.id).join(" and ")} at the fake clubs in the local database.`,
);
