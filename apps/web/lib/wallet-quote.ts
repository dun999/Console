import Decimal from "decimal.js";
import {
  assets,
  money,
  units,
  displayUnits,
  type Price,
  type AgentPreview,
  type SpendLimits,
} from "@arunika/shared";
import type { Amount, PaymentAsset, WalletIntent } from "./wallet-intent";

export const defaultLimits: SpendLimits = { perAction: 100, daily: 300 };
// Deadlines and expiries are shown in Jakarta time everywhere, as in the app.
export const wib = (ms: number, id = false) =>
  new Intl.DateTimeFormat(id ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(ms) + " WIB";
export const feeReserve = "0.01";
export type Available = { sol: string; usdc: string };
export type WalletQuote = {
  preview: AgentPreview;
  usd: string;
  raw?: string;
  asset?: PaymentAsset;
  reference?: number;
  side?: "buy" | "sell";
};
const dec = (id: PaymentAsset) =>
  id === "solana" ? 9 : id === "coinbase-wrapped-btc" ? 8 : 6;
const priceFor = (prices: Price[], id: PaymentAsset) => {
  const p = prices.find((v) => v.id === id);
  if (!p || Date.now() - p.lastUpdatedAt > 600000)
    throw new Error("Fresh price unavailable. Try again.");
  return p;
};
function quantity(amount: Amount, p: Price, decimals: number) {
  const rate =
    amount.currency === "token"
      ? 1
      : amount.currency === "usd"
        ? p.usd
        : p.value;
  try {
    return units(amount.amount, rate, decimals).toString();
  } catch {
    throw new Error("Amount is outside token precision.");
  }
}
export function allocate(
  prices: Price[],
  action: Extract<WalletIntent, { kind: "allocate" }>,
  holdings?: Available,
) {
  const sol = priceFor(prices, "solana"),
    usdc = priceFor(prices, "usd-coin");
  const solUsd = Decimal.max(
    new Decimal(holdings?.sol ?? 0).minus(feeReserve),
    0,
  ).times(sol.usd);
  const cashUsd = new Decimal(holdings?.usdc ?? 0).times(usdc.usd);
  const total = solUsd.add(cashUsd);
  const budget = action.budget;
  if (holdings && total.isZero())
    throw new Error("No available balance after reserving SOL for fees.");
  const amount = budget
    ? new Decimal(budget.amount).times(
        budget.currency === "idr" ? new Decimal(usdc.usd).div(usdc.value) : 1,
      )
    : total;
  const source = budget ? action.from : undefined;
  const available =
    source === "solana" ? solUsd : source === "usd-coin" ? cashUsd : total;
  if (holdings && amount.gt(available))
    throw new Error(
      "Budget exceeds available funds after the 0.01 SOL fee reserve.",
    );
  const stable = amount.times(action.stable).div(100);
  // A partial budget represents a proportional slice unless a source was explicit.
  const before =
    source === "solana"
      ? new Decimal(0)
      : source === "usd-coin"
        ? amount
        : holdings
          ? cashUsd.times(amount).div(total)
          : null;
  const delta = before?.minus(stable);
  const side = delta?.isPositive() ? "buy" : "sell";
  const input = side === "buy" ? usdc : sol;
  const raw = delta
    ? delta
        .abs()
        .times(new Decimal(10).pow(dec(input.id as PaymentAsset)))
        .div(input.usd)
        .floor()
        .toFixed()
    : "0";
  return {
    stable,
    sol: amount.minus(stable),
    amount,
    delta,
    raw,
    input,
    side,
    solPrice: sol,
    usdcPrice: usdc,
  } as const;
}
export function walletQuote(
  action: WalletIntent,
  prices: Price[],
  limits: SpendLimits,
  id = false,
  holdings?: Available,
): WalletQuote {
  const t = (a: string, b: string) => (id ? b : a);
  const usd = (n: Decimal) => money(n.toNumber(), "usd");
  const rows: [string, string][] = [];
  const preview: AgentPreview = { title: "", rows, limits };
  const result: WalletQuote = { preview, usd: "0" };
  const spend = (value: Decimal) => {
    result.usd = value.toFixed();
    if (value.gt(limits.perAction) || value.gt(limits.daily))
      preview.blocked = t(
        "Above your Ask limit. Use a smaller amount.",
        "Melebihi batas Tanya. Gunakan nominal lebih kecil.",
      );
  };
  if (action.kind === "allocate") {
    const q = allocate(prices, action, holdings);
    preview.title = t("Portfolio mix", "Alokasi portofolio");
    preview.stable = action.stable;
    preview.at = Math.min(q.solPrice.lastUpdatedAt, q.usdcPrice.lastUpdatedAt);
    if (q.amount.gt(0)) {
      rows.push(
        ["USDC · " + action.stable + "%", usd(q.stable)],
        ["SOL · " + (100 - action.stable) + "%", usd(q.sol)],
      );
    } else
      rows.push(
        ["USDC", action.stable + "%"],
        ["SOL", 100 - action.stable + "%"],
      );
    preview.message =
      (action.stable >= 70
        ? t(
            "More USDC limits exposure to SOL price swings. ",
            "Lebih banyak USDC mengurangi paparan ke SOL. ",
          )
        : "") +
      t(
        "USDC can lose its peg. Keep 0.01 SOL for fees.",
        "USDC bisa turun. Sisakan 0,01 SOL untuk biaya.",
      );
    if (!holdings) return result;
    if (!q.delta || q.raw === "0" || q.delta.abs().lt(0.01)) {
      preview.blocked = t(
        "Already at this target within one cent.",
        "Alokasi sudah sesuai dalam selisih satu sen.",
      );
      return result;
    }
    const input = displayUnits(q.raw, dec(q.input.id as PaymentAsset));
    rows.push(
      [
        t("Swap", "Tukar"),
        input.toFixed() + (q.side === "buy" ? " USDC → SOL" : " SOL → USDC"),
      ],
      [t("Trade value", "Nilai transaksi"), usd(q.delta.abs())],
    );
    spend(q.delta.abs());
    return {
      ...result,
      side: q.side,
      raw: q.raw,
      asset: q.input.id as PaymentAsset,
      reference: q.input.usd,
    };
  }
  if ("pool" in action) rows.push(["Patungan", action.pool]);
  if (!("amount" in action)) {
    preview.title =
      action.kind === "release"
        ? t("Release pool", "Cairkan patungan")
        : action.kind === "cancel"
          ? t("Cancel pool", "Batalkan patungan")
          : t("Request refund", "Minta pengembalian");
    return result;
  }
  const asset = "asset" in action ? action.asset : "usd-coin";
  const price = priceFor(prices, asset);
  const symbol = assets.find((a) => a.id === asset)!.symbol;
  const raw = quantity(action, price, dec(asset));
  const qty = displayUnits(raw, dec(asset));
  const value = qty.mul(price.usd);
  preview.at = price.lastUpdatedAt;
  const requested =
    action.currency === "token"
      ? usd(value)
      : money(Number(action.amount), action.currency);
  if (action.kind === "create") {
    preview.title = t("Create Patungan", "Buat patungan");
    rows.push(
      [t("Name", "Nama"), action.title],
      [t("Goal", "Target"), requested + " ≈ " + qty.toFixed() + " USDC"],
      [t("Closes", "Berakhir"), wib(action.deadline * 1000, id)],
      [
        t("Release to", "Penerima"),
        action.recipient || t("My wallet", "Dompet saya"),
      ],
    );
    if (action.invites.length)
      rows.push([
        t("Invite", "Undang"),
        action.invites.map((n) => "@" + n).join(", "),
      ]);
    preview.message = t(
      "Only setup costs are due. Friends see the pool in Patungan after confirmation.",
      "Hanya biaya pembuatan. Teman melihat patungan setelah dikonfirmasi.",
    );
  } else {
    preview.title =
      action.kind === "contribute"
        ? t("Contribute", "Ikut patungan")
        : action.kind === "gift"
          ? t("Send gift", "Kirim hadiah")
          : t("Send on Solana", "Kirim di Solana");
    if ("to" in action) rows.push([t("To", "Ke"), action.to]);
    rows.push(
      [t("Value", "Nilai"), requested],
      [t("They receive", "Diterima"), qty.toFixed() + " " + symbol],
    );
    spend(action.currency === "usd" ? new Decimal(action.amount) : value);
  }
  return { ...result, raw, asset, reference: price.usd };
}
