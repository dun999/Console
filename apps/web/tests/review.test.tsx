import { it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewScreen } from "../components/Review";
import { Markets } from "../components/Markets";
import type { useTransaction } from "../components/Session";
import type { Price } from "@arunika/shared";

const at = Date.UTC(2026, 11, 13);
const sample: Price = {
  id: "solana",
  value: 1063090,
  usd: 57.7,
  change: 0.36,
  source: "coingecko",
  lastUpdatedAt: at,
};
it("puts attribution next to the public price and never invents a price", () => {
  const html = renderToStaticMarkup(<Markets initial={[sample]} />);
  expect(html).toContain("Rp1.063.090");
  expect(html).toContain("https://www.coingecko.com");
  const missing = renderToStaticMarkup(<Markets initial={[]} />);
  expect(missing).not.toContain("Rp0");
});
it("renders a review with its data source and never signs on render", () => {
  const tx: ReturnType<typeof useTransaction> = {
    review: {
      id: "step",
      transaction: "",
      title: "Review swap",
      summary: "0.1 SOL → ≈ 13.5 USDC",
      at,
      fee: "SOL fee",
    },
    receipt: undefined,
    busy: false,
    error: "",
    sign: vi.fn(),
    back: vi.fn(),
    reset: vi.fn(),
    setError: vi.fn(),
    prepare: vi.fn(),
    run: vi.fn(),
  };
  const html = renderToStaticMarkup(<ReviewScreen tx={tx} />);
  expect(html).toContain("Review swap");
  expect(html).toContain("Confirm and sign");
  expect(html).toContain("Data provided by CoinGecko");
  expect(tx.sign).not.toHaveBeenCalled();
});
