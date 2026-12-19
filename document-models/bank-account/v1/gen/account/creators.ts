/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import { createAction } from "document-model";
import {
  CorrectCurrencyInputSchema,
  RecordBankBalanceInputSchema,
  SetAccountDetailsInputSchema,
  SetWalletContactsInputSchema,
  SetWalletInputSchema,
} from "../schema/zod.js";
import type {
  CorrectCurrencyInput,
  RecordBankBalanceInput,
  SetAccountDetailsInput,
  SetWalletContactsInput,
  SetWalletInput,
} from "../types.js";
import type {
  CorrectCurrencyAction,
  RecordBankBalanceAction,
  SetAccountDetailsAction,
  SetWalletAction,
  SetWalletContactsAction,
} from "./actions.js";

export const setAccountDetails = (input: SetAccountDetailsInput) =>
  createAction<SetAccountDetailsAction>(
    "SET_ACCOUNT_DETAILS",
    { ...input },
    undefined,
    SetAccountDetailsInputSchema,
    "global",
  );

export const correctCurrency = (input: CorrectCurrencyInput) =>
  createAction<CorrectCurrencyAction>(
    "CORRECT_CURRENCY",
    { ...input },
    undefined,
    CorrectCurrencyInputSchema,
    "global",
  );

export const recordBankBalance = (input: RecordBankBalanceInput) =>
  createAction<RecordBankBalanceAction>(
    "RECORD_BANK_BALANCE",
    { ...input },
    undefined,
    RecordBankBalanceInputSchema,
    "global",
  );

export const setWallet = (input: SetWalletInput) =>
  createAction<SetWalletAction>(
    "SET_WALLET",
    { ...input },
    undefined,
    SetWalletInputSchema,
    "global",
  );

export const setWalletContacts = (input: SetWalletContactsInput) =>
  createAction<SetWalletContactsAction>(
    "SET_WALLET_CONTACTS",
    { ...input },
    undefined,
    SetWalletContactsInputSchema,
    "global",
  );
