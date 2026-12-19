import type { EInvoiceMode } from "document-models/books-settings";
import { describe, expect, it } from "vitest";
import { eInvoiceRequirement } from "./requirement.js";

const parties = (seller: string, buyer: string) => ({
  seller: { country: seller },
  buyer: { country: buyer },
});

describe("eInvoiceRequirement", () => {
  const rows: [
    string,
    string,
    "OUTGOING" | "INCOMING",
    EInvoiceMode | null,
    string,
    string,
  ][] = [
    ["DE", "DE", "OUTGOING", null, "zugferd", "primary"],
    ["DE", "DE", "OUTGOING", "AUTOMATIC", "zugferd", "primary"],
    ["DE", "CH", "OUTGOING", null, "zugferd", "secondary"],
    ["BE", "BE", "OUTGOING", null, "peppol", "secondary"],
    ["US", "US", "OUTGOING", null, "peppol", "secondary"],
    ["DE", "DE", "INCOMING", null, "peppol", "hidden"],
    ["DE", "DE", "INCOMING", "ALWAYS", "peppol", "hidden"],
    ["BE", "BE", "INCOMING", "ALWAYS", "peppol", "hidden"],
    ["DE", "DE", "OUTGOING", "OFF", "peppol", "hidden"],
    ["DE", "CH", "OUTGOING", "OFF", "peppol", "hidden"],
    ["DE", "CH", "OUTGOING", "ALWAYS", "zugferd", "primary"],
    ["US", "US", "OUTGOING", "ALWAYS", "peppol", "primary"],
  ];
  it.each(rows)("%s to %s, %s, %s", (s, b, direction, mode, rules, action) => {
    const state = { direction, ...parties(s, b) } as Parameters<
      typeof eInvoiceRequirement
    >[0];
    expect(eInvoiceRequirement(state, mode)).toEqual({ rules, action });
  });
  it("treats undefined mode as automatic", () => {
    const state = {
      direction: "OUTGOING",
      ...parties("DE", "DE"),
    } as Parameters<typeof eInvoiceRequirement>[0];
    expect(eInvoiceRequirement(state, undefined)).toEqual({
      rules: "zugferd",
      action: "primary",
    });
  });
});
