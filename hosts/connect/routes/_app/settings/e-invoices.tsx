import { createFileRoute } from "@tanstack/react-router";
import type { EInvoiceMode } from "document-models/books-settings";
import { useState } from "react";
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

// A tab of the settings page: when Sektar offers e-invoices.
export const Route = createFileRoute("/_app/settings/e-invoices")({
  staticData: { settings: { label: "E-invoices", order: 55 } },
  component: EInvoiceSettings,
});

const CHOICES: { value: EInvoiceMode; label: string; text: string }[] = [
  {
    value: "AUTOMATIC",
    label: "Automatic",
    text: "Sektar offers e-invoices for every outgoing invoice and makes them the main action between German businesses.",
  },
  {
    value: "ALWAYS",
    label: "Always",
    text: "The e-invoice is the main action on every outgoing invoice.",
  },
  { value: "OFF", label: "Off", text: "Sektar shows no e-invoice actions." },
];

function EInvoiceSettings() {
  const drive = useSektarDrive();
  const { mode, settingsId, loading } = useEInvoiceMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!drive || loading)
    return <p className="sk-small sk-text-muted">Loading the books…</p>;
  const current = mode ?? "AUTOMATIC";

  return (
    <div className="sk-stack sk-stack--6">
      <Card title="E-invoices">
        <div className="sk-stack sk-stack--4">
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="E-invoices" style={{ maxWidth: 240 }}>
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
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <ul className="sk-stack sk-stack--2 sk-small sk-text-secondary">
            {CHOICES.map((c) => (
              <li key={c.value}>
                <b>{c.label}:</b> {c.text}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
