// An invoice as EN 16931 data: the semantic model (BT/BG) that every
// e-invoice syntax shares. Serializers (CII for ZUGFeRD, later UBL for
// Peppol) write this out and decide nothing themselves. Amounts come from
// computeTotals, so the file says what the invoice page says; dates are the
// day the editor's date inputs show.
import {
  computeTotals,
  lineNet,
  type InvoiceParty,
  type InvoicePeriod,
  type InvoiceState,
  type VatCategory,
} from "document-models/invoice";
import { toDateInput } from "../format.js";

export type En16931Party = {
  name: string;
  /** BT-29 / BT-46 */
  id?: string;
  /** BT-30 / BT-47 */
  legalId?: { id: string; scheme?: string };
  /** BT-31 / BT-48 */
  vatId?: string;
  /** BT-32 */
  taxNumber?: string;
  email?: string;
  /** BT-34 / BT-49 */
  endpoint?: { id: string; scheme: string };
  address: {
    line1?: string;
    line2?: string;
    city?: string;
    postcode?: string;
    region?: string;
    country: string;
  };
};

export type En16931Line = {
  /** BT-126: "1", "2", … */
  id: string;
  /** BT-153 */
  name: string;
  note?: string;
  quantity: number;
  unitCode: string;
  /** BT-146 */
  netPrice: number;
  /** BT-131 */
  netAmount: number;
  vatCategory: "S" | "Z" | "E" | "AE" | "K" | "G" | "O";
  /** Absent for O */
  vatRate?: number;
  /** BT-133 */
  accountingRef?: string;
  period?: { start?: string; end?: string };
};

export type En16931VatBreakdown = {
  category: En16931Line["vatCategory"];
  rate?: number;
  taxable: number;
  tax: number;
  exemptionText?: string;
  exemptionCode?: string;
};

export type En16931Invoice = {
  number: string;
  typeCode: "380" | "381";
  /** YYYY-MM-DD */
  issueDate: string;
  currency: string;
  vatCurrency?: string;
  dueDate?: string;
  deliveryDate?: string;
  period?: { start?: string; end?: string };
  notes: string[];
  buyerReference?: string;
  orderReference?: string;
  contractReference?: string;
  projectReference?: string;
  preceding: { number: string; issueDate?: string }[];
  seller: En16931Party;
  buyer: En16931Party;
  lines: En16931Line[];
  vat: En16931VatBreakdown[];
  payment: {
    meansCode?: string;
    meansText?: string;
    iban?: string;
    account?: string;
    accountName?: string;
    bic?: string;
    remittance?: string;
    terms?: string;
  };
  totals: {
    lines: number;
    taxBasis: number;
    tax: number;
    taxInVatCurrency?: number;
    grand: number;
    prepaid: number;
    rounding: number;
    due: number;
  };
};

/** UNCL 5305 */
const CATEGORY: Record<VatCategory, En16931Line["vatCategory"]> = {
  STANDARD: "S",
  ZERO_RATED: "Z",
  EXEMPT: "E",
  REVERSE_CHARGE: "AE",
  INTRA_COMMUNITY: "K",
  EXPORT: "G",
  OUTSIDE_SCOPE: "O",
};

const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/** Trimmed text, or undefined when there is none. */
function opt(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** YYYY-MM-DD: the day the editor's date input shows for it. */
function date(value: string | null | undefined): string | undefined {
  return opt(toDateInput(value));
}

function period(p: InvoicePeriod | null | undefined): En16931Invoice["period"] {
  const start = date(p?.start);
  const end = date(p?.end);
  return start || end ? { start, end } : undefined;
}

function party(p: InvoiceParty, withVatId: boolean): En16931Party {
  const registrationId = opt(p.registrationId);
  const endpointId = opt(p.endpointId);
  const endpointScheme = opt(p.endpointScheme);
  return {
    name: opt(p.name) ?? "",
    legalId: registrationId
      ? { id: registrationId, scheme: opt(p.registrationScheme) }
      : undefined,
    vatId: withVatId ? opt(p.vatId) : undefined,
    email: opt(p.email),
    endpoint:
      endpointId && endpointScheme
        ? { id: endpointId, scheme: endpointScheme }
        : undefined,
    address: {
      line1: opt(p.street),
      line2: opt(p.additionalStreet),
      city: opt(p.city),
      postcode: opt(p.postalCode),
      region: opt(p.region),
      country: opt(p.country) ?? "",
    },
  };
}

export function toEn16931(state: InvoiceState): En16931Invoice {
  // The e-invoice is the invoice as issued. Payments are recorded only after
  // issue: they are receipts, not an amount paid in advance (BT-113), so the
  // file stays the same once one comes in.
  const totals = computeTotals({ ...state, payments: [] });
  // BR-O-02: an invoice that is not subject to VAT names no VAT ids.
  const outOfScope =
    state.lines.length > 0 &&
    state.lines.every((l) => l.vatCategory === "OUTSIDE_SCOPE");
  const seller = party(state.seller, !outOfScope);
  const taxNumber = opt(state.seller.taxNumber);
  // BR-CO-26: with neither a VAT id nor a registration id, the tax number
  // identifies the seller. The buyer has no tax number in EN 16931.
  seller.id = seller.vatId || seller.legalId ? undefined : taxNumber;
  seller.taxNumber = taxNumber;

  const notes = opt(state.notes);
  const pay = state.paymentInstructions;
  const account = opt(pay.account);
  const compact = account?.replace(/\s+/g, "");
  const iban = compact && IBAN.test(compact) ? compact : undefined;

  return {
    number: opt(state.number) ?? "",
    typeCode: state.kind === "CREDIT_NOTE" ? "381" : "380",
    issueDate: date(state.issuedAt) ?? "",
    currency: state.currency,
    vatCurrency: opt(state.vatCurrency),
    dueDate: date(state.dueAt),
    deliveryDate: date(state.deliveredAt),
    period: period(state.period),
    notes: notes ? [notes] : [],
    buyerReference: opt(state.references.buyerReference),
    orderReference: opt(state.references.orderReference),
    contractReference: opt(state.references.contractReference),
    projectReference: opt(state.references.projectReference),
    preceding: state.precedingInvoices.map((p) => ({
      number: p.number,
      issueDate: date(p.issuedAt),
    })),
    seller,
    buyer: party(state.buyer, !outOfScope),
    lines: state.lines.map((line, i) => {
      const category = CATEGORY[line.vatCategory];
      return {
        id: String(i + 1),
        name: line.description.trim(),
        note: opt(line.note),
        quantity: line.quantity,
        unitCode: line.unitCode,
        netPrice: line.unitPrice,
        netAmount: lineNet(line),
        vatCategory: category,
        vatRate: category === "O" ? undefined : line.vatRate,
        accountingRef: opt(line.category),
        period: period(line.period),
      };
    }),
    vat: totals.groups.map((group) => {
      const category = CATEGORY[group.category];
      const reason = state.vatReasons.find(
        (r) => r.category === group.category,
      );
      return {
        category,
        rate: category === "O" ? undefined : group.rate,
        taxable: group.taxable,
        tax: group.tax,
        exemptionText: opt(reason?.text),
        exemptionCode: opt(reason?.code),
      };
    }),
    payment: {
      meansCode: opt(pay.meansCode),
      meansText: opt(pay.meansText),
      iban,
      account: iban ? undefined : account,
      accountName: opt(pay.accountName),
      bic: opt(pay.bic),
      remittance: opt(pay.remittance),
      terms: opt(state.paymentTerms),
    },
    totals: {
      lines: totals.net,
      // BT-109: Sektar has no document-level allowances or charges.
      taxBasis: totals.net,
      tax: totals.vat,
      taxInVatCurrency: totals.vatInVatCurrency ?? undefined,
      grand: totals.gross,
      prepaid: 0,
      rounding: totals.rounding,
      due: totals.due,
    },
  };
}
