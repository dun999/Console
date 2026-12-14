import { test, expect, type Page } from "@playwright/test";

async function preview(page: Page) {
  await page.goto("/app");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Open wallet" }).click();
}

for (const width of [320, 390, 768, 1440, 1920])
  test("Market selector and layout at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 850 : 960 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const name of ["Solana", "Bitcoin", "USD Coin", "Jupiter"]) {
      await page.getByRole("button", { name: new RegExp("^" + name) }).click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      const size = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(size).toBeLessThanOrEqual(width);
      if (await page.locator(".price strong").count())
        await expect(
          page.getByText("Data provided by CoinGecko"),
        ).toBeVisible();
      else
        await expect(page.locator(".price")).toContainText(
          /unavailable|Updating/,
        );
    }
    await page.getByRole("button", { name: "Next asset" }).click();
    await expect(page.getByRole("heading", { name: "Solana" })).toBeVisible();
  });
test("language persists when opening the app from a landing tab", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /switch to Indonesian/i }).click();
  await expect(page.getByText("Buka dompet")).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Menu utama" });
  await menu.getByRole("button", { name: "Patungan" }).click();
  await expect(page.getByRole("heading", { name: "Patungan" })).toBeVisible();
  await menu.getByRole("button", { name: "Dompet" }).click();
  await expect(page.getByRole("heading", { name: "Dompetmu" })).toBeVisible();
  await expect(page).toHaveURL("/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Buka aplikasi" })
    .click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByLabel("Nama pengguna")).toBeVisible();
  await page.getByRole("button", { name: "Lewati dulu" }).click();
  await page.getByRole("button", { name: "Buka dompet" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Menu aplikasi" })
      .getByRole("button", { name: "Dompet" }),
  ).toBeVisible();
});
test("private routes require a token", async ({ request }) => {
  expect(
    (await request.patch("/api/me/mode", { data: { mode: "degen" } })).status(),
  ).toBe(401);
  for (const endpoint of [
    "portfolio",
    "orders",
    "contacts",
    "pools",
    "activity",
    "cron/sync-orders",
  ]) {
    const result = await request.get("/api/" + endpoint);
    expect(result.status()).toBe(401);
  }
});
test("public prices use a restricted set and exclude account data", async ({
  request,
}) => {
  const res = await request.get("/api/public/markets?ids=not-supported");
  if (res.status() === 503) {
    expect(await res.json()).toHaveProperty("error");
    return;
  }
  expect(res.ok()).toBeTruthy();
  const data = await res.json();
  expect(data.length).toBeGreaterThan(0);
  for (const item of data) {
    expect([
      "solana",
      "usd-coin",
      "coinbase-wrapped-btc",
      "jupiter-exchange-solana",
    ]).toContain(item.id);
    expect(item.value).toBeGreaterThan(0);
    expect(item.source).toBe("coingecko");
    expect(item).not.toHaveProperty("address");
  }
});

test("the asset picker supports arrow keys and wraps both ways", async ({
  page,
}) => {
  await page.goto("/");
  const sol = page.getByRole("button", { name: "Solana SOL" });
  await sol.focus();
  await sol.press("ArrowLeft");
  await expect(
    page.getByRole("button", { name: "Jupiter JUP" }),
  ).toHaveAttribute("aria-pressed", "true");
  await sol.press("ArrowRight");
  await expect(sol).toHaveAttribute("aria-pressed", "true");
});

test("landing tabs switch in place and preserve the selected market", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("button", { name: "Bitcoin cbBTC" }).click();
  const menu = page.getByRole("navigation", { name: "Main menu" });
  const historyLength = await page.evaluate(() => history.length);
  for (const [tab, heading, theme] of [
    ["Wallet", "Your wallet", "plum"],
    ["Patungan", "Patungan", "sage"],
    ["Invest", "Invest", "cocoa"],
    ["Ask", "Ask conSOLe", "peach"],
    ["Markets", "Bitcoin", "cocoa"],
  ]) {
    const button = menu.getByRole("button", { name: tab, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL("/");
    await expect(page.locator(".market")).toHaveAttribute("data-theme", theme);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await page.getByRole("link", { name: "Open wallet" }).click();
  await expect(page).toHaveURL("/app");
});

test("former screen links lead to the shared app", async ({ request }) => {
  for (const path of [
    "/wallet",
    "/home",
    "/invest",
    "/patungan",
    "/agent",
    "/send",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/app");
  }
});

test("guests can browse and draft without sending a private request", async ({
  page,
  request,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires local guest access",
  );
  const privateRequests: string[] = [];
  page.on("request", (req) => {
    const { pathname } = new URL(req.url());
    if (pathname.startsWith("/api/") && !pathname.startsWith("/api/public/"))
      privateRequests.push(pathname);
  });
  await preview(page);
  const menu = page.getByRole("navigation", { name: "App menu" });
  const heading = (name: string) =>
    page.getByRole("heading", { name, exact: true, level: 1 });
  const open = async (name: string) => {
    await menu.getByRole("button", { name, exact: true }).click();
    await expect(page).toHaveURL("/app");
  };
  await expect(heading("Your wallet")).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByLabel("Amount").fill("50000");
  await expect(page.getByText(/≈.*USDC/)).toBeVisible();
  await expect(page).toHaveURL("/app");
  await open("Patungan");
  await page.getByRole("button", { name: "New pool" }).click();
  await expect(page.getByLabel("What are you saving for?")).toBeVisible();
  await expect(page).toHaveURL("/app");
  await open("Invest");
  await page.getByRole("button", { name: /Solana SOL/ }).click();
  await expect(page.getByRole("img", { name: /Price range/ })).toBeVisible({
    timeout: 15000,
  });
  await expect(page).toHaveURL("/app");
  await page.goBack();
  await expect(heading("Invest")).toBeVisible();
  await page.goForward();
  await expect(heading("Solana")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading("Invest")).toBeVisible();
  await open("Ask");
  await expect(page.locator(".chat-examples button")).toHaveCount(5);
  await page.getByRole("button", { name: "What is the price of SOL?" }).click();
  const log = page.getByRole("log");
  await expect(log.getByText(/SOL · Rp/)).toBeVisible({ timeout: 12000 });
  await log.getByRole("button", { name: "GT score" }).click();
  await expect(log.getByText(/Wrapped SOL · GT Score/)).toBeVisible({
    timeout: 12000,
  });
  const composer = page.getByRole("textbox", { name: "Message conSOLe" });
  await composer.fill("How did USDC move?");
  await composer.press("Enter");
  await expect(log.getByText(/USDC · Rp/)).toBeVisible();
  await expect(page.locator(".chat-turn")).toHaveCount(3);
  await open("Wallet");
  await open("Ask");
  await expect(page.locator(".chat-turn")).toHaveCount(3);
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.locator(".chat-turn")).toHaveCount(0);
  await page.getByRole("button", { name: "Show Solana pools" }).click();
  await expect(log.locator(".chat-result").first()).toBeVisible({
    timeout: 13000,
  });
  await open("Wallet");
  await expect(heading("Your wallet")).toBeVisible();
  expect(privateRequests).toEqual([]);
  for (const path of [
    "tx/submit",
    "tx/transfer",
    "agent/plan",
    "pools",
    "gifts",
    "swap/quote",
    "me",
  ]) {
    expect((await request.post("/api/" + path, { data: {} })).status()).toBe(
      401,
    );
  }
  expect(
    (
      await request.get("/api/public/chart?asset=unknown&currency=idr")
    ).status(),
  ).toBe(400);
});

test("a short phone keeps Indonesian chat follow-ups and the composer above navigation", async ({
  page,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires live guest preview",
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/app");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: /switch to Indonesian/i }).click();
  await tap("Lewati dulu");
  await tap("Buka dompet");
  await tap("Tanya");
  await tap("Berapa harga SOL?");
  await tap("Cari pool");
  const turns = page.locator(".chat-turn");
  await expect(turns).toHaveCount(2);
  await expect(turns.last().locator(".chat-result").first()).toContainText(
    "Likuiditas",
    { timeout: 15000 },
  );
  const log = page.locator(".chat-log");
  expect(
    await log.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  const composer = await page.locator(".composer").boundingBox();
  const nav = await page.locator(".app-nav").boundingBox();
  expect(composer!.y + composer!.height).toBeLessThan(nav!.y);
  await tap("Obrolan baru");
  await expect(turns).toHaveCount(0);
  await expect(page.getByText("Tampilkan pool Solana")).toBeVisible();
});

test("public market endpoints reject malformed addresses, paths and out-of-range filters", async ({
  request,
}) => {
  for (const query of [
    "topic=security&id=xx",
    "topic=poolHistory&id=invalid",
    "topic=poolHistory&id=So11111111111111111111111111111111111111112&days=365",
    "topic=liquidity&id=../pool",
    "topic=coin&id=../key",
    "topic=history&id=solana&days=9999",
    "topic=pools&network=unknown",
    "topic=pools&network=eth",
    "topic=security&id=0x0000000000000000000000000000000000000000",
    "topic=coin&id=0x0000000000000000000000000000000000000000",
    "topic=feed&mode=degen&q=0x0000000000000000000000000000000000000000",
    "topic=pools&mode=degen&q=0x0000000000000000000000000000000000000000",
    "topic=feed&page=0",
    "topic=feed&mode=unknown",
  ]) {
    const res = await request.get("/api/public/explore?" + query);
    expect(res.status()).toBe(400);
  }
});

test("discovery modes, token brief and DEX research work before sign-in", async ({
  page,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires live guest preview",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const tokens = page.locator(".token-line");
  await preview(page);
  await expect(page).toHaveTitle("conSOLe");
  const modeButton = page.getByRole("button", { name: /Change mode/ });
  const changeMode = async (mode: string) => {
    await tap("Settings");
    await modeButton.click();
    await page.getByRole("radio", { name: mode }).click();
    await tap("Save mode");
    await expect(modeButton).toHaveText(mode);
    await tap("Back");
    await expect(page.locator(".mode-label")).toHaveText(mode);
  };
  await expect(modeButton).toHaveCount(0);
  await expect(page.locator(".mode-label")).toHaveText("Balanced");
  await expect(tokens).toHaveCount(5, { timeout: 12000 });
  await tap("All markets");
  await expect(modeButton).toHaveCount(0);
  await expect(tokens).toHaveCount(25, { timeout: 12000 });
  await changeMode("Safe");
  await expect(tokens).toHaveCount(3);
  await page.reload();
  await expect(page.locator(".mode-label")).toHaveText("Safe");
  await expect(page.getByText("Ethereum", { exact: true })).toHaveCount(0);
  await expect(tokens).toHaveCount(3);
  await tap("ETFs");
  await expect(tokens.filter({ hasText: "SPYX" })).toBeVisible({
    timeout: 13000,
  });
  await tap("Stocks");
  await expect(tokens.filter({ hasText: "AAPLX" })).toBeVisible({
    timeout: 12000,
  });
  await tap("Pools");
  await expect(page.locator(".pool-line").first()).toBeVisible({
    timeout: 13000,
  });
  await expect(page.locator("select")).toHaveCount(0);
  const exchange = page.getByRole("button", { name: /^Exchange ·/ });
  await exchange.click();
  const menu = page.getByRole("dialog", { name: "Exchange" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "All DEXs" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).not.toBeVisible();
  await expect(exchange).not.toHaveText("All DEXs");
  await exchange.click();
  await tap("All DEXs");
  await page.getByRole("button", { name: /Sort this page/ }).click();
  await tap("Liquidity");
  await page.locator(".pool-line").first().click();
  await expect(page.locator(".pool-heading")).toBeVisible({ timeout: 10000 });
  expect(
    await page.locator(".pool-heading").evaluate((el) => {
      const logos = el.querySelectorAll(".token-logo");
      return (
        logos.length === 2 &&
        logos[1].getBoundingClientRect().right <
          el.querySelector("h1")!.getBoundingClientRect().left
      );
    }),
  ).toBe(true);
  const scrub = page.getByRole("slider", { name: "Inspect price history" });
  await expect(scrub).toBeAttached({ timeout: 12000 });
  const current = await scrub.inputValue();
  await scrub.press("ArrowLeft");
  expect(Number(await scrub.inputValue())).toBe(Number(current) - 1);

  await expect(
    page.getByRole("heading", { name: "Fees & yield" }),
  ).toBeVisible();
  await expect(page.getByText(/does not report LP APY/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Deposit" })).toHaveAttribute(
    "href",
    /^https:\/\/(www\.orca\.so|raydium\.io|www\.meteora\.ag|swap\.pump\.fun)\//,
  );
  await tap("Ask conSOLe");
  await expect(page.getByRole("log")).toBeVisible();
  await tap("Pool analysis");
  await expect(
    page.getByRole("heading", { name: "Fee context" }),
  ).toBeVisible();
  await tap("Back");
  await expect(page.getByRole("log")).toBeVisible();
  await tap("Back");
  await expect(
    page.getByRole("heading", { name: "Fees & yield" }),
  ).toBeVisible();
  await tap("Back");
  await expect(page.getByRole("button", { name: /Sort this page/ })).toHaveText(
    "Liquidity",
  );
  await changeMode("Degen");
  await page.getByRole("searchbox").fill("bonk");
  await expect(
    tokens
      .filter({ has: page.locator(".identity", { hasText: /^BonkBONK/ }) })
      .first(),
  ).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("searchbox").fill("solana");
  await tokens
    .filter({ has: page.locator(".identity", { hasText: /^SolanaSOL/ }) })
    .first()
    .click();
  await expect(page.getByRole("link", { name: "Swap" })).toHaveAttribute(
    "href",
    /^https:\/\/jup\.ag\/swap\?buy=So111/,
  );
  await tap("Ask conSOLe");
  await tap("Full analysis");
  await expect(page.getByRole("meter", { name: "GT Score" })).toBeVisible({
    timeout: 10000,
  });
  await expect(
    page.getByRole("heading", { name: "CoinGecko Insights" }),
  ).toBeVisible();
  await expect(page.getByText(/SOL is trading at/)).toBeVisible();
  await expect(page).toHaveURL("/app");
});

test("a first visit requires setup, supports a sliding choice and saves a local preview", async ({
  page,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires local guest access",
  );
  await page.setViewportSize({ width: 320, height: 568 });
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/app");
  const handle = page.getByRole("textbox", { name: "Handle" });
  await expect(handle).toBeVisible();
  await expect(page.locator(".app-nav")).toHaveCount(0);
  await handle.fill("admin");
  await tap("Continue");
  await expect(page.locator(".setup").getByRole("alert")).toContainText(
    "reserved",
  );
  await handle.fill("@Nadia");
  await expect(handle).toHaveValue("nadia");
  await tap("Continue");
  const choice = (name: string) => page.getByRole("radio", { name });
  await expect(choice("Balanced")).toBeChecked();
  await choice("Balanced").press("ArrowRight");
  await expect(choice("Degen")).toBeChecked();
  const rail = await page.getByRole("radiogroup").boundingBox();
  if (!rail) throw new Error("Missing selector");
  await page.mouse.move(rail.x + rail.width - 25, rail.y + 22);
  await page.mouse.down();
  await page.mouse.move(rail.x + 25, rail.y + 22, { steps: 10 });
  await page.mouse.up();
  await expect(choice("Safe")).toBeChecked();
  await expect(page.locator(".app-nav")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open wallet" }),
  ).toBeInViewport({ ratio: 1 });
  await tap("Open wallet");
  await expect(page.getByText("@nadia · Guest")).toBeVisible();
  await expect(page.locator(".app-nav")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".app-nav button")).toHaveCount(4);
  expect(
    await page
      .locator(".app-nav button")
      .evaluateAll((nodes) =>
        nodes.every(
          (node) => node.clientHeight >= 44 && node.clientWidth >= 44,
        ),
      ),
  ).toBe(true);
  await page.reload();
  await expect(page.getByText("@nadia · Guest")).toBeVisible();
  await tap("Settings");
  await page.getByRole("button", { name: /Change mode/ }).click();
  await choice("Degen").click();
  await tap("Back");
  await expect(page.getByRole("button", { name: /Change mode/ })).toHaveText(
    "Safe",
  );
  await tap("Reset guest setup");
  await expect(handle).toHaveValue("");
  await tap("Skip for now");
  await tap("Open wallet");
  await expect(
    page.getByRole("heading", { name: "Your wallet" }),
  ).toBeVisible();
  await expect(page).toHaveURL("/app");
});

test("the short phone layout keeps the full picker onscreen even if coin images fail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("https://coin-images.coingecko.com/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".picker")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".picker .token-logo svg")).toHaveCount(4);
  await expect(page.locator(".picker img")).toHaveCount(0);
});

test("the active mode and bottom indicator move with their selection and respect reduced motion", async ({
  page,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires local guest access",
  );
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/app");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("radio", { name: "Degen" }).click();
  const offset = (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const style = getComputedStyle(el, "::before");
      return new DOMMatrix(style.transform).m41 / parseFloat(style.width);
    });
  await expect.poll(() => offset(".mode-rail")).toBeCloseTo(2);
  await page.getByRole("button", { name: "Open wallet" }).click();
  await page
    .locator(".app-nav")
    .getByRole("button", { name: "Patungan" })
    .click();
  await expect.poll(() => offset(".app-nav")).toBeCloseTo(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .locator(".app-nav")
    .getByRole("button", { name: "Invest" })
    .click();
  expect(await offset(".app-nav")).toBeCloseTo(2);
  expect(
    await page
      .locator(".app-nav")
      .evaluate((el) => getComputedStyle(el, "::before").transitionDuration),
  ).toBe("0s");
});

test("the app frame, coin rims, Settings and custom pickers share the matte palette", async ({
  page,
}) => {
  test.skip(
    process.env.LOCAL_GUEST_ACCESS !== "1",
    "Requires local guest access",
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await preview(page);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
  await expect(page.locator(".app-nav")).toHaveCSS(
    "background-color",
    "rgb(25, 25, 27)",
  );
  const first = page.locator(".token-logo").first();
  await expect(first).toBeVisible({ timeout: 12000 });
  expect(
    await first.evaluate(
      (el) => getComputedStyle(el, "::after").borderTopStyle,
    ),
  ).toBe("solid");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Display currency/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveCSS("background-color", "rgb(203, 186, 215)");
  await sheet.getByRole("button", { name: "USD" }).click();
  await expect(sheet).not.toBeVisible();
  await page.getByRole("button", { name: /Language/ }).click();
  await sheet.getByRole("button", { name: "Indonesia" }).click();
  await expect(page.getByRole("heading", { name: "Pengaturan" })).toBeVisible();
  await page.getByRole("button", { name: "Kembali" }).click();
  await expect(page.locator(".values").first()).toContainText("$", {
    timeout: 12000,
  });
});

test("Ask drafts a pool, a SOL payment and an adjustable allocation without private calls", async ({
  page,
  request,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  const privateRequests: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && !path.startsWith("/api/public/"))
      privateRequests.push(path);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const say = async (text: string) => {
    const field = page.getByRole("textbox", { name: "Message conSOLe" });
    await field.fill(text);
    await field.press("Enter");
  };
  await preview(page);
  await tap("Patungan");
  await page.getByRole("button", { name: /Create with Ask/ }).click();
  await expect(page.getByRole("log")).toContainText("How much?");
  await say("$100");
  await tap("3 months · Invite @abian");
  const last = page.locator(".chat-turn").last();
  await expect(last).toContainText("Create Patungan");
  await expect(last).toContainText("@abian");
  await expect(last).toContainText("My wallet");
  await expect(last).toContainText("USDC");
  await tap("New chat");
  await tap("Send $2 to @abian");
  await expect(last).toContainText(/0\.\d+ SOL/);
  expect(
    await last
      .locator(".attribution a")
      .evaluate((n) => getComputedStyle(n, "::before").backgroundImage),
  ).toContain("coingecko.svg");
  await tap("Edit request");
  await expect(page.locator(".composer textarea")).toHaveValue(
    "Send $2 to @abian",
  );
  await say("Send $2");
  await expect(last).toContainText("Who should receive");
  await say("@abian");
  await expect(last).toContainText("They receive");
  for (const selector of [".chat-user", ".chat-response"]) {
    await expect(last.locator(selector)).toHaveCSS(
      "color",
      "rgb(255, 255, 255)",
    );
    await expect(last.locator(selector)).toHaveCSS(
      "background-color",
      "rgb(25, 25, 27)",
    );
  }
  await expect(last).toContainText("0.000005 SOL");
  await last.getByRole("button", { name: "Fee details", exact: true }).click();
  await expect(last).toContainText("Priority fees and account rent");
  await last.getByText("Edit limits", { exact: true }).click();
  await expect(last.getByLabel(/Per action/)).toBeVisible();
  await tap("Cancel");
  await expect(last).toContainText("Cancelled");
  await expect(last.locator(".action-preview")).toHaveCount(0);
  await expect(last.locator(".chat-response")).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await tap("New chat");
  await tap("Allocate $100 conservatively");
  await expect(last).toContainText("$80.00");
  await tap("90% USDC");
  await expect(last).toContainText("$90.00");
  await tap("Settings");
  await page.getByText("Ask spending limits", { exact: true }).click();
  await page.getByLabel(/Per action/).fill("1");
  await tap("Save limits");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await tap("Back");
  await say("Send $2 to @abian");
  await expect(last).toContainText("Above your Ask limit");
  await expect(
    page.getByRole("button", { name: /Confirm and sign|Review transaction/ }),
  ).toHaveCount(0);
  expect(privateRequests).toEqual([]);
  expect(
    (
      await request.patch("/api/agent/limits", {
        data: { perAction: 100, daily: 300 },
      })
    ).status(),
  ).toBe(401);
  expect(
    (await request.post("/api/agent/execute-step", { data: {} })).status(),
  ).toBe(401);
});
