import { describe, expect, it } from "vitest";
import {
  chosenInvoiceCurrency,
  defaultInvoiceCurrency,
  lastOutgoingCurrency,
} from "./invoice-currency.js";

describe("defaultInvoiceCurrency", () => {
  it("prefers the currency of the client's last invoice", () => {
    expect(
      defaultInvoiceCurrency({
        lastClientCurrency: "USD",
        bookCurrency: "CHF",
      }),
    ).toBe("USD");
  });

  it("falls back to the books' main currency", () => {
    expect(
      defaultInvoiceCurrency({ lastClientCurrency: null, bookCurrency: "CHF" }),
    ).toBe("CHF");
  });

  it("falls back to EUR when nothing is known yet", () => {
    expect(defaultInvoiceCurrency({})).toBe("EUR");
    expect(
      defaultInvoiceCurrency({
        lastClientCurrency: "",
        bookCurrency: undefined,
      }),
    ).toBe("EUR");
  });
});

describe("lastOutgoingCurrency", () => {
  const row = (
    direction: string,
    currency: string,
    createdAt: string,
    issuedAt: string | null = null,
  ) => ({ direction, currency, createdAt, issuedAt });

  it("takes the most recent outgoing invoice, ignoring bills", () => {
    expect(
      lastOutgoingCurrency([
        row("OUTGOING", "GBP", "2026-01-01T00:00:00Z"),
        row("INCOMING", "SEK", "2026-09-01T00:00:00Z"),
        row("OUTGOING", "USD", "2026-05-01T00:00:00Z"),
      ]),
    ).toBe("USD");
  });

  it("goes by the issue date when there is one", () => {
    expect(
      lastOutgoingCurrency([
        row("OUTGOING", "GBP", "2026-01-01T00:00:00Z", "2026-08-01T00:00:00Z"),
        row("OUTGOING", "USD", "2026-05-01T00:00:00Z"),
      ]),
    ).toBe("GBP");
  });

  it("is null without outgoing invoices", () => {
    expect(lastOutgoingCurrency([])).toBeNull();
    expect(lastOutgoingCurrency(undefined)).toBeNull();
    expect(
      lastOutgoingCurrency([row("INCOMING", "USD", "2026-01-01T00:00:00Z")]),
    ).toBeNull();
  });
});

describe("chosenInvoiceCurrency", () => {
  it("follows the default until a currency is picked", () => {
    expect(chosenInvoiceCurrency(null, "USD")).toBe("USD");
    expect(chosenInvoiceCurrency(null, "GBP")).toBe("GBP");
  });

  it("keeps the picked currency when the client (and so the default) changes", () => {
    expect(chosenInvoiceCurrency("CHF", "USD")).toBe("CHF");
    expect(chosenInvoiceCurrency("CHF", "GBP")).toBe("CHF");
  });
});
