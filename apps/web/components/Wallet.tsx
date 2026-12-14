import { AskLimits } from "./AskLimits";
import { Badge } from "./Badge";
import { Go, useNavigation } from "./Navigation";
import {
  ArrowUpRight,
  ArrowDownLeft,
  Gift,
  ContactRound,
  Copy,
  Check,
  ChevronRight,
} from "lucide-react";
import { ModeButton, modeInfo } from "./Onboarding";
import { Picker } from "./Picker";
import { WalletMarkets } from "./Explore";
import { Pocket } from "./Pocket";

import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import {
  money,
  short,
  type Portfolio,
  type Activity,
  type Contact,
} from "@arunika/shared";
import { useText, Attribution } from "./Common";
import { useSession, useRead, Status, useAction } from "./Session";
function WalletActions() {
  const t = useText();
  return (
    <div className="actions">
      <Go to="send">
        <ArrowUpRight />
        {t("Send", "Kirim")}
      </Go>
      <Go to="receive">
        <ArrowDownLeft />
        {t("Receive", "Terima")}
      </Go>
      <Go to="gift">
        <Gift />
        {t("Gift", "Hadiah")}
      </Go>
      <Go to="contacts">
        <ContactRound />
        {t("Contacts", "Kontak")}
      </Go>
    </div>
  );
}
function GuestWallet() {
  const t = useText();
  const { me } = useSession();
  return (
    <section className="guest-wallet">
      <div className="spread wallet-intro">
        <div>
          <small>
            {me.handle ? "@" + me.handle + " · " : ""}
            {t("Guest", "Tamu")}
          </small>
          <h1>{t("Your wallet", "Dompetmu")}</h1>
        </div>
        <Pocket symbol={modeInfo[me.mode ?? "balanced"].symbol} />
      </div>
      <WalletActions />
    </section>
  );
}
export function Wallet() {
  const { guest } = useSession();
  return (
    <>
      {guest ? <GuestWallet /> : <PortfolioWallet />}
      <WalletMarkets />
    </>
  );
}
function PortfolioWallet() {
  const { me } = useSession();
  const t = useText();
  const { data: p, error, mutate } = useRead<Portfolio>("portfolio", 60000);
  if (!p || error) return <Status error={error} retry={mutate} />;
  const show = (n: number | null) =>
    n === null
      ? t("Price unavailable", "Harga tidak tersedia")
      : money(n, me.currency);
  const main = p.holdings.filter(
    (h) => me.currency !== "idr" || h.value === null || h.value >= 1000,
  );
  const dust = p.holdings.filter((h) => !main.includes(h));
  const line = (h: Portfolio["holdings"][number]) => (
    <div className="spread row" key={h.id ?? h.symbol}>
      <div className="holding">
        <Badge url={h.image} ticker={h.symbol} />
        <div>
          {h.id ? (
            <Go className="inline" to={{ page: "coin", id: h.id }}>
              {h.name}
              <ChevronRight size={16} />
            </Go>
          ) : (
            h.name
          )}
          <small>
            {h.amount} {h.symbol}
          </small>
        </div>
      </div>
      <div>
        {show(h.value)}
        <small>
          {h.change != null &&
            (h.change > 0 ? "+" : "") + h.change.toFixed(2) + "% · 24h"}
        </small>
      </div>
    </div>
  );
  return (
    <>
      <section className="center hero-balance">
        <Go to="settings">
          {p.partial
            ? t("Priced holdings", "Aset dengan harga")
            : t("Total balance", "Total saldo")}{" "}
          · {me.currency.toUpperCase()}
        </Go>
        <h1>{show(p.total)}</h1>
        {p.holdings.length > 0 && <Attribution at={p.at} />}
        <WalletActions />
      </section>
      <div className="spread">
        <h2>{t("Assets", "Aset")}</h2>
      </div>
      {main.map(line)}
      {dust.length > 0 && (
        <details>
          <summary>
            {t("Small balances", "Saldo kecil")} ({dust.length})
          </summary>
          {dust.map(line)}
        </details>
      )}
      {!p.holdings.length ? (
        <p className="status">
          {t(
            "Receive SOL or USDC on Solana to get started. Keep some SOL for fees.",
            "Terima SOL atau USDC di Solana. Sisakan SOL untuk biaya.",
          )}
        </p>
      ) : (
        <Attribution at={p.at} />
      )}
      {!p.holdings.some(
        (h) => h.id === "solana" && Number(h.amount) >= 0.005,
      ) && (
        <p className="status">
          {t("You need SOL for fees.", "Perlu SOL untuk biaya.")}{" "}
          <Go to={{ page: "invest", id: "solana" }}>
            {t("Get SOL", "Beli SOL")}
          </Go>
        </p>
      )}
    </>
  );
}
export function Receive() {
  const { me } = useSession();
  const t = useText();
  const [copied, set] = useState(false);
  const act = useAction();
  if (!me.address)
    return (
      <section className="center form">
        <h1>{t("Receive", "Terima")}</h1>
        <Pocket symbol="USDC" />
        <p>
          {t(
            "Your Solana address and QR code appear here when you connect a wallet.",
            "Alamat Solana dan kode QR akan muncul setelah dompet terhubung.",
          )}
        </p>
      </section>
    );
  return (
    <section className="center form">
      <h1>{t("Receive", "Terima")}</h1>
      <strong>@{me.handle}</strong>
      <QRCodeSVG
        value={me.address}
        size={224}
        marginSize={4}
        bgColor="#fbf6ed"
        fgColor="#291f22"
        title="Solana address"
      />
      <p>{t("Solana network only", "Khusus jaringan Solana")}</p>
      <p className="address">{me.address}</p>
      <button
        className="button"
        onClick={() =>
          act.run(async () => {
            await navigator.clipboard.writeText(me.address);
            set(true);
          })
        }
      >
        {copied ? <Check /> : <Copy />}
        {copied ? t("Copied", "Disalin") : t("Copy address", "Salin alamat")}
      </button>
      {act.error && <Status error={act.error} />}
    </section>
  );
}
export function Preferences({
  switchLanguage,
}: {
  switchLanguage: () => void;
}) {
  const { reset } = useNavigation();
  const session = useSession();
  const { me, api, refresh, logout } = session;
  const { data, error } = useRead<string[]>("currencies");
  const act = useAction(),
    t = useText();
  const [currency, changeCurrency] = useState(me.currency);
  const [saved, set] = useState(false);
  return (
    <form
      className="form preferences"
      onChange={() => set(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        if (session.guest) return;
        act.run(async () => {
          await api(
            "me",
            {
              currency: values.get("currency"),
              eligible: !!values.get("eligible"),
            },
            "PATCH",
          );
          await refresh();
          set(true);
        });
      }}
    >
      <h1>{t("Settings", "Pengaturan")}</h1>
      {session.guest ? (
        <p className="note">
          {t(
            "Guest preferences are saved on this device.",
            "Pengaturan tamu disimpan di perangkat ini.",
          )}
        </p>
      ) : (
        <>
          <b>@{me.handle}</b>
          <p className="address">{me.address}</p>
        </>
      )}
      <div className="spread">
        <span>{t("Market mode", "Mode pasar")}</span>
        <ModeButton />
      </div>
      <div className="spread field-picker">
        <span>{t("Display currency", "Mata uang")}</span>
        <Picker
          label={t("Display currency", "Mata uang")}
          name="currency"
          value={currency}
          options={(session.guest
            ? ["idr", "usd"]
            : (data ?? [me.currency])
          ).map((value) => ({ value, label: value.toUpperCase() }))}
          onChange={(value) => {
            changeCurrency(value);
            if (session.guest) session.setCurrency(value);
            set(false);
          }}
        />
      </div>
      <div className="spread field-picker">
        <span>{t("Language", "Bahasa")}</span>
        <Picker
          label={t("Language", "Bahasa")}
          value={t("en", "id")}
          options={[
            { value: "en", label: "English" },
            { value: "id", label: "Indonesia" },
          ]}
          onChange={(next) => {
            if (next !== t("en", "id")) switchLanguage();
          }}
        />
      </div>
      <AskLimits />
      {me.region && (
        <label className="check">
          <input type="checkbox" defaultChecked={me.stocks} name="eligible" />
          {t(
            "I am not a US person, do not reside in a restricted region, and am eligible for xStocks.",
            "Saya bukan warga atau subjek AS, tidak tinggal di wilayah terlarang, dan memenuhi syarat xStocks.",
          )}{" "}
          <a
            href="https://xstocks.com/partner"
            target="_blank"
            rel="noreferrer"
          >
            {t("Restrictions", "Pembatasan")}
          </a>
        </label>
      )}
      {(error || act.error) && <Status error={error || act.error} />}
      {!session.guest && (
        <button disabled={act.busy || !data} className="button">
          {saved
            ? t("Saved", "Tersimpan")
            : t("Save preferences", "Simpan pengaturan")}
        </button>
      )}
      <button
        className="reset-account"
        type="button"
        onClick={() => {
          reset();
          void logout();
        }}
      >
        {session.guest
          ? t("Reset guest setup", "Atur ulang profil tamu")
          : t("Sign out", "Keluar")}
      </button>
    </form>
  );
}
export function Contacts({ address = "" }: { address?: string }) {
  const t = useText(),
    { api, guest } = useSession();
  const list = useRead<Contact[]>("contacts");
  const act = useAction();
  const [query, set] = useState(address);
  const [label, setLabel] = useState("");
  return (
    <>
      <h1>{t("Contacts", "Kontak")}</h1>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(async () => {
            await api("contacts", { query, label });
            set("");
            setLabel("");
            await list.mutate();
          });
        }}
      >
        <label>
          {t("Name", "Nama")}
          <input
            required
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label>
          {t("Handle, .sol or address", "Nama, .sol atau alamat")}
          <input required value={query} onChange={(e) => set(e.target.value)} />
        </label>
        {guest ? (
          <p>
            {t("Sign in to save contacts.", "Masuk untuk menyimpan kontak.")}
          </p>
        ) : (
          <button className="button" disabled={act.busy}>
            {t("Save contact", "Simpan kontak")}
          </button>
        )}
      </form>
      {(act.error || list.error) && <Status error={act.error || list.error} />}
      {list.data?.map((c) => (
        <div key={c.address} className="spread row">
          <Go to={{ page: "send", address: c.address }}>
            {c.label}
            <small>{c.sns || short(c.address)}</small>
          </Go>
          <div className="inline">
            <button
              onClick={() => {
                set(c.address);
                setLabel(c.label);
              }}
            >
              {t("Edit", "Ubah")}
            </button>
            <button
              onClick={() =>
                act.run(async () => {
                  if (confirm(t("Remove ", "Hapus ") + c.label + "?")) {
                    await api("contacts", { address: c.address }, "DELETE");
                    await list.mutate();
                  }
                })
              }
            >
              {t("Remove", "Hapus")}
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
export function ActivityFeed() {
  const t = useText(),
    list = useRead<Activity[]>("activity", 30000);
  const { guest } = useSession();
  if (guest)
    return (
      <section className="center form">
        <h1>{t("Activity", "Aktivitas")}</h1>
        <p>
          {t(
            "Your transfers, gifts and trades will appear here once you connect a wallet.",
            "Transfer, hadiah, dan transaksi akan muncul di sini setelah dompet terhubung.",
          )}
        </p>
        <Go className="button" to="invest">
          {t("Browse markets", "Lihat pasar")}
        </Go>
      </section>
    );
  if (!list.data) return <Status error={list.error} retry={list.mutate} />;
  return (
    <>
      <h1>{t("Activity", "Aktivitas")}</h1>
      {!list.data.length && (
        <p>{t("No transactions yet.", "Belum ada transaksi.")}</p>
      )}
      {list.data.map((a) => (
        <div className="spread row" key={a.signature}>
          <div>
            {a.description}
            <small>
              {new Date(a.created).toLocaleString()} · {a.kind}
            </small>
            {a.counterparty && (
              <Go to={{ page: "contacts", address: a.counterparty }}>
                {t("Save contact", "Simpan kontak")}
              </Go>
            )}
          </div>
          <a
            className="inline"
            href={"https://explorer.solana.com/tx/" + a.signature}
            target="_blank"
            rel="noreferrer"
          >
            {short(a.signature)}
            <ArrowUpRight size={16} />
          </a>
        </div>
      ))}
      {list.data.length > 0 && <Attribution />}
    </>
  );
}
