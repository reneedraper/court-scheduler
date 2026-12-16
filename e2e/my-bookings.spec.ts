import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { Temporal } from "temporal-polyfill";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

const TZ = "America/Denver";

/**
 * A tennis hour only this test books. The desktop and phone projects run
 * at once, so each books on its own day; book.spec.ts uses other hours.
 */
function ownTime(testInfo: TestInfo, clock: string) {
  const start = Temporal.Now.plainDateISO(TZ)
    .add({ days: testInfo.project.name === "phone" ? 3 : 2 })
    .toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    })
    .toInstant();
  return `/book?sport=tennis&start=${start}&end=${start.add({ hours: 1 })}`;
}

/** Books the time as a new person; booking also signs them in. */
async function bookAsNewPerson(page: Page, link: string) {
  await page.goto(link);
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill(uniqueLastName());
  await page.getByLabel("Mobile phone").fill(uniquePhone());
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
  await page.getByRole("button", { name: "Verify and book" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Game on." }),
  ).toBeVisible();
}

test.describe("my bookings", () => {
  test("shows a new person's empty list after they sign in there", async ({
    page,
  }) => {
    await page.goto("/my-bookings");
    await page.getByLabel("First name").fill("Pat");
    await page.getByLabel("Last name").fill(uniqueLastName());
    await page.getByLabel("Mobile phone").fill(uniquePhone());
    await page.getByRole("button", { name: "Text me a code" }).click();
    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page.getByText(/^Nothing coming up\./)).toBeVisible();
  });

  test("lists a booking just made as booked", async ({ page }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "16:00"));

    await page.getByRole("link", { name: "My bookings" }).first().click();

    await expect(
      page
        .getByRole("region", { name: "Upcoming" })
        .getByRole("article")
        .getByText("Booked", { exact: true }),
    ).toBeVisible();
  });

  test("moves a cancelled booking to past and cancelled", async ({
    page,
  }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "17:00"));
    await page.goto("/my-bookings");

    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel booking" })
      .click();

    await page.getByText(/^Past and cancelled/).click();
    await expect(
      page.getByRole("article").getByText("Cancelled", { exact: true }),
    ).toBeVisible();
  });

  test("says the booking was cancelled", async ({ page }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "19:00"));
    await page.goto("/my-bookings");

    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel booking" })
      .click();

    await expect(
      page.getByRole("status").filter({ hasText: "Booking cancelled" }),
    ).toBeVisible();
  });

  test("keeps the booking when the person chooses Keep it", async ({
    page,
  }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "18:00"));
    await page.goto("/my-bookings");

    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page.getByRole("button", { name: "Keep it" }).click();

    await expect(
      page.getByRole("region", { name: "Upcoming" }).getByRole("article"),
    ).toHaveCount(1);
  });
});
