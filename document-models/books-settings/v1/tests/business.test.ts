import { reducer, setBusiness, utils } from "document-models/books-settings/v1";
import { describe, expect, it } from "vitest";

const set = (
  input: Parameters<typeof setBusiness>[0],
  from = utils.createDocument(),
) => reducer(from, setBusiness(input));

describe("BusinessOperations", () => {
  it("starts without business details", () => {
    expect(utils.createDocument().state.global.business).toBeNull();
  });

  it("sets fields and fills the rest with null", () => {
    const next = set({
      name: "  Example Studio GmbH ",
      street: "Musterstrasse 1",
      postalCode: "10115",
      city: "Berlin",
      email: "hello@example.com",
    });
    expect(next.operations.global[0].error).toBeUndefined();
    expect(next.state.global.business).toMatchObject({
      name: "Example Studio GmbH",
      street: "Musterstrasse 1",
      postalCode: "10115",
      city: "Berlin",
      email: "hello@example.com",
      additionalStreet: null,
      iban: null,
    });
  });

  it("omitted fields keep their value", () => {
    const first = set({ name: "Example Studio GmbH", city: "Berlin" });
    const next = set({ city: "Hamburg" }, first);
    expect(next.state.global.business?.name).toBe("Example Studio GmbH");
    expect(next.state.global.business?.city).toBe("Hamburg");
  });

  it("null and blank clear", () => {
    const first = set({
      name: "Example Studio GmbH",
      city: "Berlin",
      phone: "1",
    });
    const next = set({ city: null, phone: "   ", name: "" }, first);
    expect(next.operations.global[1].error).toBeUndefined();
    expect(next.state.global.business).toMatchObject({
      name: null,
      city: null,
      phone: null,
    });
  });

  it("upper-cases the country", () => {
    expect(set({ country: " de " }).state.global.business?.country).toBe("DE");
  });

  it.each(["Germany", "D", "D1"])("rejects the country %j", (country) => {
    const document = set({ name: "Example Studio GmbH" });
    const next = set({ country, city: "Berlin" }, document);
    expect(next.operations.global[1].error).toMatch(/country/i);
    expect(next.state.global).toEqual(document.state.global);
  });

  it("rejects the country on empty books without creating details", () => {
    const document = utils.createDocument();
    const next = set({ country: "Germany" }, document);
    expect(next.operations.global[0].error).toMatch(/country/i);
    expect(next.state.global.business).toBeNull();
  });

  it("upper-cases the VAT number and drops spaces", () => {
    expect(set({ vatId: "de 123 456 789" }).state.global.business?.vatId).toBe(
      "DE123456789",
    );
  });

  it("upper-cases the IBAN and drops spaces", () => {
    expect(
      set({ iban: "de89 3704 0044 0532 0130 00" }).state.global.business?.iban,
    ).toBe("DE89370400440532013000");
  });

  it("upper-cases the BIC and drops spaces", () => {
    expect(set({ bic: " abcd de 33 xxx " }).state.global.business?.bic).toBe(
      "ABCDDE33XXX",
    );
  });

  it("keeps the tax number as typed", () => {
    expect(
      set({ taxNumber: " 12/345/67890 " }).state.global.business?.taxNumber,
    ).toBe("12/345/67890");
  });

  it("blank country, VAT number and IBAN clear", () => {
    const first = set({ country: "DE", vatId: "DE123456789", iban: "DE89" });
    const next = set({ country: " ", vatId: "  ", iban: "" }, first);
    expect(next.state.global.business).toMatchObject({
      country: null,
      vatId: null,
      iban: null,
    });
  });
});
