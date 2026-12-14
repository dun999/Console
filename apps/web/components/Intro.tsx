import { appName } from "@/lib/brand";
import { Pocket } from "./Pocket";
import { useText } from "./Common";
import type { Section } from "./Navigation";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
export function Intro({ view }: { view: Section }) {
  const t = useText();
  const content = {
    patungan: [
      "Patungan",
      t(
        "Set a goal, invite friends and chip in together.",
        "Buat target dan ajak teman untuk patungan.",
      ),
      "USDC",
    ],
    invest: [
      t("Invest", "Investasi"),
      t(
        "Explore crypto, tokenized shares, funds and DEX pools.",
        "Jelajahi kripto, token saham, ETF, dan pool DEX.",
      ),
      "cbBTC",
    ],
    agent: [
      t("Ask ", "Tanya ") + appName,
      t(
        "Get a market brief on a token, its price and its liquidity.",
        "Lihat rangkuman harga, likuiditas, dan kabar terkini token.",
      ),
      "JUP",
    ],
    home: [
      t("Your wallet", "Dompetmu"),
      t(
        "Send, receive and share money with friends on Solana.",
        "Kirim, terima, dan berbagi uang lewat Solana.",
      ),
      "SOL",
    ],
  } as const;
  const [title, description, symbol] = content[view];
  return (
    <main className="stage intro">
      <div className="quote">
        <h1 className={view === "agent" ? "brand-heading" : undefined}>
          {title}
        </h1>
        <p>{description}</p>
        <Link href="/app" className="button">
          {t("Open app", "Buka aplikasi")}
          <ArrowUpRight />
        </Link>
      </div>
      <div className="art">
        <Pocket symbol={symbol} />
      </div>
    </main>
  );
}
