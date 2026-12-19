import { reducer, setVat, utils } from "document-models/books-settings/v1";
import { describe, expect, it } from "vitest";

describe("VatOperations", () => {
  it("sets the country and rates", () => {
    const document = utils.createDocument();
    expect(document.state.global.vatCountry).toBeNull();
    expect(document.state.global.vatRates).toBeNull();

    const next = reducer(document, setVat({ country: "de", rates: [19, 7] }));
    expect(next.operations.global[0].error).toBeUndefined();
    expect(next.state.global.vatCountry).toBe("DE");
    expect(next.state.global.vatRates).toEqual([19, 7]);
  });

  it("null rates use the country's", () => {
    const document = reducer(
      utils.createDocument(),
      setVat({ country: "DE", rates: [19, 7] }),
    );
    const next = reducer(document, setVat({ country: " be ", rates: null }));
    expect(next.operations.global[1].error).toBeUndefined();
    expect(next.state.global.vatCountry).toBe("BE");
    expect(next.state.global.vatRates).toBeNull();
  });

  it.each(["Germany", ""])("rejects the bad country %j", (country) => {
    const document = utils.createDocument();
    const next = reducer(document, setVat({ country, rates: null }));
    expect(next.operations.global[0].error).toMatch(/country/i);
    expect(next.state.global).toEqual(document.state.global);
  });

  it.each([[[]], [[-1]], [[100]], [[19, 19]]])(
    "rejects the bad rates %j",
    (rates) => {
      const document = utils.createDocument();
      const next = reducer(document, setVat({ country: "DE", rates }));
      expect(next.operations.global[0].error).toMatch(/rates/i);
      expect(next.state.global).toEqual(document.state.global);
    },
  );
});
