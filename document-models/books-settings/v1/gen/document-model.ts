import type { DocumentModelGlobalState } from "document-model";

export const documentModel: DocumentModelGlobalState = {
  id: "sektar/books-settings",
  name: "Books Settings",
  author: {
    name: "Sektar",
    website: "https://sektar.example",
  },
  extension: "bks",
  description:
    "The settings of the books: the main currency every total is added up in.",
  specifications: [
    {
      state: {
        local: {
          schema: "",
          examples: [],
          initialValue: "",
        },
        global: {
          schema:
            'enum EInvoiceMode {\n  AUTOMATIC\n  ALWAYS\n  OFF\n}\n\ntype BooksSettingsState {\n  "The currency the books add up in (ISO 4217)"\n  baseCurrency: String!\n  "When the main currency last changed"\n  baseCurrencyChangedAt: DateTime\n  "When Sektar offers e-invoices; null means AUTOMATIC"\n  eInvoices: EInvoiceMode\n  "ISO 3166-1 alpha-2 country whose VAT rules the books follow; null means BE"\n  vatCountry: String\n  "The VAT rates offered, the standard rate first; null means the country\'s rates"\n  vatRates: [Float!]\n}',
          examples: [],
          initialValue:
            '{"baseCurrency": "EUR", "baseCurrencyChangedAt": null, "eInvoices": null, "vatCountry": null, "vatRates": null}',
        },
      },
      modules: [
        {
          id: "ee430397-84ae-434a-8aad-647e8728c876",
          name: "currency",
          description: "The main currency of the books",
          operations: [
            {
              id: "bde2df7c-4f2f-4434-a7de-02696135f240",
              name: "SET_BASE_CURRENCY",
              description: "Choose the currency the totals are shown in",
              schema:
                "input SetBaseCurrencyInput {\n  currency: String!\n  changedAt: DateTime!\n}",
              template: "",
              reducer:
                'const code = action.input.currency.trim().toUpperCase();\nif (!/^[A-Z]{3}$/.test(code))\n  throw new InvalidCurrencyError(\n    `"${action.input.currency}" is not a three-letter currency code`,\n  );\nstate.baseCurrency = code;\nstate.baseCurrencyChangedAt = action.input.changedAt;',
              errors: [
                {
                  id: "130245e7-9aa2-4281-b667-8f570f0bfc83",
                  name: "InvalidCurrencyError",
                  code: "INVALID_CURRENCY",
                  description:
                    "The currency is not a three-letter ISO 4217 code",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
          ],
        },
        {
          id: "3fe264c3-68e9-4d65-96d6-de67027a7db7",
          name: "e_invoices",
          description: "When Sektar offers e-invoices",
          operations: [
            {
              id: "c6baab5d-9faf-4414-9390-856d2758282b",
              name: "SET_E_INVOICE_MODE",
              description: "Choose when Sektar offers e-invoices",
              schema: "input SetEInvoiceModeInput {\n  mode: EInvoiceMode!\n}",
              template: "",
              reducer: "state.eInvoices = action.input.mode;",
              errors: [],
              examples: [],
              scope: "global",
            },
          ],
        },
        {
          id: "7a1c5e0e-3b52-4f0c-9d0e-5d2f6f6a1b01",
          name: "vat",
          description: "The country whose VAT rules the books follow",
          operations: [
            {
              id: "0b8f2f4c-6c1d-4a57-8c6e-2a9d4b7e3c11",
              name: "SET_VAT",
              description: "Choose the VAT country and the rates offered",
              schema:
                "input SetVatInput {\n  country: String!\n  rates: [Float!]\n}",
              template: "",
              reducer:
                'const country = action.input.country.trim().toUpperCase();\nif (!/^[A-Z]{2}$/.test(country))\n  throw new InvalidVatCountryError(\n    `"${action.input.country}" is not a two-letter country code`,\n  );\nconst rates = action.input.rates ?? null;\nif (\n  rates &&\n  (rates.length === 0 ||\n    new Set(rates).size !== rates.length ||\n    rates.some((rate) => !Number.isFinite(rate) || rate < 0 || rate >= 100))\n)\n  throw new InvalidVatRatesError(\n    "The VAT rates must be one or more different numbers from 0 up to 100",\n  );\nstate.vatCountry = country;\nstate.vatRates = rates;',
              errors: [
                {
                  id: "e3c1a9d2-5b7f-4e86-a1d4-9c0b2f6d7a21",
                  code: "INVALID_VAT_COUNTRY",
                  name: "InvalidVatCountryError",
                  description:
                    "The country is not a two-letter ISO 3166-1 code",
                  template: "",
                },
                {
                  id: "f4d2b0e3-6c8a-4f97-b2e5-0d1c3a7e8b32",
                  code: "INVALID_VAT_RATES",
                  name: "InvalidVatRatesError",
                  description:
                    "The VAT rates are empty, repeated or outside 0 to 100",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
          ],
        },
      ],
      version: 1,
      changeLog: [],
    },
  ],
};
