import { expect, test, type Page } from "@playwright/test";
import { Temporal } from "temporal-polyfill";

// Against the fake clubs (seeded by global-setup). Tomorrow, not today:
// late in the day, today may have no times left.
function tomorrow(): string {
  return Temporal.Now.plainDateISO("America/Denver")
    .add({ days: 1 })
    .toString();
}

async function openTimes(page: Page, query: string) {
  await page.goto(`/times?date=${tomorrow()}&${query}`);
}

/** React Aria hides the real radio input, so tap its visible text. */
function pill(page: Page, text: RegExp) {
  return page
    .getByRole("radiogroup", { name: "Time", exact: true })
    .getByText(text);
}

type Filter = "Sport" | "Length" | "Time of day";

/** Phones get a row of dropdowns; tablets and desktops get pills. */
function onPhone(): boolean {
  return test.info().project.name === "phone";
}

/** Time of day is a dropdown at every size; sport and length only on phones. */
function isDropdown(filter: Filter): boolean {
  return onPhone() || filter === "Time of day";
}

async function choose(page: Page, filter: Filter, option: string) {
  if (isDropdown(filter)) {
    await page.getByRole("button", { name: new RegExp(`${filter}$`) }).click();
    await page.getByRole("option", { name: new RegExp(`^${option}`) }).click();
  } else {
    await page
      .getByRole("radiogroup", { name: filter, exact: true })
      .getByText(option)
      .click();
  }
}

async function expectChosen(page: Page, filter: Filter, option: string) {
  if (isDropdown(filter)) {
    // Its button shows the value, whatever names it.
    await expect(
      page.getByRole("button", { name: new RegExp(`${filter}$`) }),
    ).toContainText(option);
  } else {
    await expect(
      page
        .getByRole("radiogroup", { name: filter, exact: true })
        .getByRole("radio", { name: new RegExp(`^${option}`) }),
    ).toBeChecked();
  }
}

test.describe("time list", () => {
  test("home page's Book a court opens the time list", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Book a court" }).first().click();

    await expect(page).toHaveURL(/\/times$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Book a court" }),
    ).toBeVisible();
  });

  test("lists tennis times as 60-minute choices", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await expect(
      page.getByRole("radio", { name: /^Morning, .* 60 minutes$/ }).first(),
    ).toBeAttached();
  });

  test("offers a Book button for the time picked", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await pill(page, /^8:00.AM$/).click();

    await expect(
      page.getByRole("link", { name: /^Book 8:00–9:00.AM$/ }),
    ).toHaveAttribute("href", /^\/book\?sport=tennis&start=.+&end=.+/);
  });

  test("asks for a time before booking", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await expect(
      page.getByRole("button", { name: "Pick a time" }),
    ).toBeDisabled();
  });

  test("shows tennis's one length, 60 minutes, as fixed", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    const length = onPhone()
      ? page.getByRole("button", { name: "60 min Length" })
      : page
          .getByRole("radiogroup", { name: "Length", exact: true })
          .getByRole("radio", { name: "60 minutes" });
    await expect(length).toBeDisabled();
  });

  test("starts pickleball on 45 minutes", async ({ page }) => {
    await openTimes(page, "sport=pickleball");

    await expectChosen(page, "Length", "45 min");
  });

  test("shows only 90-minute times after picking 90 minutes", async ({
    page,
  }) => {
    await openTimes(page, "sport=pickleball");

    await choose(page, "Length", "90 min");

    await expect(page).toHaveURL(/length=90/);
    await expect(
      page.getByRole("radio", { name: /, 45 minutes$/ }),
    ).toHaveCount(0);
  });

  test("keeps the chosen sport in the URL", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await choose(page, "Sport", "Pickleball");

    await expect(page).toHaveURL(/sport=pickleball/);
  });

  test("shows the sport from the URL as selected", async ({ page }) => {
    await openTimes(page, "sport=pickleball");

    await expectChosen(page, "Sport", "Pickleball");
  });

  test("falls back to today for a date that can't be booked", async ({
    page,
  }) => {
    const today = Temporal.Now.plainDateISO("America/Denver");
    await page.goto("/times?date=1999-01-01&sport=tennis");

    await expect(
      page
        .getByRole("radiogroup", { name: "Day", exact: true })
        .getByRole("radio", {
          name: today.toLocaleString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          }),
        }),
    ).toBeChecked();
  });

  test("shows only evening times after picking Evening", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await choose(page, "Time of day", "Evening");

    const times = page.getByRole("radiogroup", { name: "Time", exact: true });
    await expect(
      times.getByRole("radio", { name: /^Evening, / }).first(),
    ).toBeAttached();
    await expect(
      times.getByRole("radio", { name: /^(Morning|Afternoon), / }),
    ).toHaveCount(0);
  });

  test("keeps the chosen time of day in the URL", async ({ page }) => {
    await openTimes(page, "sport=tennis");

    await choose(page, "Time of day", "Evening");

    await expect(page).toHaveURL(/part=evening/);
  });

  test("keeps the time of day after switching sport", async ({ page }) => {
    await openTimes(page, "sport=tennis&part=evening");

    await choose(page, "Sport", "Pickleball");

    await expect(page).toHaveURL(/sport=pickleball.*part=evening/);
    await expectChosen(page, "Time of day", "Evening");
  });

  test("falls back to any time for a time of day that doesn't exist", async ({
    page,
  }) => {
    await openTimes(page, "sport=tennis&part=night");

    await expectChosen(page, "Time of day", "Any time");
  });

  test("fits a phone screen without sideways scrolling", async ({ page }) => {
    await openTimes(page, "sport=pickleball");
    await expect(
      page.getByRole("radiogroup", { name: "Time", exact: true }),
    ).toBeVisible();

    // Not window.innerWidth: a phone widens its layout viewport to fit
    // wide content, so innerWidth grows along with the page.
    const pageWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    const overflow = pageWidth - page.viewportSize()!.width;
    expect(overflow).toBe(0);
  });
});
