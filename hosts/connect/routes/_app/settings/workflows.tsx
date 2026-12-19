import { createFileRoute } from "@tanstack/react-router";
import { OpenDrive } from "../../-shared/drive-link.js";
import { t as translate } from "../../../../../editors/sektar/i18n/index.js";
import { useTranslation } from "react-i18next";

// A link in the settings menu: it opens the Workflows drive's own page.
export const Route = createFileRoute("/_app/settings/workflows")({
  staticData: {
    settings: {
      // Read when the tab is drawn, so it follows the language.
      get label() {
        return translate("tabs.workflows", { ns: "settings" });
      },
      order: 60,
    },
  },
  component: WorkflowsLink,
});

function WorkflowsLink() {
  const { t } = useTranslation("settings");
  return <OpenDrive slug="workflows" label={t("tabs.workflows")} />;
}
