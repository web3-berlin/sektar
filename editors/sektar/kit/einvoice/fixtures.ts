// Invoices to test the e-invoice output with. Each starts from the model's
// initial state and is filled in the way the reducers store it (trimmed
// text, codes upper-cased, IBANs without spaces), with dates as the editor's
// date inputs write them. The parties, their numbers and the amounts are
// made up.
import {
  defaultGlobalState,
  type InvoiceLine,
  type InvoiceParty,
  type InvoiceState,
} from "document-models/invoice";
import { fromDateInput as day } from "../format.js";

type LineFields = Pick<
  InvoiceLine,
  | "id"
  | "description"
  | "quantity"
  | "unitCode"
  | "unitPrice"
  | "vatCategory"
  | "vatRate"
> &
  Partial<InvoiceLine>;

function line(fields: LineFields): InvoiceLine {
  return {
    note: null,
    category: null,
    period: null,
    original: null,
    attachments: [],
    ...fields,
  };
}

const december = () => ({ start: day("2026-12-01"), end: day("2026-12-31") });

/** A German freelancer with a Steuernummer and no VAT number. */
function musterSoftware(): InvoiceParty {
  return {
    ...defaultGlobalState().seller,
    name: "Muster Software",
    taxNumber: "12/345/67890",
    email: "invoices@muster-software.example",
    endpointId: "invoices@muster-software.example",
    endpointScheme: "EM",
    street: "Musterstraße 12",
    postalCode: "10115",
    city: "Berlin",
    country: "DE",
  };
}

/** December's hours for a German client: 19 % VAT, paid by SEPA transfer. */
export function germanDomestic(): InvoiceState {
  return {
    ...defaultGlobalState(),
    status: "OPEN",
    number: "2026-012",
    subject: "Software development, December 2026",
    issuedAt: day("2026-12-31"),
    dueAt: day("2027-01-14"),
    period: december(),
    currency: "EUR",
    seller: musterSoftware(),
    buyer: {
      ...defaultGlobalState().buyer,
      name: "Musterbau GmbH",
      vatId: "DE123456789",
      registrationId: "HRB 123456 B",
      email: "rechnung@musterbau.example",
      endpointId: "rechnung@musterbau.example",
      endpointScheme: "EM",
      street: "Baustraße 5",
      additionalStreet: "Haus B",
      postalCode: "10969",
      city: "Berlin",
      country: "DE",
    },
    references: {
      buyerReference: "Kostenstelle 4711",
      orderReference: "4500012345",
      contractReference: "Rahmenvertrag 2026",
      projectReference: "P-2026-07",
    },
    lines: [
      line({
        id: "line-hours",
        description: "Software development, December 2026",
        note: "Timesheet attached",
        quantity: 152.5,
        unitCode: "HUR",
        unitPrice: 95,
        vatCategory: "STANDARD",
        vatRate: 19,
        category: "IT services",
        period: december(),
      }),
      line({
        id: "line-hosting",
        description: "Staging server hosting, December 2026",
        quantity: 1,
        unitCode: "C62",
        unitPrice: 49,
        vatCategory: "STANDARD",
        vatRate: 19,
        category: "IT services",
        period: december(),
      }),
    ],
    paymentInstructions: {
      meansCode: "58",
      meansText: "SEPA credit transfer",
      account: "DE89370400440532013000",
      accountName: "Muster Software",
      bic: "COBADEFFXXX",
      remittance: "2026-012",
    },
    paymentTerms: "Payable within 14 days without deduction.",
    notes: "Timesheet for December 2026 attached.",
  };
}

/**
 * Services for a Swiss client, billed in USD: not subject to German VAT
 * (the place of supply is the client's seat), so every line is category O.
 */
export function swissOutOfScope(): InvoiceState {
  return {
    ...defaultGlobalState(),
    status: "OPEN",
    number: "2026-013",
    subject: "Engineering services, December 2026",
    issuedAt: day("2026-12-31"),
    dueAt: day("2027-01-30"),
    period: december(),
    currency: "USD",
    vatCurrency: "EUR",
    exchangeRates: [
      {
        base: "EUR",
        quote: "USD",
        rate: 1.1731,
        date: day("2026-12-31"),
        source: "ECB",
      },
    ],
    seller: musterSoftware(),
    buyer: {
      ...defaultGlobalState().buyer,
      name: "Beispiel AG",
      vatId: "CHE-123.456.789 MWST",
      registrationId: "CHE-123.456.789",
      registrationScheme: "0183",
      street: "Beispielstrasse 1",
      postalCode: "6300",
      city: "Zug",
      country: "CH",
    },
    references: {
      ...defaultGlobalState().references,
      contractReference: "Service agreement 2026",
    },
    lines: [
      line({
        id: "line-engineering",
        description: "Engineering services, December 2026",
        quantity: 120,
        unitCode: "HUR",
        unitPrice: 110,
        vatCategory: "OUTSIDE_SCOPE",
        vatRate: 0,
        period: december(),
      }),
    ],
    vatReasons: [
      {
        category: "OUTSIDE_SCOPE",
        code: "VATEX-EU-O",
        text: "Not subject to German VAT: the place of supply is the recipient's seat in Switzerland (§ 3a (2) UStG).",
      },
    ],
    paymentInstructions: {
      meansCode: "30",
      meansText: "International bank transfer",
      account: "DE89370400440532013000",
      accountName: "Muster Software",
      bic: "COBADEFFXXX",
      remittance: "2026-013",
    },
    paymentTerms: "Payable within 30 days.",
  };
}

/** Credits 8 hours that `germanDomestic()` billed twice, offset against the next invoice. */
export function creditNote(): InvoiceState {
  const corrected = germanDomestic();
  return {
    ...corrected,
    kind: "CREDIT_NOTE",
    number: "2027-001",
    subject: "Correction of invoice 2026-012",
    issuedAt: day("2027-01-08"),
    dueAt: null,
    precedingInvoices: [
      {
        id: "preceding-2026-012",
        number: "2026-012",
        issuedAt: corrected.issuedAt,
        documentId: null,
      },
    ],
    lines: [
      line({
        id: "line-credit",
        description: "Software development, December 2026: hours billed twice",
        quantity: 8,
        unitCode: "HUR",
        unitPrice: 95,
        vatCategory: "STANDARD",
        vatRate: 19,
        category: "IT services",
        period: december(),
      }),
    ],
    paymentInstructions: {
      meansCode: "97",
      meansText: "Offset against the next invoice",
      account: null,
      accountName: null,
      bic: null,
      remittance: null,
    },
    paymentTerms: "We offset this credit against our next invoice.",
    notes:
      "Corrects invoice 2026-012 of 31 December 2026: 8 hours were billed twice.",
  };
}
