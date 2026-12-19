import type { InvoiceState } from "document-models/invoice";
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
      ? "A void invoice has no e-invoice"
      : draft
        ? "Issue the invoice first"
        : unlisted
          ? needs.join(" ")
          : needs.length
            ? "Fix what the e-invoice panel lists first"
            : undefined,
    note: unlisted ? `For the e-invoice: ${needs.join(" ")}` : undefined,
  };
}
