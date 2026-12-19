import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  setVat,
  useSektarDrive,
} from "../../../../../editors/sektar/kit/data.js";
import { useVatProfile } from "../../../../../editors/sektar/kit/use-vat-profile.js";
import {
  parseRates,
  RatesError,
  VAT_COUNTRIES,
} from "../../../../../editors/sektar/kit/vat.js";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Select,
} from "../../../../../editors/sektar/kit/ui.js";
import { t as translate } from "../../../../../editors/sektar/i18n/index.js";

// A tab of the settings page: the books' VAT country and rates.
export const Route = createFileRoute("/_app/settings/vat")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.vat", { ns: "settings" });
      },
      order: 52,
    },
  },
  component: VatSettings,
});

function VatSettings() {
  const { t } = useTranslation("settings");
  const drive = useSektarDrive();
  const profile = useVatProfile();
  const { settingsId, loading } = profile;
  const saved = profile.rates.join(", ");
  // The text being typed, until it is saved; then the saved rates show again.
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!drive || loading)
    return <p className="sk-small sk-text-muted">{t("loading")}</p>;
  const country = profile.vatCountry ?? profile.country;

  const save = (nextCountry: string, rates: number[] | null) => {
    setBusy(true);
    setError(null);
    void setVat(drive, settingsId, nextCountry, rates)
      .then(() => setTyped(null))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };
  const saveRates = () => {
    if (busy) return;
    if (typed === null) return;
    if (typed === saved) {
      setError(null);
      return setTyped(null);
    }
    try {
      save(country, parseRates(typed));
    } catch (err) {
      setError(
        err instanceof RatesError
          ? err.code === "duplicate"
            ? t("vat.errors.duplicate")
            : t("vat.errors.notARate", { value: err.value })
          : err instanceof Error
            ? err.message
            : String(err),
      );
    }
  };

  return (
    <div className="sk-stack sk-stack--6">
      <Card title={t("vat.title")}>
        <form
          className="sk-stack sk-stack--4"
          onSubmit={(e) => {
            e.preventDefault();
            saveRates();
          }}
        >
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label={t("vat.country")} style={{ maxWidth: 240 }}>
            <Select
              value={country}
              disabled={busy}
              onChange={(e) => save(e.target.value, null)}
            >
              {VAT_COUNTRIES.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t("vat.rates")}
            hint={t("vat.ratesHint")}
            style={{ maxWidth: 240 }}
          >
            <Input
              value={typed ?? saved}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={saveRates}
            />
          </Field>
          <div>
            <Button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => save(country, null)}
            >
              {t("vat.useCountryRates")}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
