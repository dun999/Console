import "server-only";
import Decimal from "decimal.js";
import { displayUnits, type AgentResult } from "@arunika/shared";
import type { Member } from "./auth";
import { balance } from "./chain";
import { tradable } from "./assets";
import { recipient } from "./contacts";
import { one, sql } from "./db";
import { Problem } from "./errors";
import { pools, create, poolAction, detail } from "./pools";
import { currentPrice, publicPrices } from "./price";
import { transfer, quoteSwap } from "./trade";
import { checkSpend, settings } from "./spending";
import {
  quoteTitle,
  type WalletIntent,
  type PaymentAsset,
} from "../wallet-intent";
import { walletQuote, feeReserve, type WalletQuote } from "../wallet-quote";

export type WalletPlan = {
  tool: "wallet";
  action: WalletIntent;
  quote: WalletQuote;
  expected?: string;
  invited?: string[];
  poolId?: string;
};

async function funds(m: Member, asset: PaymentAsset) {
  const token = await tradable(asset, false);
  return displayUnits(
    await balance(m.address, token),
    token.decimals,
    token.multiplier,
  );
}

async function available(m: Member) {
  const [sol, usdc] = await Promise.all([
    funds(m, "solana"),
    funds(m, "usd-coin"),
  ]);
  return { sol: sol.toFixed(), usdc: usdc.toFixed() };
}

// Ask reads a pool title from quotes. Without quotes, use the member's own pool titles.
export async function quotePool(m: Member, text: string) {
  return quoteTitle(
    text,
    (await pools(m)).map((p) => p.title),
  );
}

export async function planWallet(
  m: Member,
  action: WalletIntent,
  id = false,
): Promise<AgentResult> {
  const [prices, { limits, used }, balances] = await Promise.all([
    publicPrices(),
    settings(m.id),
    action.kind === "allocate" ? available(m) : undefined,
  ]);
  const quote = walletQuote(action, prices, limits, id, balances);
  const { preview } = quote;
  const details: WalletPlan = { tool: "wallet", action, quote };
  if (preview.blocked) return { preview };
  checkSpend(limits, quote.usd, used);
  if ("to" in action) {
    details.expected = (await recipient(m, action.to)).address;
    preview.rows.push([id ? "Dompet" : "Wallet", details.expected]);
  } else if (action.kind === "create") {
    details.expected = action.recipient
      ? (await recipient(m, action.recipient)).address
      : m.address;
    details.invited = await Promise.all(
      action.invites.map(async (h) => (await recipient(m, "@" + h)).address),
    );
    preview.rows.push([id ? "Dompet" : "Wallet", details.expected]);
  } else if ("pool" in action) {
    const matches = (await pools(m)).filter(
      (p) =>
        p.address === action.pool ||
        p.title.toLowerCase() === action.pool.toLowerCase(),
    );
    if (matches.length !== 1)
      throw new Problem(
        id
          ? "Pilih salah satu patunganmu dengan nama persis atau alamatnya."
          : "Choose one of your Patungan pools by its exact title or address.",
      );
    details.poolId = matches[0].address;
    const p = await detail(details.poolId);
    const open = p.state === "open",
      reached = new Decimal(p.raised).gte(p.goal),
      expired = p.deadline * 1000 <= Date.now();
    // After the deadline anyone can release a funded pool to its recipient.
    const eligible =
      action.kind === "contribute"
        ? open && !expired && !reached
        : action.kind === "refund"
          ? (p.state === "cancelled" || (open && expired && !reached)) &&
            p.members.some((a) => a.address === m.address && !a.refunded)
          : action.kind === "release"
            ? open && reached && (p.creator === m.address || expired)
            : open && p.creator === m.address && !reached;
    if (!eligible)
      throw new Problem(
        id
          ? "Aksi ini tidak tersedia untuk patungan ini."
          : "This action is unavailable for this Patungan.",
      );
    preview.rows.push(["Pool", p.address]);
    if (action.kind === "release") {
      preview.rows.push(
        [id ? "Penerima" : "Release to", p.recipient],
        [id ? "Dana" : "Amount", p.raised + " USDC"],
      );
    }
  }
  const row = await one<{ id: string }>(
    sql`insert into plans(owner,details,usd) values(${m.id},${JSON.stringify(details)}::jsonb,${quote.usd}) returning id`,
  );
  if (!row) throw new Problem("Unable to save plan.");
  return {
    preview,
    plan: {
      id: row.id,
      summary: preview.title,
      trigger: false,
      at: preview.at ?? 0,
    },
  };
}

export async function reviewWallet(m: Member, plan: string, p: WalletPlan) {
  const { action, quote } = p;
  const { raw, asset, reference } = quote;
  const { limits, used } = await settings(m.id);
  checkSpend(limits, quote.usd, used);
  if (asset && reference) {
    const live = await currentPrice(asset);
    if (Math.abs(live.usd / reference - 1) > 0.02)
      throw new Problem("Price moved. Ask for a new plan.");
  }
  if ("pool" in action && p.poolId) {
    return poolAction(m, p.poolId, action.kind, {}, { plan, raw });
  }
  if (!raw) throw new Problem("Invalid plan.");
  if (action.kind === "allocate" && quote.side) {
    const current = await available(m);
    const spendable =
      quote.side === "sell"
        ? new Decimal(current.sol).minus(feeReserve)
        : new Decimal(current.usdc);
    if (displayUnits(raw, quote.side === "sell" ? 9 : 6).gt(spendable))
      throw new Problem("Balances changed. Refresh this allocation.");
    return quoteSwap(m, {
      asset: "solana",
      side: quote.side,
      currency: "usd",
      raw,
      plan,
      follow: false,
    });
  }
  if ("to" in action && p.expected) {
    return transfer(
      m,
      {
        query: action.to,
        asset: action.asset,
        expected: p.expected,
        amount:
          action.currency === "token"
            ? new Decimal(quote.usd).toDecimalPlaces(12).toFixed()
            : action.amount,
        currency: action.currency === "idr" ? "idr" : "usd",
      },
      action.kind === "gift",
      { plan, raw },
    );
  }
  if (action.kind === "create" && p.expected && p.invited) {
    return create(
      m,
      {
        title: action.title,
        goal: action.amount,
        deadline: action.deadline,
        recipient: action.recipient,
        invites: action.invites,
      },
      { plan, raw, recipient: p.expected, invited: p.invited },
    );
  }
  throw new Problem("Unsupported plan.");
}
