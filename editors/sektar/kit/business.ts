// Your business details (Settings → Business) as what a new invoice takes:
// our side as a party, the bank details as payment instructions.
import type { BusinessDetails } from "document-models/books-settings";
import type { SetSellerInput } from "document-models/invoice";
import { t as translate } from "../i18n/index.js";
import { useBooksSettingsState } from "./use-books-settings.js";

const PARTY_KEYS = [
  "name",
  "street",
  "additionalStreet",
  "postalCode",
  "city",
  "region",
  "country",
  "vatId",
  "taxNumber",
  "registrationId",
  "registrationScheme",
  "email",
  "phone",
] as const;

/** Your business as an invoice party; null without a name. Empty fields are left out. */
export function businessParty(
  b: BusinessDetails | null | undefined,
): SetSellerInput | null {
  if (!b?.name) return null;
  const party: SetSellerInput = {};
  for (const key of PARTY_KEYS) if (b[key]) party[key] = b[key];
  return party;
}

/** Your bank details as payment instructions (credit transfer); null without an IBAN. */
export function businessPayment(b: BusinessDetails | null | undefined): {
  meansCode: "58";
  account: string;
  bic: string | null;
  accountName: string | null;
} | null {
  if (!b?.iban) return null;
  return {
    meansCode: "58",
    account: b.iban,
    bic: b.bic || null,
    accountName: b.accountName || null,
  };
}

/** Who we are on a new invoice: the business when it has a name, else the last invoice's. */
export function ourDetails<T extends SetSellerInput>(
  business: BusinessDetails | null | undefined,
  last: T | null | undefined,
): SetSellerInput | T | null {
  return businessParty(business) ?? last ?? null;
}

/** The books' business details (null until entered) and a loading flag. */
export function useBusiness(): {
  business: BusinessDetails | null;
  loading: boolean;
} {
  const { state, loading } = useBooksSettingsState();
  return { business: state?.business ?? null, loading };
}

/** What to write when a settings field is left: null when the typed text equals what is stored. */
export function businessFieldPatch(
  business: BusinessDetails | null | undefined,
  key: keyof BusinessDetails,
  typed: string,
): Partial<Record<keyof BusinessDetails, string>> | null {
  return typed === (business?.[key] ?? "") ? null : { [key]: typed };
}

/** Why typed text cannot be saved for a field (a country is two letters, or blank); null when it can. */
export function businessFieldError(
  key: keyof BusinessDetails,
  typed: string,
): string | null {
  if (key !== "country" || /^[A-Za-z]{2}$/.test(typed.trim()) || !typed.trim())
    return null;
  return translate("business.errors.country", {
    ns: "settings",
    value: typed.trim(),
  });
}
