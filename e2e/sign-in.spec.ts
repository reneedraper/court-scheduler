import { expect, test, type Page } from "@playwright/test";

import { codeFromDemoPanel, uniqueLastName, uniquePhone } from "./people";

async function requestCode(page: Page, lastName: string, phone: string) {
  await page.goto("/sign-in");
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill(lastName);
  await page.getByLabel("Mobile phone").fill(phone);
  await page.getByRole("button", { name: "Text me a code" }).click();
}

test.describe("sign in", () => {
  test("signs in with the code from the demo panel", async ({ page }) => {
    const lastName = uniqueLastName();
    await requestCode(page, lastName, uniquePhone());
    const code = await codeFromDemoPanel(page);

    await page.getByLabel("Code").fill(code);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(
      page.getByText(`You’re signed in as Pat ${lastName}`),
    ).toBeVisible();
  });

  test("names the last four digits the code went to", async ({ page }) => {
    const phone = uniquePhone();
    await requestCode(page, uniqueLastName(), phone);

    await expect(
      page.getByText(
        `We sent a 6-digit code to the number ending in ${phone.slice(-4)}`,
      ),
    ).toBeVisible();
  });

  test("refuses a wrong code and stays on the code step", async ({ page }) => {
    await requestCode(page, uniqueLastName(), uniquePhone());
    const code = await codeFromDemoPanel(page);
    const wrong = code === "000000" ? "111111" : "000000";

    await page.getByLabel("Code").fill(wrong);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(page.getByText("That code didn’t work.")).toBeVisible();
  });

  test("signs in with a member number typed", async ({ page }) => {
    const lastName = uniqueLastName();
    await page.goto("/sign-in");
    await page.getByLabel("First name").fill("Pat");
    await page.getByLabel("Last name").fill(lastName);
    await page.getByLabel("Mobile phone").fill(uniquePhone());
    await page.getByLabel("Member number (optional)").fill("20002");
    await page.getByRole("button", { name: "Text me a code" }).click();

    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await expect(
      page.getByText(`You’re signed in as Pat ${lastName}`),
    ).toBeVisible();
  });

  test("refuses a member number with a space inside", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("First name").fill("Pat");
    await page.getByLabel("Last name").fill(uniqueLastName());
    await page.getByLabel("Mobile phone").fill(uniquePhone());
    await page.getByLabel("Member number (optional)").fill("mb 7d1w5k");
    await page.getByRole("button", { name: "Text me a code" }).click();

    await expect(page.getByText(/^Check your member number/)).toBeVisible();
  });

  test("keeps the typed member number after refusing it", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("First name").fill("Pat");
    await page.getByLabel("Last name").fill(uniqueLastName());
    await page.getByLabel("Mobile phone").fill(uniquePhone());
    await page.getByLabel("Member number (optional)").fill("mb 7d1w5k");
    await page.getByRole("button", { name: "Text me a code" }).click();

    await expect(page.getByLabel("Member number (optional)")).toHaveValue(
      "mb 7d1w5k",
    );
  });

  test("signs out back to the sign-in form", async ({ page }) => {
    await requestCode(page, uniqueLastName(), uniquePhone());
    await page.getByLabel("Code").fill(await codeFromDemoPanel(page));
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    await page.getByRole("button", { name: "Sign out" }).click();

    await expect(
      page.getByRole("button", { name: "Text me a code" }),
    ).toBeVisible();
  });
});
