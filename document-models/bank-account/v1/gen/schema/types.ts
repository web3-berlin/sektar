export type Maybe<T> = T | null | undefined;
export type InputMaybe<T> = T | null | undefined;
export type Exact<T extends { [key: string]: unknown }> = {
  [K in keyof T]: T[K];
};
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]?: Maybe<T[SubKey]>;
};
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]: Maybe<T[SubKey]>;
};
export type MakeEmpty<
  T extends { [key: string]: unknown },
  K extends keyof T,
> = { [_ in K]?: never };
export type Incremental<T> =
  | T
  | {
      [P in keyof T]?: P extends " $fragmentName" | "__typename" ? T[P] : never;
    };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  Address: { input: `${string}:0x${string}`; output: `${string}:0x${string}` };
  Amount: {
    input: { unit?: string; value?: number };
    output: { unit?: string; value?: number };
  };
  Amount_Crypto: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Currency: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Fiat: {
    input: { unit: string; value: number };
    output: { unit: string; value: number };
  };
  Amount_Money: { input: number; output: number };
  Amount_Percentage: { input: number; output: number };
  Amount_Tokens: { input: number; output: number };
  AttachmentRef: {
    input: `attachment://v${number}:${string}`;
    output: `attachment://v${number}:${string}`;
  };
  Currency: { input: string; output: string };
  Date: { input: string; output: string };
  DateTime: { input: string; output: string };
  EmailAddress: { input: string; output: string };
  EthereumAddress: { input: string; output: string };
  OID: { input: string; output: string };
  OLabel: { input: string; output: string };
  PHID: { input: string; output: string };
  URL: { input: string; output: string };
  Unknown: { input: unknown; output: unknown };
  Upload: { input: File; output: File };
};

export type AccountKind = "CREDIT_CARD" | "CURRENT" | "SAVINGS" | "WALLET";

export type BankAccountState = {
  /** The balance the bank last reported for the account; null until it has */
  bankBalance: Maybe<BankBalance>;
  currency: Scalars["String"]["output"];
  iban: Maybe<Scalars["String"]["output"]>;
  institution: Maybe<Scalars["String"]["output"]>;
  kind: AccountKind;
  lastImportedAt: Maybe<Scalars["DateTime"]["output"]>;
  name: Maybe<Scalars["String"]["output"]>;
  openingBalance: Scalars["Float"]["output"];
  transactions: Array<Transaction>;
  /** The watched address and token of a WALLET account; null for a bank account */
  wallet: Maybe<WalletDetails>;
};

/** A balance as the bank reported it */
export type BankBalance = {
  /** The booked balance, in the account's currency */
  amount: Scalars["Float"]["output"];
  /** Which balance the bank gave, e.g. ITBD (booked during the day) or CLBD (booked at the last close) */
  kind: Maybe<Scalars["String"]["output"]>;
  /** When it was read from the bank */
  readAt: Scalars["DateTime"]["output"];
};

export type CategorizeTransactionInput = {
  category: TransactionCategory;
  contactId?: InputMaybe<Scalars["String"]["input"]>;
  id: Scalars["OID"]["input"];
};

export type CorrectCurrencyInput = {
  /** The currency the account is really in (ISO 4217) */
  currency: Scalars["String"]["input"];
};

export type ExcludeTransactionInput = {
  excluded: Scalars["Boolean"]["input"];
  id: Scalars["OID"]["input"];
};

export type ImportTransactionsInput = {
  batchId: Scalars["String"]["input"];
  importedAt: Scalars["DateTime"]["input"];
  transactions: Array<ImportedTransactionInput>;
};

export type ImportedTransactionInput = {
  amount: Scalars["Float"]["input"];
  blockNumber?: InputMaybe<Scalars["Int"]["input"]>;
  bookedAt: Scalars["DateTime"]["input"];
  /** The contact the transaction is from or to, when known */
  contactId?: InputMaybe<Scalars["String"]["input"]>;
  counterparty: Scalars["String"]["input"];
  description?: InputMaybe<Scalars["String"]["input"]>;
  id: Scalars["OID"]["input"];
  /** True: the bank has not booked it yet (status PENDING) */
  pending?: InputMaybe<Scalars["Boolean"]["input"]>;
  reference?: InputMaybe<Scalars["String"]["input"]>;
  /** The stablecoin moved; null for a bank transaction */
  token?: InputMaybe<Scalars["String"]["input"]>;
  /** Which of the transaction's transfers of this token for this wallet; with reference (the hash) it keys the row */
  transferIndex?: InputMaybe<Scalars["Int"]["input"]>;
};

export type MatchKind = "EXPENSE" | "INVOICE";

export type MatchTransactionInput = {
  documentId: Scalars["String"]["input"];
  id: Scalars["OID"]["input"];
  kind: MatchKind;
};

export type RecordBankBalanceInput = {
  /** The booked balance the bank reports */
  amount: Scalars["Float"]["input"];
  /** The currency the bank gave for it, when it gave one */
  currency?: InputMaybe<Scalars["String"]["input"]>;
  /** Which balance the bank gave, e.g. ITBD or CLBD */
  kind?: InputMaybe<Scalars["String"]["input"]>;
  /** When it was read from the bank */
  readAt: Scalars["DateTime"]["input"];
};

export type RemovePendingTransactionsInput = {
  ids: Array<Scalars["OID"]["input"]>;
};

export type SetAccountDetailsInput = {
  currency?: InputMaybe<Scalars["String"]["input"]>;
  iban?: InputMaybe<Scalars["String"]["input"]>;
  institution?: InputMaybe<Scalars["String"]["input"]>;
  kind?: InputMaybe<AccountKind>;
  name?: InputMaybe<Scalars["String"]["input"]>;
  openingBalance?: InputMaybe<Scalars["Float"]["input"]>;
};

export type SetWalletContactsInput = {
  contactIds: Array<Scalars["String"]["input"]>;
};

export type SetWalletInput = {
  address: Scalars["String"]["input"];
  chainId: Scalars["Int"]["input"];
  token: Scalars["String"]["input"];
  tokenContract: Scalars["String"]["input"];
};

export type Transaction = {
  amount: Scalars["Float"]["output"];
  blockNumber: Maybe<Scalars["Int"]["output"]>;
  bookedAt: Scalars["DateTime"]["output"];
  category: TransactionCategory;
  contactId: Maybe<Scalars["String"]["output"]>;
  counterparty: Scalars["String"]["output"];
  description: Maybe<Scalars["String"]["output"]>;
  id: Scalars["OID"]["output"];
  importBatch: Maybe<Scalars["String"]["output"]>;
  matchedDocumentId: Maybe<Scalars["String"]["output"]>;
  matchedKind: Maybe<MatchKind>;
  reference: Maybe<Scalars["String"]["output"]>;
  status: TransactionStatus;
  /** The stablecoin moved; null for a bank transaction */
  token: Maybe<Scalars["String"]["output"]>;
  /** Which of the transaction's transfers of this token for this wallet; with reference (the hash) it keys the row */
  transferIndex: Maybe<Scalars["Int"]["output"]>;
};

export type TransactionCategory =
  | "BANK_FEES"
  | "MARKETING"
  | "OTHER"
  | "PAYROLL"
  | "RENT"
  | "SALES"
  | "SOFTWARE"
  | "SUPPLIES"
  | "TAX"
  | "TRANSFER"
  | "TRAVEL"
  | "UNCATEGORIZED";

export type TransactionStatus =
  | "CATEGORIZED"
  | "EXCLUDED"
  | "MATCHED"
  | "NEW"
  /** Reported by the bank, not booked yet: shown, not counted, not reviewed; the booked entry replaces it */
  | "PENDING";

export type UnmatchTransactionInput = {
  id: Scalars["OID"]["input"];
};

export type WalletDetails = {
  /** As entered, EIP-55 */
  address: Scalars["String"]["output"];
  chainId: Scalars["Int"]["output"];
  /** Contacts this wallet receives from */
  contactIds: Array<Scalars["String"]["output"]>;
  /** e.g. USDC */
  token: Scalars["String"]["output"];
  tokenContract: Scalars["String"]["output"];
};
