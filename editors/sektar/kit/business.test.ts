import { afterEach, describe, expect, it } from "vitest";
import type { BusinessDetails } from "document-models/books-settings";
import { setLanguage } from "../i18n/index.js";
import {
  businessFieldError,
  businessFieldPatch,
  businessParty,
  businessPayment,
  ourDetails,
} from "./business.js";
import { vatProfile } from "./vat.js";

const EMPTY: BusinessDetails = {
  name: null,
  street: null,
  additionalStreet: null,
  postalCode: null,
  city: null,
  region: null,
  country: null,
  vatId: null,
  taxNumber: null,
  registrationId: null,
  registrationScheme: null,
  email: null,
  phone: null,
  iban: null,
  bic: null,
  accountName: null,
};

const FULL: BusinessDetails = {
  name: "Example Studio GmbH",
  street: "Musterstrasse 1",
  additionalStreet: "Hinterhaus",
  postalCode: "10115",
  city: "Berlin",
  region: "Berlin",
  country: "DE",
  vatId: "DE123456789",
  taxNumber: "12/345/67890",
  registrationId: "HRB 123456",
  registrationScheme: "0204",
  email: "hello@example.com",
  phone: "+49 30 1234567",
  iban: "DE89370400440532013000",
  bic: "COBADEFFXXX",
  accountName: "Example Studio GmbH",
};

describe("businessParty", () => {
  it("maps every field", () => {
    expect(businessParty(FULL)).toEqual({
      name: "Example Studio GmbH",
      street: "Musterstrasse 1",
      additionalStreet: "Hinterhaus",
      postalCode: "10115",
      city: "Berlin",
      region: "Berlin",
      country: "DE",
      vatId: "DE123456789",
      taxNumber: "12/345/67890",
      registrationId: "HRB 123456",
      registrationScheme: "0204",
      email: "hello@example.com",
      phone: "+49 30 1234567",
    });
  });
  it("is null without a name", () => {
    expect(businessParty(null)).toBeNull();
    expect(businessParty(undefined)).toBeNull();
    expect(businessParty({ ...FULL, name: null })).toBeNull();
    expect(businessParty({ ...EMPTY, city: "Berlin" })).toBeNull();
  });
  it("omits empty fields", () => {
    expect(
      businessParty({ ...EMPTY, name: "Example Studio GmbH", city: "" }),
    ).toEqual({
      name: "Example Studio GmbH",
    });
  });
});

describe("businessPayment", () => {
  it("is a credit transfer with the bank details", () => {
    expect(businessPayment(FULL)).toEqual({
      meansCode: "58",
      account: "DE89370400440532013000",
      bic: "COBADEFFXXX",
      accountName: "Example Studio GmbH",
    });
    expect(
      businessPayment({ ...EMPTY, iban: "DE89370400440532013000" }),
    ).toEqual({
      meansCode: "58",
      account: "DE89370400440532013000",
      bic: null,
      accountName: null,
    });
  });
  it("is null without an IBAN", () => {
    expect(businessPayment(null)).toBeNull();
    expect(businessPayment({ ...FULL, iban: null })).toBeNull();
    expect(businessPayment({ ...FULL, iban: "" })).toBeNull();
  });
});

describe("ourDetails", () => {
  const last = { name: "Old Name", city: "Brussels" };
  it("prefers the business", () => {
    expect(ourDetails({ ...EMPTY, name: "Example Studio GmbH" }, last)).toEqual(
      {
        name: "Example Studio GmbH",
      },
    );
  });
  it("falls back to the last invoice", () => {
    expect(ourDetails(null, last)).toBe(last);
    expect(ourDetails(EMPTY, last)).toBe(last);
  });
  it("is null with neither", () => {
    expect(ourDetails(null, null)).toBeNull();
    expect(ourDetails(undefined, undefined)).toBeNull();
  });
});

describe("vatProfile with business details", () => {
  it("follows the business country when the books have no VAT country", () => {
    expect(vatProfile({ business: { country: "DE" } }).country).toBe("DE");
    expect(vatProfile({ business: { country: "BE" } }).country).toBe("BE");
    expect(
      vatProfile({ vatCountry: null, business: { country: "DE" } }).standard,
    ).toBe(19);
  });
  it("lets an explicit VAT country win", () => {
    expect(
      vatProfile({ vatCountry: "BE", business: { country: "DE" } }).country,
    ).toBe("BE");
  });
  it("ignores a business country Sektar does not know", () => {
    expect(vatProfile({ business: { country: "FR" } }).country).toBe("BE");
    expect(vatProfile({ business: null }).country).toBe("BE");
    expect(vatProfile({ business: { country: null } }).country).toBe("BE");
  });
});

describe("businessFieldPatch", () => {
  const stored = { ...EMPTY, city: "Berlin" };
  it("writes only the changed field", () => {
    expect(businessFieldPatch(stored, "city", "Hamburg")).toEqual({
      city: "Hamburg",
    });
  });
  it("writes nothing when unchanged, also for an empty field", () => {
    expect(businessFieldPatch(stored, "city", "Berlin")).toBeNull();
    expect(businessFieldPatch(null, "region", "")).toBeNull();
  });
  it("writes an empty text to clear a stored value", () => {
    expect(businessFieldPatch(stored, "city", "")).toEqual({ city: "" });
  });
});

describe("businessFieldError", () => {
  it("accepts a two-letter country, in any case, or blank", () => {
    for (const text of ["DE", "be", " de ", "", "  "])
      expect(businessFieldError("country", text)).toBeNull();
  });

  it("rejects any other country text", () => {
    expect(businessFieldError("country", "Germany")).toMatch(/two-letter/);
    expect(businessFieldError("country", "D1")).toMatch(/Germany|D1/);
  });

  it("leaves other fields alone", () => {
    expect(businessFieldError("city", "Berlin 12345")).toBeNull();
  });

  describe("in German", () => {
    afterEach(async () => {
      await setLanguage("en");
    });

    it("says so in the app's language", async () => {
      await setLanguage("de");
      expect(businessFieldError("country", " Germany ")).toBe(
        "„Germany“ ist kein Ländercode aus zwei Buchstaben",
      );
    });
  });
});
