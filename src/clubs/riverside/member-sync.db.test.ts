// Runs against the Supabase local stack (npm run db:start), never the
// hosted database.
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import postgres from "postgres";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { clubMembers, clubs, people } from "@/db/schema";
import * as schema from "@/db/schema";

import membersPage from "./__fixtures__/members-page-1.json";
import { createRiversideClient } from "./client";
import {
  createRiversideMemberStore,
  syncRiversideMembers,
} from "./member-sync";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const BASE = "https://riverside.test";
const CLUB = "riverside-sync-test";

const sql = postgres(LOCAL_DB, { prepare: false, max: 3, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });
const client = createRiversideClient({
  clubId: CLUB,
  baseUrl: BASE,
  apiKey: "test-key",
});

/** Every updatedSince the sync asked for, in order. */
let askedSince: (string | null)[] = [];
const server = setupServer(
  http.get(`${BASE}/v1/members`, ({ request }) => {
    askedSince.push(new URL(request.url).searchParams.get("updatedSince"));
    return HttpResponse.json(membersPage);
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(async () => {
  askedSince = [];
  await db.delete(clubMembers).where(eq(clubMembers.clubId, CLUB));
  await db.delete(clubs).where(eq(clubs.id, CLUB));
  await db.insert(clubs).values({
    id: CLUB,
    name: "Riverside (test)",
    adapter: "riverside-v1",
    baseUrl: BASE,
    apiKeyEncrypted: "not-a-real-key",
    timezone: "America/Denver",
  });
});
afterEach(() => server.resetHandlers());
afterAll(async () => {
  await db.delete(clubMembers).where(eq(clubMembers.clubId, CLUB));
  await db.delete(clubs).where(eq(clubs.id, CLUB));
  server.close();
  await sql.end();
});

const membersOf = () =>
  db.select().from(clubMembers).where(eq(clubMembers.clubId, CLUB));
const newestUpdate = membersPage.members
  .map((m) => m.updatedAt)
  .sort()
  .at(-1)!;

describe("syncRiversideMembers", () => {
  it("copies every member from the club", async () => {
    await syncRiversideMembers(db, CLUB, client);
    const rows = await membersOf();
    expect(rows.map((r) => r.externalId).sort()).toEqual(
      membersPage.members.map((m) => String(m.memberNumber)).sort(),
    );
  });

  it("asks for everything on the first sync", async () => {
    await syncRiversideMembers(db, CLUB, client);
    expect(askedSince).toEqual([null]);
  });

  it("moves the cursor to the newest change it saw", async () => {
    await syncRiversideMembers(db, CLUB, client);
    const [club] = await db.select().from(clubs).where(eq(clubs.id, CLUB));
    expect(club.memberSyncCursor?.toISOString()).toBe(
      new Date(newestUpdate).toISOString(),
    );
  });

  it("asks from one second before the cursor on the next sync", async () => {
    await syncRiversideMembers(db, CLUB, client);
    askedSince = [];
    await syncRiversideMembers(db, CLUB, client);
    const expected = new Date(new Date(newestUpdate).getTime() - 1000)
      .toISOString()
      .replace(".000Z", "Z");
    expect(askedSince).toEqual([expected]);
  });

  it("creates no duplicates when run twice", async () => {
    await syncRiversideMembers(db, CLUB, client);
    await syncRiversideMembers(db, CLUB, client);
    expect(await membersOf()).toHaveLength(membersPage.members.length);
  });

  it("creates no duplicates when two syncs run at once", async () => {
    await Promise.all([
      syncRiversideMembers(db, CLUB, client),
      syncRiversideMembers(db, CLUB, client),
    ]);
    expect(await membersOf()).toHaveLength(membersPage.members.length);
  });

  it("stores an unknown birth date when the club's isn't a real date", async () => {
    const [first, ...rest] = membersPage.members;
    server.use(
      http.get(`${BASE}/v1/members`, () =>
        HttpResponse.json({
          ...membersPage,
          members: [{ ...first!, dateOfBirth: "1979-13-45" }, ...rest],
        }),
      ),
    );

    await syncRiversideMembers(db, CLUB, client);

    const [row] = await db
      .select({ birthDate: clubMembers.birthDate })
      .from(clubMembers)
      .where(
        and(
          eq(clubMembers.clubId, CLUB),
          eq(clubMembers.externalId, String(first!.memberNumber)),
        ),
      );
    expect(row?.birthDate).toBeNull();
  });

  it("copies every member when there are more than one insert holds", async () => {
    const template = membersPage.members[0]!;
    const pages = 7;
    server.use(
      http.get(`${BASE}/v1/members`, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page"));
        return HttpResponse.json({
          page,
          pageSize: 100,
          hasMore: page < pages,
          members: Array.from({ length: 100 }, (_, i) => ({
            ...template,
            memberNumber: 30000 + (page - 1) * 100 + i,
          })),
        });
      }),
    );

    const { synced } = await syncRiversideMembers(db, CLUB, client);

    expect([synced, (await membersOf()).length]).toEqual([700, 700]);
  });

  it("normalizes every front-desk phone format", async () => {
    await syncRiversideMembers(db, CLUB, client);
    const unparsed = (await membersOf())
      .filter((r) => r.phoneE164 === null)
      .map((r) => r.phoneRaw);
    expect(unparsed).toEqual([]);
  });

  it("keeps our link to a person when the member changes at the club", async () => {
    await syncRiversideMembers(db, CLUB, client);
    const [person] = await db
      .insert(people)
      .values({
        firstName: "Dana",
        lastName: "Whitfield",
        phoneE164: "+13035550000",
      })
      .returning();
    await db
      .update(clubMembers)
      .set({ personId: person.id })
      .where(eq(clubMembers.externalId, "20002"));

    server.use(
      http.get(`${BASE}/v1/members`, () =>
        HttpResponse.json({
          ...membersPage,
          members: membersPage.members.map((m) =>
            m.memberNumber === 20002
              ? {
                  ...m,
                  email: "dana.new@example.com",
                  updatedAt: "2026-12-31T12:00:00-07:00",
                }
              : m,
          ),
        }),
      ),
    );
    await syncRiversideMembers(db, CLUB, client);

    const [dana] = (await membersOf()).filter((r) => r.externalId === "20002");
    await db
      .update(clubMembers)
      .set({ personId: null })
      .where(eq(clubMembers.personId, person.id));
    await db.delete(people).where(eq(people.id, person.id));
    expect({ email: dana.email, personId: dana.personId }).toEqual({
      email: "dana.new@example.com",
      personId: person.id,
    });
  });
});

describe("Riverside member store", () => {
  it("finds both Whitfields by their shared family phone", async () => {
    const dana = membersPage.members.find((m) => m.memberNumber === 20002)!;
    const store = createRiversideMemberStore(db, CLUB, client);
    const { toE164 } = await import("@/features/identity/phone");
    const found = await store.findByPhone(toE164(dana.phone)!);
    expect(found.map((m) => `${m.firstName} ${m.externalId}`).sort()).toEqual([
      "Dana 20002",
      "Eli 20003",
    ]);
  });
});
