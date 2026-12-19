import { describe, expect, it } from "vitest";
import type { VatCategory } from "document-models/invoice";
import {
  lineRate,
  newLineVat,
  parseRates,
  rateOptions,
  vatFromGross,
  vatProfile,
} from "./vat.js";
import { booksSettingsState } from "./use-books-settings.js";

/** Belgium's mentions as they were before the VAT country existed (frozen). */
const BELGIAN: Record<VatCategory, readonly { code: string; text: string }[]> =
  {
    STANDARD: [],
    ZERO_RATED: [],
    EXEMPT: [
      {
        code: "VATEX-EU-132",
        text: "Exempt based on article 132 of Council Directive 2006/112/EC",
      },
      {
        code: "VATEX-EU-79-C",
        text: "Exempt based on article 79, point c of Council Directive 2006/112/EC: repayment of expenditure incurred in the name and for the account of the customer",
      },
      { code: "", text: "Vrijgesteld van btw, art. 44 W.btw" },
    ],
    REVERSE_CHARGE: [
      { code: "VATEX-EU-AE", text: "Reverse charge" },
      { code: "VATEX-EU-AE", text: "BTW verlegd / VAT reverse charge" },
      {
        code: "VATEX-EU-AE",
        text: "Autoliquidation / reverse charge, art. 196 Council Directive 2006/112/EC",
      },
    ],
    INTRA_COMMUNITY: [
      { code: "VATEX-EU-IC", text: "Intra-Community supply" },
      { code: "VATEX-EU-IC", text: "Vrijstelling btw, art. 39bis W.btw" },
    ],
    EXPORT: [{ code: "VATEX-EU-G", text: "Export outside the EU" }],
    OUTSIDE_SCOPE: [
      { code: "VATEX-EU-O", text: "Not subject to VAT" },
      {
        code: "VATEX-EU-O",
        text: "Services outside the scope of Belgian VAT, art. 21 §2 W.btw",
      },
    ],
  };

/** Germany's mentions: the EU-wide ones, then the German ones. */
const GERMAN: Record<VatCategory, readonly { code: string; text: string }[]> = {
  STANDARD: [],
  ZERO_RATED: [],
  EXEMPT: [
    {
      code: "VATEX-EU-132",
      text: "Exempt based on article 132 of Council Directive 2006/112/EC",
    },
    {
      code: "VATEX-EU-79-C",
      text: "Exempt based on article 79, point c of Council Directive 2006/112/EC: repayment of expenditure incurred in the name and for the account of the customer",
    },
    { code: "", text: "VAT exempt (§ 4 UStG)" },
    {
      code: "",
      text: "No VAT charged under the small-business rule (§ 19 UStG)",
    },
  ],
  REVERSE_CHARGE: [
    { code: "VATEX-EU-AE", text: "Reverse charge" },
    {
      code: "VATEX-EU-AE",
      text: "Reverse charge: the recipient is liable for the VAT (art. 196 Council Directive 2006/112/EC)",
    },
    {
      code: "VATEX-EU-AE",
      text: "Reverse charge within Germany: the recipient is liable for the VAT (§ 13b UStG)",
    },
  ],
  INTRA_COMMUNITY: [
    { code: "VATEX-EU-IC", text: "Intra-Community supply" },
    {
      code: "VATEX-EU-IC",
      text: "Tax-free intra-Community supply (§ 4 Nr. 1b, § 6a UStG)",
    },
  ],
  EXPORT: [
    { code: "VATEX-EU-G", text: "Export outside the EU" },
    {
      code: "VATEX-EU-G",
      text: "Tax-free export delivery (§ 4 Nr. 1a, § 6 UStG)",
    },
  ],
  OUTSIDE_SCOPE: [
    { code: "VATEX-EU-O", text: "Not subject to VAT" },
    {
      code: "VATEX-EU-O",
      text: "Not taxable in Germany: the place of supply is abroad (§ 3a Abs. 2 UStG)",
    },
  ],
};
const CATEGORIES = Object.keys(BELGIAN) as VatCategory[];

describe("vatProfile", () => {
  it("is Belgium by default", () => {
    for (const s of [null, { vatCountry: "FR" }]) {
      const p = vatProfile(s);
      expect(p.country).toBe("BE");
      expect(p.rates).toEqual([21, 12, 6]);
      expect(p.standard).toBe(21);
    }
  });
  it("knows Germany", () => {
    const p = vatProfile({ vatCountry: "DE" });
    expect(p.rates).toEqual([19, 7]);
    expect(p.standard).toBe(19);
  });
  it("takes custom rates, the first is the standard", () => {
    const p = vatProfile({ vatCountry: "DE", vatRates: [7, 19] });
    expect(p.rates).toEqual([7, 19]);
    expect(p.standard).toBe(7);
  });
  it("Belgium matches today's presets", () => {
    for (const c of CATEGORIES)
      expect(vatProfile(null).mentions(c)).toEqual(BELGIAN[c]);
  });
  it("German mentions: EU entries, then the German ones", () => {
    const mentions = vatProfile({ vatCountry: "DE" }).mentions;
    for (const c of CATEGORIES) expect(mentions(c)).toEqual(GERMAN[c]);
  });
});

describe("rateOptions", () => {
  it("keeps the current rate", () => {
    expect(rateOptions([19, 7], 21)).toEqual([19, 7, 21]);
    expect(rateOptions([19, 7], 7)).toEqual([19, 7]);
    expect(rateOptions([19, 7], null)).toEqual([19, 7]);
  });
});

describe("lineRate", () => {
  it("is the standard rate until one is picked", () => {
    expect(lineRate(null, 19)).toBe(19);
    expect(lineRate(null, 21)).toBe(21);
  });
  it("keeps a picked rate, 0 included", () => {
    expect(lineRate(7, 19)).toBe(7);
    expect(lineRate(0, 19)).toBe(0);
  });
});

describe("vatFromGross", () => {
  it("rounds to cents", () => {
    expect(vatFromGross(119, 19)).toBe(19);
    expect(vatFromGross(107, 7)).toBe(7);
    expect(vatFromGross(121, 21)).toBe(21);
    expect(vatFromGross(10, 19)).toBe(1.6);
  });
});

describe("parseRates", () => {
  it("parses a comma-separated list", () => {
    expect(parseRates("19, 7")).toEqual([19, 7]);
    expect(parseRates(" 7.5 ,19 ")).toEqual([7.5, 19]);
    expect(parseRates("")).toBeNull();
  });
  it("throws on anything invalid", () => {
    for (const bad of ["abc", "19, 19", "-1", "100"])
      expect(() => parseRates(bad)).toThrow(Error);
  });
  it("says why with a code and the offending part", () => {
    expect(() => parseRates("19, abc")).toThrow(
      expect.objectContaining({ code: "notARate", value: "abc" }),
    );
    expect(() => parseRates("19, 19")).toThrow(
      expect.objectContaining({ code: "duplicate" }),
    );
  });
});

describe("booksSettingsState", () => {
  const state = { vatCountry: "DE" } as never;
  it("is loading until the index answers", () => {
    expect(booksSettingsState(undefined, undefined, null)).toEqual({
      state: null,
      settingsId: null,
      loading: true,
    });
  });
  it("is not loading without a settings document", () => {
    expect(booksSettingsState({ documentId: null }, undefined, null)).toEqual({
      state: null,
      settingsId: null,
      loading: false,
    });
  });
  it("is loading while the document is not open", () => {
    expect(
      booksSettingsState({ documentId: "s1" }, undefined, null),
    ).toMatchObject({
      settingsId: "s1",
      loading: true,
      state: null,
    });
  });
  it("gives the state once open", () => {
    expect(
      booksSettingsState(
        { documentId: "s1" },
        { state: { global: state } },
        null,
      ),
    ).toEqual({ state, settingsId: "s1", loading: false });
  });
  it("reads the document a first write made until the index names one", () => {
    expect(
      booksSettingsState(
        { documentId: null },
        { state: { global: state } },
        "c1",
      ),
    ).toEqual({ state, settingsId: "c1", loading: false });
  });
  it("follows the index once it names a document", () => {
    expect(
      booksSettingsState({ documentId: "s1" }, undefined, "c1"),
    ).toMatchObject({ settingsId: "s1", loading: true });
  });
});

describe("newLineVat", () => {
  it("starts with the standard rate when there is no line", () => {
    expect(newLineVat(undefined, 19)).toEqual({
      vatCategory: "STANDARD",
      vatRate: 19,
    });
  });
  it("follows the last line", () => {
    expect(newLineVat({ vatCategory: "EXEMPT", vatRate: 0 }, 19)).toEqual({
      vatCategory: "EXEMPT",
      vatRate: 0,
    });
  });
});
