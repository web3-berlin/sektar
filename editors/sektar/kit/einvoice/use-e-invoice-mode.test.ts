import { describe, expect, it } from "vitest";
import { eInvoiceModeState } from "./use-e-invoice-mode.js";

const doc = (eInvoices: "OFF" | null) => ({ state: { global: { eInvoices } } });

describe("eInvoiceModeState", () => {
  it("is loading until the finance index answers", () => {
    expect(eInvoiceModeState(undefined, undefined)).toEqual({
      mode: null,
      settingsId: null,
      loading: true,
    });
  });
  it("is loading while the named document is not open", () => {
    expect(eInvoiceModeState({ documentId: "s1" }, undefined)).toMatchObject({
      settingsId: "s1",
      loading: true,
    });
  });
  it("has no mode and is not loading when there is no settings document", () => {
    expect(eInvoiceModeState({ documentId: null }, undefined)).toEqual({
      mode: null,
      settingsId: null,
      loading: false,
    });
  });
  it("reads the saved mode once loaded", () => {
    expect(eInvoiceModeState({ documentId: "s1" }, doc("OFF"))).toEqual({
      mode: "OFF",
      settingsId: "s1",
      loading: false,
    });
  });
});
