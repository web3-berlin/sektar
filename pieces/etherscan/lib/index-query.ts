/**
 * Asking the finance index who pays from the senders' addresses and which
 * sales invoices are open, through the reactor's read-model query: the host
 * answers in process as the run's user, so the index's own access rules
 * decide which contacts and invoices the answer may name.
 *
 * An answer is taken whole or not at all. A row left out could make an
 * address two contacts claim look like one contact's, or two fitting
 * invoices look like one, and that is how a wrong match would be guessed.
 */
import type { MatchFacts, OpenInvoice } from "./match.js";

export const FINANCE_INDEX_SUBGRAPH = "finance-index";

/** Addresses per lookup: the most the subgraph takes in one request. */
export const WALLET_MATCH_CHUNK = 500;

export const WALLET_MATCH_QUERY = `query ($driveId: String!, $addresses: [String!]!, $contactIds: [String!]!, $currency: String!) {
  financeIndex {
    walletMatch(driveId: $driveId, addresses: $addresses, contactIds: $contactIds, currency: $currency) {
      contacts { id payingAddresses }
      invoices { id number contactId currency gross outstanding issuedAt }
      ownAddresses
    }
  }
}`;

type Row = Record<string, unknown>;

const UNREADABLE = "The finance index sent an answer this step cannot read";

function list(value: unknown, what: string): Row[] {
  if (!Array.isArray(value)) throw new Error(`${UNREADABLE}: no ${what}`);
  return (value as unknown[]).map((entry) => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error(`${UNREADABLE}: a ${what} row is not an object`);
    }
    return entry as Row;
  });
}

function textOrNull(row: Row, field: string): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error(`${UNREADABLE}: ${field} is not text`);
  }
  return value;
}

function contactOf(row: Row): MatchFacts["contacts"][number] {
  const { id, payingAddresses } = row;
  if (typeof id !== "string") {
    throw new Error(`${UNREADABLE}: a contact has no id`);
  }
  if (
    !Array.isArray(payingAddresses) ||
    !(payingAddresses as unknown[]).every((a) => typeof a === "string")
  ) {
    throw new Error(`${UNREADABLE}: contact ${id}'s paying addresses`);
  }
  return { id, payingAddresses: payingAddresses as string[] };
}

function invoiceOf(row: Row): OpenInvoice {
  const { id, currency, gross, outstanding } = row;
  if (typeof id !== "string") {
    throw new Error(`${UNREADABLE}: an invoice has no id`);
  }
  if (typeof currency !== "string") {
    throw new Error(`${UNREADABLE}: invoice ${id}'s currency`);
  }
  for (const [field, value] of [
    ["gross", gross],
    ["outstanding", outstanding],
  ] as const) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${UNREADABLE}: invoice ${id}'s ${field}`);
    }
  }
  return {
    id,
    number: textOrNull(row, "number"),
    contactId: textOrNull(row, "contactId"),
    currency,
    gross: gross as number,
    outstanding: outstanding as number,
    issuedAt: textOrNull(row, "issuedAt"),
  };
}

type Reactor = {
  query: (r: {
    subgraph: string;
    query: string;
    variables?: Record<string, unknown>;
  }) => Promise<{ data?: unknown; errors?: { message: string }[] }>;
};

/** One lookup, read whole. */
async function lookup(
  reactor: Reactor,
  variables: Record<string, unknown>,
): Promise<MatchFacts> {
  const result = await reactor.query({
    subgraph: FINANCE_INDEX_SUBGRAPH,
    query: WALLET_MATCH_QUERY,
    variables,
  });
  if (result.errors?.length) {
    throw new Error(
      `The finance index refused the lookup: ${result.errors.map((e) => e.message).join("; ")}`,
    );
  }
  const data = result.data as
    | { financeIndex?: { walletMatch?: unknown } | null }
    | null
    | undefined;
  const answer = data?.financeIndex?.walletMatch;
  if (typeof answer !== "object" || answer === null) {
    throw new Error("The finance index sent no answer");
  }
  const { contacts, invoices, ownAddresses } = answer as Row;
  if (
    !Array.isArray(ownAddresses) ||
    !(ownAddresses as unknown[]).every((a) => typeof a === "string")
  ) {
    throw new Error(`${UNREADABLE}: the books' own wallet addresses`);
  }
  return {
    contacts: list(contacts, "contacts").map(contactOf),
    invoices: list(invoices, "invoices").map(invoiceOf),
    ownAddresses: ownAddresses as string[],
  };
}

/**
 * The contacts paying from `addresses`, the open sales invoices in
 * `currency` of those and of `contactIds`, and the books' own wallet
 * addresses. Many senders are asked for in
 * chunks the subgraph accepts, and the answers joined. Throws when the index
 * refuses or sends anything it cannot read whole: matching is then skipped,
 * never guessed.
 */
export async function queryWalletMatch(
  reactor: Reactor,
  args: {
    driveId: string;
    addresses: string[];
    contactIds: string[];
    currency: string;
  },
): Promise<MatchFacts> {
  const chunks: string[][] = [];
  for (let at = 0; at < args.addresses.length; at += WALLET_MATCH_CHUNK) {
    chunks.push(args.addresses.slice(at, at + WALLET_MATCH_CHUNK));
  }
  if (chunks.length === 0) chunks.push([]);
  const contacts = new Map<string, string[]>();
  const invoices = new Map<string, OpenInvoice>();
  const own = new Set<string>();
  for (const addresses of chunks) {
    const facts = await lookup(reactor, {
      driveId: args.driveId,
      addresses,
      contactIds: args.contactIds,
      currency: args.currency,
    });
    for (const contact of facts.contacts) {
      const held = contacts.get(contact.id) ?? [];
      for (const address of contact.payingAddresses) {
        if (!held.includes(address)) held.push(address);
      }
      contacts.set(contact.id, held);
    }
    for (const invoice of facts.invoices) {
      if (!invoices.has(invoice.id)) invoices.set(invoice.id, invoice);
    }
    for (const address of facts.ownAddresses) own.add(address);
  }
  return {
    contacts: [...contacts].map(([id, payingAddresses]) => ({
      id,
      payingAddresses,
    })),
    invoices: [...invoices.values()],
    ownAddresses: [...own],
  };
}
