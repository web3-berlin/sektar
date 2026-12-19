import { describe, expect, it } from "vitest";
import { eInvoiceButtons } from "./download-button.js";
import { germanDomestic } from "./fixtures.js";

const SELLER_ID = "The seller's VAT number or tax number is missing.";
const DEBIT =
  "Direct debit can't go into an e-invoice from Sektar yet: choose another payment means.";

/** Issued, with neither a VAT nor a tax number for the seller. */
const unfit = () => ({
  ...germanDomestic(),
  status: "OPEN" as const,
  seller: { ...germanDomestic().seller, vatId: null, taxNumber: null },
});

describe("eInvoiceButtons", () => {
  it("waits for the invoice to be issued", () => {
    const s = { ...germanDomestic(), status: "DRAFT" as const };
    expect(eInvoiceButtons("primary", s, "zugferd")).toMatchObject({
      show: true,
      variant: "primary",
      disabled: true,
      title: "Issue the invoice first",
      note: undefined,
    });
  });
  it("is enabled for an issued invoice with nothing to fix", () => {
    const s = { ...germanDomestic(), status: "OPEN" as const };
    expect(eInvoiceButtons("secondary", s, "zugferd")).toEqual({
      show: true,
      variant: "secondary",
      disabled: false,
      title: undefined,
      note: undefined,
    });
    expect(
      eInvoiceButtons("secondary", { ...s, status: "PAID" }, "peppol"),
    ).toMatchObject({ disabled: false, title: undefined, note: undefined });
  });
  it("has nothing for a void invoice", () => {
    for (const s of [
      { ...germanDomestic(), status: "VOID" as const },
      { ...unfit(), status: "VOID" as const },
    ])
      expect(eInvoiceButtons("primary", s, "peppol")).toMatchObject({
        disabled: true,
        title: "A void invoice has no e-invoice",
        note: undefined,
      });
  });
  it("points to the panel when something blocks it", () => {
    expect(eInvoiceButtons("primary", unfit(), "zugferd")).toMatchObject({
      disabled: true,
      title: "Fix what the e-invoice panel lists first",
      note: undefined,
    });
  });
  it("says what blocks it when the panel shows other rules", () => {
    const s = unfit();
    expect(eInvoiceButtons("secondary", s, "peppol")).toMatchObject({
      disabled: true,
      title: SELLER_ID,
      note: `For the e-invoice: ${SELLER_ID}`,
    });
    s.paymentInstructions = { ...s.paymentInstructions, meansCode: "59" };
    expect(eInvoiceButtons("secondary", s, "peppol")).toMatchObject({
      title: `${SELLER_ID} ${DEBIT}`,
      note: `For the e-invoice: ${SELLER_ID} ${DEBIT}`,
    });
  });
  it("is hidden when no action is offered", () => {
    expect(eInvoiceButtons("hidden", germanDomestic(), "zugferd").show).toBe(
      false,
    );
  });
});
