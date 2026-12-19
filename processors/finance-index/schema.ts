/**
 * The finance index: one lean row per invoice, per bank account, per
 * transaction, per expense claim (and its receipts) and per contact.
 *
 * The Finances dashboard, the Invoices list and the Transactions table show
 * rows and sums, never whole documents. An account document carries every
 * transaction ever imported, and an invoice its lines, parties and files;
 * loading all of them to draw a list or add up a balance is what made the
 * boards slow. The index holds what a row shows and what a filter, an order
 * or a sum needs; a document is loaded only when it is opened for editing.
 *
 * Rows come off the operations' resulting state (see `rows.ts`), so a history
 * replay on first install walks the operations once without loading a
 * document. Amounts are `double precision`: the documents hold them as
 * floats, and the boards add them up in JavaScript numbers.
 */
export interface InvoiceRow {
  document_id: string;
  /** OUTGOING | INCOMING */
  direction: string;
  /** INVOICE | CREDIT_NOTE */
  kind: string;
  /** DRAFT | OPEN | PAID | VOID */
  status: string;
  number: string | null;
  /** True while the invoice has no number: the list puts drafts first. */
  is_draft: boolean;
  /**
   * The list's order within drafts or within issued, both descending: a
   * draft's delivery date, else its period's end, else start, else when it
   * was made; an issued invoice's number with every digit run zero-padded,
   * lower-cased, so "INV-10" sorts after "INV-9" as the workspace sorts.
   */
  list_key: string;
  /** The other party: the buyer of a sale, the seller of a bill. */
  counterparty_name: string | null;
  counterparty_contact_id: string | null;
  subject: string | null;
  /** The first line's description: what the row shows when there is no subject. */
  first_line: string | null;
  currency: string;
  issued_at: string | null;
  due_at: string | null;
  delivered_at: string | null;
  period_start: string | null;
  period_end: string | null;
  /** When the document was made: the first operation the index saw for it. */
  created_at: string;
  /** In the invoice's currency, from `computeTotals`. */
  gross: number;
  /** What is still to be paid, never below zero, in the invoice's currency. */
  outstanding: number;
  /**
   * The rates the invoice carries itself, as JSON (`[{ base, quote, rate }]`):
   * what a total converts it at before the books' own rates. Amounts are
   * stored in the invoice's currency only and converted when a total is read
   * (see `fx.ts`), so nothing is ever converted twice.
   *
   * Null on a row written before this column existed: the invoice's rates
   * are not known yet, and the processor reads them off the document once
   * (`refillInvoiceRates`). Until then a total falls back to the books' rate.
   */
  rates: string | null;
  /** The ISSUED_COPY attachment: what the third column opens on. */
  issued_copy_id: string | null;
  issued_copy_ref: string | null;
  line_count: number;
  /** Lines with no attachment: "n without a receipt". */
  lines_missing_attachments: number;
  /** The last payment's date, as the row's "paid …" shows it. */
  last_paid_at: string | null;
  /**
   * Our side of the invoice (the seller of a sale, the buyer of a bill) as
   * JSON, without its contact link; null while it has no name. A new invoice
   * starts from the latest one's (there is no company profile yet).
   */
  our_party: string | null;
  /** Lower-cased haystack: number, counterparty, subject, buyer reference, gross. */
  search_text: string;
  updated_at: string;
}

export interface AccountRow {
  document_id: string;
  name: string | null;
  /** CURRENT | SAVINGS | CREDIT_CARD | WALLET */
  kind: string;
  institution: string | null;
  iban_last4: string | null;
  currency: string;
  opening_balance: number;
  /** Opening balance plus every transaction not EXCLUDED, as `accountBalance` adds it. */
  balance: number;
  tx_count: number;
  /** Transactions still NEW: to review. */
  new_count: number;
  last_imported_at: string | null;
  /** A WALLET account's chain (1 for Ethereum); null for a bank account. */
  wallet_chain_id: number | null;
  /** The address a WALLET account watches, in lower case; null for a bank account. */
  wallet_address: string | null;
  /** The token contract a WALLET account watches, in lower case; null for a bank account. */
  wallet_token_contract: string | null;
  updated_at: string;
}

export interface TransactionRow {
  /** The transaction's own id (unique: generated on import). */
  id: string;
  /** The account document that holds it. */
  account_id: string;
  booked_at: string;
  counterparty: string;
  description: string | null;
  reference: string | null;
  /** TransactionCategory */
  category: string;
  /** NEW | CATEGORIZED | MATCHED | EXCLUDED */
  status: string;
  amount: number;
  /** The account's currency: a transaction has none of its own. */
  currency: string;
  contact_id: string | null;
  matched_document_id: string | null;
  /** INVOICE | EXPENSE */
  matched_kind: string | null;
  import_batch: string | null;
  /** Lower-cased haystack: counterparty, description, reference, amount, category label. */
  search_text: string;
}

export interface ExpenseRow {
  document_id: string;
  title: string | null;
  submitter_name: string | null;
  submitter_email: string | null;
  /** DRAFT | SUBMITTED | APPROVED | REJECTED | REIMBURSED */
  status: string;
  currency: string;
  /** Every item's amount, as `expenseTotal` adds it. */
  total: number;
  /** Items paid personally or in cash: what is owed back (`expenseReimbursable`). */
  reimbursable: number;
  vat_total: number;
  item_count: number;
  /** The items' categories, distinct, in item order, comma-separated. */
  categories: string;
  /** The first item's date: what the card shows. */
  first_spent_at: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  reimbursed_at: string | null;
  /** When the document was made: the first operation the index saw for it. */
  created_at: string;
  /** Lower-cased haystack: title, submitter, merchants. */
  search_text: string;
  updated_at: string;
}

/** One receipt on a claim: what the 90-day spend adds up. */
export interface ExpenseItemRow {
  report_id: string;
  id: string;
  spent_at: string;
  amount: number;
  category: string;
  /** COMPANY_CARD | PERSONAL | CASH */
  paid_with: string;
}

export interface ContactRow {
  document_id: string;
  name: string | null;
  /** SUPPLIER | CUSTOMER | BOTH | OTHER */
  kind: string;
  /** ACTIVE | ARCHIVED */
  status: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  vat_id: string | null;
  registration_number: string | null;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  payment_terms_days: number;
  /** TransactionCategory */
  default_category: string;
  /** JSON array of the tags. */
  tags: string;
  /**
   * JSON array of the addresses the contact pays from, in lower case: how a
   * wallet sync names who sent a transfer. `"[]"` for none.
   */
  paying_addresses: string;
  /** Lower-cased haystack: name, email, city, tags. */
  search_text: string;
  updated_at: string;
}

/** A books-settings document: the main currency every total is shown in. */
export interface SettingsRow {
  document_id: string;
  base_currency: string;
  /** When the document was made: with more than one, the oldest is the books'. */
  created_at: string;
  updated_at: string;
}

/** A currency-pair document: which currencies, and how far its rates reach. */
export interface PairRow {
  document_id: string;
  /** The currency converted from; null while the pair is unnamed. */
  base: string | null;
  /** The currency converted to. */
  quote: string | null;
  rate_count: number;
  /** "YYYY-MM-DD"; null while it holds no rate. */
  first_day: string | null;
  last_day: string | null;
  /** The rate of `last_day`. */
  last_rate: number | null;
  last_source: string | null;
  last_fetched_at: string | null;
  /** When the document was made: with two for one pair, the oldest is the pair's. */
  created_at: string;
  updated_at: string;
}

/** One day's rate of a currency-pair document. */
export interface RateRow {
  pair_id: string;
  /** The currency converted from. */
  base: string;
  /** The currency converted to. */
  quote: string;
  /** "YYYY-MM-DD" */
  day: string;
  /** How many `quote` one `base` is worth. */
  rate: number;
}

export interface DB {
  invoice_index: InvoiceRow;
  account_index: AccountRow;
  transaction_index: TransactionRow;
  expense_index: ExpenseRow;
  expense_item_index: ExpenseItemRow;
  contact_index: ContactRow;
  settings_index: SettingsRow;
  pair_index: PairRow;
  rate_index: RateRow;
}
