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
it("renders the second review over the purchase receipt and never signs on render", () => {
  const tx: ReturnType<typeof useTransaction> = {
    review: {
      id: "step",
      transaction: "",
      title: "Fund order",
      summary: "Vault deposit",
      at,
      fee: "SOL fee",
    },
    receipt: { signature: "previous", more: true },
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
  expect(html).toContain("Fund order");
  expect(html).toContain("Confirm and sign");
  expect(html).toContain("Data provided by CoinGecko");
  expect(tx.sign).not.toHaveBeenCalled();
});
