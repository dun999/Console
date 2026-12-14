import { ThemePicker } from "./Theme";
import { AskLimits } from "./AskLimits";
import { Go, useNavigation } from "./Navigation";
import {
  Ellipsis,
  Eye,
  UserRound,
  ArrowUpRight,
  ArrowDownLeft,
  Gift,
  ContactRound,
  Copy,
  Check,
  ArrowRight,
  X,
  ChevronDown,
} from "lucide-react";
import { ModeButton, modeInfo } from "./Onboarding";
import { Picker } from "./Picker";
import { PortfolioSections } from "./Portfolio";
import { Pocket } from "./Pocket";

import { QRCodeSVG } from "qrcode.react";
import { useRef, useState } from "react";
import { short, type Activity, type Contact } from "@arunika/shared";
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
function WatchWallet() {
  const session = useSession();
  const t = useText();
  const sheet = useRef<HTMLDialogElement>(null);
  if (!session.guest) return null;
  const label = t("Solana address", "Alamat Solana");
  const title = t("View a public wallet", "Lihat dompet publik");
  return (
    <>
      <button
        type="button"
        className="wallet-more"
        aria-label={title}
        aria-haspopup="dialog"
        onClick={() => sheet.current?.showModal()}
      >
        <Ellipsis size={23} />
      </button>
      <dialog
        ref={sheet}
        className="picker-sheet watch-wallet"
        aria-labelledby="watch-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) sheet.current?.close();
        }}
      >
        <div className="sheet-body">
          <div className="spread">
            <h2 id="watch-title">{title}</h2>
            <button
              type="button"
              className="sheet-close"
              aria-label={t("Close", "Tutup")}
              onClick={() => sheet.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          <p>
            {t(
              "Enter a public Solana address to see token balances, Meteora positions and unclaimed fees.",
              "Masukkan alamat publik Solana untuk melihat saldo token, posisi Meteora, dan biaya yang belum diklaim.",
            )}
          </p>
          <form
            className="lookup"
            onSubmit={(e) => {
              e.preventDefault();
              const address = new FormData(e.currentTarget).get("address");
              if (typeof address !== "string") return;
              sheet.current?.close();
              session.watch(address);
            }}
          >
            <input
              type="search"
              name="address"
              aria-label={label}
              placeholder={label}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              pattern="[1-9A-HJ-NP-Za-km-z]{32,44}"
              maxLength={44}
            />
            <button
              type="submit"
              aria-label={t("View portfolio", "Lihat portofolio")}
            >
              <ArrowRight size={21} />
            </button>
          </form>
          <small>
            <Eye size={15} aria-hidden />
            {t("Read-only · Solana & Meteora", "Hanya baca · Solana & Meteora")}
          </small>
        </div>
      </dialog>
    </>
  );
}

export function Wallet() {
  const t = useText();
  const session = useSession();
  const { me, guest } = session;
  const owner = guest ? session.watching : me.address;
  return (
    <>
      {guest && !owner && (
        <section className="guest-wallet">
          <div className="spread wallet-intro wallet-card">
            <div>
              <small>
                <UserRound size={16} aria-hidden />
                {me.handle ? "@" + me.handle + " · " : ""}
                {t("Guest", "Tamu")}
              </small>
              <h1>{t("Your wallet", "Dompetmu")}</h1>
            </div>
            <Pocket symbol={modeInfo[me.mode ?? "balanced"].symbol} />
          </div>
          <WalletActions />
        </section>
      )}
      {guest && owner && (
        <div className="spread watch-label">
          <b>
            {t("Read-only", "Hanya baca")} · {short(owner)}
          </b>
          <button
            type="button"
            className="inline"
            onClick={() => session.watch("")}
          >
            {t("Close", "Tutup")}
            <X size={16} />
          </button>
        </div>
      )}
      <PortfolioSections
        owner={owner}
        actions={guest ? null : <WalletActions />}
        lookup={guest && !owner ? <WatchWallet /> : null}
      />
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
        bgColor="#ffffff"
        fgColor="#19191b"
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
  const [showAddress, setShowAddress] = useState(false);
  const [copied, setCopied] = useState(false);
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
        <div className="identity">
          <button
            type="button"
            className="identity-toggle"
            aria-expanded={showAddress}
            aria-controls="settings-wallet-address"
            onClick={() => setShowAddress((open) => !open)}
          >
            <span className="identity-handle">@{me.handle}</span>
            <ChevronDown size={24} aria-hidden />
            <span className="sr-only">
              {showAddress
                ? t("Hide wallet address", "Sembunyikan alamat dompet")
                : t("Show wallet address", "Tampilkan alamat dompet")}
            </span>
          </button>
          {showAddress && (
            <div id="settings-wallet-address" className="identity-address">
              <span>{t("Wallet address", "Alamat dompet")}</span>
              <p className="address">{me.address}</p>
              <button
                type="button"
                className="identity-copy"
                onClick={() =>
                  act.run(async () => {
                    await navigator.clipboard.writeText(me.address ?? "");
                    setCopied(true);
                  })
                }
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? t("Copied", "Disalin") : t("Copy", "Salin")}
              </button>
            </div>
          )}
        </div>
      )}
      <ThemePicker />
      <div className="settings-list">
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
      </div>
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
  const contacts = useRead<Contact[]>(guest ? null : "contacts");
  const saved = new Set(contacts.data?.map((c) => c.address));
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
            {a.counterparty && contacts.data && !saved.has(a.counterparty) && (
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
