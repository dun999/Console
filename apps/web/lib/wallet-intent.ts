import { type assets, handleSchema, amountSchema } from "@arunika/shared";
import Decimal from "decimal.js";

export type PaymentAsset = (typeof assets)[number]["id"];
export type Amount = { amount: string; currency: "usd" | "idr" | "token" };
export type WalletIntent =
  | ({ kind: "send" | "gift"; to: string; asset: PaymentAsset } & Amount)
  | ({
      kind: "create";
      title: string;
      deadline: number;
      invites: string[];
      recipient: string;
    } & Amount)
  | ({ kind: "contribute"; pool: string } & Amount)
  | { kind: "release" | "refund" | "cancel"; pool: string }
  | {
      kind: "allocate";
      stable: number;
      budget?: Amount;
      from?: "solana" | "usd-coin";
    };
export type WalletKind = WalletIntent["kind"];
export type Interpretation =
  { action: WalletIntent } | { question: string; follow?: boolean };

const commands: [WalletKind, RegExp][] = [
  [
    "allocate",
    /\b(allocat(?:e|ion)|rebalanc(?:e|ing)|conservative(?:ly)?|konservatif|alokasi(?:kan)?|atur portofolio|diversify)\b/i,
  ],
  [
    "contribute",
    /\b(contribute|chip in|ikut patungan|iuran|setor ke patungan)\b/i,
  ],
  ["refund", /\b(refund|reclaim|tarik kembali)\b/i],
  ["release", /\b(release|cairkan)\b/i],
  ["cancel", /\b(cancel|batalkan)\b/i],
  ["create", /\b(create|make|start|open|set up|buat(?:kan)?|bikin|mulai)\b/i],
  ["gift", /\b(gift|hadiah(?:kan)?|kado)\b/i],
  ["send", /\b(send|pay|transfer|kirim(?:kan)?|bayar|wire|remit)\b/i],
];
const generic = new Set(["patungan", "pool"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Quote the one pool title an unquoted request names, so it reads as if the
// member had typed the quotes. Leave the text alone when none or several match.
// A pool named just "Patungan" or "Pool" still needs quotes: those are commands.
export function quoteTitle(text: string, titles: string[]) {
  if (/["“”]/.test(text) || /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(text))
    return text;
  const found = new Map<string, { pattern: RegExp; title: string }>();
  for (const title of titles
    .map((t) => t.trim())
    .filter((t) => t && !generic.has(t.toLowerCase()) && !/["“”]/.test(t))) {
    const pattern = new RegExp(
      "(?<![\\p{L}\\p{N}])" + escape(title) + "(?![\\p{L}\\p{N}])",
      "iu",
    );
    if (pattern.test(text)) found.set(title.toLowerCase(), { pattern, title });
  }
  const keys = [...found.keys()];
  // A longer title wins over a shorter one inside it.
  const names = keys.filter((a) => !keys.some((b) => b !== a && b.includes(a)));
  if (names.length !== 1) return text;
  const { pattern, title } = found.get(names[0])!;
  return text.replace(pattern, () => '"' + title + '"');
}
export function walletKind(text: string) {
  text = text
    .replace(/"[^"]*"|@\w+|\b[\w-]+\.sol\b/gi, " ")
    .replace(/\brelease to\b/gi, "recipient");
  const pool = /\b(patungan|pool|urunan)\b/i.test(text);
  return commands.find(
    ([kind, re]) =>
      re.test(text) &&
      (pool || ["allocate", "send", "gift", "contribute"].includes(kind)),
  )?.[0];
}
const counts: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
};
const day = 86400000;
const jakarta = 7 * 3600000;
export function deadlineFor(text: string, now: number) {
  const iso = text.match(/\b(\d{4}-\d\d-\d\d)\b/);
  if (iso) {
    const date = new Date(iso[1] + "T23:59:59+07:00");
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== iso[1]
    )
      return NaN;
    return Math.floor(date.getTime() / 1000);
  }
  const match = text
    .toLowerCase()
    .match(
      /\b(\d+|a|an|one|two|three|four|five|six|satu|dua|tiga|empat|lima|enam)\s*(days?|weeks?|months?|hari|minggu|bulan)\b/,
    );
  if (!match) return undefined;
  const n = counts[match[1]] ?? Number(match[1]);
  if (!/month|bulan/.test(match[2]))
    return Math.floor(
      (now + n * day * (/week|minggu/.test(match[2]) ? 7 : 1)) / 1000,
    );
  // Use Jakarta calendar months. Jan 31 + one month ends in February.
  const local = new Date(now + jakarta);
  const date = local.getUTCDate();
  local.setUTCMonth(local.getUTCMonth() + n, 1);
  const end = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0),
  );
  local.setUTCDate(Math.min(date, end.getUTCDate()));
  return Math.floor((local.getTime() - jakarta) / 1000);
}
const monetary =
  /(?:\$|\b(?:usd|idr|rp)\.?)\s*\d+(?:[.,]\d+)*(?:\s*(?:ribu|rb|juta|jt|k)\b)?|\b\d+(?:[.,]\d+)*\s*(?:dollars?|usd|idr|rupiah|ribu|rb|juta|jt|k|sol(?:ana)?|usdc|jup|cbbtc|btc)\b/gi;
function readAmount(text: string): Amount | undefined {
  const raw = text.toLowerCase();
  const isIdr =
    /rp|idr|rupiah|rb|ribu|jt|juta/.test(raw) ||
    (!raw.startsWith("$") && raw.endsWith("k"));
  const currency = isIdr
    ? "idr"
    : /\$|usd\b|dollar/.test(raw)
      ? "usd"
      : "token";
  let digits = raw.match(/\d+(?:[.,]\d+)*/)?.[0];
  if (!digits) return;
  if (isIdr && /^\d{1,3}(\.\d{3})+$/.test(digits))
    digits = digits.replaceAll(".", "");
  if (!isIdr && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits))
    digits = digits.replaceAll(",", "");
  if (!/^\d+([.,]\d+)?$/.test(digits)) return;
  const multiple = /juta|jt/.test(raw) ? 1e6 : /ribu|rb|k$/.test(raw) ? 1e3 : 1;
  const amount = new Decimal(digits.replace(",", "."))
    .times(multiple)
    .toFixed();
  if (
    !amountSchema.safeParse(amount).success ||
    (isIdr && amount.includes("."))
  )
    return;
  return { amount, currency };
}
const assetIds: Record<string, PaymentAsset> = {
  sol: "solana",
  solana: "solana",
  usdc: "usd-coin",
  bitcoin: "coinbase-wrapped-btc",
  btc: "coinbase-wrapped-btc",
  cbbtc: "coinbase-wrapped-btc",
  jup: "jupiter-exchange-solana",
  jupiter: "jupiter-exchange-solana",
};
const handle = /@[\w]+/g;
export function interpretWallet(
  text: string,
  kind: WalletKind,
  id = false,
  now = Date.now(),
): Interpretation {
  const t = (a: string, b: string) => (id ? b : a);
  const ask = (question: string, follow = true) => ({ question, follow });
  const retry = () =>
    ask(
      t(
        "Please give one clear instruction with one amount and currency.",
        "Tulis satu instruksi dengan satu nominal dan mata uang.",
      ),
      false,
    );
  const input = text
    .trim()
    .replace(/\b(?:invite|undang)\s+at\s+(\w+)/gi, "invite @$1");
  if (
    /\b(ignore|bypass|override|don't|do not|never|jangan|every|recurring|daily|setiap|without approval|skip|abaikan)\b|[-−]\s*(?:[$€£]|\d)|[$]\s*-|[€£¥]|\.\d+\s*(?:usd|sol|usdc)\b/i.test(
      input.replace(/\d+\.\d+/g, "0").replace(/\d{4}-\d\d-\d\d/g, ""),
    )
  )
    return retry();
  const mentions = input.match(handle) ?? [];
  const names = mentions.map((h) => h.slice(1).toLowerCase());
  if (
    names.some((h) => !handleSchema.safeParse(h).success) ||
    input.includes("@@") ||
    /@\w+[-.]\w/.test(input)
  )
    return ask(t("Use a valid @handle.", "Gunakan @nama yang valid."), false);
  const plain = input
    .replace(handle, " ")
    .replace(/\b[\w-]+\.sol\b/gi, " ")
    .replace(/["“][^"”]+["”]/g, " ")
    .replace(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, " ");
  const destinations = [
    mentions.length,
    input.match(/\b[\w-]+\.sol\b/gi)?.length ?? 0,
    input.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)?.length ?? 0,
  ];
  if (
    (kind === "send" || kind === "gift") &&
    destinations.reduce((a, b) => a + b, 0) > 1
  )
    return retry();
  if (
    kind === "create" &&
    (destinations[1] ||
      destinations[2] ||
      /\b(dex|liquidity|raydium|orca|meteora)\b/i.test(plain))
  )
    return retry();
  const found = plain.match(monetary) ?? [];
  if (found.length > 1 || /\b(buy|sell|swap|beli|jual|tukar)\b/i.test(plain))
    return retry();
  const amount = found.length ? readAmount(found[0] ?? "") : undefined;
  if (found.length && !amount) return retry();
  const asksAmount = () =>
    ask(
      t(
        "How much? Include a currency, like $2 or Rp50.000.",
        "Berapa nominalnya? Misalnya $2 atau Rp50.000.",
      ),
    );
  const tokens = [
    ...new Set(
      (
        plain.match(/\b(sol(?:ana)?|usdc|btc|cbbtc|bitcoin|jup|jupiter)\b/gi) ??
        []
      ).map((s) => assetIds[s.toLowerCase()]),
    ),
  ];
  if (kind === "allocate") {
    if (
      mentions.length ||
      amount?.currency === "token" ||
      /\b(btc|eth|usdt|jup|bitcoin|stocks?|aggressive|degen)\b/i.test(plain)
    )
      return ask(
        t(
          "I can rebalance SOL and USDC. Try “Allocate $100 conservatively”.",
          "Saya bisa mengatur SOL dan USDC. Coba “Alokasi $100 konservatif”.",
        ),
        false,
      );
    const ratios = [...plain.matchAll(/(\d+)\s*%\s*(USDC|SOL)\b/gi)];
    const shares = ratios.map((r) =>
      r[2].toLowerCase() === "usdc" ? Number(r[1]) : 100 - Number(r[1]),
    );
    if (
      /\d/.test(
        plain.replace(monetary, " ").replace(/\d+\s*%\s*(USDC|SOL)\b/gi, " "),
      ) ||
      /\b(send|gift|pay|kirim|patungan|pool|cancel|release)\b/i.test(plain) ||
      (plain.match(/%/g)?.length ?? 0) !== ratios.length ||
      new Set(shares).size > 1 ||
      shares.some((n) => n < 0 || n > 100) ||
      /\d\s*\/\s*\d/.test(plain)
    )
      return ask(
        t(
          "Specify a target like 80% USDC and 20% SOL.",
          "Tulis target seperti 80% USDC dan 20% SOL.",
        ),
        false,
      );
    const from = plain.match(
      /\b(?:from|using|dari|pakai)\s+(sol(?:ana)?|usdc)\b/i,
    )?.[1];
    return {
      action: {
        kind,
        stable: shares[0] ?? 80,
        budget: amount,
        from: from
          ? from.toLowerCase() === "usdc"
            ? "usd-coin"
            : "solana"
          : undefined,
      },
    };
  }
  if (kind === "send" || kind === "gift") {
    if (
      mentions.length > 1 ||
      tokens.length > 1 ||
      /\b(patungan|invite|usdt|ethereum|eth|sui|xrp|eur|gbp)\b/i.test(plain)
    )
      return retry();
    const to =
      mentions[0]?.toLowerCase() ??
      input.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0] ??
      input.match(/\b[\w-]+\.sol\b/i)?.[0] ??
      input.match(/\b(?:to|ke|kepada)\s+["“]([^"”]+)["”]/i)?.[1];
    if (!amount) return asksAmount();
    if (!to)
      return ask(
        t(
          'Who should receive it? Send an @handle, .sol name, wallet address or “to "contact name"”.',
          'Kirim ke siapa? Tulis @nama, domain .sol, alamat dompet, atau ke "nama kontak".',
        ),
      );
    const rest = plain
      .replace(monetary, " ")
      .replace(/\b(sol(?:ana)?|usdc|btc|cbbtc|bitcoin|jup|jupiter)\b/gi, " ")
      .replace(/["“][^"”]+["”]|[\w-]+\.sol\b/gi, " ");
    if (
      /[\p{L}\d]/u.test(
        rest.replace(
          /\b(send|pay|transfer|kirim(?:kan)?|bayar|gift|hadiah(?:kan)?|kado|please|tolong|to|ke|kepada|dengan|in|of|via|using|pakai|dalam|with|worth|senilai|my|saya|i|want|to|have|only|move|give|forward|remit|wire|could|would|like|but|just|can|you|from|dari|money|some|as|a|the|on|di|use|me|wallet|now|and|yang|pakai|saja|usd|idr|dollars?|rupiah)\b/gi,
          " ",
        ),
      )
    )
      return ask(
        t(
          "Specify one recipient and a supported token, for example “Send $2 in SOL to @abian”.",
          "Gunakan satu penerima dan token, misalnya “Kirim $2 pakai SOL ke @abian”.",
        ),
        false,
      );
    const asset = tokens[0] ?? "solana";
    return {
      action: {
        ...amount,
        kind: asset === "solana" || asset === "usd-coin" ? kind : "gift",
        asset,
        to,
      },
    };
  }
  if (kind === "create") {
    if (
      /\b(send|kirim|pay|contribute|release|cancel|refund|usdt|eth)\b/i.test(
        plain.replace(/\b(release|pay out) to\b/gi, "recipient"),
      ) ||
      names.length > 20 ||
      (amount?.currency === "token" && !/usdc/i.test(found[0] ?? ""))
    )
      return retry();
    if (!amount) return asksAmount();
    const deadline = deadlineFor(plain, now);
    if (deadline === undefined)
      return ask(
        t(
          "When should it close? Try “in three months” or YYYY-MM-DD.",
          "Kapan batasnya? Coba “3 bulan” atau YYYY-MM-DD.",
        ),
      );
    if (
      !Number.isFinite(deadline) ||
      deadline * 1000 <= now ||
      deadline * 1000 > now + 180 * day
    )
      return ask(
        t(
          "Choose a date within the next 180 days.",
          "Pilih tanggal dalam 180 hari ke depan.",
        ),
        false,
      );
    const recipient =
      input
        .match(
          /(?:recipient|release to|pay out to|penerima|untuk)\s+(@\w+)/i,
        )?.[1]
        ?.toLowerCase() ?? "";
    const invites = [...new Set(names.filter((n) => "@" + n !== recipient))];
    if (
      (invites.length &&
        !/\b(invite|inviting|with|undang|bersama|ajak)\b/i.test(input)) ||
      (!invites.length && /\b(invite|undang|ajak)\b/i.test(input))
    )
      return ask(
        t(
          "Specify invitees as “invite @abian” and the payout as “recipient @name” if needed.",
          "Tulis “undang @abian” dan “penerima @nama” bila perlu.",
        ),
        false,
      );
    const title =
      input.match(/["“]([^"”]+)["”]/)?.[1]?.trim() ??
      input
        .match(
          /(?:called|named|bernama|untuk)\s+([\p{L} ]+?)(?=\s+(?:for|with|in|target|senilai|selama|undang|invite)|[,.]|$)/iu,
        )?.[1]
        ?.trim() ??
      "Patungan";
    if (!title || title.length > 54) return retry();
    return { action: { kind, ...amount, title, recipient, invites, deadline } };
  }
  const pool =
    input.match(/["“]([^"”]+)["”]/)?.[1]?.trim() ??
    input.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  if (!pool)
    return ask(
      t(
        "Which Patungan? Put the title in quotes or paste the pool address.",
        "Patungan mana? Gunakan tanda kutip untuk nama atau tempel alamat patungan.",
      ),
    );
  if (kind === "contribute") {
    if (!amount) return asksAmount();
    if (amount.currency === "token" && !/usdc/i.test(found[0] ?? ""))
      return retry();
    return { action: { kind, pool, ...amount } };
  }
  if (amount || mentions.length) return retry();
  return { action: { kind, pool } };
}
