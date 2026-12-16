import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { Temporal } from "temporal-polyfill";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

const TZ = "America/Denver";

/** A tennis hour in Denver, `days` from today. */
function tennisHour(days: number, clock: string) {
  const start = Temporal.Now.plainDateISO(TZ)
    .add({ days })
    .toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    })
    .toInstant();
  return { start, end: start.add({ hours: 1 }) };
}

function linkTo(time: { start: Temporal.Instant; end: Temporal.Instant }) {
  return `/book?sport=tennis&start=${time.start}&end=${time.end}`;
}

/** 9:00–10:00 AM tomorrow: for tests that stop before booking. */
function bookLink(): string {
  return linkTo(tennisHour(1, "09:00"));
}

/**
 * A time only this test books: the fake clubs and our bookings are reset
 * once per run (global setup), and the desktop and phone projects run at
 * once, so each project books on its own day and each test at its own hour.
 */
function ownTime(testInfo: TestInfo, clock: string) {
  return tennisHour(testInfo.project.name === "phone" ? 3 : 2, clock);
}

/** Books every tennis court at both fake clubs, as their front desks would. */
async function frontDeskFillsEveryCourt(time: {
  start: Temporal.Instant;
  end: Temporal.Instant;
}) {
  const northside = ["A-T1", "A-T2"].map((courtId) =>
    fetch("http://127.0.0.1:4101/__fake/front-desk", {
      method: "POST",
      body: JSON.stringify({
        courtId,
        typeId: "tennis",
        start: time.start.toString(),
        memberId: "mb_7d1w5k",
      }),
    }),
  );
  const riverside = [1, 2, 3].map((courtNumber) =>
    fetch("http://127.0.0.1:4102/__fake/front-desk", {
      method: "POST",
      body: JSON.stringify({
        courtNumber,
        activity: "TN",
        start: time.start
          .toZonedDateTimeISO(TZ)
          .toString({ timeZoneName: "never" }),
        length: 60,
        memberNumber: 20002,
      }),
    }),
  );
  const responses = await Promise.all([...northside, ...riverside]);
  for (const response of responses) expect(response.status).toBeLessThan(300);
}

async function fillDetails(
  page: Page,
  details: { lastName: string; phone: string; memberId?: string },
) {
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill(details.lastName);
  await page.getByLabel("Mobile phone").fill(details.phone);
  if (details.memberId !== undefined) {
    await page.getByLabel("Member number (optional)").fill(details.memberId);
  }
  await page.getByRole("button", { name: "Text me a code" }).click();
}

async function signIn(page: Page, lastName: string) {
  await page.goto("/sign-in");
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill(lastName);
  await page.getByLabel("Mobile phone").fill(uniquePhone());
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText(`You’re signed in as Pat ${lastName}`),
  ).toBeVisible();
}

test.describe("booking page", () => {
  test("opens from the time list's Book button", async ({ page }) => {
    const tomorrow = Temporal.Now.plainDateISO("America/Denver").add({
      days: 1,
    });
    await page.goto(`/times?date=${tomorrow}&sport=tennis`);
    await page
      .getByRole("radiogroup", { name: "Time", exact: true })
      .getByText(/^8:00.AM$/)
      .click();

    await page.getByRole("link", { name: /^Book 8:00–9:00.AM$/ }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Who’s playing?" }),
    ).toBeVisible();
  });

  test("names the sport, day and time being booked", async ({ page }) => {
    await page.goto(bookLink());

    await expect(
      page.getByText(/^Tennis · \w+day, \w+ \d+ · 9:00–10:00.AM$/),
    ).toBeVisible();
  });

  test("marks the details for the browser to autofill", async ({ page }) => {
    await page.goto(bookLink());

    await expect(page.getByLabel("First name")).toHaveAttribute(
      "autocomplete",
      "given-name",
    );
    await expect(page.getByLabel("Last name")).toHaveAttribute(
      "autocomplete",
      "family-name",
    );
    await expect(page.getByLabel("Mobile phone")).toHaveAttribute(
      "autocomplete",
      "tel",
    );
  });

  test("texts a code to the number typed", async ({ page }) => {
    const phone = uniquePhone();
    await page.goto(bookLink());

    await fillDetails(page, { lastName: uniqueLastName(), phone });

    await expect(
      page.getByText(
        `We sent a 6-digit code to the number ending in ${phone.slice(-4)}`,
      ),
    ).toBeVisible();
  });

  test("books a court after the code checks out", async ({
    page,
  }, testInfo) => {
    await page.goto(linkTo(ownTime(testInfo, "10:00")));
    await fillDetails(page, {
      lastName: uniqueLastName(),
      phone: uniquePhone(),
    });

    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Verify and book" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Game on." }),
    ).toBeVisible();
  });

  test("names the club it booked and the membership it made", async ({
    page,
  }, testInfo) => {
    await page.goto(linkTo(ownTime(testInfo, "11:00")));
    await fillDetails(page, {
      lastName: uniqueLastName(),
      phone: uniquePhone(),
    });

    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Verify and book" }).click();

    await expect(
      page.getByText(
        /^We created your membership at (Northside Racquet Club|Riverside Sports Center)\.$/,
      ),
    ).toBeVisible();
  });

  test("keeps the details after Change number", async ({ page }) => {
    const lastName = uniqueLastName();
    await page.goto(bookLink());
    await fillDetails(page, { lastName, phone: uniquePhone() });

    await page.getByRole("button", { name: "Change number" }).click();

    await expect(page.getByLabel("Last name")).toHaveValue(lastName);
  });

  test("refuses a member number with spaces inside", async ({ page }) => {
    await page.goto(bookLink());

    await fillDetails(page, {
      lastName: uniqueLastName(),
      phone: uniquePhone(),
      memberId: "mb 7d1w5k",
    });

    await expect(page.getByText(/^Check your member number/)).toBeVisible();
  });

  test("asks a signed-in person only to confirm", async ({ page }) => {
    const lastName = uniqueLastName();
    await signIn(page, lastName);

    await page.goto(bookLink());

    await expect(page.getByText(`Booking as Pat ${lastName}.`)).toBeVisible();
  });

  test("books with one tap when signed in", async ({ page }, testInfo) => {
    await signIn(page, uniqueLastName());
    await page.goto(linkTo(ownTime(testInfo, "12:00")));

    await page.getByRole("button", { name: "Book it" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Game on." }),
    ).toBeVisible();
  });

  test("offers the nearest open times when the front desk took every court", async ({
    page,
  }, testInfo) => {
    const time = ownTime(testInfo, "14:00");
    await signIn(page, uniqueLastName());
    await page.goto(linkTo(time));
    await frontDeskFillsEveryCourt(time);

    await page.getByRole("button", { name: "Book it" }).click();

    await expect(
      page.getByRole("radiogroup", { name: "Time" }).getByText(/^1:00.PM$/),
    ).toBeVisible();
  });

  test("says someone beat them to a time that just went", async ({
    page,
  }, testInfo) => {
    const time = ownTime(testInfo, "15:00");
    await signIn(page, uniqueLastName());
    await page.goto(linkTo(time));
    await frontDeskFillsEveryCourt(time);

    await page.getByRole("button", { name: "Book it" }).click();

    await expect(page.getByText("Someone beat you to it")).toBeVisible();
  });

  test("signs out back to the details form for the same time", async ({
    page,
  }) => {
    await signIn(page, uniqueLastName());
    await page.goto(bookLink());

    await page.getByRole("button", { name: "Not you? Sign out" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Who’s playing?" }),
    ).toBeVisible();
  });

  test("explains a link that doesn't point to a time", async ({ page }) => {
    await page.goto("/book?sport=tennis&start=soon");

    await expect(
      page.getByRole("heading", { level: 1, name: "That link doesn’t work" }),
    ).toBeVisible();
  });

  test("explains a time that has already started", async ({ page }) => {
    await page.goto(
      "/book?sport=tennis&start=2026-01-01T16:00:00Z&end=2026-01-01T17:00:00Z",
    );

    await expect(
      page.getByRole("heading", { level: 1, name: "That time has started" }),
    ).toBeVisible();
  });
});
