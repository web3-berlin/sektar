/**
 * What one sync of a wallet account writes, decided before anything is.
 *
 * Pure: `walletAccountOf` reads what the account knows (its address, token,
 * linked clients, the transfers it holds, those still unmatched and the last
 * block it saw), and `buildSync` turns a parsed fetch and the finance index's
 * answer into the import, the payments and the matches the step then sends.
 * A test shows exactly what a sync would book without a reactor.
 */
import { checkAddress } from "./address.js";
import {
  type MatchFacts,
  matchTransfers,
  senderContact,
  toCents,
} from "./match.js";
import { knownTransferKeys, type WalletPlan, type WalletRow } from "./parse.js";
import {
  ETHEREUM_CHAIN_ID,
  type Stablecoin,
  stablecoinByContract,
} from "./tokens.js";

export const BANK_ACCOUNT_TYPE = "sektar/bank-account";

export type WalletAccount = {
  chainId: number;
  /** EIP-55 checksummed. */
  address: string;
  token: Stablecoin;
  /** The account's currency: what its amounts are in and invoices must be in. */
  currency: string;
  /** The clients the wallet is linked to. */
  contactIds: string[];
  /** The keys of the transfers the account holds: never imported twice. */
  known: Set<string>;
  /** The highest block the account holds, fetched again; 0 when it holds none. */
  startBlock: number;
  /**
   * The incoming transfers the account holds still NEW, matched to nothing:
   * an invoice one of them could pay is not beyond doubt for a new one.
   */
  unmatched: HeldTransfer[];
};

/** A transfer the account holds, as the matching rule weighs it. */
export type HeldTransfer = {
  amount: number;
  bookedAt: string;
  counterparty: string;
  /** Who the account says it is from, when anyone. */
  contactId: string | null;
};

export type SyncWalletResult = {
  bankAccountId: string;
  token: string;
  fromBlock: number;
  imported: number;
  /** Imported transfers that name a contact. */
  identified: number;
  /** `due`: what the invoice still asks for after the payment (0.01 for a cent short). */
  matched: { transactionId: string; invoiceId: string; due: number }[];
  /** Why nothing was matched this run, when the finance index could not be asked. */
  matchSkipped: string | null;
  /** Matches the invoice refused (paid or voided since the index was read): left for you. */
  paymentsRefused: {
    invoiceId: string;
    transactionId: string;
    reason: string;
  }[];
  counts: WalletPlan["counts"];
};

export type SyncPayment = {
  invoiceId: string;
  /** What the invoice still asks for once this payment is recorded. */
  due: number;
  input: {
    id: string;
    paidAt: string;
    amount: number;
    method: "OTHER";
    transactionId: string;
  };
};

export type SyncMatch = { id: string; documentId: string; kind: "INVOICE" };

type Held = {
  reference?: string | null;
  transferIndex?: number | null;
  blockNumber?: number | null;
  amount?: number;
  bookedAt?: string;
  counterparty?: string;
  status?: string;
  contactId?: string | null;
  matchedDocumentId?: string | null;
};

type AccountState = {
  kind?: string;
  currency?: string;
  transactions?: Held[];
  wallet?: {
    chainId?: number;
    address?: string;
    token?: string;
    tokenContract?: string;
    contactIds?: unknown[];
  } | null;
};

/** A document's global state, whether or not the state is wrapped per scope. */
function globalOf(state: unknown): Record<string, unknown> {
  if (typeof state !== "object" || state === null) return {};
  const outer = state as { global?: unknown };
  const inner =
    typeof outer.global === "object" && outer.global !== null
      ? outer.global
      : state;
  return inner as Record<string, unknown>;
}

/**
 * The wallet a WALLET account watches, and what it holds already. Throws
 * for any other document, and for a token that is not on the allow-list:
 * only the stablecoins Sektar books are ever fetched.
 */
export function walletAccountOf(doc: {
  header: { documentType: string };
  state: unknown;
}): WalletAccount {
  const type = doc.header.documentType;
  if (type !== BANK_ACCOUNT_TYPE) {
    throw new Error(`Not a wallet account: the document is a ${type}.`);
  }
  const state = globalOf(doc.state) as AccountState;
  const wallet = state.wallet;
  if (state.kind !== "WALLET") {
    throw new Error(
      `Not a wallet account: it is a ${state.kind ?? "bank"} account.`,
    );
  }
  if (!wallet) {
    throw new Error("This wallet account has no address and token yet.");
  }
  if (wallet.chainId !== ETHEREUM_CHAIN_ID) {
    throw new Error(
      `Only Ethereum mainnet is synced; this wallet is on chain ${String(wallet.chainId)}.`,
    );
  }
  const address = checkAddress(wallet.address ?? "");
  if (!address.ok) {
    throw new Error("The wallet's address is not an Ethereum address.");
  }
  const token = stablecoinByContract(wallet.tokenContract ?? "");
  if (!token || token.symbol !== wallet.token?.trim().toUpperCase()) {
    throw new Error(
      `${wallet.token ?? "The token"} at ${wallet.tokenContract ?? "no contract"} is not one of the stablecoins Sektar books.`,
    );
  }
  const currency = (state.currency ?? "").trim().toUpperCase();
  if (currency !== token.currency) {
    // Booked in another currency, every amount would be wrong.
    throw new Error(
      `The account is in ${currency || "no currency"}, but ${token.symbol} is booked as ${token.currency}.`,
    );
  }
  const transactions = state.transactions ?? [];
  let startBlock = 0;
  for (const t of transactions) {
    const block = t.blockNumber;
    if (typeof block === "number" && Number.isInteger(block)) {
      startBlock = Math.max(startBlock, block);
    }
  }
  const contactIds = [
    ...new Set(
      (wallet.contactIds ?? [])
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter((id) => id !== ""),
    ),
  ];
  const unmatched: HeldTransfer[] = [];
  for (const t of transactions) {
    if (t.status !== "NEW" || t.matchedDocumentId) continue;
    if (typeof t.amount !== "number" || !(t.amount > 0)) continue;
    if (typeof t.bookedAt !== "string" || typeof t.counterparty !== "string") {
      continue;
    }
    unmatched.push({
      amount: t.amount,
      bookedAt: t.bookedAt,
      counterparty: t.counterparty,
      contactId:
        typeof t.contactId === "string" && t.contactId.trim() !== ""
          ? t.contactId
          : null,
    });
  }
  return {
    chainId: wallet.chainId,
    address: address.address,
    token,
    currency,
    contactIds,
    known: knownTransferKeys(transactions),
    startBlock,
    unmatched,
  };
}

/**
 * The import, the payments and the matches one sync sends, in that order.
 * Matching weighs all the sync's incoming transfers together, with the ones
 * earlier syncs left unmatched as claimants (`matchTransfers`): an earlier
 * one is from the contact the account names on it, else from the one paying
 * from its sender's address. An incoming transfer names the matched
 * invoice's contact, else the one contact paying from its sender's address;
 * an outgoing one names nobody, and neither does money from one of the
 * books' own wallets (this one included), which is never matched either: it
 * is your own. A payment records what came in, never more than the invoice
 * asks for, at the block's time. Nothing new: nothing to send.
 */
export function buildSync(
  account: WalletAccount,
  plan: WalletPlan,
  facts: MatchFacts,
  opts: { batchId: string; now: string; newId: () => string },
): {
  importInput: {
    batchId: string;
    importedAt: string;
    transactions: (WalletRow & { contactId: string | null })[];
  } | null;
  payments: SyncPayment[];
  matches: SyncMatch[];
} {
  if (plan.rows.length === 0) {
    return { importInput: null, payments: [], matches: [] };
  }
  const own = new Set(
    [...facts.ownAddresses, account.address].map((a) => a.toLowerCase()),
  );
  const ours = (row: { counterparty: string }) =>
    own.has(row.counterparty.toLowerCase());
  const senders = new Map(
    plan.rows.map((row) => [
      row.id,
      row.amount > 0 && !ours(row)
        ? senderContact(row.counterparty, facts.contacts)
        : null,
    ]),
  );
  const matched = matchTransfers(
    plan.rows
      .filter((row) => !ours(row))
      .map((row) => ({
        id: row.id,
        amount: row.amount,
        currency: account.currency,
        bookedAt: row.bookedAt,
        linkedContactIds: account.contactIds,
        senderContactId: senders.get(row.id) ?? null,
      })),
    facts.invoices,
    account.unmatched
      .filter((held) => !ours(held))
      .map((held) => ({
        amount: held.amount,
        currency: account.currency,
        bookedAt: held.bookedAt,
        linkedContactIds: account.contactIds,
        senderContactId:
          held.contactId ?? senderContact(held.counterparty, facts.contacts),
      })),
  );
  const payments: SyncPayment[] = [];
  const matches: SyncMatch[] = [];
  const transactions = plan.rows.map((row) => {
    const invoice = matched.get(row.id);
    if (!invoice) return { ...row, contactId: senders.get(row.id) ?? null };
    const amount = Math.min(row.amount, invoice.outstanding);
    payments.push({
      invoiceId: invoice.id,
      due: Math.max(0, toCents(invoice.outstanding) - toCents(amount)) / 100,
      input: {
        id: opts.newId(),
        paidAt: row.bookedAt,
        amount,
        method: "OTHER",
        transactionId: row.id,
      },
    });
    matches.push({ id: row.id, documentId: invoice.id, kind: "INVOICE" });
    return { ...row, contactId: invoice.contactId };
  });
  return {
    importInput: {
      batchId: opts.batchId,
      importedAt: opts.now,
      transactions,
    },
    payments,
    matches,
  };
}

/**
 * Why the invoice as the reactor has it now must not take a payment, or
 * null when it is still open with nothing paid. The index can be a moment
 * behind: a payment recorded by hand since must not be paid twice.
 */
export function invoiceNoLongerUnpaid(doc: {
  header: { documentType: string };
  state: unknown;
}): string | null {
  if (doc.header.documentType !== "sektar/invoice") {
    return `The document is a ${doc.header.documentType}, not an invoice.`;
  }
  const state = globalOf(doc.state);
  const status = typeof state.status === "string" ? state.status : "unknown";
  const payments = Array.isArray(state.payments) ? state.payments.length : 0;
  if (status === "OPEN" && payments === 0) return null;
  return status === "OPEN"
    ? `The invoice is no longer open and unpaid: it has ${String(payments)} payment${payments === 1 ? "" : "s"} now.`
    : `The invoice is no longer open and unpaid: it is ${status} now.`;
}
