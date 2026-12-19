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
            'enum EInvoiceMode {\n  AUTOMATIC\n  ALWAYS\n  OFF\n}\n\ntype BooksSettingsState {\n  "The currency the books add up in (ISO 4217)"\n  baseCurrency: String!\n  "When the main currency last changed"\n  baseCurrencyChangedAt: DateTime\n  "When Sektar offers e-invoices; null means AUTOMATIC"\n  eInvoices: EInvoiceMode\n}',
          examples: [],
          initialValue:
            '{"baseCurrency": "EUR", "baseCurrencyChangedAt": null, "eInvoices": null}',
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
      ],
      version: 1,
      changeLog: [],
    },
  ],
};
