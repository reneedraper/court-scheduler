import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { Temporal } from "temporal-polyfill";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

const TZ = "America/Denver";

/**
 * A tennis time only this test books: other specs use days 1 to 3, and
 * the desktop and phone projects each get their own day.
 */
function ownTime(testInfo: TestInfo, clock: string, minutes = 60) {
  const start = Temporal.Now.plainDateISO(TZ)
    .add({ days: testInfo.project.name === "phone" ? 5 : 4 })
    .toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    })
    .toInstant();
  return `/book?sport=tennis&start=${start}&end=${start.add({ minutes })}`;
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
}

test.describe("result screens", () => {
  test("moves focus to the heading once booked", async ({ page }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "08:00"));

    await expect(
      page.getByRole("heading", { level: 1, name: "Game on." }),
    ).toBeFocused();
  });
});

test.describe("guardrails before confirming", () => {
  test("says they already have this time", async ({ page }, testInfo) => {
    const link = ownTime(testInfo, "10:00");
    await bookAsNewPerson(page, link);
    await expect(
      page.getByRole("heading", { level: 1, name: "Game on." }),
    ).toBeVisible();

    await page.goto(link);

    await expect(
      page.getByRole("heading", { level: 1, name: "You’ve got this one" }),
    ).toBeVisible();
  });

  test("says they're booked at an overlapping time", async ({
    page,
  }, testInfo) => {
    await bookAsNewPerson(page, ownTime(testInfo, "13:00"));
    await expect(
      page.getByRole("heading", { level: 1, name: "Game on." }),
    ).toBeVisible();

    await page.goto(ownTime(testInfo, "13:30"));

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "You’re already booked then",
      }),
    ).toBeVisible();
  });
});
