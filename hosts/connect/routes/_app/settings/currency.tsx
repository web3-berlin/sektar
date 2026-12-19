import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  correctAccountCurrency,
  setBookCurrency,
  setManualRate,
  useSektarDrive,
} from "../../../../../editors/sektar/kit/data.js";
import {
  useAccountRows,
  useBookSettings,
  useCurrencyBooks,
  type AccountRow,
  type CurrencyPairRow,
} from "../../../../../editors/sektar/kit/finance-index.js";
import { fmtDate, money } from "../../../../../editors/sektar/kit/format.js";
import { CURRENCIES, parseNumber } from "../../../../../editors/sektar/kit/invoice.js";
import { pairsNeeded } from "../../../../../processors/rate-keeper/rates.js";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
} from "../../../../../editors/sektar/kit/ui.js";
import {
  appNumberLocale,
  t as translate,
} from "../../../../../editors/sektar/i18n/index.js";

// A tab of the settings page: the main currency of the books, and the
// exchange rates that convert every other currency into it.
export const Route = createFileRoute("/_app/settings/currency")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.currency", { ns: "settings" });
      },
      order: 50,
    },
  },
  component: CurrencySettings,
});

/** Up to six significant decimals: a rate is not money. */
const fmtRate = (rate: number) =>
  new Intl.NumberFormat(appNumberLocale(), { maximumFractionDigits: 6 }).format(rate);

function CurrencySettings() {
  const { t } = useTranslation("settings");
  const drive = useSektarDrive();
  const settings = useBookSettings(drive);
  const books = useCurrencyBooks(drive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accounts = useAccountRows(drive);

  if (!drive || !settings || !books) {
    return <p className="sk-small sk-text-muted">{t("loading")}</p>;
  }
  const bookCurrency = settings.bookCurrency;
  const options = [...new Set([bookCurrency, ...CURRENCIES, ...books.inUse.map((c) => c.currency)])];
  const pairs = books.pairs.filter((p) => p.quote === bookCurrency);
  const missing = pairsNeeded(bookCurrency, books.inUse, books.pairs);

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    void work()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="sk-stack sk-stack--6">
      <Card title={t("currency.main.title")}>
        <div className="sk-stack sk-stack--4">
          <p className="sk-small sk-text-secondary">
            {t("currency.main.intro")}
          </p>
          <Field label={t("currency.main.title")} style={{ maxWidth: 240 }}>
            <Select
              value={bookCurrency}
              disabled={busy}
              onChange={(e) => {
                const currency = e.target.value;
                run(async () => {
                  await setBookCurrency(drive, settings.documentId, currency);
                });
              }}
            >
              {options.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card title={t("currency.rates.title")}>
        <div className="sk-stack sk-stack--4">
          <p className="sk-small sk-text-secondary">
            {t("currency.rates.intro")}
          </p>
          {error && <Alert tone="danger">{error}</Alert>}
          {missing.length > 0 && (
            <Alert
              tone="warning"
              title={t("currency.rates.missingTitle", {
                currencies: missing.join(", "),
              })}
            >
              {t("currency.rates.missingBody", { count: missing.length })}
            </Alert>
          )}
          {pairs.length === 0 && missing.length === 0 ? (
            <EmptyState icon="growth" title={t("currency.rates.nothingTitle")}>
              {t("currency.rates.nothingBody", { currency: bookCurrency })}
            </EmptyState>
          ) : (
            <ul className="sk-list sk-list--divided">
              {pairs.map((p) => (
                <PairItem key={p.id} pair={p} />
              ))}
            </ul>
          )}
        </div>
      </Card>

      {accounts.length > 0 && (
        <Card title={t("currency.accounts.title")}>
          <div className="sk-stack sk-stack--4">
            <p className="sk-small sk-text-secondary">
              {t("currency.accounts.intro")}
            </p>
            <ul className="sk-list sk-list--divided">
              {accounts.map((a) => (
                <AccountCurrencyItem key={a.id} account={a} options={options} />
              ))}
            </ul>
          </div>
        </Card>
      )}
    </div>
  );
}

function AccountCurrencyItem({
  account,
  options,
}: {
  account: AccountRow;
  options: string[];
}) {
  const { t } = useTranslation("settings");
  // The currency picked and not yet confirmed: a correction changes what
  // every amount of the account means, so it is never one stray click.
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choices = options.includes(account.currency)
    ? options
    : [account.currency, ...options];

  const confirm = () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    void correctAccountCurrency(account.id, picked)
      .then(() => setPicked(null))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <li className="sk-stack sk-stack--3" style={{ padding: "var(--sk-space-3) 0" }}>
      <div className="sk-row sk-row--4" style={{ justifyContent: "space-between" }}>
        <div>
          <div className="sk-weight-medium">{account.name ?? t("currency.accounts.fallbackName")}</div>
          <div className="sk-caption sk-tabular">
            {[account.institution, money(account.balance, account.currency)]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <Select
          aria-label={
            account.name
              ? t("currency.accounts.selectLabel", { name: account.name })
              : t("currency.accounts.selectLabelFallback")
          }
          style={{ width: 120 }}
          value={picked ?? account.currency}
          disabled={busy}
          onChange={(e) =>
            setPicked(e.target.value === account.currency ? null : e.target.value)
          }
        >
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>
      {picked && (
        <Alert
          tone="warning"
          title={t("currency.accounts.changeTitle", {
            from: account.currency,
            to: picked,
          })}
          actions={
            <div className="sk-row sk-row--2">
              <Button variant="primary" size="sm" disabled={busy} onClick={confirm}>
                {t("currency.accounts.changeButton", { to: picked })}
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setPicked(null)}>
                {t("actions.cancel", { ns: "common" })}
              </Button>
            </div>
          }
        >
          {t("currency.accounts.changeBody", {
            from: money(account.balance, account.currency),
            to: money(account.balance, picked),
          })}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </li>
  );
}

function PairItem({ pair }: { pair: CurrencyPairRow }) {
  const { t } = useTranslation("settings");
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = () => {
    const value = parseNumber(rate);
    if (value === null || value <= 0) {
      setError(t("currency.pair.enterRate"));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setError(t("currency.pair.pickDay"));
      return;
    }
    setBusy(true);
    setError(null);
    void setManualRate(pair.id, day, value)
      .then(() => {
        setEditing(false);
        setRate("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <li className="sk-stack sk-stack--3" style={{ padding: "var(--sk-space-3) 0" }}>
      <div className="sk-row sk-row--4" style={{ justifyContent: "space-between" }}>
        <div>
          <div className="sk-weight-medium sk-tabular">
            {pair.lastRate === null
              ? t("currency.pair.to", { base: pair.base, quote: pair.quote })
              : `1 ${pair.base} = ${fmtRate(pair.lastRate)} ${pair.quote}`}
          </div>
          <div className="sk-caption">
            {pair.lastDay
              ? `${fmtDate(pair.lastDay)} · ${pair.lastSource ?? t("currency.pair.unknownSource")} · ${t("currency.pair.days", { count: pair.rateCount })}`
              : t("currency.pair.noRate")}
          </div>
        </div>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {t("currency.pair.setRate")}
          </Button>
        )}
      </div>
      {editing && (
        <div className="sk-row sk-row--3" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label={t("currency.pair.day")}>
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Field
            label={t("currency.pair.rateField", {
              base: pair.base,
              quote: pair.quote,
            })}
            error={error ?? undefined}
          >
            <Input
              inputMode="decimal"
              value={rate}
              placeholder="0.90"
              onChange={(e) => setRate(e.target.value)}
            />
          </Field>
          <Button variant="primary" size="sm" disabled={busy} onClick={save}>
            {t("actions.save", { ns: "common" })}
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(false)}>
            {t("actions.cancel", { ns: "common" })}
          </Button>
        </div>
      )}
    </li>
  );
}
