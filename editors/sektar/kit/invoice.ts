// The invoice's vocabulary and rules as the editor shows them: VAT
// categories and their legal mentions, payment means, units, attachment
// roles, the Peppol readiness checks, numbering, and storing a file beside
// the invoice (preprocess, reference it, then upload).
import { dispatchActions } from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import {
  actions,
  CATEGORY_NEEDS_REASON,
  computeTotals,
  findRate,
  type AttachmentRole,
  type InvoiceAttachment,
  type InvoiceDocument,
  type InvoiceLine,
  type InvoiceParty,
  type InvoiceState,
  type VatCategory,
} from "document-models/invoice";
import { eInvoiceRequirement, type EInvoiceRules } from "./einvoice/requirement.js";
import type { AttachmentClient } from "./files.js";
import type { BadgeTone } from "./format.js";
import { t as translate } from "../i18n/index.js";

/** `invoice.json`'s texts, for code that is not a component. */
const tr = (key: string, options?: Record<string, unknown>): string => translate(key, { ns: "invoice", ...options });

/* ------------------------------------------------------------------- VAT */

export const VAT_CATEGORIES: readonly {
  value: VatCategory;
  label: string;
  short: string;
  code: string;
  hint: string;
}[] = [
  { value: "STANDARD", get label() { return tr("vatCategories.STANDARD.label"); }, get short() { return tr("vatCategories.STANDARD.short"); }, code: "S", get hint() { return tr("vatCategories.STANDARD.hint"); } },
  { value: "ZERO_RATED", get label() { return tr("vatCategories.ZERO_RATED.label"); }, get short() { return tr("vatCategories.ZERO_RATED.short"); }, code: "Z", get hint() { return tr("vatCategories.ZERO_RATED.hint"); } },
  { value: "EXEMPT", get label() { return tr("vatCategories.EXEMPT.label"); }, get short() { return tr("vatCategories.EXEMPT.short"); }, code: "E", get hint() { return tr("vatCategories.EXEMPT.hint"); } },
  { value: "REVERSE_CHARGE", get label() { return tr("vatCategories.REVERSE_CHARGE.label"); }, get short() { return tr("vatCategories.REVERSE_CHARGE.short"); }, code: "AE", get hint() { return tr("vatCategories.REVERSE_CHARGE.hint"); } },
  { value: "INTRA_COMMUNITY", get label() { return tr("vatCategories.INTRA_COMMUNITY.label"); }, get short() { return tr("vatCategories.INTRA_COMMUNITY.short"); }, code: "K", get hint() { return tr("vatCategories.INTRA_COMMUNITY.hint"); } },
  { value: "EXPORT", get label() { return tr("vatCategories.EXPORT.label"); }, get short() { return tr("vatCategories.EXPORT.short"); }, code: "G", get hint() { return tr("vatCategories.EXPORT.hint"); } },
  { value: "OUTSIDE_SCOPE", get label() { return tr("vatCategories.OUTSIDE_SCOPE.label"); }, get short() { return tr("vatCategories.OUTSIDE_SCOPE.short"); }, code: "O", get hint() { return tr("vatCategories.OUTSIDE_SCOPE.hint"); } },
];

export function vatCategory(value: VatCategory) {
  return VAT_CATEGORIES.find((c) => c.value === value) ?? VAT_CATEGORIES[0];
}

/** What a line's VAT column says: "21 %", or the category for a 0 % line. */
export function vatLabel(line: Pick<InvoiceLine, "vatCategory" | "vatRate">): string {
  return line.vatCategory === "STANDARD" ? `${line.vatRate} %` : vatCategory(line.vatCategory).short;
}

/* --------------------------------------------------------------- payment */

export const PAYMENT_MEANS: readonly { code: string; label: string }[] = [
  { code: "58", get label() { return tr("paymentMeans.58"); } },
  { code: "30", get label() { return tr("paymentMeans.30"); } },
  { code: "59", get label() { return tr("paymentMeans.59"); } },
  { code: "48", get label() { return tr("paymentMeans.48"); } },
  { code: "10", get label() { return tr("paymentMeans.10"); } },
  { code: "ZZZ", get label() { return tr("paymentMeans.ZZZ"); } },
];

export function meansLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return PAYMENT_MEANS.find((m) => m.code === code)?.label ?? tr("paymentMeans.unknown", { code });
}

/** Credit transfers name the account to pay to (BR-61). */
export const isCreditTransfer = (code: string | null | undefined) => code === "30" || code === "58";

/** An IBAN in groups of four, as people read it. */
export function formatAccount(account: string | null | undefined): string {
  if (!account) return "";
  return /^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(account) ? account.replace(/(.{4})(?=.)/g, "$1 ") : account;
}

/* ----------------------------------------------------- parties, numbers */

/** ISO 6523 schemes for company numbers and Peppol addresses, the common ones first. */
export const SCHEMES: readonly { code: string; label: string }[] = [
  { code: "0208", get label() { return `0208 · ${tr("schemes.0208")}`; } },
  { code: "9925", get label() { return `9925 · ${tr("schemes.9925")}`; } },
  { code: "0106", get label() { return `0106 · ${tr("schemes.0106")}`; } },
  { code: "0190", get label() { return `0190 · ${tr("schemes.0190")}`; } },
  { code: "0184", get label() { return `0184 · ${tr("schemes.0184")}`; } },
  { code: "0183", get label() { return `0183 · ${tr("schemes.0183")}`; } },
  { code: "0009", get label() { return `0009 · ${tr("schemes.0009")}`; } },
  { code: "0002", get label() { return `0002 · ${tr("schemes.0002")}`; } },
  { code: "0204", get label() { return `0204 · ${tr("schemes.0204")}`; } },
  { code: "9930", get label() { return `9930 · ${tr("schemes.9930")}`; } },
  { code: "0088", get label() { return `0088 · ${tr("schemes.0088")}`; } },
  { code: "0060", get label() { return `0060 · ${tr("schemes.0060")}`; } },
];

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "DKK", "SEK", "NOK", "PLN", "CZK", "HUF", "RON", "CAD", "AUD", "JPY"];

/** "1.173,46", "1,173.46", "1173,46" and "1173.46" all read as 1173.46; "1,173094" as 1.173094. */
export function parseNumber(input: string): number | null {
  const s = input.replace(/[\s'’]/g, "").replace(/^[^\d+-]+|[^\d]+$/g, "");
  if (!s || s === "-" || s === "+") return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let normal = s;
  if (lastDot >= 0 && lastComma >= 0) {
    normal = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    // One kind of separator is the decimal one: a rate of 1,173 is not 1173.
    normal = s.indexOf(",") === lastComma ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

export function fmtNumber(n: number | null | undefined, maxDecimals = 6): string {
  if (n === null || n === undefined) return "";
  return String(Number(n.toFixed(maxDecimals)));
}

/* ----------------------------------------------------------------- units */

export const UNITS: readonly { code: string; label: string; plural: string }[] = [
  { code: "C62", get label() { return tr("units.C62", { count: 1 }); }, get plural() { return tr("units.C62", { count: 2 }); } },
  { code: "HUR", get label() { return tr("units.HUR", { count: 1 }); }, get plural() { return tr("units.HUR", { count: 2 }); } },
  { code: "DAY", get label() { return tr("units.DAY", { count: 1 }); }, get plural() { return tr("units.DAY", { count: 2 }); } },
  { code: "MON", get label() { return tr("units.MON", { count: 1 }); }, get plural() { return tr("units.MON", { count: 2 }); } },
  { code: "ANN", get label() { return tr("units.ANN", { count: 1 }); }, get plural() { return tr("units.ANN", { count: 2 }); } },
  { code: "KMT", get label() { return tr("units.KMT", { count: 1 }); }, get plural() { return tr("units.KMT", { count: 2 }); } },
  { code: "KGM", get label() { return tr("units.KGM", { count: 1 }); }, get plural() { return tr("units.KGM", { count: 2 }); } },
  { code: "LS", get label() { return tr("units.LS", { count: 1 }); }, get plural() { return tr("units.LS", { count: 2 }); } },
];

export function unitLabel(code: string, quantity = 1): string {
  const u = UNITS.find((x) => x.code === code);
  if (!u) return code;
  return Math.abs(quantity) === 1 ? u.label : u.plural;
}

/* ------------------------------------------------------------ attachments */

export const ATTACHMENT_ROLES: readonly { value: AttachmentRole; label: string }[] = [
  { value: "ISSUED_COPY", get label() { return tr("attachmentRoles.ISSUED_COPY"); } },
  { value: "SOURCE", get label() { return tr("attachmentRoles.SOURCE"); } },
  { value: "SUPPORTING", get label() { return tr("attachmentRoles.SUPPORTING"); } },
  { value: "RECEIPT", get label() { return tr("attachmentRoles.RECEIPT"); } },
  { value: "TIMESHEET", get label() { return tr("attachmentRoles.TIMESHEET"); } },
  { value: "OTHER", get label() { return tr("attachmentRoles.OTHER"); } },
];

export function roleLabel(role: AttachmentRole): string {
  return ATTACHMENT_ROLES.find((r) => r.value === role)?.label ?? role;
}

/** One attached document, and the line it sits on (null: the invoice's own). */
export interface InvoiceDocumentRef {
  attachment: InvoiceAttachment;
  /** 1-based line number */
  line: number | null;
  lineDescription: string | null;
}

/** Every attached document: the invoice's own first, then each line's, in line order. */
export function invoiceDocuments(s: InvoiceState): InvoiceDocumentRef[] {
  return [
    ...s.attachments.map((attachment) => ({ attachment, line: null, lineDescription: null })),
    ...s.lines.flatMap((l, i) => l.attachments.map((attachment) => ({ attachment, line: i + 1, lineDescription: l.description }))),
  ];
}

/** A guess at a dropped file's role: the PDF named after the invoice is the copy that was sent. */
export function guessRole(file: { name: string; type: string }, state: InvoiceState, onLine: boolean): AttachmentRole {
  if (onLine) return "RECEIPT";
  const name = file.name.toLowerCase();
  const pdf = file.type === "application/pdf" || name.endsWith(".pdf");
  if (pdf && state.number && name.includes(state.number.toLowerCase())) return "ISSUED_COPY";
  if (/\.(docx?|odt|pages)$/.test(name)) return "SOURCE";
  if (/timesheet|uren|hours/.test(name)) return "TIMESHEET";
  return "SUPPORTING";
}

/** Peppol carries attachments of these types only; others travel as links. */
export const PEPPOL_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
]);

/** Store `file` and attach it to the invoice, or to one of its lines. */
export async function attachFile(
  client: AttachmentClient,
  documentId: string,
  file: Blob & { name?: string },
  opts: { lineId?: string | null; role: AttachmentRole; description?: string | null },
): Promise<string> {
  const fileName = file.name ?? "attachment";
  const mimeType = file.type || "application/octet-stream";
  const pre = await client.preprocess(file, { fileName, mimeType });
  const id = generateId();
  await dispatchActions(
    actions.addAttachment({
      id,
      lineId: opts.lineId ?? null,
      role: opts.role,
      fileName,
      mimeType,
      ref: pre.ref,
      sizeBytes: pre.sizeBytes,
      description: opts.description ?? null,
      addedAt: new Date().toISOString(),
    }),
    documentId,
  );
  await client.upload({ preprocessed: pre });
  return id;
}

/** "Invoice-TOGGL-2066546.pdf" → "Invoice TOGGL 2066546": a first description for a re-billed receipt. */
export function describeFile(name: string): string {
  return name
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* --------------------------------------------------------------- numbers */

/**
 * The next number in the sequence the latest issued invoice in that
 * direction uses: "2026009" → "2026010", "INV-2026-0012" → "INV-2026-0013".
 * A new year restarts a sequence that starts with the year.
 */
export function nextNumber(
  invoices: readonly InvoiceDocument[],
  direction: InvoiceState["direction"],
  at = new Date(),
): string {
  const year = String(at.getUTCFullYear());
  const numbers = invoices
    .filter((i) => i.state.global.direction === direction && i.state.global.number)
    .map((i) => i.state.global.number as string);
  const sameYear = numbers.filter((n) => n.includes(year));
  const pool = sameYear.length ? sameYear : numbers;
  const best = pool
    .map((n) => {
      const m = /^(.*?)(\d+)$/.exec(n);
      return m ? { prefix: m[1], digits: m[2], value: Number(m[2]) } : null;
    })
    .filter((x): x is { prefix: string; digits: string; value: number } => x !== null)
    .sort((a, b) => b.value - a.value)
    .at(0);
  if (!best) return direction === "OUTGOING" ? `${year}001` : `BILL-${year}-001`;
  if (!sameYear.length) {
    // Last year's sequence carries the year: this year's starts again at 1
    // ("2025015" → "2026001", "INV-2025-0012" → "INV-2026-0001").
    const lastYear = String(at.getUTCFullYear() - 1);
    const joined = best.prefix + best.digits;
    const at4 = joined.indexOf(lastYear);
    const tail = /^(.*?)(\d+)$/.exec(at4 >= 0 ? joined.slice(at4 + 4) : "");
    if (at4 >= 0 && tail)
      return joined.slice(0, at4) + year + tail[1] + "1".padStart(tail[2].length, "0");
  }
  const next = String(best.value + 1).padStart(best.digits.length, "0");
  return best.prefix + next;
}

/** Days from payment terms such as "30 days" or "Net 60". */
export function termsDays(terms: string | null | undefined): number | null {
  const m = /(\d{1,3})/.exec(terms ?? "");
  return m ? Number(m[1]) : null;
}

/* ---------------------------------------------------------------- checks */

export type Check = {
  level: "error" | "warning" | "info";
  text: string;
  /** Which part of the editor fixes it */
  section: "parties" | "details" | "currency" | "lines" | "vat" | "payment" | "attachments";
};

/** Which party a check is about, for the cards that flag it: messages are translated, so the text cannot say. */
const PARTY_OF = new WeakMap<Check, "seller" | "buyer">();
export const checkParty = (check: Check): "seller" | "buyer" | undefined => PARTY_OF.get(check);

export const CHECK_TONE: Record<Check["level"], BadgeTone> = {
  error: "danger",
  warning: "warning",
  info: "info",
};

const hasAddress = (p: InvoiceParty) => !!p.country;

/**
 * What the invoice still needs for EN 16931, under the rules given: the
 * German e-invoice's (ZUGFeRD) or Peppol BIS Billing 3.0. Errors break a
 * business rule; warnings are what a receiver will likely refuse or ask
 * about; infos are recommendations.
 */
export function invoiceChecks(
  state: InvoiceState,
  rules: EInvoiceRules = eInvoiceRequirement(state, null).rules,
): Check[] {
  const german = rules === "zugferd";
  const out: Check[] = [];
  const add = (level: Check["level"], section: Check["section"], text: string, party?: "seller" | "buyer") => {
    const check: Check = { level, section, text };
    if (party) PARTY_OF.set(check, party);
    out.push(check);
  };
  const cats = new Set(state.lines.map((l) => l.vatCategory));

  if (state.lines.length === 0) add("error", "lines", tr("check.noLines"));
  if (!state.seller.name) add("error", "parties", tr("check.sellerName"), "seller");
  if (!state.buyer.name) add("error", "parties", tr("check.buyerName"), "buyer");
  if (!hasAddress(state.seller)) add("error", "parties", tr("check.sellerAddress"), "seller");
  if (!hasAddress(state.buyer)) add("error", "parties", tr("check.buyerAddress"), "buyer");
  if (german) {
    const { vatId, taxNumber, registrationId } = state.seller;
    // BR-S-02 and siblings (Z, E, AE): a VAT number or a tax number; a company number is not enough.
    const taxed = (["STANDARD", "ZERO_RATED", "EXEMPT", "REVERSE_CHARGE"] as const).some((c) => cats.has(c));
    // BR-IC-02, BR-G-02: the VAT number.
    if ((cats.has("INTRA_COMMUNITY") || cats.has("EXPORT")) && !vatId)
      add("error", "parties", tr("check.intraSellerVat"), "seller");
    // BR-CO-26: out of scope, any of the three identifies the seller.
    else if (taxed ? !vatId && !taxNumber : !vatId && !registrationId && !taxNumber)
      add("error", "parties", tr("check.sellerVatOrTax"), "seller");
    if (
      cats.size === 1 &&
      cats.has("OUTSIDE_SCOPE") &&
      state.seller.vatId &&
      !state.seller.taxNumber &&
      !state.seller.registrationId
    )
      add("error", "parties", tr("check.oosSellerVat"), "seller");
  } else if (!state.seller.vatId && [...cats].some((c) => c !== "OUTSIDE_SCOPE"))
    add("error", "parties", tr("check.sellerVat"), "seller");
  if (state.seller.vatId && !/^[A-Z]{2}/.test(state.seller.vatId))
    add(german ? "error" : "warning", "parties", tr("check.vatPrefix"));
  if (state.buyer.vatId && !/^[A-Z]{2}/.test(state.buyer.vatId))
    add(german ? "error" : "warning", "parties", tr("check.buyerVatPrefix"), "buyer");

  for (const c of cats) {
    if (CATEGORY_NEEDS_REASON[c] && !state.vatReasons.some((r) => r.category === c))
      add("error", "vat", tr("check.needsReason", { category: vatCategory(c).label }));
  }
  if (cats.has("REVERSE_CHARGE") && !state.buyer.vatId && !state.buyer.registrationId)
    add("error", "parties", tr("check.reverseBuyer"), "buyer");
  if (cats.has("INTRA_COMMUNITY")) {
    if (!state.buyer.vatId) add("error", "parties", tr("check.intraBuyerVat"), "buyer");
    if (!state.deliveredAt && !state.period)
      add("error", "details", tr("check.intraDelivery"));
  }
  if (cats.has("OUTSIDE_SCOPE")) {
    if (cats.size > 1)
      add("error", "lines", tr("check.oosMixed"));
    if (!german && (state.seller.vatId || state.buyer.vatId))
      add("warning", "parties", tr("check.oosPeppol"));
  }

  if (state.vatCurrency && findRate(state.exchangeRates, state.currency, state.vatCurrency) === null)
    add("error", "currency", tr("check.vatCurrencyRate", { vat: state.vatCurrency, currency: state.currency }));
  const missingRates = new Set<string>();
  for (const line of state.lines) {
    const o = line.original;
    if (o && o.rate === null && findRate(state.exchangeRates, o.currency, state.currency) === null)
      missingRates.add(o.currency);
  }
  for (const c of missingRates)
    add("error", "currency", tr("check.rebillRate", { from: c, to: state.currency }));

  if (state.kind === "CREDIT_NOTE" && state.precedingInvoices.length === 0)
    add("warning", "details", tr("check.creditCorrects"));
  if (isCreditTransfer(state.paymentInstructions.meansCode) && !state.paymentInstructions.account)
    add("error", "payment", tr("check.transferAccount"));
  if (!state.paymentInstructions.meansCode && state.direction === "OUTGOING")
    add("warning", "payment", tr("check.sayHow"));
  if (german && state.paymentInstructions.account && !state.paymentInstructions.meansCode)
    add("error", "payment", tr("check.chooseMeans"));
  if (german && state.paymentInstructions.meansCode === "59")
    add("error", "payment", tr("check.directDebit"));
  // BR-CO-25 reads the amount due as the e-invoice shows it: as issued, before any payment.
  const totals = computeTotals(german ? { ...state, payments: [] } : state);
  if (totals.due > 0 && !state.dueAt && !state.paymentTerms && (german || state.status !== "DRAFT"))
    add(german ? "error" : "warning", "details", tr("check.dueOrTerms"));
  if (!german && !state.references.buyerReference && !state.references.orderReference)
    add("warning", "details", tr("check.peppolReference"));
  if (!state.deliveredAt && !state.period) {
    if (german)
      add("warning", "details", tr("check.germanDelivery"));
    else add("info", "details", tr("check.recommendDelivery"));
  }
  if (!german && !state.buyer.endpointId && state.direction === "OUTGOING")
    add("info", "parties", tr("check.noEndpoint"));
  const notPeppol = [...state.attachments, ...state.lines.flatMap((l) => l.attachments)].filter(
    (a) => !PEPPOL_ATTACHMENT_TYPES.has(a.mimeType),
  );
  if (!german && notPeppol.length)
    add(
      "info",
      "attachments",
      tr("check.notPeppol", { count: notPeppol.length }),
    );
  return out;
}

/** What blocks issuing, and under the German rules the e-invoice download: the errors. */
export function blockers(state: InvoiceState, rules?: EInvoiceRules): Check[] {
  return invoiceChecks(state, rules).filter((c) => c.level === "error");
}
