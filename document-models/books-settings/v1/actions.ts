/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import { baseActions } from "document-model";
import {
  booksSettingsBusinessActions,
  booksSettingsCurrencyActions,
  booksSettingsEInvoicesActions,
  booksSettingsVatActions,
} from "./gen/creators.js";

/** Actions for the BooksSettings document model */

export const actions = {
  ...baseActions,
  ...booksSettingsCurrencyActions,
  ...booksSettingsEInvoicesActions,
  ...booksSettingsVatActions,
  ...booksSettingsBusinessActions,
};
