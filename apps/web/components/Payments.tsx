import { useGuestQuotes } from "./Guest";
import { Picker } from "./Picker";
import { PriceChart } from "./PriceChart";
import { useState } from "react";
import { Go } from "./Navigation";
import {
  assets,
  money,
  amountSchema,
  amountText,
  rupiahSchema,
  type Market,
  type Contact,
  type Price,
  type Recipient,
  short,
} from "@arunika/shared";
import { useRead, useSession, Status, useTransaction } from "./Session";
import { ReviewScreen } from "./Review";
import { Attribution, useText } from "./Common";
export function Amount({
  asset,
  amount,
  set,
  currency = "idr",
  toggle,
}: {
  asset: string;
  amount: string;
  set: (v: string) => void;
  currency?: string;
  toggle?: () => void;
}) {
  const t = useText();
  const { guest } = useSession();
  const quotes = useGuestQuotes();
  const privateQuotes = useRead<Price[]>(
    "prices?ids=" + asset + "&currency=" + currency,
    60000,
  );
  const price = guest
    ? quotes.prices?.find((q) => q.id === asset)
    : privateQuotes.data?.[0];
  const rate = guest && currency === "usd" ? price?.usd : price?.value;
  const error = guest ? quotes.error : privateQuotes.error;
  const valid = (currency === "idr" ? rupiahSchema : amountSchema).safeParse(
    amount,
  ).success;
  return (
    <div className="amount-field">
      <div className="spread">
        <label htmlFor="amount">{t("Amount", "Jumlah")}</label>
        {toggle ? (
          <button onClick={toggle} type="button">
            {currency.toUpperCase()} ⇄
          </button>
        ) : (
          <span>IDR</span>
        )}
      </div>
      <input
        id="amount"
        required
        type="text"
        inputMode={currency === "idr" ? "numeric" : "decimal"}
        pattern={currency === "idr" ? "[0-9]+" : "[0-9]+([.][0-9]+)?"}
        placeholder={currency === "idr" ? "Rp" : "$"}
        value={amount}
        onChange={(e) => set(amountText(e.target.value, currency))}
      />
      {error ? (
        <Status error={error} />
      ) : (
        rate &&
        valid && (
          <p>
            ≈{" "}
            {(Number(amount) / rate).toLocaleString("en-US", {
              maximumSignificantDigits: 8,
            })}{" "}
            {assets.find((a) => a.id === asset)?.symbol ?? asset}
          </p>
        )
      )}
      {amount && !valid && (
        <p role="alert">{t("Check your amount.", "Periksa jumlahnya.")}</p>
      )}
      {price && <Attribution at={price.lastUpdatedAt} />}
    </div>
  );
}
function useCatalog() {
  const { me, guest } = useSession();
  const publicFeed = useGuestQuotes();
  const privateFeed = useRead<Market[]>("markets/crypto", 120000);
  const crypto = guest ? publicFeed : privateFeed;
  const stocks = useRead<Market[]>(me.stocks ? "markets/stocks" : null, 120000);
  return {
    crypto,
    stocks,
    all: [...(crypto.data ?? []), ...(stocks.data ?? [])],
  };
}
export function Send({
  gift = false,
  address = "",
}: {
  gift?: boolean;
  address?: string;
}) {
  const t = useText(),
    { api, me, guest } = useSession(),
    tx = useTransaction();
  const [query, setQuery] = useState(address);
  const [amount, setAmount] = useState(""),
    [currency, setCurrency] = useState("idr");
  const [asset, setAsset] = useState(gift ? "solana" : "usd-coin");
  const [note, setNote] = useState("");
  const contacts = useRead<Contact[]>("contacts");
  const stocks = useRead<Market[]>(gift && me.stocks ? "markets/stocks" : null);
  const [to, setTo] = useState<Recipient>();
  const [buy, setBuy] = useState(false);
  const [purchase, setPurchase] = useState<string>();
  if (tx.review || tx.receipt)
    return (
      <ReviewScreen tx={tx}>
        {buy ? (
          <button
            className="button"
            onClick={() => {
              setPurchase(tx.receipt?.signature);
              setBuy(false);
              tx.reset();
            }}
          >
            {t("Continue gift", "Lanjut hadiah")}
          </button>
        ) : (
          to &&
          contacts.data &&
          !contacts.data.some((c) => c.address === to.address) && (
            <Go to={{ page: "contacts", address: to.address }}>
              {t("Save contact", "Simpan kontak")}
            </Go>
          )
        )}
      </ReviewScreen>
    );
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (guest) return;
        tx.run(async () => {
          if (!to) {
            setTo(
              await api<Recipient>(
                "resolve?q=" +
                  encodeURIComponent(query) +
                  (gift ? "&gift=1" : ""),
              ),
            );
            return;
          }
          if (buy)
            return tx.prepare("swap/quote", {
              asset,
              amount,
              currency,
              side: "buy",
            });
          try {
            await tx.prepare(gift ? "gifts" : "tx/transfer", {
              query,
              asset,
              amount,
              currency,
              note,
              expected: to.address,
              purchase,
            });
          } catch (e) {
            if (
              gift &&
              e instanceof Error &&
              e.message.startsWith("Buy the asset")
            )
              setBuy(true);
            throw e;
          }
        });
      }}
    >
      <h1>
        {gift
          ? t("Send a gift", "Kirim hadiah")
          : t("Send money", "Kirim uang")}
      </h1>
      {to ? (
        <>
          <div className="spread">
            <div>
              {query}
              <small>{short(to.address)}</small>
            </div>
            <button
              type="button"
              onClick={() => {
                setTo(undefined);
                setBuy(false);
              }}
            >
              {t("Change", "Ubah")}
            </button>
          </div>
        </>
      ) : (
        <>
          <label>
            {t("Recipient", "Penerima")}
            <input
              required
              placeholder={gift ? "@handle" : "@handle, .sol, address"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {gift && (
            <small>
              {t(
                "Gifts go to conSOLe members by @handle. They reveal it from their notifications.",
                "Hadiah hanya untuk @nama anggota conSOLe. Penerima membukanya dari notifikasi.",
              )}
            </small>
          )}
          {contacts.data
            ?.filter(
              (c) =>
                (!gift || c.handle) &&
                c.label.toLowerCase().includes(query.toLowerCase()),
            )
            .map((c) => (
              <button
                className="spread"
                type="button"
                key={c.address}
                onClick={() =>
                  setQuery(gift && c.handle ? "@" + c.handle : c.address)
                }
              >
                {c.label}
                <small>
                  {gift && c.handle ? "@" + c.handle : short(c.address)}
                </small>
              </button>
            ))}
        </>
      )}
      {(to || guest) && (
        <>
          <div className="spread field-picker">
            <span>{t("Asset", "Aset")}</span>
            <Picker
              label={t("Asset", "Aset")}
              value={asset}
              onChange={(value) => {
                setBuy(false);
                setPurchase(undefined);
                setAsset(value);
              }}
              options={(gift
                ? [...assets, ...(stocks.data ?? [])]
                : assets.filter((a) => ["SOL", "USDC"].includes(a.symbol))
              ).map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>
          {asset.endsWith("-xstock") && <Risk />}
          <Amount
            asset={asset}
            amount={amount}
            set={(v) => {
              setAmount(v);
              setBuy(false);
              setPurchase(undefined);
            }}
            currency={currency}
            toggle={() => {
              setBuy(false);
              setPurchase(undefined);
              setCurrency(currency === "idr" ? "usd" : "idr");
              setAmount("");
            }}
          />
          <label>
            {t("Note (optional)", "Pesan (opsional)")}
            <input
              value={note}
              maxLength={100}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </>
      )}
      {tx.error && <Status error={tx.error} />}
      {guest ? (
        <p className="guest-note">
          {gift
            ? t(
                "Connect a wallet to send this gift.",
                "Hubungkan dompet untuk mengirim hadiah.",
              )
            : t(
                "Connect a wallet to send money.",
                "Hubungkan dompet untuk mengirim uang.",
              )}
        </p>
      ) : (
        <button className="button" disabled={tx.busy}>
          {buy
            ? t("Review purchase first", "Tinjau pembelian dulu")
            : to
              ? t("Review", "Tinjau")
              : t("Continue", "Lanjut")}
        </button>
      )}
    </form>
  );
}
function Risk() {
  const t = useText();
  return (
    <p>
      {t(
        "xStocks are tokens issued by Backed that track share prices. They are not shares. Geographic restrictions apply.",
        "xStocks adalah token Backed yang mengikuti harga saham. Ada pembatasan wilayah.",
      )}
    </p>
  );
}
export function Investment({ id }: { id: string }) {
  const { me, guest } = useSession(),
    t = useText(),
    tx = useTransaction();
  const { all, crypto, stocks } = useCatalog();
  const [amount, setAmount] = useState("");
  const [side, setSide] = useState("buy");
  if (tx.review || tx.receipt) return <ReviewScreen tx={tx} />;
  const item = all.find((a) => a.id === id);
  if (!item)
    return (
      <Status
        error={
          crypto.error ||
          stocks.error ||
          (crypto.data && (!me.stocks || stocks.data)
            ? t("Asset unavailable.", "Aset tidak tersedia.")
            : undefined)
        }
      />
    );
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (guest) return;
        tx.run(() =>
          tx.prepare("swap/quote", {
            asset: id,
            side,
            amount,
            currency: "idr",
          }),
        );
      }}
    >
      <h1>{item.name}</h1>
      <p className="amount">{money(item.price, me.currency)}</p>
      <PriceChart item={{ id, currency: me.currency, at: item.at }} />
      {id.endsWith("-xstock") && <Risk />}
      {id === "usd-coin" ? (
        <Go className="button" to="receive">
          {t("Receive", "Terima")} USDC
        </Go>
      ) : (
        <>
          <div className="spread">
            {["buy", "sell"].map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === side}
                onClick={() => setSide(s)}
              >
                {s === "buy" ? t("Buy", "Beli") : t("Sell", "Jual")}
              </button>
            ))}
          </div>
          <Amount asset={id} amount={amount} set={setAmount} />
          {tx.error && <Status error={tx.error} />}
          {guest ? (
            <p className="guest-note">
              {t(
                "Connect a wallet to trade.",
                "Hubungkan dompet untuk bertransaksi.",
              )}
            </p>
          ) : (
            <button disabled={tx.busy} className="button">
              {t("Review swap", "Tinjau transaksi")}
            </button>
          )}
        </>
      )}
    </form>
  );
}
