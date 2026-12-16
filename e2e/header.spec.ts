import { expect, test, type Page } from "@playwright/test";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

/** Signs in as a new person on /sign-in. */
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

function siteNav(page: Page) {
  return page.getByRole("navigation", { name: "Site" });
}

test.describe("header", () => {
  test("offers Sign in when signed out", async ({ page }) => {
    await page.goto("/");

    await siteNav(page).getByRole("link", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("names the person signed in", async ({ page }) => {
    const lastName = uniqueLastName();
    await signIn(page, lastName);

    await page.goto("/");

    await expect(siteNav(page)).toContainText(`Pat ${lastName.charAt(0)}.`);
  });

  test("signs out and stays on the same page", async ({ page }) => {
    await signIn(page, uniqueLastName());
    await page.goto("/times?sport=pickleball");

    await siteNav(page).getByRole("button", { name: "Sign out" }).click();

    await expect(
      siteNav(page).getByRole("link", { name: "Sign in" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/times\?sport=pickleball$/);
  });

  test("links to Book a court from My bookings", async ({ page }) => {
    await page.goto("/my-bookings");

    await siteNav(page).getByRole("link", { name: "Book a court" }).click();

    await expect(page).toHaveURL(/\/times$/);
  });
});

test.describe("my bookings sign-out", () => {
  test("shows the sign-in form after Not you? Sign out", async ({ page }) => {
    await signIn(page, uniqueLastName());
    await page.goto("/my-bookings");

    await page.getByRole("button", { name: "Not you? Sign out" }).click();

    await expect(page.getByLabel("Mobile phone")).toBeVisible();
  });
});
