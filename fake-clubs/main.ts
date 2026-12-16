// Starts both fake clubs: npm run fake-clubs
//
// Point the app at them in .env.local:
//   NORTHSIDE_API_URL=http://127.0.0.1:4101
//   RIVERSIDE_API_URL=http://127.0.0.1:4102
//   CLUB_API_KEY=fake-key
//
// FAKE_CLUB_API_KEY, FAKE_NORTHSIDE_PORT and FAKE_RIVERSIDE_PORT override
// the defaults. A third club on an existing vendor is one more
// serveFakeClub call on another port: clubs are rows, not code.
import { Clock, serveFakeClub } from "./core.ts";
import { createFakeNorthside } from "./northside.ts";
import { createFakeRiverside } from "./riverside.ts";

const apiKey = process.env.FAKE_CLUB_API_KEY ?? "fake-key";
const clock = new Clock();

const clubs = await Promise.all([
  serveFakeClub(
    createFakeNorthside({ apiKey, clock }),
    clock,
    Number(process.env.FAKE_NORTHSIDE_PORT ?? 4101),
  ),
  serveFakeClub(
    createFakeRiverside({ apiKey, clock }),
    clock,
    Number(process.env.FAKE_RIVERSIDE_PORT ?? 4102),
  ),
]);

console.log(`Fake Northside: ${clubs[0].url}`);
console.log(`Fake Riverside: ${clubs[1].url}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void Promise.all(clubs.map((club) => club.close())).then(() =>
      process.exit(0),
    );
  });
}
