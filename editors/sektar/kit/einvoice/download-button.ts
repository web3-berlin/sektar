import type { InvoiceState } from "document-models/invoice";
import { t } from "../../i18n/index.js";
import { blockers } from "../invoice.js";
import type { EInvoiceAction, EInvoiceRules } from "./requirement.js";

/**
 * How the e-invoice buttons look and whether they work, for one invoice.
 * `rules` are the ones the invoice's panel shows: when they are not the
 * German ones, the panel doesn't list what blocks the e-invoice, so the
 * title and `note` say it.
 */
export function eInvoiceButtons(
  action: EInvoiceAction,
  state: InvoiceState,
  rules: EInvoiceRules,
): {
  show: boolean;
  variant: "primary" | "secondary";
  disabled: boolean;
  title: string | undefined;
  note: string | undefined;
} {
  const voided = state.status === "VOID";
  const draft = state.status === "DRAFT";
  const needs =
    voided || draft ? [] : blockers(state, "zugferd").map((c) => c.text);
  const unlisted = needs.length > 0 && rules !== "zugferd";
  return {
    show: action !== "hidden",
    variant: action === "primary" ? "primary" : "secondary",
    disabled: voided || draft || needs.length > 0,
    title: voided
      ? t("einvoice.voided", { ns: "invoice" })
      : draft
        ? t("einvoice.draft", { ns: "invoice" })
        : unlisted
          ? needs.join(" ")
          : needs.length
            ? t("einvoice.fixFirst", { ns: "invoice" })
            : undefined,
    note: unlisted
      ? t("einvoice.note", { ns: "invoice", needs: needs.join(" ") })
      : undefined,
  };
}
