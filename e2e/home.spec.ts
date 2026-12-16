import { expect, test } from "@playwright/test";

test.describe("home page", () => {
  test("shows the headline", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: "Two clubs. Many courts." }),
    ).toBeVisible();
  });

  test("offers a way to book a court", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("link", { name: "Book a court" }),
    ).toBeVisible();
  });
});
