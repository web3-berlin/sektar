import type { EInvoiceMode } from "document-models/books-settings";
import { useBooksSettingsState } from "../use-books-settings.js";

export type EInvoiceModeState = {
  mode: EInvoiceMode | null;
  settingsId: string | null;
  /** The books' settings are not known yet: do not write, do not trust `mode`. */
  loading: boolean;
};

/**
 * The books' E-invoices setting, and the document that holds it (null until
 * somebody sets it: the first write creates the document).
 */
export function useEInvoiceMode(): EInvoiceModeState {
  const { state, settingsId, loading } = useBooksSettingsState();
  return { mode: state?.eInvoices ?? null, settingsId, loading };
}
