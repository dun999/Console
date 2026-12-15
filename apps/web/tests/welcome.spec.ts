import { test, expect, type Page } from "@playwright/test";

async function preview(page: Page) {
  await page.goto("/app");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Open wallet" }).click();
}

// The AI agent writes Ask's replies. UI tests answer with agent-shaped replies
// built from live public data, and record what the page sent.
type Sent = {
  messages: { role: string; text: string }[];
  lang: string;
  about?: { coin?: string; pool?: string };
  limits?: unknown;
};
async function stubChat(
  page: Page,
  answer: (sent: Sent) => Promise<Record<string, unknown>>,
) {
  const sent: Sent[] = [];
  await page.route("**/api/public/chat", async (route) => {
    const body = route.request().postDataJSON() as Sent;
    sent.push(body);
    await route.fulfill({ json: await answer(body) });
  });
  return sent;
}
// Live CoinGecko data for stubs. A refused request fails here with its reason
// instead of handing an error body to the screen under test.
const publicData = (page: Page, query: string) =>
  page.request.get("/api/public/explore?" + query).then(async (r) => {
    if (!r.ok())
      throw new Error(`${query} returned ${r.status()}: ${await r.text()}`);
    return r.json();
  });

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
    await page.getByRole("button", { name: "Solana SOL" }).click();
    await expect(page.getByRole("heading", { name: "Solana" })).toBeVisible();
  });
test("language persists when continuing as a guest", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /switch to Indonesian/i }).click();
  await page.getByRole("link", { name: "Lanjut sebagai tamu" }).click();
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

test("the landing page has a simple token picker and separate entry actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(
    page.locator(
      ".market .lucide-arrow-up-right, .market .lucide-arrow-down-right",
    ),
  ).toHaveCount(0);
  const picker = page.getByRole("group", { name: "Choose asset" });
  await expect(picker.getByRole("button")).toHaveCount(4);
  const guest = page.getByRole("link", { name: "Continue as guest" });
  await expect(guest).toHaveAttribute("href", "/app?entry=guest");
  const signIn = page.getByRole("link", { name: "Sign in" });
  if (await signIn.count()) {
    await expect(signIn).toHaveAttribute("href", "/app?entry=signin");
    await expect(signIn).toBeInViewport({ ratio: 1 });
  }
  for (const [token, theme] of [
    ["Bitcoin cbBTC", "cocoa"],
    ["USD Coin USDC", "sage"],
    ["Jupiter JUP", "peach"],
    ["Solana SOL", "plum"],
  ]) {
    const button = picker.getByRole("button", { name: token });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button.locator(".token-logo")).toHaveCSS(
      "outline-style",
      "none",
    );
    await expect(page.locator(".market")).toHaveAttribute("data-theme", theme);
    await expect(guest).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL("/");
  }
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
  const sol = await publicData(page, "topic=coin&id=solana&currency=idr");
  const { items } = await publicData(page, "topic=pools&mode=balanced");
  const sent = await stubChat(page, async ({ messages }) =>
    /pool/i.test(messages.at(-1)!.text)
      ? {
          text: "These are the deepest Solana pools.",
          pools: items.slice(0, 2),
        }
      : { text: "SOL is near its weekly low.", coins: [sol] },
  );
  await open("Ask");
  await expect(page.locator(".chat-examples button")).toHaveCount(5);
  await page.getByRole("button", { name: "What is the price of SOL?" }).click();
  const log = page.getByRole("log");
  await expect(log.getByText("SOL is near its weekly low.")).toBeVisible();
  await expect(log.locator(".chat-result")).toContainText("Solana");
  await expect(
    log.getByRole("button", { name: "Full analysis" }),
  ).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Message conSOLe" });
  await composer.fill("How did it move this week?");
  await composer.press("Enter");
  await expect(page.locator(".chat-turn")).toHaveCount(2);
  await expect(page.locator(".chat-turn").last()).toContainText(
    "SOL is near its weekly low.",
  );
  // The agent reads the whole conversation and the token on screen.
  expect(sent[1].messages.map((m) => m.role)).toEqual([
    "user",
    "assistant",
    "user",
  ]);
  expect(sent[1].messages[1].text).toContain("token SOL (solana)");
  expect(sent[1].about).toEqual({ coin: "solana" });
  expect(sent[1]).toMatchObject({ lang: "en", limits: expect.any(Object) });
  await open("Wallet");
  await open("Ask");
  await expect(page.locator(".chat-turn")).toHaveCount(2);
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.locator(".chat-turn")).toHaveCount(0);
  await page.getByRole("button", { name: "Show Solana pools" }).click();
  await expect(log.locator(".chat-result")).toHaveCount(2);
  expect(sent[2].messages).toHaveLength(1);
  await open("Wallet");
  await expect(heading("Your wallet")).toBeVisible();
  expect(privateRequests).toEqual([]);
  for (const path of [
    "tx/submit",
    "tx/transfer",
    "agent/chat",
    "pools",
    "gifts",
    "swap/quote",
    "swap/prepare",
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
  const sol = await publicData(page, "topic=coin&id=solana&currency=idr");
  const { items } = await publicData(page, "topic=pools&mode=balanced");
  const sent = await stubChat(page, async ({ messages }) =>
    /pool/i.test(messages.at(-1)!.text)
      ? {
          text: "Pool SOL dengan likuiditas terdalam.",
          pools: items.slice(0, 3),
        }
      : { text: "SOL turun minggu ini.", coins: [sol] },
  );
  await page.goto("/app");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: /switch to Indonesian/i }).click();
  await tap("Lewati dulu");
  await tap("Buka dompet");
  await tap("Tanya");
  await tap("Berapa harga SOL?");
  await expect(page.getByText("SOL turun minggu ini.")).toBeVisible();
  const field = page.getByRole("textbox", { name: "Pesan untuk conSOLe" });
  await field.fill("Lihat pool-nya");
  await field.press("Enter");
  const turns = page.locator(".chat-turn");
  await expect(turns).toHaveCount(2);
  await expect(turns.last().locator(".chat-result").first()).toContainText(
    "likuiditas",
  );
  expect(sent.map((s) => s.lang)).toEqual(["id", "id"]);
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
  const sent = await stubChat(page, async ({ about }) =>
    about?.pool
      ? {
          text: "This pool trades several times its depth each day.",
          pools: [await publicData(page, "topic=pool&id=" + about.pool)],
        }
      : {
          text: "SOL is near its weekly low.",
          coins: [
            await publicData(page, "topic=coin&currency=idr&id=" + about?.coin),
          ],
        },
  );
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
  await expect(page.getByRole("tab", { name: "Tokens" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "Pools" })).toBeVisible();
  await expect(tokens).toHaveCount(0);
  await tap("Invest");
  await expect(page.locator(".mode-label")).toHaveText("Balanced");
  await expect(modeButton).toHaveCount(0);
  await expect(tokens).toHaveCount(25, { timeout: 12000 });
  // Safe keeps the first 10 Solana coins after its filters, Balanced 25.
  await changeMode("Safe");
  await expect(tokens).toHaveCount(10);
  await page.reload();
  await expect(page.locator(".mode-label")).toHaveText("Safe");
  await expect(page.getByText("Ethereum", { exact: true })).toHaveCount(0);
  await expect(tokens).toHaveCount(10);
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
  await expect(page.getByRole("link", { name: "Swap" })).toHaveCount(0);
  await tap("Swap");
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { name: "Swap" })).toBeVisible();
  await page.getByLabel("You pay").fill("2");
  await expect(page.getByText("Minimum received")).toBeVisible({
    timeout: 12000,
  });
  await expect(page.locator("output")).toHaveText(/^0[.]\d+$/);
  await tap("Reverse pair");
  await expect(page.locator(".swap-token").first()).toHaveText("SOL");
  await expect(
    page.getByRole("button", { name: "Confirm and sign" }),
  ).toHaveCount(0);
  await expect(page.locator('a[href*="jup.ag"]')).toHaveCount(0);
  await tap("Back");
  await expect(
    page.getByRole("heading", { name: "Solana", exact: true }),
  ).toBeVisible();
  await tap("Ask conSOLe");
  await tap("Full analysis");
  expect(sent[0].about?.pool).toBeTruthy();
  expect(sent.at(-1)).toMatchObject({
    about: { coin: "solana" },
    messages: expect.arrayContaining([{ role: "user", text: "Analyze SOL" }]),
  });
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

test("theme follows the wallet across tabs and reloads, leaving setup and public colors intact", async ({
  page,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  await page.setViewportSize({ width: 320, height: 568 });
  const app = page.locator(".shell");
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const choice = (name: string) => page.getByRole("radio", { name });
  await preview(page);
  await expect(app).toHaveAttribute("data-tone", "monochrome");
  await expect(page.locator(".wallet-card")).toHaveCSS(
    "background-color",
    "rgb(25, 25, 27)",
  );
  await tap("Settings");
  await expect(choice("Monochrome")).toBeChecked();
  await choice("Monochrome").press("ArrowRight");
  await expect(choice("Purple")).toBeChecked();
  for (const [theme, color] of [
    ["Purple", "rgb(105, 54, 205)"],
    ["Orange", "rgb(187, 70, 12)"],
    ["Blue", "rgb(23, 90, 203)"],
    ["Green", "rgb(0, 117, 85)"],
  ]) {
    await choice(theme).check();
    await expect(page.locator(".app-nav [aria-current]")).toHaveCSS(
      "color",
      color,
    );
  }
  await page.getByRole("button", { name: /Change mode/ }).click();
  await expect(app).toHaveAttribute("data-tone", "green");
  await tap("Back");
  for (const tab of ["Patungan", "Invest", "Ask", "Wallet"]) {
    await tap(tab);
    await expect(app).toHaveAttribute("data-tone", "green");
    await expect(app).toHaveCSS("background-color", "rgb(255, 255, 255)");
  }
  await page.reload();
  await expect(page.locator(".wallet-card")).toHaveCSS(
    "background-color",
    "rgb(0, 117, 85)",
  );
  await tap("Settings");
  await expect(choice("Green")).toBeChecked();
  await tap("Reset guest setup");
  await expect(app).toHaveAttribute("data-theme", "plum");
  await tap("Skip for now");
  await choice("Safe").click();
  await expect(app).toHaveAttribute("data-theme", "sage");
  await page.goto("/");
  await expect(page.locator(".market")).toHaveAttribute("data-theme", "plum");
});

test("wallet separates tokens and pools and keeps public lookup optional", async ({
  page,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  await page.route("**/api/public/portfolio", (route) => {
    const { section } = route.request().postDataJSON();
    requests.push(section);
    return route.fulfill({
      json:
        section === "portfolio"
          ? {
              total: 50000,
              holdings: [
                {
                  name: "Solana",
                  symbol: "SOL",
                  amount: "0.05",
                  mint: "sol",
                  value: 50000,
                },
              ],
            }
          : section === "performance"
            ? {
                currency: "idr",
                windows: [{ days: 7, then: 40000, now: 50000, change: 25 }],
              }
            : {
                patungan: [],
                missing: [],
                liquidity: [
                  {
                    id: "test-pool",
                    address: "pool",
                    name: "SOL / USDC",
                    venue: "DLMM",
                    balance: 200,
                    fees: 2,
                  },
                ],
              },
    });
  });
  await preview(page);
  const tab = (name: string) => page.getByRole("tab", { name });
  const panel = page.getByRole("tabpanel");
  const lookup = page.getByRole("button", { name: "View a public wallet" });
  await expect(page.getByLabel("Solana address")).toBeHidden();
  await expect(panel).toContainText("No tokens yet");
  await tab("Tokens").press("ArrowRight");
  await expect(tab("Pools")).toBeFocused();
  await expect(panel).toContainText("No pool positions yet");
  await expect(panel).not.toContainText("No tokens yet");
  await tab("Tokens").click();
  await lookup.click();
  await page.keyboard.press("Escape");
  await expect(lookup).toBeFocused();
  expect(requests).toEqual([]);
  await lookup.click();
  await page
    .getByLabel("Solana address")
    .fill("So11111111111111111111111111111111111111112");
  await page.getByRole("button", { name: "View portfolio" }).click();
  await expect(panel).toContainText("0.05 SOL");
  await expect(panel).not.toContainText("Meteora");
  // Holdings and their 7-day change load now. Pool positions wait for Pools.
  await expect(page.locator(".performance")).toContainText("7d");
  expect([...requests].sort()).toEqual(["performance", "portfolio"]);
  await tab("Pools").click();
  await expect(panel).toContainText("Meteora DLMM");
  await expect(panel).not.toContainText("0.05 SOL");
  await tab("Tokens").click();
  await expect(panel).toContainText("0.05 SOL");
  await expect(panel).not.toContainText("Meteora");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(panel).toContainText("No tokens yet");
});

test("a long rupiah balance fits the themed wallet card on a narrow phone", async ({
  page,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("**/api/public/portfolio", (route) =>
    route.fulfill({
      json:
        route.request().postDataJSON().section === "portfolio"
          ? { total: 1234567890987, holdings: [] }
          : { patungan: [], liquidity: [], missing: [] },
    }),
  );
  await preview(page);
  await page.getByRole("button", { name: "View a public wallet" }).click();
  await page
    .getByLabel("Solana address")
    .fill("So11111111111111111111111111111111111111112");
  await page.getByRole("button", { name: "View portfolio" }).click();
  const balance = page.locator(".hero-balance h1");
  await expect(balance).toHaveText("Rp1.234.567.890.987");
  await page.evaluate(() => document.fonts.ready);
  expect(
    await balance.evaluate(
      (node) =>
        node.scrollWidth <= node.clientWidth &&
        node.clientHeight <=
          Math.ceil(parseFloat(getComputedStyle(node).lineHeight)),
    ),
  ).toBe(true);
});

test("app navigation, token rims and currency sheets use the monochrome default", async ({
  page,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  await page.setViewportSize({ width: 1280, height: 800 });
  await preview(page);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
  await expect(page.locator(".app-nav")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.getByRole("button", { name: "Invest", exact: true }).click();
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
  await expect(sheet).toHaveCSS("background-color", "rgb(255, 255, 255)");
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

test("the live Ask agent drafts a pool, a SOL payment and an allocation without private calls", async ({
  page,
  request,
}) => {
  test.skip(process.env.LOCAL_GUEST_ACCESS !== "1", "Local preview");
  const health = await (await request.get("/api/health")).json();
  test.skip(!health.agentConfigured, "Needs an AI model");
  // Every reply comes from the model, so check structure, not wording.
  test.setTimeout(240000);
  const privateRequests: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && !path.startsWith("/api/public/"))
      privateRequests.push(path);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const last = page.locator(".chat-turn").last();
  const answered = () =>
    expect(last.locator("p[role=status]")).toHaveCount(0, { timeout: 60000 });
  const say = async (text: string) => {
    const field = page.getByRole("textbox", { name: "Message conSOLe" });
    await field.fill(text);
    await field.press("Enter");
    await expect(last.locator(".chat-user")).toHaveText(text);
    await answered();
  };
  const draft = last.locator('.action-preview[data-transaction="true"]');
  await preview(page);
  await tap("Patungan");
  await page.getByRole("button", { name: /Create with Ask/ }).click();
  await answered();
  await expect(last.locator(".chat-response p").first()).not.toBeEmpty();
  await say("Bali trip, $100 goal, closes in 3 months, payout to my wallet");
  await expect(draft).toContainText("Create Patungan");
  await expect(draft).toContainText("My wallet");
  await expect(draft).toContainText("USDC");
  await tap("New chat");
  await tap("Send $2 to @abian");
  await answered();
  await expect(draft).toContainText(/0\.\d+ SOL/);
  expect(
    await last
      .locator(".attribution a")
      .evaluate((n) => getComputedStyle(n, "::before").backgroundImage),
  ).toContain("coingecko.svg");
  await tap("Edit request");
  await expect(page.locator(".composer textarea")).toHaveValue(
    "Send $2 to @abian",
  );
  await tap("New chat");
  await say("Send $2");
  await expect(draft).toHaveCount(0);
  await say("@abian");
  await expect(draft).toContainText("They receive");
  await expect(last.locator(".chat-user")).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await expect(last.locator(".chat-user")).toHaveCSS(
    "background-color",
    "rgb(25, 25, 27)",
  );
  await expect(last.locator(".chat-response")).toHaveCSS(
    "color",
    "rgb(25, 25, 27)",
  );
  await expect(last.locator(".chat-response")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await expect(draft).toContainText("0.000005 SOL");
  await last.getByRole("button", { name: "Fee details", exact: true }).click();
  await expect(last).toContainText("Priority fees and account rent");
  await last.getByText("Edit limits", { exact: true }).click();
  await expect(last.getByLabel(/Per action/)).toBeVisible();
  await tap("Cancel");
  await expect(last).toContainText("Cancelled");
  await expect(last.locator(".action-preview")).toHaveCount(0);
  await expect(last.locator(".chat-response")).toHaveCSS(
    "background-color",
    "rgb(244, 245, 246)",
  );
  await tap("New chat");
  await tap("Allocate $100 conservatively");
  await answered();
  await expect(draft.locator(".allocation-track")).toBeVisible();
  await expect(draft).toContainText(/USDC · \d+%/);
  await say("90% USDC");
  await expect(draft).toContainText("$90.00");
  await tap("Settings");
  await page.getByText("Ask spending limits", { exact: true }).click();
  await page.getByLabel(/Per action/).fill("1");
  await tap("Save limits");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await tap("Back");
  await tap("New chat");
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

test("public portfolio and quote requests reject private fields and invalid pairs", async ({
  request,
}) => {
  const sol = "So11111111111111111111111111111111111111112";
  for (const data of [
    {
      address: sol,
      section: "positions",
      currency: "usd",
      includePatungan: true,
    },
    { address: "wrong", section: "portfolio", currency: "idr" },
  ]) {
    expect(
      (await request.post("/api/public/portfolio", { data })).status(),
    ).toBe(400);
  }
  const buy = { mint: sol, against: "USDC", side: "buy", amount: "2" };
  for (const data of [
    { ...buy, against: "SOL" },
    { ...buy, taker: sol },
    { ...buy, amount: "0.0000001" },
  ]) {
    expect((await request.post("/api/public/swap", { data })).status()).toBe(
      400,
    );
  }
  expect((await request.get("/api/positions")).status()).toBe(401);
});
