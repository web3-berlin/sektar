import type { BooksSettingsVatOperations } from "document-models/books-settings/v1";
import {
  InvalidVatCountryError,
  InvalidVatRatesError,
} from "../../gen/vat/error.js";

export const booksSettingsVatOperations: BooksSettingsVatOperations = {
  setVatOperation(state, action) {
    const country = action.input.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country))
      throw new InvalidVatCountryError(
        `"${action.input.country}" is not a two-letter country code`,
      );
    const rates = action.input.rates ?? null;
    if (
      rates &&
      (rates.length === 0 ||
        new Set(rates).size !== rates.length ||
        rates.some((rate) => !Number.isFinite(rate) || rate < 0 || rate >= 100))
    )
      throw new InvalidVatRatesError(
        "The VAT rates must be one or more different numbers from 0 up to 100",
      );
    state.vatCountry = country;
    state.vatRates = rates;
  },
};
