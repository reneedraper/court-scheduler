// Runs against the Supabase local stack (npm run db:start), never the
// hosted database.
import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { authUsers } from "@/db/auth-schema";
import { devCodes, people } from "@/db/schema";
import * as schema from "@/db/schema";

import { CODE_LIFETIME_MS, devPanelSender, takeDevCode } from "./code-sender";
import { linkPersonAtSignIn, signInLockKey } from "./link-person";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 5, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

// Fake 555 numbers only used by this file.
const PHONE = "+17205550188";
const OTHER_PHONE = "+17205550189";
const NOW = new Date("2026-12-16T18:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);

afterEach(async () => {
  await db
    .delete(devCodes)
    .where(inArray(devCodes.phoneE164, [PHONE, OTHER_PHONE]));
});
afterAll(() => sql.end());

describe("dev panel codes", () => {
  it("returns the stored code to the first taker", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");

    expect(await takeDevCode(db, PHONE, NOW)).toBe("123456");
  });

  it("returns null the second time, so only one browser sees the code", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");
    await takeDevCode(db, PHONE, NOW);

    expect(await takeDevCode(db, PHONE, NOW)).toBeNull();
  });

  it("returns the newest code after a resend", async () => {
    const sender = devPanelSender(db, () => NOW);
    await sender.send(PHONE, "111111");

    await sender.send(PHONE, "222222");

    expect(await takeDevCode(db, PHONE, NOW)).toBe("222222");
  });

  it("returns null once the code has expired", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");

    expect(await takeDevCode(db, PHONE, later(CODE_LIFETIME_MS))).toBeNull();
  });

  it("returns the code one second before it expires", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");

    expect(await takeDevCode(db, PHONE, later(CODE_LIFETIME_MS - 1000))).toBe(
      "123456",
    );
  });

  it("deletes an expired code when someone tries to take it", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");

    await takeDevCode(db, PHONE, later(CODE_LIFETIME_MS));

    expect(
      await db.select().from(devCodes).where(eq(devCodes.phoneE164, PHONE)),
    ).toEqual([]);
  });

  it("never hands one phone's code to another phone", async () => {
    await devPanelSender(db, () => NOW).send(PHONE, "123456");

    expect(await takeDevCode(db, OTHER_PHONE, NOW)).toBeNull();
  });
});

describe("linkPersonAtSignIn", () => {
  let account: string;
  let personIds: string[];

  beforeEach(async () => {
    account = randomUUID();
    personIds = [];
    await db.insert(authUsers).values({ id: account });
  });

  afterEach(async () => {
    await db.delete(people).where(eq(people.phoneE164, PHONE));
    await db.delete(authUsers).where(eq(authUsers.id, account));
  });

  const signIn = async (firstName: string, lastName = "Whitfield") => {
    const id = await linkPersonAtSignIn(db, {
      authUserId: account,
      phone: PHONE,
      firstName,
      lastName,
    });
    personIds.push(id);
    return id;
  };

  const peopleOnPhone = () =>
    db
      .select({
        firstName: people.firstName,
        lastName: people.lastName,
        authUserId: people.authUserId,
      })
      .from(people)
      .where(eq(people.phoneE164, PHONE));

  it("creates a person linked to the account on first sign-in", async () => {
    await signIn("Dana");

    expect(await peopleOnPhone()).toEqual([
      { firstName: "Dana", lastName: "Whitfield", authUserId: account },
    ]);
  });

  it("returns the same person on the next sign-in", async () => {
    const first = await signIn("Dana");

    expect(await signIn("Dana")).toBe(first);
  });

  it("matches the name in any case with extra spaces", async () => {
    const first = await signIn("Dana");

    expect(await signIn("  dANA ", " whitfield")).toBe(first);
  });

  it("stores the tidied name when creating a person", async () => {
    await signIn("  Mary   Ann ", " Whitfield ");

    expect((await peopleOnPhone())[0]).toMatchObject({
      firstName: "Mary Ann",
      lastName: "Whitfield",
    });
  });

  it("creates a second person for a different first name on the same phone", async () => {
    const dana = await signIn("Dana");

    expect(await signIn("Eli")).not.toBe(dana);
  });

  it("links an existing unlinked person with the same phone and name", async () => {
    const [existing] = await db
      .insert(people)
      .values({ firstName: "Dana", lastName: "Whitfield", phoneE164: PHONE })
      .returning({ id: people.id });

    expect(await signIn("Dana")).toBe(existing.id);
  });

  it("sets the account on the unlinked person it reuses", async () => {
    await db
      .insert(people)
      .values({ firstName: "Dana", lastName: "Whitfield", phoneE164: PHONE });

    await signIn("Dana");

    expect(await peopleOnPhone()).toEqual([
      { firstName: "Dana", lastName: "Whitfield", authUserId: account },
    ]);
  });

  it("prefers the person already linked to this account over an unlinked duplicate", async () => {
    const linked = await signIn("Dana");
    await db
      .insert(people)
      .values({ firstName: "Dana", lastName: "Whitfield", phoneE164: PHONE });

    expect(await signIn("Dana")).toBe(linked);
  });

  it("doesn't take over a person linked to a different account", async () => {
    const otherAccount = randomUUID();
    await db.insert(authUsers).values({ id: otherAccount });
    const [theirs] = await db
      .insert(people)
      .values({
        firstName: "Dana",
        lastName: "Whitfield",
        phoneE164: PHONE,
        authUserId: otherAccount,
      })
      .returning({ id: people.id });

    const mine = await signIn("Dana");
    await db.delete(people).where(eq(people.id, theirs.id));
    await db.delete(authUsers).where(eq(authUsers.id, otherAccount));

    expect(mine).not.toBe(theirs.id);
  });

  it("waits for a sign-in in progress on the same phone and reuses the person it created", async () => {
    // Another sign-in holds the phone's lock and has created Dana, but
    // hasn't committed yet.
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let otherId = "";
    const other = sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${signInLockKey(PHONE)}, 0))`;
      const [row] = await tx`
        insert into people (first_name, last_name, phone_e164, auth_user_id)
        values ('Dana', 'Whitfield', ${PHONE}, ${account})
        returning id`;
      otherId = row.id;
      await released;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const mine = signIn("Dana");
    await new Promise((resolve) => setTimeout(resolve, 150));
    release();
    await other;

    expect(await mine).toBe(otherId);
  });
});
