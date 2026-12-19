// The e-invoice downloads: the ZUGFeRD PDF, and its XML on its own. The PDF
// builder, pdf-lib, the fonts and the colour profile load here, when someone
// downloads, so that the editor starts without them.
import type { InvoiceState } from "document-models/invoice";
import { invoiceFileName } from "../invoice-print.js";
import { saveBlob } from "../print.js";
import { toCii } from "./cii.js";
import { toEn16931 } from "./en16931.js";

/** Saves the invoice as a ZUGFeRD PDF: `<invoiceFileName>.pdf`. */
export async function downloadEInvoice(state: InvoiceState): Promise<void> {
  const [{ buildZugferdPdf }, { loadPdfAssets }] = await Promise.all([
    import("./pdf.js"),
    import("./pdf-assets.js"),
  ]);
  const bytes = await buildZugferdPdf(state, await loadPdfAssets());
  saveBlob(
    // pdf-lib writes into a plain ArrayBuffer; its types predate the distinction.
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
    `${invoiceFileName(state)}.pdf`,
  );
}

/** Saves the e-invoice's XML alone: `<invoiceFileName>.xml`. */
export function downloadEInvoiceXml(state: InvoiceState): void {
  saveBlob(
    new Blob([toCii(toEn16931(state))], { type: "text/xml" }),
    `${invoiceFileName(state)}.xml`,
  );
}
