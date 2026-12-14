import { test, expect, type Page } from "@playwright/test";

async function openWallet(page: Page) {
  await page.setViewportSize({ width: 320, height: 690 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "conSOLe.guest",
      JSON.stringify({ mode: "safe", handle: null }),
    );
  });
  await page.goto("/app?entry=guest");
  await expect(
    page.getByRole("button", { name: "Financial diary" }),
  ).toBeVisible();
}

test("private diary requires authentication", async ({ request }) => {
  expect((await request.get("/api/diary?month=2026-12")).status()).toBe(401);
});

test("guest diary switches direction, expands payments and handles empty months", async ({
  page,
}) => {
  await openWallet(page);
  await page.getByRole("button", { name: "Financial diary" }).click();
  await expect(page.getByText("Sample data")).toBeVisible();
  await expect(page.locator(".diary-total")).toContainText("Rp2.560.000");
  await page
    .locator(".diary-category summary")
    .filter({ hasText: "Transfers" })
    .click();
  await expect(page.getByText("@bima")).toBeVisible();
  await page.getByRole("tab", { name: "Spending" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Income" })).toBeFocused();
  await expect(page.locator(".diary-total")).toContainText("Rp4.096.000");
  await page.getByRole("button", { name: /Month ·/ }).click();
  await page.locator(".sheet-options button").last().click();
  await expect(
    page.getByText("No matching payments this month."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(
    page.getByRole("button", { name: "Financial diary" }),
  ).toBeVisible();
});

async function call(page: Page, active: boolean) {
  await page.evaluate((active) => {
    window.consoleCallActive = active;
    window.dispatchEvent(new Event("console-call-change"));
  }, active);
}

test("call lock blocks interaction and Escape, survives reload, and waits for an ongoing call", async ({
  page,
}) => {
  await page.clock.install();
  await openWallet(page);
  const dialog = page.getByRole("alertdialog");
  await call(page, true);
  await expect(dialog).toContainText("Call detected");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(21000);
  await expect(dialog).toContainText("Waiting for the call to end");
  await call(page, false);
  await expect(dialog).toBeHidden();
  await call(page, true);
  await call(page, false);
  await page.clock.fastForward(6000);
  await page.reload();
  await expect(dialog).toContainText("Wallet locked");
  await page.clock.fastForward(15000);
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Lock for 20s/ }).click();
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(21000);
  await expect(dialog).toBeHidden();
});

test("browser interruptions are labeled separately and tab focus alone cannot trigger a lock", async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "audioSession", {
      value: Object.assign(new EventTarget(), { state: "inactive" }),
    });
  });
  await openWallet(page);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.evaluate(() => {
    navigator.audioSession!.state = "interrupted";
    navigator.audioSession!.dispatchEvent(new Event("statechange"));
  });
  await expect(page.getByRole("alertdialog")).toContainText(
    "Audio interrupted",
  );
  await page.evaluate(() => {
    navigator.audioSession!.state = "inactive";
    navigator.audioSession!.dispatchEvent(new Event("statechange"));
  });
  await page.clock.fastForward(18000);
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(page.getByRole("alertdialog")).toBeHidden();
});
