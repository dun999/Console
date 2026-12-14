import { test, expect, type Page } from "@playwright/test";

async function openWallet(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "conSOLe.guest",
      JSON.stringify({ mode: "safe", handle: null }),
    );
  });
  await page.goto("/app?entry=guest");
  await expect(page.getByRole("button", { name: "Gift" })).toBeVisible();
}

test("gift endpoints require authentication", async ({ request }) => {
  const sig = "5".repeat(88);
  expect((await request.get("/api/gifts/" + sig)).status()).toBe(401);
  expect((await request.post("/api/gifts/" + sig + "/reveal")).status()).toBe(
    401,
  );
});

test("guests reach Notifications from the header and gifts ask for an @handle", async ({
  page,
}) => {
  await openWallet(page);
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(
    page.getByRole("heading", { name: "Notifications" }),
  ).toBeVisible();
  await expect(page.getByText(/Gifts from friends/)).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Gift" }).click();
  await expect(page.getByLabel("Recipient")).toHaveAttribute(
    "placeholder",
    "@handle",
  );
  await expect(
    page.getByText(/Gifts go to conSOLe members by @handle/),
  ).toBeVisible();
});
