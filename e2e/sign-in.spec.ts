import { expect, test, type Page } from "@playwright/test";

/**
 * A fresh number for each test: Supabase limits how often one number can
 * get a code, and the desktop and phone projects run at the same time.
 * Local stack only, and codes go to the on-screen panel, never a text.
 */
function uniquePhone(): string {
  const last4 = String(Math.floor(Math.random() * 10_000)).padStart(4, "0");
  const exchange = 200 + Math.floor(Math.random() * 800);
  return `720${exchange}${last4}`;
}

/** A last name nobody else's test uses, so parallel runs don't collide. */
function uniqueLastName(): string {
  return `Tester${Math.random().toString(36).slice(2, 8)}`;
}

async function requestCode(page: Page, lastName: string, phone: string) {
  await page.goto("/sign-in");
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill(lastName);
  await page.getByLabel("Mobile phone").fill(phone);
  await page.getByRole("button", { name: "Text me a code" }).click();
}

/** The demo panel shows the code instead of texting it. */
async function codeFromDemoPanel(page: Page): Promise<string> {
  const panel = page.getByText(/Your code is \d{6}/);
  await expect(panel).toBeVisible();
  const text = await panel.textContent();
  return text!.match(/\d{6}/)![0];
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
