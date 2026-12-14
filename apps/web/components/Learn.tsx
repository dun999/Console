"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  BookOpen,
  Check,
  GraduationCap,
  RotateCcw,
  ShieldQuestion,
} from "lucide-react";
import { money, type Price } from "@arunika/shared";
import type { Token } from "@/lib/explore";
import {
  buy,
  equity,
  feeRate,
  mark,
  sell,
  startingCash,
  useLearn,
  useLearnReady,
  type PracticeCoin,
} from "@/lib/learn";
import { Attribution, useText } from "./Common";
import { useDiscovery, useMarket } from "./Discovery";
import { useLivePrice } from "./LivePrice";
import { Trend, percent } from "./MarketParts";
import { useNavigation, type Destination } from "./Navigation";
import { Status, useSession } from "./Session";
import { Badge } from "./Badge";
import "./learn.css";

type T = (en: string, id: string) => string;

// USD quotes for practice coins, plus USDC to convert dollars to the display currency.
function useQuotes(ids: string[]) {
  const { me } = useSession();
  const list = [...new Set(["usd-coin", ...ids])].sort().slice(0, 20);
  const { data, error } = useMarket<Price[]>("quotes", {
    ids: list.join(","),
    currency: me.currency,
  });
  return useMemo(() => {
    const usd: Record<string, number> = {};
    for (const q of data ?? []) usd[q.id] = q.usd;
    const cash = data?.find((q) => q.id === "usd-coin");
    // Display currency per US dollar. USDC stands in for the dollar.
    const rate =
      me.currency === "usd" ? 1 : cash ? cash.value / cash.usd : null;
    return { usd, rate, ready: !!data, error };
  }, [data, error, me.currency]);
}

// A streamed price older than two minutes is replaced by a fresh quote.
function recent(at: number) {
  return Date.now() - at < 120000;
}

async function freshUsd(id: string, currency: string) {
  const response = await fetch(
    "/api/public/explore?" +
      new URLSearchParams({ topic: "quotes", ids: id, currency }),
  );
  const [quote] = response.ok ? ((await response.json()) as Price[]) : [];
  if (!quote?.usd) throw new Error("price");
  return quote.usd;
}

function problem(t: T, error: unknown) {
  const code = error instanceof Error ? error.message : "";
  return code === "cash"
    ? t("Not enough practice cash.", "Saldo latihan tidak cukup.")
    : code === "amount"
      ? t("Enter an amount.", "Masukkan jumlah.")
      : t(
          "Price unavailable. Try again in a minute.",
          "Harga belum tersedia. Coba lagi sebentar.",
        );
}

// Buy with practice dollars or sell part of a practice holding at the current
// CoinGecko price, or the live stream price when the plan includes it.
export function PracticeTicket({ coin }: { coin: PracticeCoin }) {
  const t = useText();
  const { me } = useSession();
  const ready = useLearnReady();
  const { cash, holdings, apply } = useLearn();
  const { rate } = useQuotes([coin.id]);
  const live = useLivePrice(coin.id, "usd");
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!ready) return null;
  const held = holdings[coin.id];
  const show = (usd: number) =>
    rate ? money(usd * rate, me.currency) : money(usd, "usd");
  async function price() {
    return live && recent(live.at)
      ? live.price
      : freshUsd(coin.id, me.currency);
  }
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      setDone(await action());
    } catch (e) {
      setError(problem(t, e));
    } finally {
      setBusy(false);
    }
  }
  const spend = () =>
    run(async () => {
      const value = Number(amount.replace(",", "."));
      if (!rate || !(value > 0)) throw new Error("amount");
      const usd = value / rate;
      const p = await price();
      apply((book) => buy(book, coin, usd, p));
      setAmount("");
      return t(
        `Practice buy: ${((usd * (1 - feeRate)) / p).toPrecision(4)} ${coin.symbol} at ${money(p, "usd")}.`,
        `Beli latihan: ${((usd * (1 - feeRate)) / p).toPrecision(4)} ${coin.symbol} di ${money(p, "usd")}.`,
      );
    });
  const sellPart = (fraction: number) =>
    run(async () => {
      const p = await price();
      let result = 0;
      apply((book) => {
        const next = sell(book, coin.id, fraction, p);
        result = next.fills[0].profit ?? 0;
        return next;
      });
      return (
        t("Practice sale done. Result: ", "Jual latihan selesai. Hasil: ") +
        (result >= 0 ? "+" : "−") +
        show(Math.abs(result))
      );
    });
  return (
    <div className="practice-ticket">
      <div className="spread">
        <b className="inline">
          <GraduationCap size={18} aria-hidden />
          {t("Practice with pretend money", "Latihan dengan uang pura-pura")}
        </b>
        <small>
          {t("Cash ", "Kas ")}
          {show(cash)}
        </small>
      </div>
      {live && (
        <small className="inline practice-live">
          <span className="live-dot" aria-hidden />
          {t("Live ", "Langsung ")}
          {money(live.price, "usd")}
        </small>
      )}
      <form
        className="practice-buy"
        onSubmit={(e) => {
          e.preventDefault();
          void spend();
        }}
      >
        <input
          inputMode="decimal"
          aria-label={t(
            "Practice amount in " + me.currency.toUpperCase(),
            "Jumlah latihan dalam " + me.currency.toUpperCase(),
          )}
          placeholder={me.currency.toUpperCase() + " " + t("amount", "jumlah")}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
        />
        <button className="button" disabled={busy || !amount}>
          {t("Buy ", "Beli ") + coin.symbol}
        </button>
      </form>
      <div className="practice-chips">
        {[0.1, 0.25, 0.5].map((share) => (
          <button
            key={share}
            type="button"
            disabled={!rate || cash <= 0}
            onClick={() =>
              rate &&
              setAmount(
                String(
                  Math.floor(
                    cash * share * rate * (me.currency === "idr" ? 1 : 100),
                  ) / (me.currency === "idr" ? 1 : 100),
                ),
              )
            }
          >
            {share * 100}%
          </button>
        ))}
        {held &&
          [0.5, 1].map((fraction) => (
            <button
              key={fraction}
              type="button"
              disabled={busy}
              onClick={() => void sellPart(fraction)}
            >
              {fraction === 1
                ? t("Sell all", "Jual semua")
                : t("Sell half", "Jual separuh")}
            </button>
          ))}
      </div>
      {done && <p role="status">{done}</p>}
      {error && <p role="alert">{error}</p>}
      <small className="note">
        {t(
          `Each practice trade pays a ${feeRate * 100}% fee, like a DEX swap. Nothing here touches your wallet.`,
          `Setiap transaksi latihan dikenai biaya ${feeRate * 100}%, seperti swap DEX. Tidak ada yang menyentuh dompetmu.`,
        )}
      </small>
    </div>
  );
}

function Practice() {
  const t = useText();
  const { me } = useSession();
  const book = useLearn();
  const held = Object.values(book.holdings);
  const { usd, rate, ready } = useQuotes(held.map((h) => h.id));
  const value = equity(book, usd);
  const priced = ready && held.every((h) => usd[h.id]);
  const { apply } = book;
  useEffect(() => {
    if (priced) apply((b) => mark(b, value));
  }, [priced, value, apply]);
  const show = (n: number) =>
    rate ? money(n * rate, me.currency) : money(n, "usd");
  const change = value - startingCash;
  return (
    <>
      <section className="hero-balance wallet-card practice-card">
        <span>
          {t("Practice balance", "Saldo latihan")} · {me.currency.toUpperCase()}
        </span>
        <h1 style={{ "--characters": show(value).length } as CSSProperties}>
          {show(value)}
        </h1>
        <p className="performance">
          <span>
            {change >= 0 ? "+" : "−"}
            {show(Math.abs(change))} ({percent((change / startingCash) * 100)})
          </span>
          <span>
            {t("Max drawdown ", "Drawdown maks ")}
            {book.drawdown.toFixed(1)}%
          </span>
        </p>
        {book.history.length > 2 && (
          <Trend values={book.history.map(([, v]) => v)} large />
        )}
      </section>
      <h2>{t("Your practice coins", "Koin latihanmu")}</h2>
      {!held.length && (
        <p className="note">
          {t(
            "No practice coins yet. Pick one below and buy with pretend money.",
            "Belum ada koin latihan. Pilih di bawah dan beli dengan uang pura-pura.",
          )}
        </p>
      )}
      {held.map((h) => {
        const now = usd[h.id] ? h.quantity * usd[h.id] : null;
        const result = now === null ? null : ((now - h.cost) / h.cost) * 100;
        return (
          <details className="practice-row" key={h.id}>
            <summary className="spread">
              <span className="holding">
                <Badge url={h.image} ticker={h.symbol} />
                <span>
                  {h.name}
                  <small>
                    {h.quantity.toPrecision(5)} {h.symbol}
                  </small>
                </span>
              </span>
              <span>
                {now === null ? "—" : show(now)}
                <small
                  data-trend={result !== null && result < 0 ? "down" : "up"}
                >
                  {percent(result)}
                </small>
              </span>
            </summary>
            <PracticeTicket coin={h} />
          </details>
        );
      })}
      <p className="note">
        {t(
          "Drawdown is the largest fall from your best balance. Real traders watch it to size risk.",
          "Drawdown adalah penurunan terbesar dari saldo tertinggimu. Trader sungguhan memantau ini untuk mengatur risiko.",
        )}
      </p>
    </>
  );
}

function Picks() {
  const t = useText();
  const { me } = useSession();
  const {
    filters: { mode },
  } = useDiscovery();
  const [chosen, choose] = useState<Token>();
  const { data, error, mutate } = useMarket<{ items: Token[] }>("feed", {
    tab: "crypto",
    mode,
    q: "",
    page: "1",
    currency: me.currency,
  });
  if (!data) return <Status error={error} retry={mutate} />;
  return (
    <>
      <h2>{t("Practice a trade", "Latihan transaksi")}</h2>
      <p className="note">
        {t(
          "Coins from your market mode, at real CoinGecko prices.",
          "Koin dari mode pasarmu, dengan harga CoinGecko sungguhan.",
        )}
      </p>
      <div className="practice-picks">
        {data.items.slice(0, 8).map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={chosen?.id === item.id}
            onClick={() => choose(chosen?.id === item.id ? undefined : item)}
          >
            <Badge url={item.image} ticker={item.symbol} />
            {item.symbol}
            <small>{percent(item.change)}</small>
          </button>
        ))}
      </div>
      {chosen && (
        <PracticeTicket
          key={chosen.id}
          coin={{
            id: chosen.id,
            symbol: chosen.symbol,
            name: chosen.name,
            image: chosen.image,
          }}
        />
      )}
      <Attribution />
    </>
  );
}

function History() {
  const t = useText();
  const { fills } = useLearn();
  if (!fills.length) return null;
  return (
    <details className="practice-history">
      <summary>
        {t("Practice history", "Riwayat latihan")} ({fills.length})
      </summary>
      {fills.slice(0, 20).map((f, i) => (
        <div className="spread row" key={f.at + "-" + i}>
          <span>
            {f.side === "buy" ? t("Bought ", "Beli ") : t("Sold ", "Jual ")}
            {f.quantity.toPrecision(4)} {f.symbol}
            <small>
              {new Date(f.at).toLocaleString()} · {money(f.price, "usd")}
            </small>
          </span>
          <span>
            {money(f.usd, "usd")}
            {f.profit !== undefined && (
              <small data-trend={f.profit < 0 ? "down" : "up"}>
                {(f.profit >= 0 ? "+" : "−") + money(Math.abs(f.profit), "usd")}
              </small>
            )}
          </span>
        </div>
      ))}
    </details>
  );
}

type Lesson = {
  id: string;
  title: [string, string];
  body: [string, string];
  link?: { label: [string, string]; to: Destination };
};
const lessons: Lesson[] = [
  {
    id: "blockchain",
    title: ["What a blockchain is", "Apa itu blockchain"],
    body: [
      "A blockchain is a public record kept by thousands of computers at once. Nobody can quietly change it, which also means a payment cannot be undone. Anyone can check a transaction on an explorer like Solscan.",
      "Blockchain adalah catatan publik yang dijaga ribuan komputer sekaligus. Tidak ada yang bisa mengubahnya diam-diam, artinya pembayaran juga tidak bisa dibatalkan. Siapa pun bisa memeriksa transaksi di explorer seperti Solscan.",
    ],
  },
  {
    id: "seed",
    title: ["Your wallet and seed phrase", "Dompet dan frasa pemulihan"],
    body: [
      "Your seed phrase is your wallet. Whoever has those words can take everything. No app, exchange, support agent, police officer or friend ever needs them.",
      "Frasa pemulihan adalah dompetmu. Siapa pun yang memilikinya bisa mengambil semuanya. Tidak ada aplikasi, bursa, CS, polisi, atau teman yang perlu tahu.",
    ],
  },
  {
    id: "promises",
    title: ["Scam: guaranteed profit", "Penipuan: untung dijamin"],
    body: [
      "No one can promise fixed daily returns in crypto. 'Double your SOL', 'pay a fee to withdraw your profit' and 'invite friends to unlock earnings' are classic scams.",
      "Tidak ada yang bisa menjanjikan untung harian tetap di kripto. 'SOL jadi dua kali lipat', 'bayar biaya untuk menarik profit', dan 'ajak teman untuk membuka penghasilan' adalah penipuan klasik.",
    ],
  },
  {
    id: "calls",
    title: ["Scam: calls and fake support", "Penipuan: telepon dan CS palsu"],
    body: [
      "Scammers call or message pretending to be support, a bank or the police, and push you to move money right now. Hang up and check yourself. Call protection locks the wallet during calls.",
      "Penipu menelepon atau mengirim pesan sebagai CS, bank, atau polisi, lalu mendesakmu memindahkan uang sekarang juga. Tutup teleponnya dan periksa sendiri. Perlindungan panggilan mengunci dompet saat ada telepon.",
    ],
    link: {
      label: ["Open call protection", "Buka perlindungan panggilan"],
      to: { page: "settings" },
    },
  },
  {
    id: "rug",
    title: [
      "Scam: fake tokens and rug pulls",
      "Penipuan: token palsu dan rug pull",
    ],
    body: [
      "Anyone can create a token with any name and logo. Check the mint address, the GT Score, how much the top 10 wallets hold and whether the issuer can still mint or freeze. Big red flags: one group holds most of the supply, or you cannot sell.",
      "Siapa pun bisa membuat token dengan nama dan logo apa saja. Periksa alamat mint, GT Score, porsi 10 dompet teratas, dan apakah penerbit masih bisa mencetak atau membekukan. Tanda bahaya: satu kelompok memegang sebagian besar pasokan, atau token tidak bisa dijual.",
    ],
    link: {
      label: ["Check Jupiter's safety data", "Cek data keamanan Jupiter"],
      to: { page: "coin", id: "jupiter-exchange-solana" },
    },
  },
  {
    id: "whales",
    title: ["Pump, dump and whales", "Pump, dump, dan whale"],
    body: [
      "Coins that jump on hype often fall when early holders sell. Large sells by whales can move the price in minutes. Market alerts show big trades on the coins you hold.",
      "Koin yang melonjak karena hype sering jatuh saat pemegang awal menjual. Penjualan besar oleh whale bisa menggerakkan harga dalam hitungan menit. Peringatan pasar menampilkan transaksi besar pada koin yang kamu pegang.",
    ],
    link: {
      label: ["Ask about whales", "Tanya soal whale"],
      to: { page: "agent" },
    },
  },
  {
    id: "risk",
    title: ["Volatility and drawdown", "Volatilitas dan drawdown"],
    body: [
      "Crypto prices can drop 20% in a day. Drawdown is the fall from your best balance. Practice here first: see how a position feels when it goes red, then decide how much real money you could leave untouched.",
      "Harga kripto bisa turun 20% dalam sehari. Drawdown adalah penurunan dari saldo tertinggimu. Berlatih di sini dulu: rasakan posisi yang sedang merah, lalu putuskan berapa uang sungguhan yang sanggup kamu diamkan.",
    ],
  },
];

function Lessons() {
  const t = useText();
  const { lessons: done, finish } = useLearn();
  const { go } = useNavigation();
  return (
    <section className="lessons">
      <h2 className="inline">
        <BookOpen size={20} aria-hidden />
        {t("Crypto from scratch", "Kripto dari nol")}
        <small>
          {done.length}/{lessons.length}
        </small>
      </h2>
      {lessons.map((l) => (
        <details key={l.id} className="lesson" data-done={done.includes(l.id)}>
          <summary>
            {done.includes(l.id) && (
              <Check size={16} aria-label={t("Done", "Selesai")} />
            )}
            {t(...l.title)}
          </summary>
          <p>{t(...l.body)}</p>
          <div className="lesson-actions">
            {l.link && (
              <button
                type="button"
                onClick={() => {
                  finish(l.id);
                  go(l.link!.to);
                }}
              >
                {t(...l.link.label)}
              </button>
            )}
            {!done.includes(l.id) && (
              <button type="button" onClick={() => finish(l.id)}>
                {t("Got it", "Paham")}
              </button>
            )}
          </div>
        </details>
      ))}
    </section>
  );
}

type Question = {
  id: string;
  ask: [string, string];
  options: [string, string][];
  right: number;
  why: [string, string];
};
const quiz: Question[] = [
  {
    id: "support-call",
    ask: [
      "Someone from 'wallet support' calls and asks for your 12 secret words to fix your account.",
      "Seseorang dari 'CS dompet' menelepon dan meminta 12 kata rahasiamu untuk memperbaiki akun.",
    ],
    options: [
      ["Read them out slowly", "Bacakan pelan-pelan"],
      ["Send a screenshot instead", "Kirim tangkapan layar saja"],
      [
        "Hang up. Support never needs them",
        "Tutup telepon. CS tidak pernah butuh itu",
      ],
    ],
    right: 2,
    why: [
      "Your secret words are the wallet itself. Anyone who asks for them is stealing.",
      "Kata rahasia adalah dompet itu sendiri. Siapa pun yang memintanya sedang mencuri.",
    ],
  },
  {
    id: "daily-profit",
    ask: [
      "A group promises 2% profit every day, guaranteed, if you deposit USDC.",
      "Sebuah grup menjanjikan untung 2% setiap hari, dijamin, jika kamu menyetor USDC.",
    ],
    options: [
      ["A great deal", "Kesempatan bagus"],
      ["A classic Ponzi red flag", "Tanda bahaya skema Ponzi"],
      ["Safe if friends already joined", "Aman kalau teman sudah ikut"],
    ],
    right: 1,
    why: [
      "Guaranteed returns are paid from new deposits until the scheme collapses.",
      "Untung yang dijamin dibayar dari setoran baru sampai skemanya runtuh.",
    ],
  },
  {
    id: "new-token",
    ask: [
      "A new token is up 900% today. The top 10 wallets hold 92% and the issuer can still mint more.",
      "Token baru naik 900% hari ini. 10 dompet teratas memegang 92% dan penerbit masih bisa mencetak lagi.",
    ],
    options: [
      ["Buy before it's too late", "Beli sebelum terlambat"],
      ["High rug-pull risk", "Risiko rug pull tinggi"],
      ["Safe because it's trending", "Aman karena sedang tren"],
    ],
    right: 1,
    why: [
      "A few wallets can dump on buyers, and new supply can be printed at any time.",
      "Segelintir dompet bisa menjual ke pembeli, dan pasokan baru bisa dicetak kapan saja.",
    ],
  },
  {
    id: "wrong-address",
    ask: [
      "You sent SOL to the wrong address. What now?",
      "Kamu mengirim SOL ke alamat yang salah. Lalu?",
    ],
    options: [
      ["Ask the bank to reverse it", "Minta bank membatalkannya"],
      [
        "Pay a 'recovery service' that DMs you",
        "Bayar 'jasa pemulihan' yang mengirim DM",
      ],
      [
        "It can't be reversed, so check addresses first",
        "Tidak bisa dibatalkan, jadi periksa alamat dulu",
      ],
    ],
    right: 2,
    why: [
      "Blockchain payments are final. 'Recovery services' that reach out first are scams too.",
      "Pembayaran blockchain bersifat final. 'Jasa pemulihan' yang menghubungi duluan juga penipuan.",
    ],
  },
  {
    id: "airdrop",
    ask: [
      "A site offers free tokens if you connect your wallet and sign a message.",
      "Sebuah situs menawarkan token gratis jika kamu menghubungkan dompet dan menandatangani pesan.",
    ],
    options: [
      ["Sign quickly before it ends", "Tanda tangani cepat sebelum habis"],
      ["Check the official source first", "Periksa sumber resminya dulu"],
      ["Free means no risk", "Gratis berarti tanpa risiko"],
    ],
    right: 1,
    why: [
      "A signature can approve a transfer of everything. Only sign what you understand.",
      "Tanda tangan bisa menyetujui pemindahan semua aset. Tanda tangani hanya yang kamu pahami.",
    ],
  },
];

function Quiz() {
  const t = useText();
  const { answers, answer } = useLearn();
  const score = quiz.filter((q) => answers[q.id] === q.right).length;
  const answered = quiz.filter((q) => q.id in answers).length;
  return (
    <section className="quiz">
      <h2 className="inline">
        <ShieldQuestion size={20} aria-hidden />
        {t("Spot the scam", "Kenali penipuan")}
        <small>
          {score}/{quiz.length}
        </small>
      </h2>
      {quiz.map((q) => {
        const picked = answers[q.id];
        return (
          <fieldset key={q.id} className="question">
            <legend>{t(...q.ask)}</legend>
            {q.options.map((o, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={picked === i}
                data-result={
                  picked === undefined
                    ? undefined
                    : i === q.right
                      ? "right"
                      : picked === i
                        ? "wrong"
                        : undefined
                }
                onClick={() => answer(q.id, i)}
              >
                {t(...o)}
              </button>
            ))}
            {picked !== undefined && (
              <p role="status">
                <b>
                  {picked === q.right
                    ? t("Right. ", "Benar. ")
                    : t("Not quite. ", "Belum tepat. ")}
                </b>
                {t(...q.why)}
              </p>
            )}
          </fieldset>
        );
      })}
      {answered === quiz.length && (
        <p className="note">
          {score === quiz.length
            ? t(
                "Perfect score. Share it with someone who is new to crypto.",
                "Nilai sempurna. Bagikan ke orang yang baru mengenal kripto.",
              )
            : t(
                "Tap another answer to try again.",
                "Ketuk jawaban lain untuk mencoba lagi.",
              )}
        </p>
      )}
    </section>
  );
}

export function LearnScreen() {
  const t = useText();
  const ready = useLearnReady();
  const { on, setOn, reset } = useLearn();
  const [confirm, setConfirm] = useState(false);
  return (
    <section className="learn">
      <h1 className="inline">
        <GraduationCap size={26} aria-hidden />
        {t("Learn mode", "Mode belajar")}
      </h1>
      <p className="learn-intro">
        {t(
          `Learn how crypto works and how scams work before you risk real money. You get ${money(startingCash, "usd")} of pretend money to buy and sell at real CoinGecko prices, with real gains, losses and drawdowns. It stays in this browser and never touches your wallet.`,
          `Pelajari cara kerja kripto dan modus penipuan sebelum mempertaruhkan uang sungguhan. Kamu mendapat ${money(startingCash, "usd")} uang pura-pura untuk jual beli dengan harga CoinGecko sungguhan, lengkap dengan untung, rugi, dan drawdown nyata. Semuanya tersimpan di browser ini dan tidak menyentuh dompetmu.`,
        )}
      </p>
      {!ready ? (
        <Status />
      ) : (
        <>
          <label className="learn-switch spread">
            <span>
              {t("Practice on token pages", "Latihan di halaman token")}
              <small>
                {t(
                  "Adds a practice ticket to every coin in Invest.",
                  "Menambahkan tiket latihan di setiap koin pada Investasi.",
                )}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={on}
              onChange={(e) => setOn(e.target.checked)}
            />
          </label>
          <Practice />
          <Picks />
          <History />
          <Lessons />
          <Quiz />
          <div className="learn-reset">
            {confirm ? (
              <>
                <span>
                  {t(
                    "Start over with fresh practice cash?",
                    "Mulai ulang dengan kas latihan baru?",
                  )}
                </span>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    reset();
                    setConfirm(false);
                  }}
                >
                  {t("Reset", "Atur ulang")}
                </button>
                <button type="button" onClick={() => setConfirm(false)}>
                  {t("Keep", "Batal")}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="inline"
                onClick={() => setConfirm(true)}
              >
                <RotateCcw size={16} aria-hidden />
                {t("Reset practice", "Atur ulang latihan")}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// Shown on a token page while Learn mode is on.
export function TokenPractice({ item }: { item: Token }) {
  const ready = useLearnReady();
  const on = useLearn((s) => s.on);
  if (!ready || !on) return null;
  return (
    <PracticeTicket
      coin={{
        id: item.id,
        symbol: item.symbol,
        name: item.name,
        image: item.image,
      }}
    />
  );
}
