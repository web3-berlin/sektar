/** Choosing the currency of a new invoice: the default, and what a pick overrides. */

const FALLBACK_CURRENCY = "EUR";

/**
 * The currency a new invoice starts in: the client's most recent outgoing
 * invoice, else the books' main currency, else EUR.
 */
export function defaultInvoiceCurrency(input: {
  lastClientCurrency?: string | null;
  bookCurrency?: string | null;
}): string {
  return input.lastClientCurrency || input.bookCurrency || FALLBACK_CURRENCY;
}

type InvoiceCurrencyRow = {
  direction: string;
  currency: string;
  createdAt: string;
  issuedAt?: string | null;
};

/** The currency of the most recent outgoing invoice among a contact's invoices, or null. */
export function lastOutgoingCurrency(
  invoices: readonly InvoiceCurrencyRow[] | undefined,
): string | null {
  let best: InvoiceCurrencyRow | null = null;
  let bestAt = "";
  for (const row of invoices ?? []) {
    if (row.direction !== "OUTGOING") continue;
    const at = row.issuedAt || row.createdAt;
    if (!best || at > bestAt) {
      best = row;
      bestAt = at;
    }
  }
  return best?.currency || null;
}

/** What the form shows: the user's own pick if there is one, else the default. */
export function chosenInvoiceCurrency(
  picked: string | null,
  fallback: string,
): string {
  return picked ?? fallback;
}
