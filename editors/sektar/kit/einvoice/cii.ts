// EN 16931 in the CII syntax (UN/CEFACT Cross Industry Invoice), as
// ZUGFeRD 2.3 / Factur-X 1.07 profile EN 16931 has it: the XML a ZUGFeRD PDF
// carries as factur-x.xml. Elements follow the sequences of the Factur-X
// EN 16931 schema, and an element with nothing in it is left out. Whether
// the invoice has everything EN 16931 asks for is checked before this runs.
import type {
  En16931Invoice,
  En16931Line,
  En16931Party,
  En16931VatBreakdown,
} from "./en16931.js";
import { el, leaf, required, xmlDocument, type XmlElement } from "./xml.js";

const NAMESPACES = {
  "xmlns:rsm": "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100",
  "xmlns:qdt": "urn:un:unece:uncefact:data:standard:QualifiedDataType:100",
  "xmlns:ram":
    "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100",
  "xmlns:udt": "urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100",
};

/** BT-24: profile EN 16931 of Factur-X 1.07 / ZUGFeRD 2.3. */
const GUIDELINE = "urn:cen.eu:en16931:2017";

/** A decimal with `min` to `max` decimals: no float noise, no trailing zeros. */
function decimal(value: number, min: number, max: number): string {
  const [whole, fraction = ""] = value.toFixed(max).split(".");
  const digits = fraction.replace(/0+$/, "").padEnd(min, "0");
  const text = digits ? `${whole}.${digits}` : whole;
  return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text;
}

/** Amounts: exactly two decimals. */
const amount = (value: number) => decimal(value, 2, 2);
/** BT-146 */
const price = (value: number) => decimal(value, 2, 4);
/** BT-129 */
const quantity = (value: number) => decimal(value, 0, 4);

/** BT-119 / BT-152: none for category O (BR-O-05, BR-O-10). */
function rate(category: En16931Line["vatCategory"], value: number | undefined) {
  return category === "O" || value === undefined
    ? undefined
    : decimal(value, 2, 4);
}

/** A YYYY-MM-DD day as format 102: YYYYMMDD. */
function day(
  name: string,
  date: string | undefined,
  dataType: "udt" | "qdt" = "udt",
): XmlElement | undefined {
  return el(name, [
    leaf(`${dataType}:DateTimeString`, date?.replace(/-/g, ""), {
      format: "102",
    }),
  ]);
}

function period(name: string, p: { start?: string; end?: string } | undefined) {
  return el(name, [
    day("ram:StartDateTime", p?.start),
    day("ram:EndDateTime", p?.end),
  ]);
}

function address(
  name: string,
  a: Partial<En16931Party["address"]>,
): XmlElement | undefined {
  return el(name, [
    leaf("ram:PostcodeCode", a.postcode),
    leaf("ram:LineOne", a.line1),
    leaf("ram:LineTwo", a.line2),
    leaf("ram:CityName", a.city),
    leaf("ram:CountryID", a.country),
    leaf("ram:CountrySubDivisionName", a.region),
  ]);
}

function taxRegistration(id: string | undefined, scheme: "VA" | "FC") {
  return el("ram:SpecifiedTaxRegistration", [
    leaf("ram:ID", id, { schemeID: scheme }),
  ]);
}

function party(name: string, p: En16931Party): XmlElement | undefined {
  return el(name, [
    // BT-29 / BT-46
    leaf("ram:ID", p.id),
    leaf("ram:Name", p.name),
    // BT-30 / BT-47
    el("ram:SpecifiedLegalOrganization", [
      leaf("ram:ID", p.legalId?.id, { schemeID: p.legalId?.scheme }),
    ]),
    // BT-43 / BT-58
    el("ram:DefinedTradeContact", [
      el("ram:EmailURIUniversalCommunication", [leaf("ram:URIID", p.email)]),
    ]),
    address("ram:PostalTradeAddress", p.address),
    // BT-34 / BT-49
    el("ram:URIUniversalCommunication", [
      leaf("ram:URIID", p.endpoint?.id, { schemeID: p.endpoint?.scheme }),
    ]),
    // BT-31 / BT-48, BT-32
    taxRegistration(p.vatId, "VA"),
    taxRegistration(p.taxNumber, "FC"),
  ]);
}

function line(l: En16931Line): XmlElement | undefined {
  return el("ram:IncludedSupplyChainTradeLineItem", [
    el("ram:AssociatedDocumentLineDocument", [
      leaf("ram:LineID", l.id),
      el("ram:IncludedNote", [leaf("ram:Content", l.note)]),
    ]),
    el("ram:SpecifiedTradeProduct", [leaf("ram:Name", l.name)]),
    el("ram:SpecifiedLineTradeAgreement", [
      el("ram:NetPriceProductTradePrice", [
        leaf("ram:ChargeAmount", price(l.netPrice)),
      ]),
    ]),
    el("ram:SpecifiedLineTradeDelivery", [
      leaf("ram:BilledQuantity", quantity(l.quantity), {
        unitCode: l.unitCode,
      }),
    ]),
    el("ram:SpecifiedLineTradeSettlement", [
      el("ram:ApplicableTradeTax", [
        leaf("ram:TypeCode", "VAT"),
        leaf("ram:CategoryCode", l.vatCategory),
        leaf("ram:RateApplicablePercent", rate(l.vatCategory, l.vatRate)),
      ]),
      period("ram:BillingSpecifiedPeriod", l.period),
      el("ram:SpecifiedTradeSettlementLineMonetarySummation", [
        leaf("ram:LineTotalAmount", amount(l.netAmount)),
      ]),
      el("ram:ReceivableSpecifiedTradeAccountingAccount", [
        leaf("ram:ID", l.accountingRef),
      ]),
    ]),
  ]);
}

function agreement(inv: En16931Invoice): XmlElement | undefined {
  return el("ram:ApplicableHeaderTradeAgreement", [
    leaf("ram:BuyerReference", inv.buyerReference),
    party("ram:SellerTradeParty", inv.seller),
    party("ram:BuyerTradeParty", inv.buyer),
    el("ram:BuyerOrderReferencedDocument", [
      leaf("ram:IssuerAssignedID", inv.orderReference),
    ]),
    el("ram:ContractReferencedDocument", [
      leaf("ram:IssuerAssignedID", inv.contractReference),
    ]),
    // BT-11. The schema wants a project name too; EN 16931 has none.
    inv.projectReference
      ? el("ram:SpecifiedProcuringProject", [
          leaf("ram:ID", inv.projectReference),
          leaf("ram:Name", "Project reference"),
        ])
      : undefined,
  ]);
}

function delivery(inv: En16931Invoice): XmlElement {
  // BR-IC-12: an intra-community supply names the country it goes to. The
  // invoice has no deliver-to address of its own: it goes to the buyer.
  const intraCommunity = inv.lines.some((l) => l.vatCategory === "K");
  return required("ram:ApplicableHeaderTradeDelivery", [
    intraCommunity
      ? el("ram:ShipToTradeParty", [
          address("ram:PostalTradeAddress", {
            country: inv.buyer.address.country,
          }),
        ])
      : undefined,
    el("ram:ActualDeliverySupplyChainEvent", [
      day("ram:OccurrenceDateTime", inv.deliveryDate),
    ]),
  ]);
}

function paymentMeans(pay: En16931Invoice["payment"]): XmlElement | undefined {
  // BT-81 comes first and is required: without it there are no instructions.
  if (!pay.meansCode) return undefined;
  return el("ram:SpecifiedTradeSettlementPaymentMeans", [
    leaf("ram:TypeCode", pay.meansCode),
    leaf("ram:Information", pay.meansText),
    el("ram:PayeePartyCreditorFinancialAccount", [
      leaf("ram:IBANID", pay.iban),
      leaf("ram:AccountName", pay.accountName),
      leaf("ram:ProprietaryID", pay.account),
    ]),
    el("ram:PayeeSpecifiedCreditorFinancialInstitution", [
      leaf("ram:BICID", pay.bic),
    ]),
  ]);
}

function tradeTax(v: En16931VatBreakdown): XmlElement | undefined {
  return el("ram:ApplicableTradeTax", [
    leaf("ram:CalculatedAmount", amount(v.tax)),
    leaf("ram:TypeCode", "VAT"),
    leaf("ram:ExemptionReason", v.exemptionText),
    leaf("ram:BasisAmount", amount(v.taxable)),
    leaf("ram:CategoryCode", v.category),
    leaf("ram:ExemptionReasonCode", v.exemptionCode),
    leaf("ram:RateApplicablePercent", rate(v.category, v.rate)),
  ]);
}

function settlement(inv: En16931Invoice): XmlElement | undefined {
  const t = inv.totals;
  // BT-6 is a second currency: the invoice currency again is none.
  const vatCurrency =
    inv.vatCurrency && inv.vatCurrency !== inv.currency
      ? inv.vatCurrency
      : undefined;
  return el("ram:ApplicableHeaderTradeSettlement", [
    leaf("ram:PaymentReference", inv.payment.remittance),
    leaf("ram:TaxCurrencyCode", vatCurrency),
    leaf("ram:InvoiceCurrencyCode", inv.currency),
    paymentMeans(inv.payment),
    ...inv.vat.map(tradeTax),
    period("ram:BillingSpecifiedPeriod", inv.period),
    el("ram:SpecifiedTradePaymentTerms", [
      leaf("ram:Description", inv.payment.terms),
      day("ram:DueDateDateTime", inv.dueDate),
    ]),
    el("ram:SpecifiedTradeSettlementHeaderMonetarySummation", [
      leaf("ram:LineTotalAmount", amount(t.lines)),
      leaf("ram:TaxBasisTotalAmount", amount(t.taxBasis)),
      // BT-110, then BT-111 in the VAT currency
      leaf("ram:TaxTotalAmount", amount(t.tax), { currencyID: inv.currency }),
      vatCurrency && t.taxInVatCurrency !== undefined
        ? leaf("ram:TaxTotalAmount", amount(t.taxInVatCurrency), {
            currencyID: vatCurrency,
          })
        : undefined,
      t.rounding ? leaf("ram:RoundingAmount", amount(t.rounding)) : undefined,
      leaf("ram:GrandTotalAmount", amount(t.grand)),
      leaf("ram:TotalPrepaidAmount", amount(t.prepaid)),
      leaf("ram:DuePayableAmount", amount(t.due)),
    ]),
    // BG-3: what a credit note corrects
    ...inv.preceding.map((p) =>
      el("ram:InvoiceReferencedDocument", [
        leaf("ram:IssuerAssignedID", p.number),
        day("ram:FormattedIssueDateTime", p.issueDate, "qdt"),
      ]),
    ),
  ]);
}

/** The invoice as CII XML, profile EN 16931: the factur-x.xml of a ZUGFeRD PDF. */
export function toCii(inv: En16931Invoice): string {
  return xmlDocument(
    required(
      "rsm:CrossIndustryInvoice",
      [
        el("rsm:ExchangedDocumentContext", [
          el("ram:GuidelineSpecifiedDocumentContextParameter", [
            leaf("ram:ID", GUIDELINE),
          ]),
        ]),
        el("rsm:ExchangedDocument", [
          leaf("ram:ID", inv.number),
          leaf("ram:TypeCode", inv.typeCode),
          day("ram:IssueDateTime", inv.issueDate),
          ...inv.notes.map((note) =>
            el("ram:IncludedNote", [leaf("ram:Content", note)]),
          ),
        ]),
        el("rsm:SupplyChainTradeTransaction", [
          ...inv.lines.map(line),
          agreement(inv),
          delivery(inv),
          settlement(inv),
        ]),
      ],
      NAMESPACES,
    ),
  );
}
