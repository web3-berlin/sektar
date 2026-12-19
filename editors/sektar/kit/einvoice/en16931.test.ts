import { computeTotals } from "document-models/invoice";
import { describe, expect, it } from "vitest";
import { fromDateInput } from "../format.js";
import { toEn16931 } from "./en16931.js";
import { creditNote, germanDomestic, swissOutOfScope } from "./fixtures.js";

describe("toEn16931", () => {
  it("maps a German domestic invoice", () => {
    const state = germanDomestic();
    const totals = computeTotals(state);
    const inv = toEn16931(state);

    expect(inv.typeCode).toBe("380");
    expect(inv.number).toBe("2026-012");
    expect(inv.issueDate).toBe("2026-12-31");
    expect(inv.dueDate).toBe("2027-01-14");
    expect(inv.period).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(inv.currency).toBe("EUR");
    expect(inv.vatCurrency).toBeUndefined();
    expect(inv.notes).toEqual(["Timesheet for December 2026 attached."]);
    expect(inv).toMatchObject({
      buyerReference: "Kostenstelle 4711",
      orderReference: "4500012345",
      contractReference: "Rahmenvertrag 2026",
      projectReference: "P-2026-07",
    });
    expect(inv.preceding).toEqual([]);

    expect(inv.seller).toEqual({
      name: "Muster Software",
      id: "12/345/67890",
      taxNumber: "12/345/67890",
      email: "invoices@muster-software.example",
      endpoint: { id: "invoices@muster-software.example", scheme: "EM" },
      address: {
        line1: "Musterstraße 12",
        postcode: "10115",
        city: "Berlin",
        country: "DE",
      },
    });
    expect(inv.buyer).toEqual({
      name: "Musterbau GmbH",
      legalId: { id: "HRB 123456 B" },
      vatId: "DE123456789",
      email: "rechnung@musterbau.example",
      endpoint: { id: "rechnung@musterbau.example", scheme: "EM" },
      address: {
        line1: "Baustraße 5",
        line2: "Haus B",
        postcode: "10969",
        city: "Berlin",
        country: "DE",
      },
    });

    expect(inv.lines.map((l) => l.id)).toEqual(["1", "2"]);
    expect(inv.lines[0]).toEqual({
      id: "1",
      name: "Software development, December 2026",
      note: "Timesheet attached",
      quantity: 152.5,
      unitCode: "HUR",
      netPrice: 95,
      netAmount: 14487.5,
      vatCategory: "S",
      vatRate: 19,
      accountingRef: "IT services",
      period: { start: "2026-12-01", end: "2026-12-31" },
    });
    expect(inv.lines[1]).toMatchObject({
      unitCode: "C62",
      netAmount: 49,
      vatCategory: "S",
    });

    expect(inv.vat).toHaveLength(1);
    expect(inv.vat[0]).toMatchObject({ category: "S", rate: 19 });
    expect(inv.vat[0]).toEqual({
      category: "S",
      rate: 19,
      taxable: totals.groups[0].taxable,
      tax: totals.groups[0].tax,
    });
    expect(inv.totals).toEqual({
      lines: totals.net,
      taxBasis: totals.net,
      tax: totals.vat,
      grand: totals.gross,
      prepaid: 0,
      rounding: totals.rounding,
      due: totals.due,
    });

    expect(inv.payment).toEqual({
      meansCode: "58",
      meansText: "SEPA credit transfer",
      iban: "DE89370400440532013000",
      accountName: "Muster Software",
      bic: "COBADEFFXXX",
      remittance: "2026-012",
      terms: "Payable within 14 days without deduction.",
    });
  });

  it("seller identified by tax number", () => {
    const state = germanDomestic();
    state.seller = { ...state.seller, vatId: null, registrationId: null };
    expect(toEn16931(state).seller.id).toBe("12/345/67890");

    // BT-31 or BT-30 already identify the seller (BR-CO-26).
    state.seller = { ...state.seller, vatId: "DE999999999" };
    expect(toEn16931(state).seller).toMatchObject({
      id: undefined,
      vatId: "DE999999999",
    });
    state.seller = {
      ...state.seller,
      vatId: null,
      registrationId: "HRB 98765 B",
    };
    expect(toEn16931(state).seller).toMatchObject({
      id: undefined,
      legalId: { id: "HRB 98765 B" },
    });
  });

  it("out of scope drops VAT ids", () => {
    const state = swissOutOfScope();
    state.seller = { ...state.seller, vatId: "DE999999999" };
    const totals = computeTotals(state);
    const inv = toEn16931(state);

    // BR-O-02: no seller BT-31 and no buyer BT-48.
    expect(inv.seller.vatId).toBeUndefined();
    expect(inv.buyer.vatId).toBeUndefined();
    expect(inv.seller.taxNumber).toBe("12/345/67890");
    expect(inv.seller.id).toBe("12/345/67890");
    expect(inv.buyer.legalId).toEqual({
      id: "CHE-123.456.789",
      scheme: "0183",
    });

    expect(inv.lines[0].vatCategory).toBe("O");
    expect(inv.lines[0].vatRate).toBeUndefined();
    expect(inv.vat).toHaveLength(1);
    expect(inv.vat[0].category).toBe("O");
    expect(inv.vat[0].rate).toBeUndefined();
    expect(inv.vat[0]).toEqual({
      category: "O",
      taxable: totals.groups[0].taxable,
      tax: 0,
      exemptionCode: "VATEX-EU-O",
      exemptionText: state.vatReasons[0].text,
    });

    expect(inv.currency).toBe("USD");
    expect(inv.vatCurrency).toBe("EUR");
    expect(inv.totals.taxInVatCurrency).toBe(totals.vatInVatCurrency);
    expect(inv.totals.taxInVatCurrency).toBe(0);
    expect(inv.notes).toEqual([]);
  });

  it("keeps VAT ids when not every line is out of scope", () => {
    const state = swissOutOfScope();
    state.lines = [
      ...state.lines,
      { ...germanDomestic().lines[0], id: "line-s" },
    ];
    expect(toEn16931(state).buyer.vatId).toBe("CHE-123.456.789 MWST");
  });

  it("credit note", () => {
    const state = creditNote();
    const inv = toEn16931(state);
    expect(inv.typeCode).toBe("381");
    expect(inv.number).toBe("2027-001");
    expect(inv.issueDate).toBe("2027-01-08");
    expect(inv.dueDate).toBeUndefined();
    expect(inv.preceding).toEqual([
      { number: "2026-012", issueDate: "2026-12-31" },
    ]);
    expect(inv.preceding[0].number).toBe("2026-012");
    expect(inv.payment).toEqual({
      meansCode: "97",
      meansText: "Offset against the next invoice",
      terms: "We offset this credit against our next invoice.",
    });
    expect(inv.totals.due).toBe(computeTotals(state).due);
  });

  it("ignores payments recorded after issue", () => {
    const state = germanDomestic();
    const asIssued = toEn16931(state);
    const { gross } = computeTotals(state);
    state.payments = [
      {
        id: "payment-1",
        paidAt: fromDateInput("2027-01-12"),
        amount: gross,
        method: "BANK_TRANSFER",
        transactionId: "SEPA-2027-0112-001",
      },
    ];
    expect(computeTotals(state).due).toBe(0);

    const inv = toEn16931(state);
    expect(inv.totals.prepaid).toBe(0);
    expect(inv.totals.rounding).toBe(0);
    expect(inv.totals.due).toBe(gross);
    expect(inv.totals.due).toBe(computeTotals({ ...state, payments: [] }).due);
    expect(inv).toStrictEqual(asIssued);
  });

  it("deterministic", () => {
    for (const make of [germanDomestic, swissOutOfScope, creditNote]) {
      const state = make();
      const before = structuredClone(state);
      expect(toEn16931(state)).toStrictEqual(toEn16931(state));
      expect(state).toStrictEqual(before);
    }
  });

  it("issue date is the day picked in the date input", () => {
    const state = germanDomestic();
    state.issuedAt = fromDateInput("2026-12-31");
    state.dueAt = fromDateInput("2027-01-01");
    state.deliveredAt = fromDateInput("2026-12-31");
    const inv = toEn16931(state);
    expect(inv.issueDate).toBe("2026-12-31");
    expect(inv.dueDate).toBe("2027-01-01");
    expect(inv.deliveryDate).toBe("2026-12-31");
  });

  it("payment account: an IBAN without its spaces, anything else as is", () => {
    const state = germanDomestic();
    state.paymentInstructions = {
      ...state.paymentInstructions,
      account: "DE89 3704 0044 0532 0130 00",
    };
    expect(toEn16931(state).payment).toMatchObject({
      iban: "DE89370400440532013000",
      account: undefined,
    });

    const wallet = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    state.paymentInstructions = {
      ...state.paymentInstructions,
      account: wallet,
    };
    expect(toEn16931(state).payment).toMatchObject({
      iban: undefined,
      account: wallet,
    });
  });

  it("empty strings become undefined; an endpoint needs its scheme", () => {
    const state = germanDomestic();
    state.notes = "";
    state.paymentTerms = "  ";
    state.references = {
      ...state.references,
      buyerReference: "",
      orderReference: null,
    };
    state.buyer = {
      ...state.buyer,
      email: "",
      endpointScheme: null,
      additionalStreet: "",
    };
    const inv = toEn16931(state);
    expect(inv.notes).toEqual([]);
    expect(inv.payment.terms).toBeUndefined();
    expect(inv.buyerReference).toBeUndefined();
    expect(inv.orderReference).toBeUndefined();
    expect(inv.buyer.email).toBeUndefined();
    expect(inv.buyer.endpoint).toBeUndefined();
    expect(inv.buyer.address.line2).toBeUndefined();
  });
});
