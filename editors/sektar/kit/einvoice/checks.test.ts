import { computeTotals, type InvoiceState } from "document-models/invoice";
import { describe, expect, it } from "vitest";
import { blockers, invoiceChecks } from "../invoice.js";
import { creditNote, germanDomestic, swissOutOfScope } from "./fixtures.js";

const texts = (s: InvoiceState, rules: "zugferd" | "peppol" = "zugferd") =>
  invoiceChecks(s, rules).map((c) => c.text);
const find = (s: InvoiceState, text: string) =>
  invoiceChecks(s, "zugferd").find((c) => c.text === text);

const SELLER_ID = "The seller's VAT number or tax number is missing.";
const OOS_VAT =
  "An e-invoice outside the scope of VAT can't carry the seller's VAT number: add the seller's tax number or company number.";
const DELIVERY =
  "German invoices say when the service was delivered: add a delivery date or a period.";
const MEANS =
  "Choose the payment means, so the account goes into the e-invoice.";
const DEBIT =
  "Direct debit can't go into an e-invoice from Sektar yet: choose another payment means.";
const CROSS_BORDER =
  "Intra-community supplies and exports need the seller's VAT number.";
const DUE = "Give a due date or payment terms.";

/** The German invoice with every line in one VAT category. */
function allIn(category: InvoiceState["lines"][number]["vatCategory"]) {
  const s = germanDomestic();
  s.lines = s.lines.map((l) => ({
    ...l,
    vatCategory: category,
    vatRate: category === "STANDARD" ? l.vatRate : 0,
  }));
  return s;
}

describe("invoiceChecks, peppol rules", () => {
  it("keeps today's output", () => {
    expect(invoiceChecks(germanDomestic(), "peppol")).toEqual([
      {
        level: "error",
        section: "parties",
        text: "The seller's VAT number is missing.",
      },
    ]);
    expect(invoiceChecks(swissOutOfScope(), "peppol")).toEqual([
      {
        level: "warning",
        section: "parties",
        text: "An out-of-scope invoice carries no VAT numbers; Peppol refuses them.",
      },
      {
        level: "warning",
        section: "details",
        text: "Peppol asks for the buyer's reference or an order reference.",
      },
      {
        level: "info",
        section: "parties",
        text: "Without the buyer's Peppol address the invoice cannot be sent over Peppol.",
      },
    ]);
    expect(blockers(creditNote(), "peppol").map((c) => c.text)).toEqual([
      "The seller's VAT number is missing.",
    ]);
  });
  it("defaults to the German rules for a German seller", () => {
    expect(invoiceChecks(germanDomestic())).toEqual(
      invoiceChecks(germanDomestic(), "zugferd"),
    );
  });
});

describe("invoiceChecks, zugferd rules", () => {
  it("accepts a tax number instead of a VAT number", () => {
    expect(
      texts(germanDomestic()).filter((t) => t.includes("VAT number")),
    ).toEqual([]);
    expect(blockers(germanDomestic(), "zugferd")).toEqual([]);
  });
  it("needs some seller identifier", () => {
    const s = germanDomestic();
    s.seller = {
      ...s.seller,
      taxNumber: null,
      vatId: null,
      registrationId: null,
    };
    expect(find(s, SELLER_ID)).toEqual({
      level: "error",
      section: "parties",
      text: SELLER_ID,
    });
    s.lines = s.lines.map((l) => ({
      ...l,
      vatCategory: "OUTSIDE_SCOPE" as const,
      vatRate: 0,
    }));
    expect(find(s, SELLER_ID)?.level).toBe("error");
  });
  it("does not take a company number alone for taxed lines", () => {
    for (const category of [
      "STANDARD",
      "ZERO_RATED",
      "EXEMPT",
      "REVERSE_CHARGE",
    ] as const) {
      const s = allIn(category);
      s.seller = {
        ...s.seller,
        taxNumber: null,
        vatId: null,
        registrationId: "HRB 98765 B",
      };
      expect(find(s, SELLER_ID)).toEqual({
        level: "error",
        section: "parties",
        text: SELLER_ID,
      });
      s.seller = { ...s.seller, taxNumber: "12/345/67890" };
      expect(texts(s)).not.toContain(SELLER_ID);
      s.seller = { ...s.seller, taxNumber: null, vatId: "DE123456789" };
      expect(texts(s)).not.toContain(SELLER_ID);
    }
  });
  it("needs the seller's VAT number for intra-community supplies and exports", () => {
    for (const category of ["INTRA_COMMUNITY", "EXPORT"] as const) {
      const s = allIn(category);
      expect(find(s, CROSS_BORDER)).toEqual({
        level: "error",
        section: "parties",
        text: CROSS_BORDER,
      });
      s.seller = { ...s.seller, registrationId: "HRB 98765 B" };
      expect(find(s, CROSS_BORDER)?.level).toBe("error");
      s.seller = { ...s.seller, vatId: "DE123456789" };
      expect(texts(s)).not.toContain(CROSS_BORDER);
      expect(texts(s)).not.toContain(SELLER_ID);
    }
    // One such line is enough to need it.
    const mixed = germanDomestic();
    mixed.lines = [
      mixed.lines[0],
      { ...mixed.lines[1], vatCategory: "INTRA_COMMUNITY", vatRate: 0 },
    ];
    expect(find(mixed, CROSS_BORDER)?.level).toBe("error");
  });
  it("takes any seller identifier out of scope", () => {
    const s = allIn("OUTSIDE_SCOPE");
    for (const id of [
      { taxNumber: "12/345/67890", vatId: null, registrationId: null },
      { taxNumber: null, vatId: null, registrationId: "HRB 98765 B" },
    ]) {
      s.seller = { ...s.seller, ...id };
      expect(texts(s)).not.toContain(SELLER_ID);
      expect(texts(s)).not.toContain(OOS_VAT);
    }
    s.seller = {
      ...s.seller,
      taxNumber: null,
      vatId: "DE123456789",
      registrationId: null,
    };
    expect(texts(s)).not.toContain(SELLER_ID);
    expect(find(s, OOS_VAT)?.level).toBe("error");
  });
  it("needs a due date or terms though the invoice was paid", () => {
    const s = {
      ...germanDomestic(),
      status: "PAID" as const,
      dueAt: null,
      paymentTerms: null,
    };
    s.payments = [
      {
        id: "p1",
        amount: computeTotals(s).due,
        method: "BANK_TRANSFER",
        paidAt: "2027-01-10T00:00:00.000Z",
        transactionId: null,
      },
    ];
    expect(computeTotals(s).due).toBe(0);
    expect(find(s, DUE)?.level).toBe("error");
    expect(texts(s, "peppol")).not.toContain(DUE);
  });
  it("needs a due date or terms, whatever the status", () => {
    for (const status of ["DRAFT", "OPEN"] as const) {
      const s = {
        ...germanDomestic(),
        status,
        dueAt: null,
        paymentTerms: null,
      };
      const c = invoiceChecks(s, "zugferd").find(
        (x) => x.text === "Give a due date or payment terms.",
      );
      expect(c?.level).toBe("error");
    }
  });
  it("warns about a missing delivery date", () => {
    const s = { ...germanDomestic(), deliveredAt: null, period: null };
    expect(find(s, DELIVERY)).toEqual({
      level: "warning",
      section: "details",
      text: DELIVERY,
    });
    expect(texts(germanDomestic())).not.toContain(DELIVERY);
    expect(texts(s)).not.toContain(
      "A delivery date or a service period is recommended.",
    );
  });
  it("errors on a VAT number without country prefix", () => {
    const s = germanDomestic();
    s.seller = { ...s.seller, vatId: "123456789" };
    const c = invoiceChecks(s, "zugferd").find((x) =>
      x.text.includes("starts with its country code"),
    );
    expect(c?.level).toBe("error");
  });
  it("errors on a buyer's VAT number without country prefix", () => {
    const BUYER_PREFIX =
      "The buyer's VAT number starts with its country code, such as BE.";
    const s = germanDomestic();
    expect(texts(s)).not.toContain(BUYER_PREFIX);
    s.buyer = { ...s.buyer, vatId: "123456789" };
    expect(find(s, BUYER_PREFIX)).toEqual({
      level: "error",
      section: "parties",
      text: BUYER_PREFIX,
    });
    expect(
      invoiceChecks(s, "peppol").find((c) => c.text === BUYER_PREFIX)?.level,
    ).toBe("warning");
  });
  it("leaves out the Peppol-only checks", () => {
    const s = {
      ...germanDomestic(),
      references: {
        ...germanDomestic().references,
        buyerReference: null,
        orderReference: null,
      },
      buyer: { ...germanDomestic().buyer, endpointId: null },
      attachments: [
        { id: "a", fileName: "x.bin", mimeType: "application/zip" },
      ] as unknown as InvoiceState["attachments"],
    };
    const all = texts(s).join("\n");
    expect(all).not.toMatch(/Peppol/);
    expect(all).not.toMatch(/attachment/);
  });
  it("does not warn about VAT numbers on out-of-scope invoices", () => {
    const s = swissOutOfScope();
    s.seller = { ...s.seller, vatId: "DE123456789", taxNumber: "12/345/67890" };
    s.buyer = { ...s.buyer, vatId: "CHE123456789" };
    expect(texts(s).some((t) => t.includes("carries no VAT numbers"))).toBe(
      false,
    );
    expect(texts(s)).not.toContain(OOS_VAT);
  });
  it("(a) out of scope with only a VAT id is an error", () => {
    const s = swissOutOfScope();
    s.seller = {
      ...s.seller,
      vatId: "DE123456789",
      taxNumber: null,
      registrationId: null,
    };
    expect(find(s, OOS_VAT)).toEqual({
      level: "error",
      section: "parties",
      text: OOS_VAT,
    });
    expect(texts(s)).not.toContain(SELLER_ID);
  });
  it("(b) an account without payment means is an error", () => {
    const s = germanDomestic();
    s.paymentInstructions = { ...s.paymentInstructions, meansCode: null };
    expect(find(s, MEANS)).toEqual({
      level: "error",
      section: "payment",
      text: MEANS,
    });
    expect(texts(germanDomestic())).not.toContain(MEANS);
  });
  it("(c) direct debit is an error", () => {
    const s = germanDomestic();
    s.paymentInstructions = { ...s.paymentInstructions, meansCode: "59" };
    expect(find(s, DEBIT)).toEqual({
      level: "error",
      section: "payment",
      text: DEBIT,
    });
  });
});
