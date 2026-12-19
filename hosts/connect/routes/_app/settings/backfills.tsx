import { createFileRoute } from "@tanstack/react-router";
import { OpenDrive } from "../../-shared/drive-link.js";
import { t as translate } from "../../../../../editors/sektar/i18n/index.js";
import { useTranslation } from "react-i18next";

// A link in the settings menu: it opens the Backfills drive's own page.
export const Route = createFileRoute("/_app/settings/backfills")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.backfills", { ns: "settings" });
      },
      order: 70,
    },
  },
  component: BackfillsLink,
});

function BackfillsLink() {
  const { t } = useTranslation("settings");
  return <OpenDrive slug="backfills" label={t("tabs.backfills")} />;
}
