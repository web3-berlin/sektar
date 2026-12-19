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
      version: 1,
      changeLog: [],
      state: {
        global: {
          schema:
            'enum EInvoiceMode {\n  AUTOMATIC\n  ALWAYS\n  OFF\n}\n\ntype BusinessDetails {\n  "Your business name"\n  name: String\n  "Street and house number"\n  street: String\n  "Address line 2"\n  additionalStreet: String\n  "Postcode"\n  postalCode: String\n  "City"\n  city: String\n  "Region or state"\n  region: String\n  "ISO 3166-1 alpha-2 country code"\n  country: String\n  "VAT number, upper case without spaces"\n  vatId: String\n  "Tax number as typed"\n  taxNumber: String\n  "Company registration number"\n  registrationId: String\n  "Scheme of the company number"\n  registrationScheme: String\n  "Email address"\n  email: String\n  "Phone number"\n  phone: String\n  "IBAN, upper case without spaces"\n  iban: String\n  "BIC"\n  bic: String\n  "Account holder"\n  accountName: String\n}\n\ntype BooksSettingsState {\n  "The currency the books add up in (ISO 4217)"\n  baseCurrency: String!\n  "When the main currency last changed"\n  baseCurrencyChangedAt: DateTime\n  "When Sektar offers e-invoices; null means AUTOMATIC"\n  eInvoices: EInvoiceMode\n  "ISO 3166-1 alpha-2 country whose VAT rules the books follow; null means BE"\n  vatCountry: String\n  "The VAT rates offered, the standard rate first; null means the country\'s rates"\n  vatRates: [Float!]\n  "Your own business details; null until entered"\n  business: BusinessDetails\n}',
          initialValue:
            '{"baseCurrency": "EUR", "baseCurrencyChangedAt": null, "eInvoices": null, "vatCountry": null, "vatRates": null, "business": null}',
          examples: [],
        },
        local: {
          schema: "",
          initialValue: "",
          examples: [],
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
                  code: "INVALID_CURRENCY",
                  name: "InvalidCurrencyError",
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
        {
          id: "2c6d8e1a-4f3b-4a90-8b57-1e9a0c3d5f01",
          name: "business",
          description: "Your own business details",
          operations: [
            {
              id: "5d7e9f2b-3a41-4c68-9e0d-7b1c4a8f2e02",
              name: "SET_BUSINESS",
              description:
                "Set your business details; omitted fields stay, null or blank clears",
              schema:
                "input SetBusinessInput {\n  name: String\n  street: String\n  additionalStreet: String\n  postalCode: String\n  city: String\n  region: String\n  country: String\n  vatId: String\n  taxNumber: String\n  registrationId: String\n  registrationScheme: String\n  email: String\n  phone: String\n  iban: String\n  bic: String\n  accountName: String\n}",
              template: "",
              reducer:
                'const text = (value: string) => value.trim() || null;\nconst compact = (value: string) => value.replace(/\\s+/g, "").toUpperCase() || null;\nconst normalisers = {\n  name: text,\n  street: text,\n  additionalStreet: text,\n  postalCode: text,\n  city: text,\n  region: text,\n  country: (value: string) => {\n    const country = value.trim().toUpperCase();\n    if (country && !/^[A-Z]{2}$/.test(country))\n      throw new InvalidBusinessCountryError(\n        `"${value}" is not a two-letter country code`,\n      );\n    return country || null;\n  },\n  vatId: compact,\n  taxNumber: text,\n  registrationId: text,\n  registrationScheme: text,\n  email: text,\n  phone: text,\n  iban: compact,\n  bic: compact,\n  accountName: text,\n};\nconst business = {\n  name: null,\n  street: null,\n  additionalStreet: null,\n  postalCode: null,\n  city: null,\n  region: null,\n  country: null,\n  vatId: null,\n  taxNumber: null,\n  registrationId: null,\n  registrationScheme: null,\n  email: null,\n  phone: null,\n  iban: null,\n  bic: null,\n  accountName: null,\n  ...state.business,\n};\nfor (const key of Object.keys(normalisers) as (keyof typeof normalisers)[]) {\n  const value = action.input[key];\n  if (value === undefined) continue;\n  business[key] = value === null ? null : normalisers[key](value);\n}\nstate.business = business;',
              errors: [
                {
                  id: "6e8f0a3c-4b52-4d79-8f1e-8c2d5b9a3f03",
                  code: "INVALID_BUSINESS_COUNTRY",
                  name: "InvalidBusinessCountryError",
                  description:
                    "The country is not a two-letter ISO 3166-1 code",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
          ],
        },
      ],
    },
  ],
};
