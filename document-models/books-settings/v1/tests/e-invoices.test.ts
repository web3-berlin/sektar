import {
  reducer,
  setEInvoiceMode,
  utils,
} from "document-models/books-settings/v1";
import { describe, expect, it } from "vitest";

describe("EInvoicesOperations", () => {
  it("sets when e-invoices are offered", () => {
    const document = utils.createDocument();
    expect(document.state.global.eInvoices).toBeNull();

    const off = reducer(document, setEInvoiceMode({ mode: "OFF" }));
    expect(off.operations.global[0].error).toBeUndefined();
    expect(off.state.global.eInvoices).toBe("OFF");

    const always = reducer(off, setEInvoiceMode({ mode: "ALWAYS" }));
    expect(always.state.global.eInvoices).toBe("ALWAYS");
  });
});
