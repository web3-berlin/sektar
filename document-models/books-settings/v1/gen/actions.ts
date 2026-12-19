/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import type { BooksSettingsBusinessAction } from "./business/actions.js";
import type { BooksSettingsCurrencyAction } from "./currency/actions.js";
import type { BooksSettingsEInvoicesAction } from "./e-invoices/actions.js";
import type { BooksSettingsVatAction } from "./vat/actions.js";

export * from "./business/actions.js";
export * from "./currency/actions.js";
export * from "./e-invoices/actions.js";
export * from "./vat/actions.js";

export type BooksSettingsAction =
  | BooksSettingsCurrencyAction
  | BooksSettingsEInvoicesAction
  | BooksSettingsVatAction
  | BooksSettingsBusinessAction;
