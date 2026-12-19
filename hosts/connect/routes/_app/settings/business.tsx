import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BusinessDetails } from "document-models/books-settings";
import {
  businessFieldError,
  businessFieldPatch,
  useBusiness,
} from "../../../../../editors/sektar/kit/business.js";
import {
  setBusiness,
  useSektarDrive,
} from "../../../../../editors/sektar/kit/data.js";
import { useBooksSettingsState } from "../../../../../editors/sektar/kit/use-books-settings.js";
import {
  Alert,
  Card,
  Field,
  Input,
} from "../../../../../editors/sektar/kit/ui.js";
import { t as translate } from "../../../../../editors/sektar/i18n/index.js";

// A tab of the settings page: your business details, which new invoices take.
export const Route = createFileRoute("/_app/settings/business")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.business", { ns: "settings" });
      },
      order: 5,
    },
  },
  component: BusinessSettings,
});

type Key = Exclude<keyof BusinessDetails, "__typename">;

// Each group's title and field labels are `business.groups.<group>` and
// `business.fields.<key>` in the settings area.
const GROUPS: { group: "business" | "tax" | "bank"; fields: Key[] }[] = [
  {
    group: "business",
    fields: [
      "name",
      "street",
      "additionalStreet",
      "postalCode",
      "city",
      "region",
      "country",
      "email",
      "phone",
    ],
  },
  { group: "tax", fields: ["vatId", "taxNumber", "registrationId"] },
  { group: "bank", fields: ["iban", "bic", "accountName"] },
];

function BusinessSettings() {
  const { t } = useTranslation("settings");
  const drive = useSektarDrive();
  const { business } = useBusiness();
  const { settingsId, loading } = useBooksSettingsState();
  // The form stays mounted once loaded, even while a new settings document opens.
  const [loaded, setLoaded] = useState(false);
  if (!loaded && drive && !loading) setLoaded(true);
  // The text being typed per field, until it is saved; then the stored value shows again.
  const [typed, setTyped] = useState<Partial<Record<Key, string>>>({});
  const [error, setError] = useState<{ key: Key; message: string } | null>(
    null,
  );

  if (!drive || !loaded)
    return <p className="sk-small sk-text-muted">{t("loading")}</p>;

  // Forgets the typed text, unless it changed since it was saved.
  const forget = (key: Key, saved?: string) =>
    setTyped((prev) => {
      if (saved !== undefined && prev[key] !== saved) return prev;
      const { [key]: _gone, ...rest } = prev;
      return rest;
    });

  const save = (key: Key) => {
    const text = typed[key];
    if (text === undefined) return;
    setError(null);
    const invalid = businessFieldError(key, text);
    if (invalid) return setError({ key, message: invalid });
    const patch = businessFieldPatch(business, key, text);
    if (!patch) return forget(key);
    void setBusiness(drive, settingsId, patch)
      .then(() => forget(key, text))
      .catch((err: unknown) =>
        setError({
          key,
          message: err instanceof Error ? err.message : String(err),
        }),
      );
  };

  return (
    <div className="sk-stack sk-stack--6">
      {GROUPS.map((group) => (
        <Card key={group.group} title={t(`business.groups.${group.group}`)}>
          <form
            className="sk-stack sk-stack--4"
            onSubmit={(e) => {
              e.preventDefault();
              const active = document.activeElement;
              if (active instanceof HTMLElement) active.blur();
            }}
          >
            {error &&
              error.key !== "country" &&
              group.fields.some((k) => k === error.key) && (
                <Alert tone="danger">{error.message}</Alert>
              )}
            {group.fields.map((key) => (
              <Field
                key={key}
                label={t(`business.fields.${key}`)}
                error={
                  error?.key === key && key === "country"
                    ? error.message
                    : undefined
                }
                style={{ maxWidth: 360 }}
              >
                <Input
                  value={typed[key] ?? business?.[key] ?? ""}
                  onChange={(e) =>
                    setTyped((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  onBlur={() => save(key)}
                />
              </Field>
            ))}
          </form>
        </Card>
      ))}
    </div>
  );
}
