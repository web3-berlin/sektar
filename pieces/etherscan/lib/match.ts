/**
 * Which invoice an incoming wallet transfer pays, when that is beyond doubt.
 *
 * Pure, so a table of cases shows exactly what is matched and what is left
 * for you. A transfer is matched only when exactly one open sales invoice of
 * the client known for the sending address (of the wallet's linked clients
 * when nobody is known for it) asks for that amount in the account's own
 * currency, was issued on or before the day the money came, and nothing has
 * been paid on it yet; and when that invoice fits no other transfer of the
 * same sync, nor one an earlier sync left unmatched. Two equal invoices, two
 * equal payments (now or from before), another currency, a part-paid
 * invoice, an old payment of the same amount or money going out: none is
 * guessed.
 *
 * The piece reads the finance index through its subgraph, so it declares the
 * shapes it needs here rather than importing them from `processors/`.
 */
import { sameAddress } from "./address.js";

/** How far a transfer may be from the invoice's gross: a cent either way. */
export const MATCH_TOLERANCE = 0.01;

const TOLERANCE_CENTS = Math.round(MATCH_TOLERANCE * 100);

export type OpenInvoice = {
  id: string;
  number: string | null;
  contactId: string | null;
  currency: string;
  gross: number;
  outstanding: number;
  /** When it was issued; null when the index does not know. */
  issuedAt: string | null;
};

/** An incoming or outgoing transfer as the rule weighs it. */
export type TransferToMatch = {
  amount: number;
  currency: string;
  /** When the money came: the block's time. */
  bookedAt: string;
  /** The wallet's clients: whose invoices a sender nobody is known for pays. */
  linkedContactIds: readonly string[];
  /** The client paying from the sending address: only its invoices, when known. */
  senderContactId: string | null;
};

export type MatchFacts = {
  contacts: { id: string; payingAddresses: string[] }[];
  invoices: OpenInvoice[];
  /** The books' own wallet addresses: money between them is nobody's payment. */
  ownAddresses: string[];
};

/**
 * An amount in whole cents, rounded half away from zero as its decimal is
 * written: 1.005 is 101 cents, though the double nearest 1.005 is a hair
 * below it (so `Math.round(1.005 * 100)` is 100), and 0.1 + 0.2 is 30.
 */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error(`Not an amount of money: ${String(amount)}`);
  }
  const size = Math.abs(amount);
  const digits = /^(\d+)(?:\.(\d+))?$/.exec(String(size));
  let cents: number;
  if (digits) {
    // No fraction written: the group is undefined.
    const [, whole, written = ""] = digits;
    const fraction = written.padEnd(3, "0");
    const roundUp = Number(fraction.charAt(2)) >= 5 ? 1n : 0n;
    cents = Number(
      BigInt(whole) * 100n + BigInt(fraction.slice(0, 2)) + roundUp,
    );
  } else {
    // Written with an exponent: beyond 1e21, where every double is a whole
    // number, or below 1e-6, which is no cent.
    cents = Math.round(size * 100);
  }
  return amount < 0 && cents !== 0 ? -cents : cents;
}

function within(a: number, b: number): boolean {
  return Math.abs(toCents(a) - toCents(b)) <= TOLERANCE_CENTS;
}

function currencyCode(code: string): string {
  return code.trim().toUpperCase();
}

/** "YYYY-MM-DD" in UTC, or null for a date that does not parse. */
function utcDay(value: string | null): string | null {
  if (value === null) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString().slice(0, 10);
}

/**
 * The one contact paying from this address. An address two contacts claim
 * names nobody: it is not known whose payment it is.
 */
export function senderContact(
  sender: string,
  contacts: readonly { id: string; payingAddresses: readonly string[] }[],
): string | null {
  const holders = new Set(
    contacts
      .filter((c) => c.payingAddresses.some((a) => sameAddress(a, sender)))
      .map((c) => c.id),
  );
  return holders.size === 1 ? ([...holders][0] ?? null) : null;
}

/**
 * Every open invoice an incoming transfer could pay: the sender's when the
 * sending address is known, else one of the linked clients', in the
 * account's currency, issued on or before the day the money came (in UTC),
 * unpaid, and asking for the amount within a cent. Nothing for money going
 * out.
 */
export function fittingInvoices(
  t: TransferToMatch,
  invoices: readonly OpenInvoice[],
): OpenInvoice[] {
  // Money in only: an outgoing transfer pays a bill, never a sale.
  if (!(t.amount > 0)) return [];
  const currency = currencyCode(t.currency);
  const paidOn = utcDay(t.bookedAt);
  if (currency === "" || paidOn === null) return [];
  // A known sender pays its own invoices: the wallet's linked clients stand
  // in only for a sender nobody is known for.
  const payers = new Set(
    t.senderContactId !== null ? [t.senderContactId] : t.linkedContactIds,
  );
  const fits = new Map<string, OpenInvoice>();
  for (const invoice of invoices) {
    const contact = invoice.contactId;
    if (contact === null) continue;
    if (!payers.has(contact)) continue;
    if (currencyCode(invoice.currency) !== currency) continue;
    // Money that came before the invoice was issued paid something else;
    // without an issue date that cannot be told.
    const issuedOn = utcDay(invoice.issuedAt);
    if (issuedOn === null || paidOn < issuedOn) continue;
    // An invoice with nothing to pay is no invoice to pay.
    if (!(toCents(invoice.gross) > 0)) continue;
    if (!within(invoice.gross, t.amount)) continue;
    // Nothing paid on it yet: a part-paid invoice is left for you.
    if (!within(invoice.outstanding, invoice.gross)) continue;
    fits.set(invoice.id, invoice);
  }
  return [...fits.values()];
}

/**
 * The invoice one incoming transfer pays, or null when it is not exactly
 * one. `taken` holds invoices already spoken for, left out of the count.
 */
export function pickInvoice(
  t: TransferToMatch,
  invoices: readonly OpenInvoice[],
  taken: ReadonlySet<string>,
): OpenInvoice | null {
  const fits = fittingInvoices(t, invoices).filter((i) => !taken.has(i.id));
  return fits.length === 1 ? (fits[0] ?? null) : null;
}

/**
 * The invoice each transfer of one sync pays, by the transfer's id. A
 * transfer is matched only when exactly one invoice fits it and that invoice
 * fits no other transfer of the sync: with two equal payments and one
 * invoice, neither is matched, so the answer never depends on which came
 * first or on the order the transfers are listed in. `claimants` are the
 * account's earlier incoming transfers still left unmatched: never matched
 * here, but an invoice one of them fits as well is not beyond doubt either.
 */
export function matchTransfers(
  transfers: readonly (TransferToMatch & { id: string })[],
  invoices: readonly OpenInvoice[],
  claimants: readonly TransferToMatch[] = [],
): Map<string, OpenInvoice> {
  const fitsOf = transfers.map((t) => ({
    id: t.id,
    fits: fittingInvoices(t, invoices),
  }));
  const claims = new Map<string, number>();
  for (const fits of [
    ...fitsOf.map((t) => t.fits),
    ...claimants.map((t) => fittingInvoices(t, invoices)),
  ]) {
    for (const invoice of fits) {
      claims.set(invoice.id, (claims.get(invoice.id) ?? 0) + 1);
    }
  }
  const matched = new Map<string, OpenInvoice>();
  for (const { id, fits } of fitsOf) {
    if (fits.length !== 1) continue;
    for (const only of fits) {
      if (claims.get(only.id) === 1) matched.set(id, only);
    }
  }
  return matched;
}
