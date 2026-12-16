// Runs against the Supabase local stack (npm run db:start), never the
// hosted database. Writes auth.users and auth.sessions rows directly, the
// way Supabase Auth would after a code checks out.
import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { authSessions, authUsers } from "@/db/auth-schema";
import { people, sessionPeople } from "@/db/schema";
import * as schema from "@/db/schema";

import {
  chooseSessionPerson,
  findSessionPerson,
  SESSION_MAX_AGE_MS,
} from "./session-person";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 3, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const NOW = new Date("2026-12-16T18:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

/** Everything a test created, removed afterwards. */
let userIds: string[] = [];
let personIds: string[] = [];

async function createAccount(phone: string) {
  const id = randomUUID();
  await db.insert(authUsers).values({ id, phone });
  userIds.push(id);
  return id;
}

async function createPerson(
  firstName: string,
  authUserId: string | null,
  phoneE164 = "+17205550117",
) {
  const [row] = await db
    .insert(people)
    .values({ firstName, lastName: "Whitfield", phoneE164, authUserId })
    .returning({ id: people.id });
  personIds.push(row.id);
  return row.id;
}

async function createSession(
  userId: string,
  createdAt: Date | null = minutesAgo(5),
  notAfter: Date | null = null,
) {
  const id = randomUUID();
  await db.insert(authSessions).values({ id, userId, createdAt, notAfter });
  return { sessionId: id, userId };
}

// The Whitfields share one phone, so one sign-in account.
let whitfields: string;
let dana: string;
let eli: string;

beforeEach(async () => {
  whitfields = await createAccount("17205550117");
  dana = await createPerson("Dana", whitfields);
  eli = await createPerson("Eli", whitfields);
});

afterEach(async () => {
  // Deleting the users also deletes their sessions and session_people rows.
  if (personIds.length) {
    await db.delete(people).where(inArray(people.id, personIds));
  }
  if (userIds.length) {
    await db.delete(authUsers).where(inArray(authUsers.id, userIds));
  }
  userIds = [];
  personIds = [];
});

afterAll(() => sql.end());

describe("findSessionPerson", () => {
  it("returns the chosen person when the session is live", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, dana, NOW);

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "ok",
      person: { id: dana, firstName: "Dana", lastName: "Whitfield" },
    });
  });

  it("returns no-person when the session hasn't chosen anyone yet", async () => {
    const session = await createSession(whitfields);

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "no-person",
    });
  });

  it("returns ok when the session is 59 minutes old", async () => {
    const session = await createSession(whitfields, minutesAgo(59));
    await chooseSessionPerson(db, session, dana, minutesAgo(58));

    expect((await findSessionPerson(db, session, NOW)).status).toBe("ok");
  });

  it("returns expired when the session is exactly one hour old", async () => {
    const session = await createSession(
      whitfields,
      new Date(NOW.getTime() - SESSION_MAX_AGE_MS),
    );

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "expired",
    });
  });

  it("returns expired when the session is 61 minutes old even with a person chosen", async () => {
    const session = await createSession(whitfields, minutesAgo(61));
    await chooseSessionPerson(db, session, dana, minutesAgo(60));

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "expired",
    });
  });

  it("returns expired when the session has no created_at", async () => {
    const session = await createSession(whitfields, null);

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "expired",
    });
  });

  it("returns expired when Supabase has ended the session (not_after passed)", async () => {
    const session = await createSession(
      whitfields,
      minutesAgo(10),
      minutesAgo(1),
    );

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "expired",
    });
  });

  it("returns ok when not_after is still in the future", async () => {
    const session = await createSession(
      whitfields,
      minutesAgo(10),
      new Date(NOW.getTime() + 60_000),
    );
    await chooseSessionPerson(db, session, eli, NOW);

    expect((await findSessionPerson(db, session, NOW)).status).toBe("ok");
  });

  it("returns expired when the session belongs to a different user", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, dana, NOW);
    const stranger = await createAccount("13035550142");

    expect(
      await findSessionPerson(
        db,
        { sessionId: session.sessionId, userId: stranger },
        NOW,
      ),
    ).toEqual({ status: "expired" });
  });

  it("returns expired when the session id is unknown", async () => {
    expect(
      await findSessionPerson(
        db,
        { sessionId: randomUUID(), userId: whitfields },
        NOW,
      ),
    ).toEqual({ status: "expired" });
  });

  it("returns no-person when the chosen person was moved to another account", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, eli, NOW);
    const elisOwnPhone = await createAccount("17205550199");
    await db
      .update(people)
      .set({ authUserId: elisOwnPhone })
      .where(eq(people.id, eli));

    expect(await findSessionPerson(db, session, NOW)).toEqual({
      status: "no-person",
    });
  });
});

describe("chooseSessionPerson", () => {
  it("keeps Eli's session as Eli when Dana signs in on another device", async () => {
    const elisPhone = await createSession(whitfields);
    const danasLaptop = await createSession(whitfields);
    await chooseSessionPerson(db, elisPhone, eli, NOW);

    await chooseSessionPerson(db, danasLaptop, dana, NOW);

    const found = await findSessionPerson(db, elisPhone, NOW);
    expect(found.status === "ok" && found.person.id).toBe(eli);
  });

  it("gives Dana's laptop Dana when both Whitfields are signed in", async () => {
    const elisPhone = await createSession(whitfields);
    const danasLaptop = await createSession(whitfields);
    await chooseSessionPerson(db, elisPhone, eli, NOW);

    await chooseSessionPerson(db, danasLaptop, dana, NOW);

    const found = await findSessionPerson(db, danasLaptop, NOW);
    expect(found.status === "ok" && found.person.id).toBe(dana);
  });

  it("replaces the earlier choice when the same session picks again", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, dana, NOW);

    await chooseSessionPerson(db, session, eli, NOW);

    const rows = await db
      .select({ personId: sessionPeople.personId })
      .from(sessionPeople)
      .where(eq(sessionPeople.sessionId, session.sessionId));
    expect(rows).toEqual([{ personId: eli }]);
  });

  it("returns true when the person is linked to the session's account", async () => {
    const session = await createSession(whitfields);

    expect(await chooseSessionPerson(db, session, dana, NOW)).toBe(true);
  });

  it("refuses a person linked to a different account", async () => {
    const session = await createSession(whitfields);
    const other = await createAccount("13035550142");
    const maria = await createPerson("Maria", other, "+13035550142");

    expect(await chooseSessionPerson(db, session, maria, NOW)).toBe(false);
  });

  it("writes no row when it refuses a person from a different account", async () => {
    const session = await createSession(whitfields);
    const other = await createAccount("13035550142");
    const maria = await createPerson("Maria", other, "+13035550142");

    await chooseSessionPerson(db, session, maria, NOW);

    expect(
      await db
        .select()
        .from(sessionPeople)
        .where(eq(sessionPeople.sessionId, session.sessionId)),
    ).toEqual([]);
  });

  it("refuses a person not linked to any account yet", async () => {
    const session = await createSession(whitfields);
    const unlinked = await createPerson("Kevin", null);

    expect(await chooseSessionPerson(db, session, unlinked, NOW)).toBe(false);
  });

  it("refuses a session older than one hour", async () => {
    const session = await createSession(whitfields, minutesAgo(61));

    expect(await chooseSessionPerson(db, session, dana, NOW)).toBe(false);
  });

  it("refuses when the user id doesn't own the session", async () => {
    const session = await createSession(whitfields);
    const stranger = await createAccount("13035550142");

    expect(
      await chooseSessionPerson(
        db,
        { sessionId: session.sessionId, userId: stranger },
        dana,
        NOW,
      ),
    ).toBe(false);
  });

  it("keeps the existing choice when a refused choice targets the same session", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, dana, NOW);
    const other = await createAccount("13035550142");
    const maria = await createPerson("Maria", other, "+13035550142");

    await chooseSessionPerson(db, session, maria, NOW);

    const found = await findSessionPerson(db, session, NOW);
    expect(found.status === "ok" && found.person.id).toBe(dana);
  });
});

describe("foreign keys", () => {
  it("deletes the session's person row when Supabase deletes the session (sign-out)", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, dana, NOW);

    await db.delete(authSessions).where(eq(authSessions.id, session.sessionId));

    expect(
      await db
        .select()
        .from(sessionPeople)
        .where(eq(sessionPeople.sessionId, session.sessionId)),
    ).toEqual([]);
  });

  it("deletes the session's person row when the person is deleted", async () => {
    const session = await createSession(whitfields);
    await chooseSessionPerson(db, session, eli, NOW);

    await db.delete(people).where(eq(people.id, eli));

    expect(
      await db
        .select()
        .from(sessionPeople)
        .where(eq(sessionPeople.sessionId, session.sessionId)),
    ).toEqual([]);
  });

  it("keeps the people but unlinks them when their sign-in account is deleted", async () => {
    await db.delete(authUsers).where(eq(authUsers.id, whitfields));

    const rows = await db
      .select({ authUserId: people.authUserId })
      .from(people)
      .where(inArray(people.id, [dana, eli]));
    expect(rows).toEqual([{ authUserId: null }, { authUserId: null }]);
  });

  it("refuses a session_people row for a session Supabase doesn't have", async () => {
    await expect(
      db
        .insert(sessionPeople)
        .values({ sessionId: randomUUID(), personId: dana }),
    ).rejects.toMatchObject({
      cause: { constraint_name: "session_people_session_id_sessions_id_fk" },
    });
  });
});
