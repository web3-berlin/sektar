import { createFileRoute } from "@tanstack/react-router";
import type { EInvoiceMode } from "document-models/books-settings";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  setEInvoiceMode,
  useSektarDrive,
} from "../../../../../editors/sektar/kit/data.js";
import { useEInvoiceMode } from "../../../../../editors/sektar/kit/einvoice/use-e-invoice-mode.js";
import {
  Alert,
  Card,
  Field,
  Select,
} from "../../../../../editors/sektar/kit/ui.js";
import { t as translate } from "../../../../../editors/sektar/i18n/index.js";

// A tab of the settings page: when Sektar offers e-invoices.
export const Route = createFileRoute("/_app/settings/e-invoices")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.eInvoices", { ns: "settings" });
      },
      order: 55,
    },
  },
  component: EInvoiceSettings,
});

const CHOICES: { value: EInvoiceMode; label: string; text: string }[] = [
  {
    value: "AUTOMATIC",
    label: "eInvoices.automatic",
    text: "eInvoices.automaticText",
  },
  { value: "ALWAYS", label: "eInvoices.always", text: "eInvoices.alwaysText" },
  { value: "OFF", label: "eInvoices.off", text: "eInvoices.offText" },
];

function EInvoiceSettings() {
  const { t } = useTranslation("settings");
  const drive = useSektarDrive();
  const { mode, settingsId, loading } = useEInvoiceMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!drive || loading)
    return <p className="sk-small sk-text-muted">{t("loading")}</p>;
  const current = mode ?? "AUTOMATIC";

  return (
    <div className="sk-stack sk-stack--6">
      <Card title={t("eInvoices.title")}>
        <div className="sk-stack sk-stack--4">
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label={t("eInvoices.title")} style={{ maxWidth: 240 }}>
            <Select
              value={current}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value as EInvoiceMode;
                setBusy(true);
                setError(null);
                void setEInvoiceMode(drive, settingsId, next)
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              {CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {t(c.label)}
                </option>
              ))}
            </Select>
          </Field>
          <ul className="sk-stack sk-stack--2 sk-small sk-text-secondary">
            {CHOICES.map((c) => (
              <li key={c.value}>
                <b>{t(c.label)}:</b> {t(c.text)}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
