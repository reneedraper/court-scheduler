import { expect, test, type Page } from "@playwright/test";
import { Temporal } from "temporal-polyfill";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

// 9:00–10:00 AM in Denver tomorrow. The booking page doesn't check the
// clubs yet, so any future time works here.
function bookLink(): string {
  const start = Temporal.Now.plainDateISO("America/Denver")
    .add({ days: 1 })
    .toZonedDateTime({
      timeZone: "America/Denver",
      plainTime: Temporal.PlainTime.from("09:00"),
    })
    .toInstant();
  const end = start.add({ hours: 1 });
  return `/book?sport=tennis&start=${start}&end=${end}`;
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

  test("says nothing was booked after the code checks out", async ({
    page,
  }) => {
    const lastName = uniqueLastName();
    await page.goto(bookLink());
    await fillDetails(page, {
      lastName,
      phone: uniquePhone(),
      memberId: "20002",
    });

    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Verify and book" }).click();

    await expect(
      page.getByText(
        `You’re signed in as Pat ${lastName}, but booking at the clubs isn’t built yet, so nothing was booked.`,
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

  test("says nothing was booked when a signed-in person confirms", async ({
    page,
  }) => {
    const lastName = uniqueLastName();
    await signIn(page, lastName);
    await page.goto(bookLink());

    await page.getByRole("button", { name: "Book it" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Not booked yet" }),
    ).toBeVisible();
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
