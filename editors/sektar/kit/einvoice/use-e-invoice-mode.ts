import {
  useBooksSettingsDocumentById,
  type EInvoiceMode,
} from "document-models/books-settings";
import { useBookSettings } from "../finance-index.js";

export type EInvoiceModeState = {
  mode: EInvoiceMode | null;
  settingsId: string | null;
  /** The books' settings are not known yet: do not write, do not trust `mode`. */
  loading: boolean;
};

/**
 * What the finance index and the settings document say: loading until the
 * index answers and, if it names a document, until that document is open;
 * then either the saved mode or none (no settings document yet).
 */
export function eInvoiceModeState(
  bookSettings: { documentId: string | null } | undefined,
  doc: { state: { global: { eInvoices?: EInvoiceMode | null } } } | undefined,
): EInvoiceModeState {
  const settingsId = bookSettings?.documentId ?? null;
  return {
    mode: doc?.state.global.eInvoices ?? null,
    settingsId,
    loading: !bookSettings || (settingsId !== null && !doc),
  };
}

/**
 * The books' E-invoices setting, and the document that holds it (null until
 * somebody sets it: the first write creates the document).
 */
export function useEInvoiceMode(): EInvoiceModeState {
  const bookSettings = useBookSettings();
  const [doc] = useBooksSettingsDocumentById(bookSettings?.documentId ?? null);
  return eInvoiceModeState(bookSettings, doc);
}
