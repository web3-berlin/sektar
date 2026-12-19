import type { Reducer, StateReducer } from "document-model";
import { createReducer, isDocumentAction } from "document-model";
import type { BooksSettingsPHState } from "document-models/books-settings/v1";
import type { SetBusinessAction } from "./business/actions.js";
import type { SetBaseCurrencyAction } from "./currency/actions.js";
import type { SetEInvoiceModeAction } from "./e-invoices/actions.js";
import type { SetVatAction } from "./vat/actions.js";

import { booksSettingsBusinessOperations } from "../src/reducers/business.js";
import { booksSettingsCurrencyOperations } from "../src/reducers/currency.js";
import { booksSettingsEInvoicesOperations } from "../src/reducers/e-invoices.js";
import { booksSettingsVatOperations } from "../src/reducers/vat.js";

import {
  SetBaseCurrencyInputSchema,
  SetBusinessInputSchema,
  SetEInvoiceModeInputSchema,
  SetVatInputSchema,
} from "./schema/zod.js";

const schemaMemo = new Map<() => unknown, unknown>();

function memoizedSchema<T>(makeSchema: () => T): T {
  let schema = schemaMemo.get(makeSchema) as T | undefined;
  if (schema === undefined) {
    schema = makeSchema();
    schemaMemo.set(makeSchema, schema);
  }
  return schema;
}

const stateReducer: StateReducer<BooksSettingsPHState> = (
  state,
  action,
  dispatch,
) => {
  if (isDocumentAction(action)) {
    return state;
  }
  switch (action.type) {
    case "SET_BASE_CURRENCY": {
      memoizedSchema(SetBaseCurrencyInputSchema).parse(action.input);

      booksSettingsCurrencyOperations.setBaseCurrencyOperation(
        state.global,
        action as SetBaseCurrencyAction,
        dispatch,
      );

      break;
    }

    case "SET_E_INVOICE_MODE": {
      memoizedSchema(SetEInvoiceModeInputSchema).parse(action.input);

      booksSettingsEInvoicesOperations.setEInvoiceModeOperation(
        state.global,
        action as SetEInvoiceModeAction,
        dispatch,
      );

      break;
    }

    case "SET_VAT": {
      memoizedSchema(SetVatInputSchema).parse(action.input);

      booksSettingsVatOperations.setVatOperation(
        state.global,
        action as SetVatAction,
        dispatch,
      );

      break;
    }

    case "SET_BUSINESS": {
      memoizedSchema(SetBusinessInputSchema).parse(action.input);

      booksSettingsBusinessOperations.setBusinessOperation(
        state.global,
        action as SetBusinessAction,
        dispatch,
      );

      break;
    }

    default:
      return state;
  }
};

export const reducer: Reducer<BooksSettingsPHState> =
  createReducer(stateReducer);
