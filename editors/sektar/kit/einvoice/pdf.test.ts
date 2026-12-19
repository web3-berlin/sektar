import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeTotals, type InvoiceState } from "document-models/invoice";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
} from "pdf-lib";
import { describe, expect, it } from "vitest";
import { amount, printedLine } from "../invoice-print.js";
import { toCii } from "./cii.js";
import { toEn16931 } from "./en16931.js";
import { creditNote, germanDomestic, swissOutOfScope } from "./fixtures.js";
import { buildZugferdPdf, MARGIN, type PdfAssets } from "./pdf.js";

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "assets");
const asset = (name: string) =>
  new Uint8Array(readFileSync(join(ASSETS, name)));
const assets: PdfAssets = {
  regular: asset("NotoSans-Regular.ttf"),
  bold: asset("NotoSans-Bold.ttf"),
  icc: asset("sRGB.icc"),
};

const name = (n: string) => PDFName.of(n);

async function build(state: InvoiceState) {
  const bytes = await buildZugferdPdf(state, assets);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return { bytes, doc };
}

/** A stream a dictionary holds, as written: pdf-lib parses every stream as raw. */
function streamAt(dict: PDFDict, key: string): PDFRawStream {
  const stream = dict.lookup(name(key));
  if (!(stream instanceof PDFRawStream)) throw new Error(`no stream at ${key}`);
  return stream;
}

function xmpOf(doc: PDFDocument): { xmp: string; stream: PDFRawStream } {
  const stream = streamAt(doc.catalog, "Metadata");
  return { xmp: new TextDecoder().decode(stream.contents), stream };
}

/** The one value an XMP element holds, e.g. `<xmp:CreateDate>…</xmp:CreateDate>`. */
function xmpValue(xmp: string, element: string): string | undefined {
  return new RegExp(`<${element}>([^<]*)</${element}>`).exec(xmp)?.[1];
}

type TextItem = { str: string; y: number };

/** Each page's text, as pdf.js reads it, with each run's baseline. */
async function pdfText(
  bytes: Uint8Array,
): Promise<{ height: number; items: TextItem[] }[]> {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ]);
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = {
    WorkerMessageHandler: worker.WorkerMessageHandler,
  };
  const task = pdfjs.getDocument({ data: bytes.slice() });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items = content.items.flatMap((item) =>
        "str" in item && item.str.trim()
          ? [{ str: item.str, y: item.transform[5] as number }]
          : [],
      );
      pages.push({ height: page.view[3], items });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

const allText = (pages: { items: TextItem[] }[]) =>
  pages.flatMap((p) => p.items.map((i) => i.str)).join("\n");

describe("buildZugferdPdf", () => {
  it("embeds factur-x.xml", async () => {
    const state = germanDomestic();
    const { doc } = await build(state);

    const names = doc.catalog
      .lookup(name("Names"), PDFDict)
      .lookup(name("EmbeddedFiles"), PDFDict)
      .lookup(name("Names"), PDFArray);
    expect(names.size()).toBe(2);
    // The key in plain ASCII: name tree keys are compared byte by byte.
    expect(names.lookup(0, PDFString).asString()).toBe("factur-x.xml");
    const ref = names.get(1);
    expect(ref).toBeInstanceOf(PDFRef);

    const spec = doc.context.lookup(ref, PDFDict);
    expect(spec.get(name("Type"))).toBe(name("Filespec"));
    expect(spec.get(name("AFRelationship"))).toBe(name("Alternative"));
    expect(spec.lookup(name("F"), PDFString).decodeText()).toBe("factur-x.xml");
    expect(spec.lookup(name("UF"), PDFHexString).decodeText()).toBe(
      "factur-x.xml",
    );

    const af = doc.catalog.lookup(name("AF"), PDFArray);
    expect(af.asArray()).toContain(ref);

    const file = streamAt(spec.lookup(name("EF"), PDFDict), "F");
    expect(file.dict.get(name("Subtype"))).toBe(name("text/xml"));
    const params = file.dict.lookup(name("Params"), PDFDict);
    expect(params.lookup(name("ModDate"), PDFString).decodeDate()).toEqual(
      new Date(state.issuedAt!),
    );
    const xml = new TextDecoder().decode(decodePDFRawStream(file).decode());
    expect(xml).toBe(toCii(toEn16931(state)));
  });

  it("is marked PDF/A-3b and Factur-X", async () => {
    const { doc } = await build(germanDomestic());

    const { xmp, stream } = xmpOf(doc);
    expect(stream.dict.get(name("Type"))).toBe(name("Metadata"));
    expect(stream.dict.get(name("Subtype"))).toBe(name("XML"));
    expect(stream.dict.has(name("Filter"))).toBe(false);
    expect(xmp).toContain("<pdfaid:part>3</pdfaid:part>");
    expect(xmp).toContain("<pdfaid:conformance>B</pdfaid:conformance>");
    expect(xmp).toContain("<fx:DocumentType>INVOICE</fx:DocumentType>");
    expect(xmp).toContain(
      "<fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>",
    );
    expect(xmp).toContain("<fx:Version>1.0</fx:Version>");
    expect(xmp).toContain(
      "<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>",
    );
    expect(xmp).toContain(
      'xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"',
    );
    // The extension schema that describes the fx properties to PDF/A.
    const schemas =
      /<pdfaExtension:schemas>[\s\S]*<\/pdfaExtension:schemas>/.exec(xmp)?.[0];
    expect(schemas).toBeDefined();
    expect(xmpValue(schemas!, "pdfaSchema:schema")).toBe(
      "Factur-X PDFA Extension Schema",
    );
    expect(xmpValue(schemas!, "pdfaSchema:namespaceURI")).toBe(
      "urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#",
    );
    expect(xmpValue(schemas!, "pdfaSchema:prefix")).toBe("fx");
    const properties = [
      ...schemas!.matchAll(
        /<rdf:li rdf:parseType="Resource">\s*<pdfaProperty:name>(\w+)<\/pdfaProperty:name>\s*<pdfaProperty:valueType>(\w+)<\/pdfaProperty:valueType>\s*<pdfaProperty:category>(\w+)<\/pdfaProperty:category>\s*<pdfaProperty:description>[^<]+<\/pdfaProperty:description>/g,
      ),
    ].map(([, n, type, category]) => [n, type, category]);
    expect(properties).toEqual([
      ["DocumentFileName", "Text", "external"],
      ["DocumentType", "Text", "external"],
      ["Version", "Text", "external"],
      ["ConformanceLevel", "Text", "external"],
    ]);

    const intent = doc.catalog
      .lookup(name("OutputIntents"), PDFArray)
      .lookup(0, PDFDict);
    expect(intent.get(name("Type"))).toBe(name("OutputIntent"));
    expect(intent.get(name("S"))).toBe(name("GTS_PDFA1"));
    expect(
      intent.lookup(name("OutputConditionIdentifier"), PDFString).decodeText(),
    ).toBe("sRGB");
    const profile = streamAt(intent, "DestOutputProfile");
    expect(profile.dict.lookup(name("N"), PDFNumber).asNumber()).toBe(3);
    expect(decodePDFRawStream(profile).decode()).toEqual(assets.icc);

    const id = doc.context.trailerInfo.ID;
    expect(id).toBeInstanceOf(PDFArray);
    const ids = (id as PDFArray).asArray();
    expect(ids).toHaveLength(2);
    for (const part of ids) expect(part).toBeInstanceOf(PDFHexString);
    expect((ids[0] as PDFHexString).asBytes()).toHaveLength(16);

    // Every font is a subset of an embedded TrueType program.
    const objects = doc.context.enumerateIndirectObjects().map(([, o]) => o);
    const fonts = objects.filter(
      (o): o is PDFDict =>
        o instanceof PDFDict && o.get(name("Type")) === name("Font"),
    );
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      const subtype = font.get(name("Subtype"));
      expect([name("Type0"), name("CIDFontType2")]).toContain(subtype);
      if (subtype !== name("CIDFontType2")) continue;
      expect(font.get(name("BaseFont"))?.toString()).toMatch(/^\/[A-Z]{6}\+/);
      const descriptor = font.lookup(name("FontDescriptor"), PDFDict);
      const program = streamAt(descriptor, "FontFile2");
      expect(program.dict.lookup(name("Length1"), PDFNumber).asNumber()).toBe(
        decodePDFRawStream(program).decode().length,
      );
    }
    const descriptors = objects.filter(
      (o) =>
        o instanceof PDFDict && o.get(name("Type")) === name("FontDescriptor"),
    );
    expect(descriptors).toHaveLength(2);
  });

  it.skipIf(spawnSync("xmllint", ["--version"]).status !== 0)(
    "writes well-formed XMP",
    async () => {
      const { doc } = await build(germanDomestic());
      const run = spawnSync("xmllint", ["--noout", "-"], {
        input: xmpOf(doc).xmp,
        encoding: "utf8",
      });
      expect({ status: run.status, stderr: run.stderr }).toEqual({
        status: 0,
        stderr: "",
      });
    },
  );

  it("info matches xmp", async () => {
    const state = germanDomestic();
    const { doc } = await build(state);
    const { xmp } = xmpOf(doc);
    const issued = new Date(state.issuedAt!);

    expect(doc.getTitle()).toBe("Invoice 2026-012");
    expect(xmp).toContain(
      '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Invoice 2026-012</rdf:li></rdf:Alt></dc:title>',
    );
    expect(doc.getProducer()).toBe("Sektar");
    expect(xmpValue(xmp, "pdf:Producer")).toBe("Sektar");
    expect(doc.getCreator()).toBe("Sektar");
    expect(xmpValue(xmp, "xmp:CreatorTool")).toBe("Sektar");

    const info = doc.context.lookup(doc.context.trailerInfo.Info, PDFDict);
    expect(info.lookup(name("CreationDate"), PDFString).asString()).toBe(
      "D:20261231120000Z",
    );
    expect(doc.getCreationDate()).toEqual(issued);
    expect(xmpValue(xmp, "xmp:CreateDate")).toBe("2026-12-31T12:00:00Z");
    expect(doc.getModificationDate()).toEqual(issued);
    expect(xmpValue(xmp, "xmp:ModifyDate")).toBe("2026-12-31T12:00:00Z");
  });

  it("shows the invoice", async () => {
    const state = germanDomestic();
    const text = allText(await pdfText((await build(state)).bytes));
    const t = computeTotals(state);

    expect(text).toContain("Invoice No.: 2026-012");
    expect(text).toContain("Musterbau GmbH");
    expect(text).toContain("Muster Software");
    expect(text).toContain(amount(t.gross + t.rounding, state.currency));
    expect(text).toContain("Total Incl VAT");
    for (const line of state.lines) {
      const printed = printedLine(line, state.currency);
      expect(text).toContain(printed.description);
      expect(text).toContain(printed.gross);
    }
    expect(text).toContain("IBAN: DE89 3704 0044 0532 0130 00");
    expect(text).toContain("Payable within 14 days without deduction.");
    expect(text).toContain("Period");
    expect(text).toContain("01/12/2026 – 31/12/2026");
    expect(text).toContain("Due Date");
    expect(text).toContain("14/01/2027");
    expect(text).toContain(
      "This PDF contains an e-invoice (ZUGFeRD, EN 16931).",
    );
  });

  it("shows the seller's tax number once, a buyer's not at all", async () => {
    const state = germanDomestic();
    const text = allText(await pdfText((await build(state)).bytes));
    expect(text).toContain(`Tax No.: ${state.seller.taxNumber}`);
    expect(text.split("Tax No.").length - 1).toBe(1);

    state.buyer = { ...state.buyer, taxNumber: "98/765/43210" };
    state.seller = { ...state.seller, taxNumber: null, vatId: "DE987654321" };
    const other = allText(await pdfText((await build(state)).bytes));
    expect(other).not.toContain("Tax No.");
  });

  it("shows a credit note and a legal mention", async () => {
    const credit = allText(await pdfText((await build(creditNote())).bytes));
    expect(credit).toContain("Credit note No.: 2027-001");
    expect(credit).toContain("Corrects invoice 2026-012.");

    const swiss = swissOutOfScope();
    const text = allText(await pdfText((await build(swiss)).bytes));
    expect(text).toContain("All amounts in USD");
    expect(text).toContain("VAT in EUR");
    expect(text).toContain("Not subject to German VAT");
  });

  it("breaks pages", async () => {
    const base = germanDomestic();
    const state: InvoiceState = {
      ...base,
      lines: Array.from({ length: 40 }, (_, i) => ({
        ...base.lines[0],
        id: `line-${i + 1}`,
        description: `Line ${i + 1}: software development, December 2026`,
      })),
    };
    const { bytes, doc } = await build(state);
    expect(doc.getPageCount()).toBeGreaterThan(1);

    const pages = await pdfText(bytes);
    for (const page of pages) {
      for (const item of page.items) {
        expect(item.y, item.str).toBeGreaterThanOrEqual(MARGIN.bottom);
        expect(item.y, item.str).toBeLessThanOrEqual(page.height - MARGIN.top);
      }
    }
    const text = allText(pages);
    for (let i = 1; i <= 40; i++) expect(text).toContain(`Line ${i}:`);
    expect(text).toContain(`Pag. ${pages.length}/${pages.length}`);
  });

  it("deterministic", async () => {
    const a = await buildZugferdPdf(germanDomestic(), assets);
    const b = await buildZugferdPdf(germanDomestic(), assets);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("refuses an invoice that was not issued", async () => {
    const draft: InvoiceState = {
      ...germanDomestic(),
      status: "DRAFT",
      number: null,
      issuedAt: null,
    };
    await expect(buildZugferdPdf(draft, assets)).rejects.toThrow(/Issue/);
  });
});
