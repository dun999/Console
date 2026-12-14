"use client";
import { useState, type ReactNode } from "react";
import { Check, Copy, MessageCircle, ArrowUpRight } from "lucide-react";
import { assets, short } from "@arunika/shared";
import { appName } from "@/lib/brand";
import {
  formatPrice,
  grossFees,
  type Contract,
  type TokenDetail,
  type DexPool,
  type Insight,
  type Security,
  type PoolPage,
} from "@/lib/explore";
import { useSession, Status } from "./Session";
import { useDiscovery, useMarket } from "./Discovery";
import { useText, Attribution } from "./Common";
import { PriceChart } from "./PriceChart";
import { Badge } from "./Badge";
import { PairLogo, PoolRow, compact, percent } from "./MarketParts";
import { PoolBrief } from "./PoolBrief";
import { depositUrl, swapUrl } from "@/lib/venues";
import { useConversation } from "./Conversation";
import { Go } from "./Navigation";

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function CopyAddress({ address }: { address: string }) {
  const [copied, set] = useState(false);
  const [failed, fail] = useState(false);
  const t = useText();
  if (failed) return <span className="address">{address}</span>;
  return (
    <button
      type="button"
      className="inline copy-address"
      title={address}
      aria-label={t("Copy address", "Salin alamat")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          set(true);
        } catch {
          fail(true);
        }
      }}
    >
      {short(address)}
      {copied ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
}
function ContractData({
  contract,
  wrapped,
}: {
  contract: Contract;
  wrapped: boolean;
}) {
  const t = useText();
  const { data, error, mutate } = useMarket<Security>("security", {
    id: contract.address,
  });
  return (
    <section>
      <div className="spread">
        <h2>Solana · GT</h2>
        <CopyAddress address={contract.address} />
      </div>
      {wrapped && (
        <p className="note">
          {t(
            "Onchain data refers to the wrapped token.",
            "Data onchain untuk token terbungkus.",
          )}
        </p>
      )}
      {error || !data ? (
        <Status error={error} retry={mutate} />
      ) : (
        <>
          <div className="score spread">
            <b>GT Score</b>
            <strong>
              {data.score == null
                ? t("Unavailable", "Tidak tersedia")
                : data.score.toFixed(1) + " / 100"}
            </strong>
          </div>
          {data.score !== null && (
            <meter aria-label="GT Score" min={0} max={100} value={data.score} />
          )}
          <p className="note">
            {t(
              "GeckoTerminal combines market activity and security signals. Compare on the same chain. No score guarantees safety.",
              "GeckoTerminal menilai aktivitas pasar dan keamanan. Bandingkan di jaringan yang sama. Skor tidak menjamin keamanan.",
            )}
          </p>
          {data.honeypot === true && (
            <strong role="alert">
              {t(
                "Honeypot flagged. Selling may be blocked.",
                "Terindikasi honeypot. Penjualan bisa terblokir.",
              )}
            </strong>
          )}
          <Facts
            items={[
              [t("Holders", "Pemegang"), data.holders?.toLocaleString()],
              [
                t("GT verified", "Verifikasi GT"),
                data.verified === null
                  ? null
                  : data.verified
                    ? t("Yes", "Ya")
                    : t("No", "Tidak"),
              ],
              [t("Mint authority", "Otoritas mint"), data.mint],
              [t("Freeze authority", "Otoritas pembekuan"), data.freeze],
            ]}
          />
          <Attribution />
        </>
      )}
    </section>
  );
}
function CoinPools({
  contract,
  brief,
}: {
  contract: Contract;
  brief: boolean;
}) {
  const {
    filters: { mode },
  } = useDiscovery();
  const t = useText();
  const { data, error, mutate } = useMarket<PoolPage>("pools", {
    mode,
    network: contract.network,
    id: contract.address,
  });
  const [all, expand] = useState(false);
  const items = (data?.items ?? [])
    .slice()
    .sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
  const largest = items[0];
  return (
    <section>
      <h2>{t("DEX pools", "Pool DEX")}</h2>
      {!data || error ? (
        <Status error={error} retry={mutate} />
      ) : !largest ? (
        <p>
          {t(
            "No matching pairs in this mode.",
            "Tidak ada pasangan di mode ini.",
          )}
        </p>
      ) : (
        <>
          {brief && largest.liquidity !== null && (
            <p>
              {t(
                "The largest reserve in this list is on ",
                "Cadangan terbesar dalam hasil ini ada di ",
              )}
              {largest.dex}
              {t(", with ", " dengan ")}
              {compact(largest.liquidity, "usd")}
              {t(
                " in liquidity. Compare depth before trading.",
                " likuiditas. Bandingkan likuiditas sebelum bertransaksi.",
              )}
            </p>
          )}
          <div className="labels spread">
            <span>{t("Pair", "Pasangan")}</span>
            <span>{t("Liquidity · 24h vol", "Likuiditas · Vol 24j")}</span>
          </div>
          {items.slice(0, all ? items.length : 3).map((item) => (
            <PoolRow key={item.address} item={item} />
          ))}
          {items.length > 3 && (
            <button onClick={() => expand(!all)}>
              {all
                ? t("Show less", "Tampilkan sedikit")
                : t("Show all", "Lihat semua") + " (" + items.length + ")"}
            </button>
          )}
          <Attribution />
        </>
      )}
    </section>
  );
}
function News({ id }: { id: string }) {
  const t = useText();
  const { data, error, mutate } = useMarket<Insight[]>("insights", { id });
  return (
    <section>
      <h2>CoinGecko Insights</h2>
      {!data || error ? (
        <Status error={error} retry={mutate} />
      ) : !data.length ? (
        <p>
          {t("No updates for this asset.", "Belum ada kabar untuk aset ini.")}
        </p>
      ) : (
        data.map((entry, i) => (
          <details key={entry.posted_at + i} open={i === 0}>
            <summary>
              <small>
                {new Date(entry.posted_at).toLocaleString(t("en-GB", "id-ID"), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </small>
              {entry.title}
            </summary>
            <p>{entry.description}</p>
          </details>
        ))
      )}
      <Attribution />
    </section>
  );
}
function Brief({ item }: { item: TokenDetail }) {
  const t = useText();
  const { symbol, low, high, price, volume, cap, currency, change, weekly } =
    item;
  const range =
    high !== null &&
    low !== null &&
    price !== null &&
    high > low &&
    price >= low &&
    price <= high
      ? Math.round((100 * (price - low)) / (high - low))
      : null;
  return (
    <section className="brief">
      <h2 className="brand-heading">{appName}</h2>
      <p>
        {price === null
          ? t("Price unavailable for ", "Harga tidak tersedia untuk ") + symbol
          : symbol +
            t(" is trading at ", " diperdagangkan di ") +
            formatPrice(price, currency)}
        {change !== null
          ? ", " + percent(change) + t(" over 24h", " dalam 24 jam")
          : ""}
        {weekly !== null
          ? t(" and ", " dan ") +
            percent(weekly) +
            t(" over 7 days", " dalam 7 hari")
          : ""}
        .
      </p>
      {range !== null && (
        <p>
          {t("The price is ", "Harga berada ")}
          {range}%
          {t(
            " of the way from the 24h low to the high.",
            " dari titik terendah menuju tertinggi dalam 24 jam.",
          )}
        </p>
      )}
      {volume !== null && (
        <p>
          {t("24h volume was ", "Volume 24 jam sebesar ")}
          {compact(volume, currency)}
          {cap && cap > 0
            ? t(", equivalent to ", ", setara ") +
              percent((volume / cap) * 100).replace("+", "") +
              t(" of market cap", " dari kapitalisasi pasar")
            : ""}
          .
        </p>
      )}
      <Attribution at={item.at ?? undefined} />
    </section>
  );
}
export function CoinScreen({
  id,
  analysis,
}: {
  id: string;
  analysis: boolean;
}) {
  const t = useText();
  const { me, guest } = useSession();
  const { askToken } = useConversation();
  const {
    data: item,
    error,
    mutate,
  } = useMarket<TokenDetail>("coin", { id, currency: me.currency });
  if (!item || error) return <Status error={error} retry={mutate} />;
  const listed = item.id !== item.contract?.address;
  const { stock } = item;
  const supported =
    assets.some((a) => a.id === item.id) || (listed && stock && me.stocks);
  const tradeUrl =
    !stock && item.contract ? swapUrl(item.contract.address) : null;
  const price = (n: number | null) => formatPrice(n, item.currency);
  return (
    <article className="research">
      <div className="token-title">
        <Badge url={item.image} ticker={item.symbol} />
        <div>
          <h1>{item.name}</h1>
          <small>
            {item.symbol}
            {item.rank ? " · #" + item.rank : ""}
          </small>
        </div>
      </div>
      {analysis ? (
        <Brief item={item} />
      ) : (
        <>
          <div className="quote-line spread">
            <strong>{price(item.price)}</strong>
            <b>{percent(item.change)} · 24h</b>
          </div>
          <div className="research-actions">
            <button
              type="button"
              className="button"
              onClick={() => askToken(item)}
            >
              <MessageCircle size={19} />
              {t("Ask ", "Tanya ") + appName}
            </button>
            {supported && !guest ? (
              <Go className="button" to={{ page: "invest", id }}>
                {t("Trade", "Transaksi")}
              </Go>
            ) : (
              tradeUrl && (
                <a
                  className="button"
                  href={tradeUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Swap", "Tukar")}
                  <ArrowUpRight size={18} />
                </a>
              )
            )}
          </div>
          {tradeUrl && (!supported || guest) && (
            <p className="note">
              {t(
                "Swap opens Jupiter on Solana. Verify the mint there.",
                "Penukaran dibuka di Jupiter di Solana. Periksa mint di sana.",
              )}
            </p>
          )}
          <PriceChart item={item} source={listed ? "coin" : "contract"} />
          {!listed && (
            <p className="note">
              {t(
                "Contract quote in USD. Verify the address before trading.",
                "Harga kontrak dalam USD. Periksa alamat sebelum transaksi.",
              )}
            </p>
          )}
        </>
      )}
      {stock && (
        <p className="note">
          {t(
            "xStocks track underlying assets. You hold a token, not the shares. Trading restrictions apply.",
            "xStocks melacak aset acuan. Token ini bukan saham. Pembatasan berlaku.",
          )}
        </p>
      )}
      {!analysis && (
        <section>
          <h2>{t("Market data", "Data pasar")}</h2>
          <Facts
            items={[
              [
                t("Market cap", "Kapitalisasi"),
                compact(item.cap, item.currency),
              ],
              ["FDV", compact(item.fdv, item.currency)],
              [
                t("24h volume", "Volume 24j"),
                compact(item.volume, item.currency),
              ],
              [t("24h low", "Terendah 24j"), price(item.low)],
              [t("24h high", "Tertinggi 24j"), price(item.high)],
              [
                "7D / 30D",
                percent(item.weekly) + " / " + percent(item.monthly),
              ],
              [t("All-time high", "Tertinggi"), price(item.ath)],
              [t("Circulating", "Beredar"), compact(item.supply)],
              [t("Max supply", "Suplai maks."), compact(item.maxSupply)],
            ]}
          />
          <Attribution at={item.at ?? undefined} />
        </section>
      )}
      {item.contract ? (
        <>
          <ContractData contract={item.contract} wrapped={item.wrapped} />
          <CoinPools contract={item.contract} brief={analysis} />
        </>
      ) : (
        <p className="note">
          {t(
            "No matching Solana contract for GT Score and DEX data.",
            "Tidak ada kontrak Solana untuk skor GT dan data DEX.",
          )}
        </p>
      )}
      {analysis && listed && <News id={id} />}
    </article>
  );
}
export function DexScreen({
  address,
  analysis,
}: {
  address: string;
  analysis: boolean;
}) {
  const t = useText();
  const {
    data: p,
    error,
    mutate,
  } = useMarket<DexPool>("pool", { id: address });
  const { askPool } = useConversation();
  if (!p || error) return <Status error={error} retry={mutate} />;
  const gross = grossFees(p);
  const deposit = [p.base, p.quote].some((side) => side.id?.endsWith("-xstock"))
    ? null
    : depositUrl(p);
  return (
    <article className="research">
      <section className="pool-heading">
        <div className="token-title">
          <PairLogo item={p} />
          <h1>{p.name}</h1>
        </div>
        <div className="spread">
          <b>{p.dex}</b>
          <CopyAddress address={p.address} />
        </div>
        {!analysis && (
          <div className="research-actions">
            <button type="button" className="button" onClick={() => askPool(p)}>
              <MessageCircle size={19} />
              {t("Ask ", "Tanya ") + appName}
            </button>
            {deposit && (
              <a
                className="button"
                href={deposit}
                target="_blank"
                rel="noreferrer"
              >
                {t("Deposit", "Setor")}
                <ArrowUpRight size={18} />
              </a>
            )}
          </div>
        )}
        {!analysis && deposit && (
          <p className="note">
            {t(
              "Review the pool address and deposit on ",
              "Periksa alamat pool dan setorkan di ",
            )}
            {p.dex}.
          </p>
        )}
      </section>
      {analysis ? (
        <PoolBrief pool={p} />
      ) : (
        <>
          <section>
            <h2>{p.base.symbol} · USD</h2>
            <PriceChart
              source="pool"
              item={{ id: address, currency: "usd", at: null }}
            />
          </section>
          <section>
            <h2>{t("Pool activity", "Aktivitas pool")}</h2>
            <Facts
              items={[
                [t("Liquidity", "Likuiditas"), compact(p.liquidity, "usd")],
                [t("24h volume", "Volume 24j"), compact(p.volume, "usd")],
                [t("24h price", "Harga 24j"), percent(p.change)],
                [t("Net buy volume", "Beli bersih"), compact(p.netBuy, "usd")],
                [
                  t("Buys / sells", "Beli / jual"),
                  (p.buys?.toLocaleString() ?? "—") +
                    " / " +
                    (p.sells?.toLocaleString() ?? "—"),
                ],
                [t("24h traders", "Trader 24j"), p.traders?.toLocaleString()],
                [
                  t("Locked liquidity", "Likuiditas terkunci"),
                  p.locked === null ? null : p.locked + "%",
                ],
                [
                  t("Created", "Dibuat"),
                  p.created
                    ? new Date(p.created).toLocaleDateString(
                        t("en-GB", "id-ID"),
                      )
                    : null,
                ],
              ]}
            />
            <Attribution />
          </section>
          <section>
            <h2>{t("Fees & yield", "Biaya & imbal hasil")}</h2>
            <Facts
              items={[
                [
                  t("Swap fee", "Biaya swap"),
                  p.fee === null ? null : p.fee + "%",
                ],
                [
                  t("Est. gross fees · 24h", "Estimasi biaya · 24j"),
                  compact(gross, "usd"),
                ],
              ]}
            />
            <p className="note">
              {gross === null
                ? t("Fee data is incomplete. ", "Data biaya tidak lengkap. ")
                : t(
                    "24h volume × current fee tier, before any protocol share. ",
                    "Volume 24 jam × biaya saat ini, sebelum bagian protokol. ",
                  )}
              {t(
                "CoinGecko does not report LP APY here. Fees can be outweighed by losses.",
                "APY LP tidak dilaporkan di sini. Kerugian bisa melebihi biaya.",
              )}
            </p>
            <Attribution />
          </section>
          <section>
            <h2>{t("Pool reserves", "Cadangan pool")}</h2>
            {[p.base, p.quote].map((side) => (
              <div key={side.address} className="reserve">
                <Go to={{ page: "coin", id: side.address }} className="spread">
                  <span className="inline">
                    <Badge url={side.image} ticker={side.symbol} />
                    {side.symbol}
                  </span>
                  <span className="inline">
                    {compact(side.value, "usd")}
                    <ArrowUpRight size={16} />
                  </span>
                </Go>
                <div className="spread">
                  <CopyAddress address={side.address} />
                  {compact(side.balance)} {side.symbol}
                </div>
              </div>
            ))}
            <Attribution />
          </section>
        </>
      )}
      <a
        target="_blank"
        rel="noreferrer"
        href={
          "https://www.geckoterminal.com/" + p.network + "/pools/" + address
        }
        className="inline"
      >
        GeckoTerminal <ArrowUpRight size={17} />
      </a>
    </article>
  );
}
