import { expect, type Page } from "@playwright/test";

/**
 * A fresh number for each test: Supabase limits how often one number can
 * get a code, and the desktop and phone projects run at the same time.
 * Local stack only, and codes go to the on-screen panel, never a text.
 */
export function uniquePhone(): string {
  const last4 = String(Math.floor(Math.random() * 10_000)).padStart(4, "0");
  const exchange = 200 + Math.floor(Math.random() * 800);
  return `720${exchange}${last4}`;
}

/** A last name nobody else's test uses, so parallel runs don't collide. */
export function uniqueLastName(): string {
  return `Tester${Math.random().toString(36).slice(2, 8)}`;
}

/** The demo panel shows the code instead of texting it. */
export async function codeFromDemoPanel(page: Page): Promise<string> {
  const panel = page.getByText(/Your code is \d{6}/);
  await expect(panel).toBeVisible();
  const text = await panel.textContent();
  return text!.match(/\d{6}/)![0];
}
