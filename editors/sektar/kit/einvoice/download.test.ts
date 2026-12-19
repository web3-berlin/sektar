import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveBlob } from "../print.js";
import { toCii } from "./cii.js";
import { downloadEInvoice, downloadEInvoiceXml } from "./download.js";
import { toEn16931 } from "./en16931.js";
import { germanDomestic } from "./fixtures.js";

vi.mock("../print.js", () => ({ saveBlob: vi.fn() }));
// In the browser the assets are fetched from the build's files; here they are read.
vi.mock("./pdf-assets.js", () => ({
  loadPdfAssets: () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "assets");
    const read = (file: string) =>
      new Uint8Array(readFileSync(join(dir, file)));
    return Promise.resolve({
      regular: read("NotoSans-Regular.ttf"),
      bold: read("NotoSans-Bold.ttf"),
      icc: read("sRGB.icc"),
    });
  },
}));

const saved = vi.mocked(saveBlob);
const NAME = "2026-012-musterbau-gmbh-software-development-december-2026";

describe("e-invoice downloads", () => {
  beforeEach(() => saved.mockClear());

  it("saves the ZUGFeRD PDF under the invoice's file name", async () => {
    await downloadEInvoice(germanDomestic());
    expect(saved).toHaveBeenCalledTimes(1);
    const [blob, fileName] = saved.mock.calls[0];
    expect(fileName).toBe(`${NAME}.pdf`);
    expect(blob.type).toBe("application/pdf");
    const head = new TextDecoder().decode(
      new Uint8Array(await blob.arrayBuffer()).slice(0, 8),
    );
    expect(head).toBe("%PDF-1.7");
  });

  it("saves the XML on its own", async () => {
    const state = germanDomestic();
    downloadEInvoiceXml(state);
    const [blob, fileName] = saved.mock.calls[0];
    expect(fileName).toBe(`${NAME}.xml`);
    expect(blob.type).toBe("text/xml");
    expect(await blob.text()).toBe(toCii(toEn16931(state)));
  });
});
