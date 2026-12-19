import { useBooksSettingsState } from "./use-books-settings.js";
import { vatProfile, type VatProfile } from "./vat.js";

/** The books' VAT profile, with what is saved (for the settings page) and a loading flag. */
export function useVatProfile(): VatProfile & {
  loading: boolean;
  settingsId: string | null;
  vatCountry: string | null;
  vatRates: number[] | null;
} {
  const { state, settingsId, loading } = useBooksSettingsState();
  return {
    ...vatProfile(state),
    loading,
    settingsId,
    vatCountry: state?.vatCountry ?? null,
    vatRates: state?.vatRates ?? null,
  };
}
