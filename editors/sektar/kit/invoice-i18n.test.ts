// @vitest-environment happy-dom
import type { InvoiceAttachment } from "document-models/invoice";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n/index.js";
import { eInvoiceButtons } from "./einvoice/download-button.js";
import { germanDomestic } from "./einvoice/fixtures.js";
import { INVOICE_STATUS, relativeDays } from "./format.js";
import {
  checkParty,
  invoiceChecks,
  meansLabel,
  unitLabel,
  vatCategory,
} from "./invoice.js";

afterEach(async () => {
  await setLanguage("en");
});

const attachment = (n: number): InvoiceAttachment =>
  ({
    id: `a${n}`,
    fileName: `file${n}.zip`,
    mimeType: "application/zip",
    role: "SUPPORTING",
  }) as InvoiceAttachment;

describe("the invoice area in German", () => {
  it("words the readiness checks in German and still knows whom they are about", async () => {
    await setLanguage("de");
    const s = germanDomestic();
    s.seller = { ...s.seller, name: null };
    s.dueAt = null;
    s.paymentTerms = null;
    const checks = invoiceChecks(s, "zugferd");
    const name = checks.find(
      (c) => c.text === "Der Verkäufer braucht einen Namen.",
    );
    expect(name && checkParty(name)).toBe("seller");
    expect(checks.map((c) => c.text)).toContain(
      "Geben Sie ein Fälligkeitsdatum oder Zahlungsbedingungen an.",
    );
  });

  it("counts the attachments Peppol cannot carry, one and three", async () => {
    const s = germanDomestic();
    s.attachments = [attachment(1)];
    const one = () =>
      invoiceChecks(s, "peppol").find(
        (c) => c.level === "info" && c.section === "attachments",
      )?.text;
    expect(one()).toBe(
      "One attachment is not a PDF, image, CSV or spreadsheet: Peppol carries it as a link only.",
    );
    s.attachments = [attachment(1), attachment(2), attachment(3)];
    expect(one()).toBe(
      "3 attachments are not a PDF, image, CSV or spreadsheet: Peppol carries them as a link only.",
    );
    await setLanguage("de");
    s.attachments = [attachment(1)];
    expect(one()).toMatch(/^Ein Anhang ist weder PDF noch Bild/);
    s.attachments = [attachment(1), attachment(2), attachment(3)];
    expect(one()).toMatch(/^3 Anhänge sind weder PDF noch Bild/);
  });

  it("translates the labels and the e-invoice button titles", async () => {
    await setLanguage("de");
    expect(vatCategory("STANDARD").label).toBe("Regelsteuersatz");
    expect(meansLabel("58")).toBe("SEPA-Überweisung");
    expect(unitLabel("HUR", 1)).toBe("Stunde");
    expect(unitLabel("HUR", 3)).toBe("Stunden");
    expect(INVOICE_STATUS.OPEN.label).toBe("Offen");
    expect(
      relativeDays(
        "2026-12-22T12:00:00.000Z",
        Date.parse("2026-12-19T12:00:00.000Z"),
      ),
    ).toBe("in 3 Tagen");
    const draft = { ...germanDomestic(), status: "DRAFT" as const };
    expect(eInvoiceButtons("primary", draft, "zugferd").title).toBe(
      "Stellen Sie die Rechnung zuerst aus",
    );
  });
});
