// The books' VAT: which rates an invoice line offers and which legal
// mentions go with a line without VAT, decided by the VAT country.
import type { VatCategory } from "document-models/invoice";
import { currentLanguage } from "../i18n/index.js";

export type VatPreset = { code: string; text: string };
export type VatProfile = {
  country: string;
  rates: readonly number[];
  standard: number;
  mentions: (category: VatCategory) => readonly VatPreset[];
};

type Mentions = Partial<Record<VatCategory, readonly VatPreset[]>>;

/** A country's name in the app's language. */
function countryName(code: string): string {
  return (
    new Intl.DisplayNames([currentLanguage()], { type: "region" }).of(code) ??
    code
  );
}

export const VAT_COUNTRIES: readonly {
  country: "DE" | "BE";
  label: string;
  rates: readonly number[];
}[] = [
  {
    country: "DE",
    get label() {
      return countryName("DE");
    },
    rates: [19, 7],
  },
  {
    country: "BE",
    get label() {
      return countryName("BE");
    },
    rates: [21, 12, 6],
  },
];

/** Mentions that hold in every EU country. */
const EU_MENTIONS: Mentions = {
  EXEMPT: [
    {
      code: "VATEX-EU-132",
      text: "Exempt based on article 132 of Council Directive 2006/112/EC",
    },
    {
      code: "VATEX-EU-79-C",
      text: "Exempt based on article 79, point c of Council Directive 2006/112/EC: repayment of expenditure incurred in the name and for the account of the customer",
    },
  ],
  REVERSE_CHARGE: [{ code: "VATEX-EU-AE", text: "Reverse charge" }],
  INTRA_COMMUNITY: [{ code: "VATEX-EU-IC", text: "Intra-Community supply" }],
  EXPORT: [{ code: "VATEX-EU-G", text: "Export outside the EU" }],
  OUTSIDE_SCOPE: [{ code: "VATEX-EU-O", text: "Not subject to VAT" }],
};

/** What each country adds to the EU-wide mentions. */
const COUNTRY_MENTIONS: Record<"DE" | "BE", Mentions> = {
  BE: {
    EXEMPT: [{ code: "", text: "Vrijgesteld van btw, art. 44 W.btw" }],
    REVERSE_CHARGE: [
      { code: "VATEX-EU-AE", text: "BTW verlegd / VAT reverse charge" },
      {
        code: "VATEX-EU-AE",
        text: "Autoliquidation / reverse charge, art. 196 Council Directive 2006/112/EC",
      },
    ],
    INTRA_COMMUNITY: [
      { code: "VATEX-EU-IC", text: "Vrijstelling btw, art. 39bis W.btw" },
    ],
    OUTSIDE_SCOPE: [
      {
        code: "VATEX-EU-O",
        text: "Services outside the scope of Belgian VAT, art. 21 §2 W.btw",
      },
    ],
  },
  DE: {
    EXEMPT: [
      { code: "", text: "VAT exempt (§ 4 UStG)" },
      {
        code: "",
        text: "No VAT charged under the small-business rule (§ 19 UStG)",
      },
    ],
    REVERSE_CHARGE: [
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
      {
        code: "VATEX-EU-IC",
        text: "Tax-free intra-Community supply (§ 4 Nr. 1b, § 6a UStG)",
      },
    ],
    EXPORT: [
      {
        code: "VATEX-EU-G",
        text: "Tax-free export delivery (§ 4 Nr. 1a, § 6 UStG)",
      },
    ],
    OUTSIDE_SCOPE: [
      {
        code: "VATEX-EU-O",
        text: "Not taxable in Germany: the place of supply is abroad (§ 3a Abs. 2 UStG)",
      },
    ],
  },
};

/** The VAT profile of the books: the VAT country, else the business country, else Belgium; saved rates win over the country's. */
export function vatProfile(
  settings:
    | {
        vatCountry?: string | null;
        vatRates?: readonly number[] | null;
        business?: { country?: string | null } | null;
      }
    | null
    | undefined,
): VatProfile {
  const entry =
    VAT_COUNTRIES.find(
      (c) =>
        c.country === (settings?.vatCountry || settings?.business?.country),
    ) ?? VAT_COUNTRIES[1];
  const rates = settings?.vatRates?.length ? settings.vatRates : entry.rates;
  return {
    country: entry.country,
    rates,
    standard: rates[0],
    mentions: (category) => [
      ...(EU_MENTIONS[category] ?? []),
      ...(COUNTRY_MENTIONS[entry.country][category] ?? []),
    ],
  };
}

/** The rates a select offers: the profile's, plus the line's own when it is not among them. */
export function rateOptions(
  rates: readonly number[],
  current: number | null | undefined,
): number[] {
  return current == null || rates.includes(current)
    ? [...rates]
    : [...rates, current];
}

/** A form line's rate: the one picked, else (null) the standard rate as the books have it now. */
export function lineRate(picked: number | null, standard: number): number {
  return picked ?? standard;
}

/** The VAT contained in a gross amount, to the cent. */
export function vatFromGross(gross: number, rate: number): number {
  return Math.round((gross * rate * 100) / (100 + rate)) / 100;
}

/** Why a list of rates is refused: the screen words it in the app's language. */
export class RatesError extends Error {
  constructor(
    readonly code: "notARate" | "duplicate",
    /** The part that is no rate (`notARate`). */
    readonly value = "",
  ) {
    super(
      code === "duplicate"
        ? "Each rate can be listed once"
        : `"${value}" is not a rate: use numbers from 0 to under 100, like 19, 7`,
    );
    this.name = "RatesError";
  }
}

/** "19, 7" becomes [19, 7]; empty means "the country's rates" (null). */
export function parseRates(input: string): number[] | null {
  if (input.trim() === "") return null;
  const rates = input.split(",").map((part) => {
    const text = part.trim();
    const rate = /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
    if (!(rate >= 0 && rate < 100)) {
      throw new RatesError("notARate", text);
    }
    return rate;
  });
  if (new Set(rates).size !== rates.length) throw new RatesError("duplicate");
  return rates;
}

/** The VAT a new invoice line starts with: the last line's, else the standard rate. */
export function newLineVat(
  last: { vatCategory: VatCategory; vatRate: number } | undefined,
  standard: number,
): { vatCategory: VatCategory; vatRate: number } {
  return last
    ? { vatCategory: last.vatCategory, vatRate: last.vatRate }
    : { vatCategory: "STANDARD", vatRate: standard };
}
