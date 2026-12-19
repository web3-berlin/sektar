import type { EInvoiceMode } from "document-models/books-settings";
import type { InvoiceState } from "document-models/invoice";

/** Which rule set an invoice is checked against. */
export type EInvoiceRules = "zugferd" | "peppol";
/** How prominently the UI offers the e-invoice download. */
export type EInvoiceAction = "primary" | "secondary" | "hidden";

/**
 * A German seller's outgoing invoices get the German (ZUGFeRD) rules while
 * e-invoices are not turned off; everything else keeps the Peppol checks.
 * E-invoices are the main download for German-to-German invoices, an option
 * otherwise, and never offered for incoming invoices.
 */
export function eInvoiceRequirement(
  state: Pick<InvoiceState, "direction" | "seller" | "buyer">,
  mode: EInvoiceMode | null | undefined,
): { rules: EInvoiceRules; action: EInvoiceAction } {
  const rules: EInvoiceRules =
    state.direction === "OUTGOING" &&
    state.seller.country === "DE" &&
    mode !== "OFF"
      ? "zugferd"
      : "peppol";
  if (state.direction === "INCOMING" || mode === "OFF")
    return { rules, action: "hidden" };
  if (mode === "ALWAYS") return { rules, action: "primary" };
  const domestic =
    state.seller.country === "DE" && state.buyer.country === "DE";
  return { rules, action: domestic ? "primary" : "secondary" };
}
