import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  currentLanguage,
  LANGUAGES,
  setLanguage,
  t as translate,
  type Language,
} from "../../../../../editors/sektar/i18n/index.js";
import { Alert, Card, Field, Select } from "../../../../../editors/sektar/kit/ui.js";

// A tab of the settings page: the language of Sektar, kept per browser.
export const Route = createFileRoute("/_app/settings/language")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.language", { ns: "settings" });
      },
      order: 8,
    },
  },
  component: LanguageSettings,
});

function LanguageSettings() {
  // Re-renders when the language changes: no reload needed.
  const { t } = useTranslation("settings");
  const [failed, setFailed] = useState(false);
  return (
    <div className="sk-stack sk-stack--6">
      <Card title={t("language.title")}>
        <Field
          label={t("language.label")}
          hint={t("language.hint")}
          style={{ maxWidth: 240 }}
        >
          <Select
            value={currentLanguage()}
            onChange={(e) => {
              setFailed(false);
              setLanguage(e.target.value as Language).catch(() => setFailed(true));
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </Select>
        </Field>
        {failed && <Alert tone="danger">{t("language.failed")}</Alert>}
      </Card>
    </div>
  );
}
