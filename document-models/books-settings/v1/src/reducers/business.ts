import type { BooksSettingsBusinessOperations } from "document-models/books-settings/v1";
import { InvalidBusinessCountryError } from "../../gen/business/error.js";

export const booksSettingsBusinessOperations: BooksSettingsBusinessOperations =
  {
    setBusinessOperation(state, action) {
      const text = (value: string) => value.trim() || null;
      const compact = (value: string) =>
        value.replace(/\s+/g, "").toUpperCase() || null;
      const normalisers = {
        name: text,
        street: text,
        additionalStreet: text,
        postalCode: text,
        city: text,
        region: text,
        country: (value: string) => {
          const country = value.trim().toUpperCase();
          if (country && !/^[A-Z]{2}$/.test(country))
            throw new InvalidBusinessCountryError(
              `"${value}" is not a two-letter country code`,
            );
          return country || null;
        },
        vatId: compact,
        taxNumber: text,
        registrationId: text,
        registrationScheme: text,
        email: text,
        phone: text,
        iban: compact,
        bic: compact,
        accountName: text,
      };
      const business = {
        name: null,
        street: null,
        additionalStreet: null,
        postalCode: null,
        city: null,
        region: null,
        country: null,
        vatId: null,
        taxNumber: null,
        registrationId: null,
        registrationScheme: null,
        email: null,
        phone: null,
        iban: null,
        bic: null,
        accountName: null,
        ...state.business,
      };
      for (const key of Object.keys(
        normalisers,
      ) as (keyof typeof normalisers)[]) {
        const value = action.input[key];
        if (value === undefined) continue;
        business[key] = value === null ? null : normalisers[key](value);
      }
      state.business = business;
    },
  };
