import { describe, expect, it } from "vitest";
import { germanDomestic } from "./einvoice/fixtures.js";
import { invoicePrintHtml } from "./invoice-print.js";

const count = (text: string, part: string) => text.split(part).length - 1;

describe("invoicePrintHtml", () => {
  it("prints the seller's tax number once", () => {
    const state = germanDomestic();
    const html = invoicePrintHtml(state);
    expect(html).toContain(`Tax No.: ${state.seller.taxNumber}`);
    expect(count(html, "Tax No.")).toBe(1);
  });

  it("prints no tax number for the buyer", () => {
    const state = germanDomestic();
    state.seller = { ...state.seller, taxNumber: null };
    state.buyer = { ...state.buyer, taxNumber: "98/765/43210" };
    expect(invoicePrintHtml(state)).not.toContain("Tax No.");
  });
});
