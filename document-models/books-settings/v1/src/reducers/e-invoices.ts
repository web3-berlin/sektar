import type { BooksSettingsEInvoicesOperations } from "document-models/books-settings/v1";

export const booksSettingsEInvoicesOperations: BooksSettingsEInvoicesOperations =
  {
    setEInvoiceModeOperation(state, action) {
      state.eInvoices = action.input.mode;
    },
  };
