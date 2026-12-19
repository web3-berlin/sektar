import {
  useBooksSettingsDocumentById,
  type BooksSettingsState,
} from "document-models/books-settings";
import { useSyncExternalStore } from "react";
import {
  createdBooksSettingsId,
  onBooksSettingsCreated,
  useSektarDrive,
} from "./data.js";
import { useBookSettings } from "./finance-index.js";

export type BooksSettingsResult = {
  state: BooksSettingsState | null;
  settingsId: string | null;
  /** The books' settings are not known yet: do not write, do not trust `state`. */
  loading: boolean;
};

/**
 * What the finance index and the settings document say: loading until the
 * index answers and, if it names a document, until that document is open;
 * then either the saved settings or none (no settings document yet). Until
 * the index names one, the document a first write made (`created`) is read.
 */
export function booksSettingsState(
  bookSettings: { documentId: string | null } | undefined,
  doc: { state: { global: BooksSettingsState } } | undefined,
  created: string | null,
): BooksSettingsResult {
  const settingsId = bookSettings?.documentId ?? created;
  return {
    state: doc?.state.global ?? null,
    settingsId,
    loading: !bookSettings || (settingsId !== null && !doc),
  };
}

/** The books' settings document state (null until somebody saves settings: the first write creates it). */
export function useBooksSettingsState(): BooksSettingsResult {
  const bookSettings = useBookSettings();
  const driveId = useSektarDrive()?.header.id;
  const created = useSyncExternalStore(onBooksSettingsCreated, () =>
    createdBooksSettingsId(driveId),
  );
  const [doc] = useBooksSettingsDocumentById(
    bookSettings?.documentId ?? created,
  );
  return booksSettingsState(bookSettings, doc, created);
}
