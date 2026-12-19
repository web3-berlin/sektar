// @vitest-environment happy-dom
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { InvoiceState } from "document-models/invoice";
import { describe, expect, it } from "vitest";
import { fromDateInput } from "../format.js";
import { toCii } from "./cii.js";
import { toEn16931 } from "./en16931.js";
import { creditNote, germanDomestic, swissOutOfScope } from "./fixtures.js";
import { esc } from "./xml.js";

const TX = "rsm:SupplyChainTradeTransaction";
const LINE = `${TX}/ram:IncludedSupplyChainTradeLineItem`;
const AGREEMENT = `${TX}/ram:ApplicableHeaderTradeAgreement`;
const SELLER = `${AGREEMENT}/ram:SellerTradeParty`;
const BUYER = `${AGREEMENT}/ram:BuyerTradeParty`;
const DELIVERY = `${TX}/ram:ApplicableHeaderTradeDelivery`;
const SETTLEMENT = `${TX}/ram:ApplicableHeaderTradeSettlement`;
const MEANS = `${SETTLEMENT}/ram:SpecifiedTradeSettlementPaymentMeans`;
const TERMS = `${SETTLEMENT}/ram:SpecifiedTradePaymentTerms`;
const SUM = `${SETTLEMENT}/ram:SpecifiedTradeSettlementHeaderMonetarySummation`;

function cii(state: InvoiceState): Document {
  const xml = toCii(toEn16931(state));
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
  return doc;
}

/** The elements at a path of element names below the root element ("" is the root). */
function all(doc: Document, path: string): Element[] {
  let found: Element[] = [doc.documentElement];
  for (const name of path ? path.split("/") : []) {
    found = found.flatMap((el) =>
      [...el.children].filter((c) => c.tagName === name),
    );
  }
  return found;
}

function one(doc: Document, path: string): Element {
  const found = all(doc, path);
  expect(found, path).toHaveLength(1);
  return found[0];
}

function text(doc: Document, path: string): string | null {
  return one(doc, path).textContent;
}

function names(doc: Document, path: string): string[] {
  return [...one(doc, path).children].map((c) => c.tagName);
}

/** The IDs at `path` by their schemeID. */
function idsByScheme(
  doc: Document,
  path: string,
): Record<string, string | null> {
  return Object.fromEntries(
    all(doc, path).map((el) => [
      el.getAttribute("schemeID") ?? "",
      el.textContent,
    ]),
  );
}

/** A day-format date: the YYYYMMDD of `udt:DateTimeString format="102"` at `path`. */
function day(doc: Document, path: string): string | null {
  const el = one(doc, `${path}/udt:DateTimeString`);
  expect(el.getAttribute("format")).toBe("102");
  return el.textContent;
}

/** `germanDomestic()` billed in USD, with its VAT also in EUR (§ 14 (4) UStG). */
function inDollars(): InvoiceState {
  return {
    ...germanDomestic(),
    currency: "USD",
    vatCurrency: "EUR",
    exchangeRates: [
      {
        base: "EUR",
        quote: "USD",
        rate: 1.1731,
        date: fromDateInput("2026-12-31"),
        source: "ECB",
      },
    ],
  };
}

/** `germanDomestic()` as an intra-community supply to a buyer in Austria. */
function intraCommunity(): InvoiceState {
  const state = germanDomestic();
  return {
    ...state,
    deliveredAt: fromDateInput("2026-12-31"),
    seller: { ...state.seller, vatId: "DE987654321" },
    buyer: {
      ...state.buyer,
      name: "Musterbau Wien GmbH",
      vatId: "ATU12345678",
      registrationId: null,
      street: "Ringstraße 1",
      additionalStreet: null,
      postalCode: "1010",
      city: "Wien",
      country: "AT",
    },
    lines: state.lines.map((l) => ({
      ...l,
      vatCategory: "INTRA_COMMUNITY",
      vatRate: 0,
    })),
    vatReasons: [
      {
        category: "INTRA_COMMUNITY",
        code: "VATEX-EU-IC",
        text: "Intra-community supply (§ 4 Nr. 1b UStG)",
      },
    ],
  };
}

describe("toCii", () => {
  it("guideline", () => {
    const doc = cii(germanDomestic());
    expect(doc.documentElement.tagName).toBe("rsm:CrossIndustryInvoice");
    expect(
      text(
        doc,
        "rsm:ExchangedDocumentContext/ram:GuidelineSpecifiedDocumentContextParameter/ram:ID",
      ),
    ).toBe("urn:cen.eu:en16931:2017");
  });

  it("header", () => {
    const xml = toCii(toEn16931(germanDomestic()));
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(
      true,
    );

    const doc = cii(germanDomestic());
    expect(text(doc, "rsm:ExchangedDocument/ram:ID")).toBe("2026-012");
    expect(text(doc, "rsm:ExchangedDocument/ram:TypeCode")).toBe("380");
    expect(day(doc, "rsm:ExchangedDocument/ram:IssueDateTime")).toBe(
      "20261231",
    );
    expect(
      text(doc, "rsm:ExchangedDocument/ram:IncludedNote/ram:Content"),
    ).toBe("Timesheet for December 2026 attached.");
    expect(text(doc, `${AGREEMENT}/ram:BuyerReference`)).toBe(
      "Kostenstelle 4711",
    );
    expect(
      text(
        doc,
        `${AGREEMENT}/ram:BuyerOrderReferencedDocument/ram:IssuerAssignedID`,
      ),
    ).toBe("4500012345");
    expect(
      text(
        doc,
        `${AGREEMENT}/ram:ContractReferencedDocument/ram:IssuerAssignedID`,
      ),
    ).toBe("Rahmenvertrag 2026");
    expect(text(doc, `${AGREEMENT}/ram:SpecifiedProcuringProject/ram:ID`)).toBe(
      "P-2026-07",
    );
    expect(
      day(doc, `${SETTLEMENT}/ram:BillingSpecifiedPeriod/ram:StartDateTime`),
    ).toBe("20261201");
    expect(
      day(doc, `${SETTLEMENT}/ram:BillingSpecifiedPeriod/ram:EndDateTime`),
    ).toBe("20261231");
  });

  it("seller tax registrations", () => {
    const doc = cii(germanDomestic());
    expect(
      idsByScheme(doc, `${SELLER}/ram:SpecifiedTaxRegistration/ram:ID`),
    ).toEqual({
      FC: "12/345/67890",
    });
    // BR-CO-26: with no VAT id, the tax number identifies the seller (BT-29).
    expect(text(doc, `${SELLER}/ram:ID`)).toBe("12/345/67890");
    expect(text(doc, `${SELLER}/ram:Name`)).toBe("Muster Software");
    expect(
      text(
        doc,
        `${SELLER}/ram:DefinedTradeContact/ram:EmailURIUniversalCommunication/ram:URIID`,
      ),
    ).toBe("invoices@muster-software.example");
    const endpoint = one(
      doc,
      `${SELLER}/ram:URIUniversalCommunication/ram:URIID`,
    );
    expect([endpoint.getAttribute("schemeID"), endpoint.textContent]).toEqual([
      "EM",
      "invoices@muster-software.example",
    ]);

    const state = germanDomestic();
    state.seller.vatId = "DE987654321";
    const withVatId = cii(state);
    expect(
      idsByScheme(withVatId, `${SELLER}/ram:SpecifiedTaxRegistration/ram:ID`),
    ).toEqual({
      VA: "DE987654321",
      FC: "12/345/67890",
    });
    expect(all(withVatId, `${SELLER}/ram:ID`)).toEqual([]);

    expect(
      idsByScheme(doc, `${BUYER}/ram:SpecifiedTaxRegistration/ram:ID`),
    ).toEqual({
      VA: "DE123456789",
    });
    const legal = one(doc, `${BUYER}/ram:SpecifiedLegalOrganization/ram:ID`);
    expect([legal.getAttribute("schemeID"), legal.textContent]).toEqual([
      null,
      "HRB 123456 B",
    ]);
    expect(names(doc, `${BUYER}/ram:PostalTradeAddress`)).toEqual([
      "ram:PostcodeCode",
      "ram:LineOne",
      "ram:LineTwo",
      "ram:CityName",
      "ram:CountryID",
    ]);
    expect(text(doc, `${BUYER}/ram:PostalTradeAddress/ram:LineTwo`)).toBe(
      "Haus B",
    );
    expect(text(doc, `${BUYER}/ram:PostalTradeAddress/ram:CountryID`)).toBe(
      "DE",
    );

    // BT-30 with its scheme (ICD 0183: Swiss UID).
    const swiss = cii(swissOutOfScope());
    const uid = one(swiss, `${BUYER}/ram:SpecifiedLegalOrganization/ram:ID`);
    expect([uid.getAttribute("schemeID"), uid.textContent]).toEqual([
      "0183",
      "CHE-123.456.789",
    ]);
  });

  it("monetary summation", () => {
    const state = germanDomestic();
    const inv = toEn16931(state);
    const doc = cii(state);
    expect({
      lines: text(doc, `${SUM}/ram:LineTotalAmount`),
      taxBasis: text(doc, `${SUM}/ram:TaxBasisTotalAmount`),
      tax: text(doc, `${SUM}/ram:TaxTotalAmount`),
      grand: text(doc, `${SUM}/ram:GrandTotalAmount`),
      prepaid: text(doc, `${SUM}/ram:TotalPrepaidAmount`),
      due: text(doc, `${SUM}/ram:DuePayableAmount`),
    }).toEqual({
      lines: inv.totals.lines.toFixed(2),
      taxBasis: inv.totals.taxBasis.toFixed(2),
      tax: inv.totals.tax.toFixed(2),
      grand: inv.totals.grand.toFixed(2),
      prepaid: inv.totals.prepaid.toFixed(2),
      due: inv.totals.due.toFixed(2),
    });
    expect(text(doc, `${SUM}/ram:LineTotalAmount`)).toBe("14536.50");
    expect(text(doc, `${SUM}/ram:TotalPrepaidAmount`)).toBe("0.00");
    expect(
      one(doc, `${SUM}/ram:TaxTotalAmount`).getAttribute("currencyID"),
    ).toBe("EUR");
    expect(all(doc, `${SUM}/ram:RoundingAmount`)).toEqual([]);

    const taxes = all(doc, `${SETTLEMENT}/ram:ApplicableTradeTax`);
    expect(taxes).toHaveLength(inv.vat.length);
    const tax = (el: Element, name: string) =>
      [...el.children].find((c) => c.tagName === name)?.textContent;
    expect(
      taxes.map((el) => ({
        calculated: tax(el, "ram:CalculatedAmount"),
        type: tax(el, "ram:TypeCode"),
        basis: tax(el, "ram:BasisAmount"),
        category: tax(el, "ram:CategoryCode"),
        rate: tax(el, "ram:RateApplicablePercent"),
      })),
    ).toEqual([
      {
        calculated: "2761.94",
        type: "VAT",
        basis: "14536.50",
        category: "S",
        rate: "19.00",
      },
    ]);

    // Category O: no rate, the exemption reason and its code.
    const swiss = cii(swissOutOfScope());
    expect(names(swiss, `${SETTLEMENT}/ram:ApplicableTradeTax`)).toEqual([
      "ram:CalculatedAmount",
      "ram:TypeCode",
      "ram:ExemptionReason",
      "ram:BasisAmount",
      "ram:CategoryCode",
      "ram:ExemptionReasonCode",
    ]);
    expect(
      text(swiss, `${SETTLEMENT}/ram:ApplicableTradeTax/ram:ExemptionReason`),
    ).toBe(
      "Not subject to German VAT: the place of supply is the recipient's seat in Switzerland (§ 3a (2) UStG).",
    );
    expect(
      text(
        swiss,
        `${SETTLEMENT}/ram:ApplicableTradeTax/ram:ExemptionReasonCode`,
      ),
    ).toBe("VATEX-EU-O");
    expect(
      text(swiss, `${SETTLEMENT}/ram:ApplicableTradeTax/ram:BasisAmount`),
    ).toBe("13200.00");
    expect(
      text(swiss, `${SETTLEMENT}/ram:ApplicableTradeTax/ram:CalculatedAmount`),
    ).toBe("0.00");
    expect(
      names(
        swiss,
        `${LINE}/ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax`,
      ),
    ).toEqual(["ram:TypeCode", "ram:CategoryCode"]);
    // BR-O-02: no VAT ids at all.
    expect(
      all(swiss, `${SELLER}/ram:SpecifiedTaxRegistration/ram:ID`).map((e) =>
        e.getAttribute("schemeID"),
      ),
    ).toEqual(["FC"]);
    expect(all(swiss, `${BUYER}/ram:SpecifiedTaxRegistration`)).toEqual([]);

    // BT-114 when the invoice is rounded.
    const rounded = germanDomestic();
    rounded.roundingAmount = 0.06;
    const withRounding = cii(rounded);
    expect(text(withRounding, `${SUM}/ram:RoundingAmount`)).toBe("0.06");
    expect(text(withRounding, `${SUM}/ram:DuePayableAmount`)).toBe("17298.50");
  });

  it("payment", () => {
    const doc = cii(germanDomestic());
    expect(text(doc, `${SETTLEMENT}/ram:PaymentReference`)).toBe("2026-012");
    expect(text(doc, `${MEANS}/ram:TypeCode`)).toBe("58");
    expect(text(doc, `${MEANS}/ram:Information`)).toBe("SEPA credit transfer");
    expect(
      names(doc, `${MEANS}/ram:PayeePartyCreditorFinancialAccount`),
    ).toEqual(["ram:IBANID", "ram:AccountName"]);
    expect(
      text(doc, `${MEANS}/ram:PayeePartyCreditorFinancialAccount/ram:IBANID`),
    ).toBe("DE89370400440532013000");
    expect(
      text(
        doc,
        `${MEANS}/ram:PayeePartyCreditorFinancialAccount/ram:AccountName`,
      ),
    ).toBe("Muster Software");
    expect(
      text(
        doc,
        `${MEANS}/ram:PayeeSpecifiedCreditorFinancialInstitution/ram:BICID`,
      ),
    ).toBe("COBADEFFXXX");
    expect(text(doc, `${TERMS}/ram:Description`)).toBe(
      "Payable within 14 days without deduction.",
    );
    expect(day(doc, `${TERMS}/ram:DueDateDateTime`)).toBe("20270114");

    const state = germanDomestic();
    state.paymentInstructions.meansCode = "30";
    state.paymentInstructions.account = "0532013000";
    const proprietary = cii(state);
    expect(
      names(proprietary, `${MEANS}/ram:PayeePartyCreditorFinancialAccount`),
    ).toEqual(["ram:AccountName", "ram:ProprietaryID"]);
    expect(
      text(
        proprietary,
        `${MEANS}/ram:PayeePartyCreditorFinancialAccount/ram:ProprietaryID`,
      ),
    ).toBe("0532013000");

    // Without a means code there are no payment instructions to write.
    const none = germanDomestic();
    none.paymentInstructions = {
      meansCode: null,
      meansText: null,
      account: null,
      accountName: null,
      bic: null,
      remittance: null,
    };
    none.paymentTerms = null;
    none.dueAt = null;
    const bare = cii(none);
    expect(all(bare, MEANS)).toEqual([]);
    expect(all(bare, TERMS)).toEqual([]);
    expect(all(bare, `${SETTLEMENT}/ram:PaymentReference`)).toEqual([]);
  });

  it("escapes markup", () => {
    const name = 'R&D <Phase 1> "Kiez" – Größe ✓';
    const state = germanDomestic();
    state.lines[0].description = name;
    state.buyer.name = "Müller & Söhne <GmbH>";
    state.notes = "1 < 2 && 3 > 2\nSecond line";
    const doc = cii(state);
    expect(
      all(doc, `${LINE}/ram:SpecifiedTradeProduct/ram:Name`)[0].textContent,
    ).toBe(name);
    expect(text(doc, `${BUYER}/ram:Name`)).toBe("Müller & Söhne <GmbH>");
    expect(
      text(doc, "rsm:ExchangedDocument/ram:IncludedNote/ram:Content"),
    ).toBe("1 < 2 && 3 > 2\nSecond line");

    expect(esc(`a&b<c>"d"`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;");
    // XML 1.0 cannot carry these at all, escaped or not.
    expect(esc("bell\u0007, form feed\f, lone \ud800 surrogate, 😀 kept")).toBe(
      "bell, form feed, lone  surrogate, 😀 kept",
    );
    state.lines[0].description = "Pasted\u0007 text";
    expect(
      all(cii(state), `${LINE}/ram:SpecifiedTradeProduct/ram:Name`)[0]
        .textContent,
    ).toBe("Pasted text");
  });

  it("vat currency total", () => {
    const state = inDollars();
    const inv = toEn16931(state);
    const doc = cii(state);
    expect(text(doc, `${SETTLEMENT}/ram:TaxCurrencyCode`)).toBe("EUR");
    expect(text(doc, `${SETTLEMENT}/ram:InvoiceCurrencyCode`)).toBe("USD");
    expect(
      all(doc, `${SUM}/ram:TaxTotalAmount`).map((el) => [
        el.getAttribute("currencyID"),
        el.textContent,
      ]),
    ).toEqual([
      ["USD", "2761.94"],
      ["EUR", inv.totals.taxInVatCurrency?.toFixed(2)],
    ]);
    expect(inv.totals.taxInVatCurrency?.toFixed(2)).toBe("2354.39");

    const swiss = cii(swissOutOfScope());
    expect(text(swiss, `${SETTLEMENT}/ram:TaxCurrencyCode`)).toBe("EUR");
    expect(
      all(swiss, `${SUM}/ram:TaxTotalAmount`).map((el) =>
        el.getAttribute("currencyID"),
      ),
    ).toEqual(["USD", "EUR"]);

    // A VAT currency that is the invoice currency is no second currency.
    const same = germanDomestic();
    same.vatCurrency = "EUR";
    const once = cii(same);
    expect(all(once, `${SETTLEMENT}/ram:TaxCurrencyCode`)).toEqual([]);
    expect(all(once, `${SUM}/ram:TaxTotalAmount`)).toHaveLength(1);
  });

  it("element order", () => {
    const doc = cii(germanDomestic());
    expect(names(doc, "")).toEqual([
      "rsm:ExchangedDocumentContext",
      "rsm:ExchangedDocument",
      "rsm:SupplyChainTradeTransaction",
    ]);
    expect(names(doc, "rsm:ExchangedDocument")).toEqual([
      "ram:ID",
      "ram:TypeCode",
      "ram:IssueDateTime",
      "ram:IncludedNote",
    ]);
    expect(names(doc, TX)).toEqual([
      "ram:IncludedSupplyChainTradeLineItem",
      "ram:IncludedSupplyChainTradeLineItem",
      "ram:ApplicableHeaderTradeAgreement",
      "ram:ApplicableHeaderTradeDelivery",
      "ram:ApplicableHeaderTradeSettlement",
    ]);
    expect(names(doc, AGREEMENT)).toEqual([
      "ram:BuyerReference",
      "ram:SellerTradeParty",
      "ram:BuyerTradeParty",
      "ram:BuyerOrderReferencedDocument",
      "ram:ContractReferencedDocument",
      "ram:SpecifiedProcuringProject",
    ]);
    expect(names(doc, SELLER)).toEqual([
      "ram:ID",
      "ram:Name",
      "ram:DefinedTradeContact",
      "ram:PostalTradeAddress",
      "ram:URIUniversalCommunication",
      "ram:SpecifiedTaxRegistration",
    ]);
    expect(names(doc, BUYER)).toEqual([
      "ram:Name",
      "ram:SpecifiedLegalOrganization",
      "ram:DefinedTradeContact",
      "ram:PostalTradeAddress",
      "ram:URIUniversalCommunication",
      "ram:SpecifiedTaxRegistration",
    ]);
    expect(names(doc, `${AGREEMENT}/ram:SpecifiedProcuringProject`)).toEqual([
      "ram:ID",
      "ram:Name",
    ]);
    // Required, and empty: no delivery date, no deliver-to party.
    expect(names(doc, DELIVERY)).toEqual([]);
    expect(names(doc, SETTLEMENT)).toEqual([
      "ram:PaymentReference",
      "ram:InvoiceCurrencyCode",
      "ram:SpecifiedTradeSettlementPaymentMeans",
      "ram:ApplicableTradeTax",
      "ram:BillingSpecifiedPeriod",
      "ram:SpecifiedTradePaymentTerms",
      "ram:SpecifiedTradeSettlementHeaderMonetarySummation",
    ]);
    expect(names(doc, MEANS)).toEqual([
      "ram:TypeCode",
      "ram:Information",
      "ram:PayeePartyCreditorFinancialAccount",
      "ram:PayeeSpecifiedCreditorFinancialInstitution",
    ]);
    expect(names(doc, `${SETTLEMENT}/ram:ApplicableTradeTax`)).toEqual([
      "ram:CalculatedAmount",
      "ram:TypeCode",
      "ram:BasisAmount",
      "ram:CategoryCode",
      "ram:RateApplicablePercent",
    ]);
    expect(names(doc, TERMS)).toEqual([
      "ram:Description",
      "ram:DueDateDateTime",
    ]);
    expect(names(doc, SUM)).toEqual([
      "ram:LineTotalAmount",
      "ram:TaxBasisTotalAmount",
      "ram:TaxTotalAmount",
      "ram:GrandTotalAmount",
      "ram:TotalPrepaidAmount",
      "ram:DuePayableAmount",
    ]);

    const line = all(doc, LINE)[0];
    const childNames = (el: Element, name?: string) => {
      const target = name
        ? [...el.children].find((c) => c.tagName === name)
        : el;
      return [...(target?.children ?? [])].map((c) => c.tagName);
    };
    expect(childNames(line)).toEqual([
      "ram:AssociatedDocumentLineDocument",
      "ram:SpecifiedTradeProduct",
      "ram:SpecifiedLineTradeAgreement",
      "ram:SpecifiedLineTradeDelivery",
      "ram:SpecifiedLineTradeSettlement",
    ]);
    expect(childNames(line, "ram:AssociatedDocumentLineDocument")).toEqual([
      "ram:LineID",
      "ram:IncludedNote",
    ]);
    expect(childNames(line, "ram:SpecifiedLineTradeAgreement")).toEqual([
      "ram:NetPriceProductTradePrice",
    ]);
    expect(childNames(line, "ram:SpecifiedLineTradeSettlement")).toEqual([
      "ram:ApplicableTradeTax",
      "ram:BillingSpecifiedPeriod",
      "ram:SpecifiedTradeSettlementLineMonetarySummation",
      "ram:ReceivableSpecifiedTradeAccountingAccount",
    ]);
  });

  it("lines", () => {
    const doc = cii(germanDomestic());
    const lines = all(doc, LINE);
    expect(lines).toHaveLength(2);
    const at = (path: string) =>
      all(doc, `${LINE}/${path}`).map((el) => el.textContent);
    expect(at("ram:AssociatedDocumentLineDocument/ram:LineID")).toEqual([
      "1",
      "2",
    ]);
    expect(
      at("ram:AssociatedDocumentLineDocument/ram:IncludedNote/ram:Content"),
    ).toEqual(["Timesheet attached"]);
    expect(at("ram:SpecifiedTradeProduct/ram:Name")).toEqual([
      "Software development, December 2026",
      "Staging server hosting, December 2026",
    ]);
    expect(
      at(
        "ram:SpecifiedLineTradeAgreement/ram:NetPriceProductTradePrice/ram:ChargeAmount",
      ),
    ).toEqual(["95.00", "49.00"]);
    const quantities = all(
      doc,
      `${LINE}/ram:SpecifiedLineTradeDelivery/ram:BilledQuantity`,
    );
    expect(
      quantities.map((el) => [el.getAttribute("unitCode"), el.textContent]),
    ).toEqual([
      ["HUR", "152.5"],
      ["C62", "1"],
    ]);
    expect(
      at(
        "ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount",
      ),
    ).toEqual(["14487.50", "49.00"]);
    expect(
      at(
        "ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/ram:RateApplicablePercent",
      ),
    ).toEqual(["19.00", "19.00"]);
    expect(
      at(
        "ram:SpecifiedLineTradeSettlement/ram:ReceivableSpecifiedTradeAccountingAccount/ram:ID",
      ),
    ).toEqual(["IT services", "IT services"]);

    // Prices and quantities without float noise; prices to at most 4 decimals.
    const state = germanDomestic();
    state.lines[0].quantity = 0.1 + 0.2;
    state.lines[0].unitPrice = 12.345678;
    state.lines[1].unitPrice = 0.1 + 0.7;
    const noisy = cii(state);
    expect(
      all(noisy, `${LINE}/ram:SpecifiedLineTradeDelivery/ram:BilledQuantity`)[0]
        .textContent,
    ).toBe("0.3");
    expect(
      all(
        noisy,
        `${LINE}/ram:SpecifiedLineTradeAgreement/ram:NetPriceProductTradePrice/ram:ChargeAmount`,
      ).map((el) => el.textContent),
    ).toEqual(["12.3457", "0.80"]);
  });

  it("credit note", () => {
    const state = creditNote();
    const doc = cii(state);
    expect(text(doc, "rsm:ExchangedDocument/ram:TypeCode")).toBe("381");
    expect(text(doc, `${SUM}/ram:LineTotalAmount`)).toBe("760.00");
    expect(text(doc, `${SUM}/ram:TaxTotalAmount`)).toBe("144.40");
    expect(text(doc, `${SUM}/ram:DuePayableAmount`)).toBe("904.40");
    expect(text(doc, `${MEANS}/ram:TypeCode`)).toBe("97");
    expect(all(doc, `${MEANS}/ram:PayeePartyCreditorFinancialAccount`)).toEqual(
      [],
    );
    expect(names(doc, TERMS)).toEqual(["ram:Description"]);
    // BG-3, after the monetary summation.
    expect(names(doc, SETTLEMENT).slice(-2)).toEqual([
      "ram:SpecifiedTradeSettlementHeaderMonetarySummation",
      "ram:InvoiceReferencedDocument",
    ]);
    expect(
      text(
        doc,
        `${SETTLEMENT}/ram:InvoiceReferencedDocument/ram:IssuerAssignedID`,
      ),
    ).toBe("2026-012");
    const issued = one(
      doc,
      `${SETTLEMENT}/ram:InvoiceReferencedDocument/ram:FormattedIssueDateTime/qdt:DateTimeString`,
    );
    expect([issued.getAttribute("format"), issued.textContent]).toEqual([
      "102",
      "20261231",
    ]);
  });

  it("names the deliver-to country of an intra-community supply (BR-IC-12)", () => {
    const doc = cii(intraCommunity());
    expect(names(doc, DELIVERY)).toEqual([
      "ram:ShipToTradeParty",
      "ram:ActualDeliverySupplyChainEvent",
    ]);
    expect(names(doc, `${DELIVERY}/ram:ShipToTradeParty`)).toEqual([
      "ram:PostalTradeAddress",
    ]);
    expect(
      text(
        doc,
        `${DELIVERY}/ram:ShipToTradeParty/ram:PostalTradeAddress/ram:CountryID`,
      ),
    ).toBe("AT");
    expect(
      day(
        doc,
        `${DELIVERY}/ram:ActualDeliverySupplyChainEvent/ram:OccurrenceDateTime`,
      ),
    ).toBe("20261231");
    expect(
      text(doc, `${SETTLEMENT}/ram:ApplicableTradeTax/ram:CategoryCode`),
    ).toBe("K");
    expect(
      text(
        doc,
        `${SETTLEMENT}/ram:ApplicableTradeTax/ram:RateApplicablePercent`,
      ),
    ).toBe("0.00");
    expect(
      text(doc, `${SETTLEMENT}/ram:ApplicableTradeTax/ram:ExemptionReasonCode`),
    ).toBe("VATEX-EU-IC");

    // Not for a domestic supply.
    expect(
      all(cii(germanDomestic()), `${DELIVERY}/ram:ShipToTradeParty`),
    ).toEqual([]);
  });

  it("omits empty elements and is deterministic", () => {
    const state = germanDomestic();
    state.references = {
      buyerReference: null,
      orderReference: null,
      contractReference: null,
      projectReference: null,
    };
    state.notes = null;
    state.period = null;
    state.buyer = {
      ...state.buyer,
      email: null,
      endpointId: null,
      additionalStreet: null,
    };
    state.lines = state.lines.map((l) => ({
      ...l,
      note: null,
      category: null,
      period: null,
    }));
    const xml = toCii(toEn16931(state));
    expect(xml).toBe(toCii(toEn16931(state)));
    // No element without content, apart from the required delivery block.
    expect(xml.match(/<([\w:]+)[^>]*><\/\1>/g)).toBeNull();
    expect(xml.match(/<[\w:]+\/>/g)).toEqual([
      "<ram:ApplicableHeaderTradeDelivery/>",
    ]);
    const doc = cii(state);
    expect(names(doc, AGREEMENT)).toEqual([
      "ram:SellerTradeParty",
      "ram:BuyerTradeParty",
    ]);
    expect(names(doc, "rsm:ExchangedDocument")).toEqual([
      "ram:ID",
      "ram:TypeCode",
      "ram:IssueDateTime",
    ]);
    expect(names(doc, BUYER)).toEqual([
      "ram:Name",
      "ram:SpecifiedLegalOrganization",
      "ram:PostalTradeAddress",
      "ram:SpecifiedTaxRegistration",
    ]);
  });
});

// The official Factur-X 1.07.3 EN 16931 schema, from the node-zugferd dev
// dependency. Skipped where xmllint or the schema is missing.
const XSD = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../node_modules/node-zugferd/dist/Factur-X_1.07.3_EN16931.xsd",
);
const canValidate =
  existsSync(XSD) &&
  spawnSync("xmllint", ["--version"], { stdio: "ignore" }).status === 0;

describe.skipIf(!canValidate)("Factur-X 1.07.3 EN 16931 XSD", () => {
  const cases: [string, () => InvoiceState][] = [
    ["German domestic", germanDomestic],
    ["Swiss, outside the scope of VAT", swissOutOfScope],
    ["credit note", creditNote],
    ["intra-community supply", intraCommunity],
    ["in dollars with VAT in euros", inDollars],
  ];
  for (const [name, make] of cases) {
    it(`validates: ${name}`, () => {
      const dir = mkdtempSync(join(tmpdir(), "sektar-cii-"));
      try {
        const file = join(dir, "factur-x.xml");
        writeFileSync(file, toCii(toEn16931(make())));
        const run = spawnSync("xmllint", ["--noout", "--schema", XSD, file], {
          encoding: "utf8",
        });
        expect({ status: run.status, stderr: run.stderr }).toEqual({
          status: 0,
          stderr: `${file} validates\n`,
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});
