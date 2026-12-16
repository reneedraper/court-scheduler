// Fails fast with a clear message when the local Supabase stack is down,
// instead of every sign-in test timing out one by one. Then points the
// local clubs table at the fake clubs, so the time list has times, and
// starts the fake clubs' courts and our bookings at them from scratch.
import { resetLocalBookings, seedLocalClubs } from "../scripts/local-clubs";

const SUPABASE_URL = "http://127.0.0.1:55321";

export default async function globalSetup() {
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new Error(
      `The local Supabase stack isn't answering at ${SUPABASE_URL}. Start it with: npm run db:start`,
    );
  }

  await seedLocalClubs();
  await resetLocalBookings();
}
