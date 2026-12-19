/* eslint-disable @typescript-eslint/no-empty-object-type */
/* eslint-disable @typescript-eslint/no-unused-vars */
import * as z from "zod";
import type {
  AccountKind,
  BankAccountState,
  BankBalance,
  CategorizeTransactionInput,
  CorrectCurrencyInput,
  ExcludeTransactionInput,
  ImportTransactionsInput,
  ImportedTransactionInput,
  MatchKind,
  MatchTransactionInput,
  RecordBankBalanceInput,
  RemovePendingTransactionsInput,
  SetAccountDetailsInput,
  SetWalletContactsInput,
  SetWalletInput,
  Transaction,
  TransactionCategory,
  TransactionStatus,
  UnmatchTransactionInput,
  WalletDetails,
} from "./types.js";

type Properties<T> = Required<{
  [K in keyof T]: z.ZodType<T[K]>;
}>;

type definedNonNullAny = {};

export const isDefinedNonNullAny = (v: any): v is definedNonNullAny =>
  v !== undefined && v !== null;

export const definedNonNullAnySchema = z
  .any()
  .refine((v) => isDefinedNonNullAny(v));

export const AccountKindSchema = z.enum([
  "CREDIT_CARD",
  "CURRENT",
  "SAVINGS",
  "WALLET",
]);

export const MatchKindSchema = z.enum(["EXPENSE", "INVOICE"]);

export const TransactionCategorySchema = z.enum([
  "BANK_FEES",
  "MARKETING",
  "OTHER",
  "PAYROLL",
  "RENT",
  "SALES",
  "SOFTWARE",
  "SUPPLIES",
  "TAX",
  "TRANSFER",
  "TRAVEL",
  "UNCATEGORIZED",
]);

export const TransactionStatusSchema = z.enum([
  "CATEGORIZED",
  "EXCLUDED",
  "MATCHED",
  "NEW",
  "PENDING",
]);

export function BankAccountStateSchema(): z.ZodObject<
  Properties<BankAccountState>
> {
  return z.object({
    __typename: z.literal("BankAccountState").optional(),
    bankBalance: z.lazy(() => BankBalanceSchema().nullish()),
    currency: z.string(),
    iban: z.string().nullish(),
    institution: z.string().nullish(),
    kind: AccountKindSchema,
    lastImportedAt: z.iso.datetime().nullish(),
    name: z.string().nullish(),
    openingBalance: z.number(),
    transactions: z.array(z.lazy(() => TransactionSchema())),
    wallet: z.lazy(() => WalletDetailsSchema().nullish()),
  });
}

export function BankBalanceSchema(): z.ZodObject<Properties<BankBalance>> {
  return z.object({
    __typename: z.literal("BankBalance").optional(),
    amount: z.number(),
    kind: z.string().nullish(),
    readAt: z.iso.datetime(),
  });
}

export function CategorizeTransactionInputSchema(): z.ZodObject<
  Properties<CategorizeTransactionInput>
> {
  return z.object({
    category: TransactionCategorySchema,
    contactId: z.string().nullish(),
    id: z.string(),
  });
}

export function CorrectCurrencyInputSchema(): z.ZodObject<
  Properties<CorrectCurrencyInput>
> {
  return z.object({
    currency: z.string(),
  });
}

export function ExcludeTransactionInputSchema(): z.ZodObject<
  Properties<ExcludeTransactionInput>
> {
  return z.object({
    excluded: z.boolean(),
    id: z.string(),
  });
}

export function ImportTransactionsInputSchema(): z.ZodObject<
  Properties<ImportTransactionsInput>
> {
  return z.object({
    batchId: z.string(),
    importedAt: z.iso.datetime(),
    transactions: z.array(z.lazy(() => ImportedTransactionInputSchema())),
  });
}

export function ImportedTransactionInputSchema(): z.ZodObject<
  Properties<ImportedTransactionInput>
> {
  return z.object({
    amount: z.number(),
    blockNumber: z.number().nullish(),
    bookedAt: z.iso.datetime(),
    contactId: z.string().nullish(),
    counterparty: z.string(),
    description: z.string().nullish(),
    id: z.string(),
    pending: z.boolean().nullish(),
    reference: z.string().nullish(),
    token: z.string().nullish(),
    transferIndex: z.number().nullish(),
  });
}

export function MatchTransactionInputSchema(): z.ZodObject<
  Properties<MatchTransactionInput>
> {
  return z.object({
    documentId: z.string(),
    id: z.string(),
    kind: MatchKindSchema,
  });
}

export function RecordBankBalanceInputSchema(): z.ZodObject<
  Properties<RecordBankBalanceInput>
> {
  return z.object({
    amount: z.number(),
    currency: z.string().nullish(),
    kind: z.string().nullish(),
    readAt: z.iso.datetime(),
  });
}

export function RemovePendingTransactionsInputSchema(): z.ZodObject<
  Properties<RemovePendingTransactionsInput>
> {
  return z.object({
    ids: z.array(z.string()),
  });
}

export function SetAccountDetailsInputSchema(): z.ZodObject<
  Properties<SetAccountDetailsInput>
> {
  return z.object({
    currency: z.string().nullish(),
    iban: z.string().nullish(),
    institution: z.string().nullish(),
    kind: AccountKindSchema.nullish(),
    name: z.string().nullish(),
    openingBalance: z.number().nullish(),
  });
}

export function SetWalletContactsInputSchema(): z.ZodObject<
  Properties<SetWalletContactsInput>
> {
  return z.object({
    contactIds: z.array(z.string()),
  });
}

export function SetWalletInputSchema(): z.ZodObject<
  Properties<SetWalletInput>
> {
  return z.object({
    address: z.string(),
    chainId: z.number(),
    token: z.string(),
    tokenContract: z.string(),
  });
}

export function TransactionSchema(): z.ZodObject<Properties<Transaction>> {
  return z.object({
    __typename: z.literal("Transaction").optional(),
    amount: z.number(),
    blockNumber: z.number().nullish(),
    bookedAt: z.iso.datetime(),
    category: TransactionCategorySchema,
    contactId: z.string().nullish(),
    counterparty: z.string(),
    description: z.string().nullish(),
    id: z.string(),
    importBatch: z.string().nullish(),
    matchedDocumentId: z.string().nullish(),
    matchedKind: MatchKindSchema.nullish(),
    reference: z.string().nullish(),
    status: TransactionStatusSchema,
    token: z.string().nullish(),
    transferIndex: z.number().nullish(),
  });
}

export function UnmatchTransactionInputSchema(): z.ZodObject<
  Properties<UnmatchTransactionInput>
> {
  return z.object({
    id: z.string(),
  });
}

export function WalletDetailsSchema(): z.ZodObject<Properties<WalletDetails>> {
  return z.object({
    __typename: z.literal("WalletDetails").optional(),
    address: z.string(),
    chainId: z.number(),
    contactIds: z.array(z.string()),
    token: z.string(),
    tokenContract: z.string(),
  });
}
