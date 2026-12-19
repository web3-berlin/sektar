import type { BankAccountFeedOperations } from "document-models/bank-account/v1";
import {
  DuplicateTransactionError,
  EmptyImportError,
  NotPendingError,
  TransactionExcludedError,
  TransactionNotFoundError,
  TransactionPendingError,
} from "../../gen/feed/error.js";

// A bank row is keyed by its reference; a chain transfer by the transaction hash
// and its place among that transaction's transfers (0 is a valid place).
const rowKey = (t: {
  reference?: string | null;
  transferIndex?: number | null;
}) =>
  t.reference
    ? t.transferIndex === undefined || t.transferIndex === null
      ? t.reference
      : `${t.reference}#${t.transferIndex}`
    : null;

export const bankAccountFeedOperations: BankAccountFeedOperations = {
  importTransactionsOperation(state, action) {
    if (action.input.transactions.length === 0)
      throw new EmptyImportError("Nothing to import");
    const known = new Set(
      state.transactions.map(rowKey).filter((k) => k !== null),
    );
    for (const t of action.input.transactions) {
      const key = rowKey(t);
      if (key && known.has(key)) {
        throw new DuplicateTransactionError(
          `Transaction ${key} was imported before`,
        );
      }
      if (key) known.add(key);
      state.transactions.push({
        id: t.id,
        bookedAt: t.bookedAt,
        amount: t.amount,
        counterparty: t.counterparty,
        description: t.description || null,
        reference: t.reference || null,
        category: "UNCATEGORIZED",
        contactId: t.contactId ?? null,
        matchedDocumentId: null,
        matchedKind: null,
        status: t.pending ? "PENDING" : "NEW",
        importBatch: action.input.batchId,
        token: t.token ?? null,
        blockNumber: t.blockNumber ?? null,
        transferIndex: t.transferIndex ?? null,
      });
    }
    state.lastImportedAt = action.input.importedAt;
  },
  categorizeTransactionOperation(state, action) {
    const tx = state.transactions.find((t) => t.id === action.input.id);
    if (!tx)
      throw new TransactionNotFoundError(
        `Transaction ${action.input.id} not found`,
      );
    if (tx.status === "PENDING")
      throw new TransactionPendingError(
        "A pending transaction is reviewed once it is booked",
      );
    tx.category = action.input.category;
    if (action.input.contactId !== undefined)
      tx.contactId = action.input.contactId;
    if (tx.status === "NEW") tx.status = "CATEGORIZED";
  },
  matchTransactionOperation(state, action) {
    const tx = state.transactions.find((t) => t.id === action.input.id);
    if (!tx)
      throw new TransactionNotFoundError(
        `Transaction ${action.input.id} not found`,
      );
    if (tx.status === "PENDING")
      throw new TransactionPendingError(
        "A pending transaction is reviewed once it is booked",
      );
    if (tx.status === "EXCLUDED")
      throw new TransactionExcludedError(
        "An excluded transaction cannot be matched",
      );
    tx.matchedDocumentId = action.input.documentId;
    tx.matchedKind = action.input.kind;
    tx.status = "MATCHED";
  },
  unmatchTransactionOperation(state, action) {
    const tx = state.transactions.find((t) => t.id === action.input.id);
    if (!tx)
      throw new TransactionNotFoundError(
        `Transaction ${action.input.id} not found`,
      );
    if (tx.status === "PENDING")
      throw new TransactionPendingError(
        "A pending transaction is reviewed once it is booked",
      );
    tx.matchedDocumentId = null;
    tx.matchedKind = null;
    tx.status = tx.category === "UNCATEGORIZED" ? "NEW" : "CATEGORIZED";
  },
  excludeTransactionOperation(state, action) {
    const tx = state.transactions.find((t) => t.id === action.input.id);
    if (!tx)
      throw new TransactionNotFoundError(
        `Transaction ${action.input.id} not found`,
      );
    if (tx.status === "PENDING")
      throw new TransactionPendingError(
        "A pending transaction is reviewed once it is booked",
      );
    if (action.input.excluded) {
      tx.matchedDocumentId = null;
      tx.matchedKind = null;
      tx.status = "EXCLUDED";
    } else {
      tx.status = tx.category === "UNCATEGORIZED" ? "NEW" : "CATEGORIZED";
    }
  },
  removePendingTransactionsOperation(state, action) {
    const ids = new Set(action.input.ids);
    for (const tx of state.transactions) {
      if (ids.has(tx.id) && tx.status !== "PENDING") {
        throw new NotPendingError(`Transaction ${tx.id} is no longer pending`);
      }
    }
    state.transactions = state.transactions.filter((t) => !ids.has(t.id));
  },
};
