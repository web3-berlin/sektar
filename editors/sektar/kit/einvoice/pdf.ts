// The ZUGFeRD e-invoice: the invoice drawn as a PDF/A-3b with the content
// and wording of the printed page (invoice-print.ts), and the EN 16931 CII
// XML embedded as factur-x.xml. download.ts loads this module, pdf-lib and
// the assets only when someone downloads an e-invoice. The same invoice
// gives the same bytes: dates come from issuedAt, the file id from the
// seller and the number, and nothing is random.
//
// The PDF is the invoice as issued, like the XML: payments recorded later
// leave it as it was, so there is no "already paid" stamp. The seller's
// lines, tax number included, are the printed page's (partyLines).
import fontkit from "@pdf-lib/fontkit";
import { computeTotals, type InvoiceState } from "document-models/invoice";
import {
  AFRelationship,
  decodePDFRawStream,
  degrees,
  PageSizes,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import {
  amount,
  BANKS,
  ddmmyyyy,
  LINE_HEADERS,
  num,
  partyLines,
  printedLine,
  printedMentions,
  printedRate,
  SYMBOL,
} from "../invoice-print.js";
import { toCii } from "./cii.js";
import { toEn16931 } from "./en16931.js";
import { facturXXmp } from "./xmp.js";

/** The fonts (Noto Sans, OFL) and the sRGB colour profile the PDF embeds. */
export type PdfAssets = {
  regular: Uint8Array;
  bold: Uint8Array;
  icc: Uint8Array;
};

const PRODUCER = "Sektar";
const FILE_NAME = "factur-x.xml";
const NOTICE = "This PDF contains an e-invoice (ZUGFeRD, EN 16931).";

/** The printed page's CSS pixels, in points. */
const px = (n: number) => n * 0.75;
const MM = 72 / 25.4;
const [WIDTH, HEIGHT] = PageSizes.A4;

/**
 * How close to the page's edges text comes: the printed page's margins,
 * with the footer in the bottom one.
 */
export const MARGIN = {
  top: 16 * MM,
  right: 15 * MM,
  bottom: 10 * MM,
  left: 15 * MM,
};
/** Where the invoice's own content stops, above the footer: 18 mm, as printed. */
const BODY_BOTTOM = 18 * MM;
const RIGHT = WIDTH - MARGIN.right;
const CONTENT = RIGHT - MARGIN.left;

const grey = (hex: number) => rgb(hex / 255, hex / 255, hex / 255);
const INK = grey(0x11);
const MUTED = grey(0x55);
const SUBTLE = grey(0x66);
const RULE = grey(0xdd);

type Face = { font: PDFFont; glyphs: Set<number> };
type Style = {
  face: Face;
  size: number;
  color: RGB;
  lead: number;
  oblique?: boolean;
};

function style(
  face: Face,
  sizePx: number,
  color = INK,
  oblique = false,
): Style {
  const size = px(sizePx);
  return { face, size, color, lead: size * 1.45, oblique };
}

/** Noto Sans' ascender and descender, centred: where a line's baseline sits. */
const CENTRE = (1069 - 293) / 2 / 1000;
const baselineOf = (top: number, st: Style) =>
  top - st.lead / 2 - CENTRE * st.size;

/**
 * Text the font can draw: runs of white space as one space, invisible
 * formatting characters dropped, and "?" for a character it has no glyph
 * for (PDF/A forbids drawing .notdef).
 */
function drawable(face: Face, text: string): string {
  return text
    .replace(/[\s\p{Cc}]+/gu, " ")
    .replace(/\p{Cf}/gu, "")
    .trim()
    .replace(/./gsu, (c) => (face.glyphs.has(c.codePointAt(0)!) ? c : "?"));
}

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

const widthOf = (text: string, st: Style) =>
  st.face.font.widthOfTextAtSize(text, st.size);

/** The text in lines no wider than `width`; a word wider than that breaks where it must. */
function wrap(text: string, st: Style, maxWidth: number): string[] {
  // A hair of slack: a column sized to a text exactly must still hold it.
  const width = maxWidth + 0.01;
  const lines: string[] = [];
  let line = "";
  for (const word of drawable(st.face, text).split(" ").filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (widthOf(longer, st) <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    let rest = Array.from(graphemes.segment(word), (g) => g.segment);
    while (rest.length > 1 && widthOf(rest.join(""), st) > width) {
      let n = rest.length - 1;
      while (n > 1 && widthOf(rest.slice(0, n).join(""), st) > width) n--;
      lines.push(rest.slice(0, n).join(""));
      rest = rest.slice(n);
    }
    line = rest.join("");
  }
  if (line) lines.push(line);
  return lines;
}

/** The narrowest width that keeps `text` within `lines` lines. */
function fitWidth(text: string, st: Style, lines: number): number {
  const words = text.split(" ");
  const widths = words
    .flatMap((_, i) =>
      words
        .slice(i)
        .map((_, j) => widthOf(words.slice(i, i + j + 1).join(" "), st)),
    )
    .sort((a, b) => a - b);
  return (
    widths.find((w) => wrap(text, st, w).length <= lines) ?? widths.at(-1)!
  );
}

/**
 * Each page's current font. pdf-lib adds a resource name for every drawText
 * given a font, so the font is set on the page only when it changes.
 */
const pageFonts = new WeakMap<PDFPage, PDFFont>();

function put(
  page: PDFPage,
  text: string,
  x: number,
  baseline: number,
  st: Style,
  align: "left" | "right" = "left",
) {
  const t = drawable(st.face, text);
  if (!t) return;
  if (pageFonts.get(page) !== st.face.font) {
    page.setFont(st.face.font);
    pageFonts.set(page, st.face.font);
  }
  page.drawText(t, {
    x: align === "right" ? x - widthOf(t, st) : x,
    y: baseline,
    size: st.size,
    color: st.color,
    ySkew: st.oblique ? degrees(12) : undefined,
  });
}

function rule(page: PDFPage, from: number, to: number, y: number, color: RGB) {
  page.drawLine({
    start: { x: from, y },
    end: { x: to, y },
    thickness: px(1),
    color,
  });
}

/** Writes down the page, and onto a new one when the content reaches the footer. */
class Pen {
  readonly pages: PDFPage[] = [];
  page: PDFPage;
  /** The top of what comes next. */
  y = HEIGHT - MARGIN.top;
  /** Drawn again at the top of each new page: the lines table's header. */
  onNewPage: (() => void) | null = null;
  private readonly doc: PDFDocument;

  constructor(doc: PDFDocument) {
    this.doc = doc;
    this.page = this.addPage();
  }

  private addPage(): PDFPage {
    const page = this.doc.addPage([WIDTH, HEIGHT]);
    this.pages.push(page);
    return page;
  }

  /** A new page, unless `height` more fits on this one. */
  room(height: number) {
    if (this.y - height >= BODY_BOTTOM) return;
    this.page = this.addPage();
    this.y = HEIGHT - MARGIN.top;
    this.onNewPage?.();
  }

  /** Keeps a block of `height` on one page, when a page can hold it. */
  keep(height: number) {
    if (height <= HEIGHT - MARGIN.top - BODY_BOTTOM) this.room(height);
  }

  /** Wrapped text, line by line, breaking pages between lines. */
  flow(
    text: string,
    st: Style,
    opts: { x?: number; width?: number; align?: "left" | "right" } = {},
  ) {
    const x = opts.x ?? (opts.align === "right" ? RIGHT : MARGIN.left);
    for (const line of wrap(text, st, opts.width ?? CONTENT)) {
      this.room(st.lead);
      put(this.page, line, x, baselineOf(this.y, st), st, opts.align);
      this.y -= st.lead;
    }
  }

  text(
    text: string,
    x: number,
    top: number,
    st: Style,
    align: "left" | "right" = "left",
  ) {
    put(this.page, text, x, baselineOf(top, st), st, align);
  }
}

type Row = { text: string; style: Style; gap?: number };

/** Rows stacked in a column `width` wide: each line's offset from the top, and the height. */
function stack(rows: Row[], width: number) {
  const lines: { text: string; style: Style; offset: number }[] = [];
  let height = 0;
  for (const row of rows) {
    height += row.gap ?? 0;
    for (const text of wrap(row.text, row.style, width)) {
      lines.push({ text, style: row.style, offset: height });
      height += row.style.lead;
    }
  }
  return { lines, height };
}

function drawInvoice(
  doc: PDFDocument,
  s: InvoiceState,
  regular: Face,
  bold: Face,
) {
  const cur = s.currency;
  const t = computeTotals(s);
  const credit = s.kind === "CREDIT_NOTE";
  const kind = credit ? "Credit note" : "Invoice";
  const p = s.paymentInstructions;
  const seller = s.seller;

  const body = style(regular, 10.5);
  const strong = style(bold, 10.5);
  const name = style(bold, 12);
  const sub = style(regular, 9.5, SUBTLE);
  const italic = style(regular, 10.5, INK, true);
  const pen = new Pen(doc);

  // Kind, then the parties: the seller and its bank on the left, the buyer on the right.
  pen.flow(kind, { ...style(bold, 26), lead: px(26) * 1.1 });
  pen.y -= px(18);
  const gap = px(24);
  const column = (CONTENT - gap) / 2;
  const sellerRows: Row[] = [
    { text: seller.name ?? "", style: name },
    ...partyLines(seller, true).map((text) => ({ text, style: body })),
  ];
  if (p.account) {
    sellerRows.push(
      { text: "Bank Account", style: strong, gap: px(10) },
      {
        text: `IBAN: ${p.account.replace(/(.{4})(?=.)/g, "$1 ")}`,
        style: body,
      },
    );
    if (p.bic) sellerRows.push({ text: `BIC: ${p.bic}`, style: body });
    if (p.bic && BANKS[p.bic]) {
      sellerRows.push({ text: `Bank: ${BANKS[p.bic]}`, style: body });
    }
  }
  const buyerIndent = column * 0.24;
  const parties = [
    { x: MARGIN.left, ...stack(sellerRows, column) },
    {
      x: MARGIN.left + column + gap + buyerIndent,
      ...stack(
        [
          { text: s.buyer.name ?? "", style: name },
          ...partyLines(s.buyer, false).map((text) => ({ text, style: body })),
        ],
        column - buyerIndent,
      ),
    },
  ];
  const partiesHeight = Math.max(...parties.map((c) => c.height));
  pen.keep(partiesHeight);
  for (const c of parties) {
    for (const l of c.lines) pen.text(l.text, c.x, pen.y - l.offset, l.style);
  }
  pen.y -= partiesHeight;

  if (s.subject) {
    pen.y -= px(22);
    pen.flow(s.subject, name);
    pen.y -= px(8);
  }

  // Dates on the left, the number on the right.
  const period = [s.period?.start, s.period?.end]
    .filter(Boolean)
    .map(ddmmyyyy)
    .join(" – ");
  const meta = (
    [
      [`${kind} Date`, ddmmyyyy(s.issuedAt)],
      ["Delivery Date", ddmmyyyy(s.deliveredAt)],
      ["Period", period],
      ["Due Date", ddmmyyyy(s.dueAt)],
    ] as const
  ).filter(([, v]) => v);
  const labelWidth = Math.max(...meta.map(([k]) => widthOf(`${k}:`, body)));
  pen.keep(Math.max(meta.length, 1) * (body.lead + px(2)));
  pen.text(
    `${kind} No.: ${s.number ?? ""}`,
    RIGHT,
    pen.y - px(1),
    strong,
    "right",
  );
  for (const [label, value] of meta) {
    pen.text(`${label}:`, MARGIN.left, pen.y - px(1), body);
    pen.text(value, MARGIN.left + labelWidth + px(12), pen.y - px(1), body);
    pen.y -= body.lead + px(2);
  }
  if (!meta.length) pen.y -= body.lead + px(2);

  if (credit && s.precedingInvoices.length) {
    pen.y -= px(10.5);
    pen.flow(
      `Corrects invoice ${s.precedingInvoices.map((x) => x.number).join(", ")}.`,
      body,
    );
  }

  // The currency, and the rate VAT is converted at.
  pen.y -= px(12);
  pen.room(italic.lead);
  pen.text(`All amounts in ${cur}`, MARGIN.left, pen.y, italic);
  const rate = printedRate(s);
  if (rate) pen.text(rate, RIGHT, pen.y, italic, "right");
  pen.y -= italic.lead + px(6);

  // The lines, in the print's columns: the description takes what the figures leave.
  const cells = s.lines.map((l) => printedLine(l, cur));
  const padding = px(4);
  const space = px(6);
  const figures = (c: (typeof cells)[number]) => [
    c.unitPrice,
    c.quantity,
    c.net,
    c.vatRate,
    c.gross,
  ];
  // Headers on as few lines as leave the description at least 40 % of the width.
  const columnsFor = (headerLines: number) =>
    LINE_HEADERS.slice(1).map(
      (header, i) =>
        Math.max(
          fitWidth(header, strong, headerLines),
          ...cells.map((c) => widthOf(figures(c)[i], body)),
        ) + space,
    );
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  let widths = columnsFor(1);
  for (let n = 2; n <= 4 && CONTENT - sum(widths) < CONTENT * 0.4; n++) {
    widths = columnsFor(n);
  }
  const description = CONTENT - sum(widths);
  const rights = widths.map(
    (_, i) => MARGIN.left + description + sum(widths.slice(0, i + 1)) - space,
  );
  const headers = LINE_HEADERS.map((h, i) =>
    wrap(h, strong, i ? widths[i - 1] - space : description - space),
  );
  const headerHeight =
    2 * padding + Math.max(...headers.map((h) => h.length)) * strong.lead;
  const drawHeader = () => {
    headers.forEach((lines, i) =>
      lines.forEach((line, n) =>
        pen.text(
          line,
          i ? rights[i - 1] : MARGIN.left,
          pen.y - padding - n * strong.lead,
          strong,
          i ? "right" : "left",
        ),
      ),
    );
    pen.y -= headerHeight;
    rule(pen.page, MARGIN.left, RIGHT, pen.y, INK);
  };
  const rows = cells.map((c) => {
    const text = wrap(c.description, body, description - space);
    const note = c.note ? wrap(c.note, sub, description - space) : [];
    return [
      // A line without a description still has its figures.
      ...(text.length ? text : [""]).map((line) => ({ text: line, st: body })),
      ...note.map((line) => ({ text: line, st: sub })),
    ];
  });
  const rowHeight = (r: (typeof rows)[number]) =>
    2 * padding + r.reduce((h, l) => h + l.st.lead, 0);
  pen.keep(headerHeight + (rows[0] ? rowHeight(rows[0]) : 0));
  drawHeader();
  pen.onNewPage = drawHeader;
  rows.forEach((row, i) => {
    pen.keep(rowHeight(row));
    pen.y -= padding;
    row.forEach((line, n) => {
      pen.room(line.st.lead);
      pen.text(line.text, MARGIN.left, pen.y, line.st);
      if (n === 0) {
        figures(cells[i]).forEach((figure, k) =>
          pen.text(figure, rights[k], pen.y, body, "right"),
        );
      }
      pen.y -= line.st.lead;
    });
    pen.y -= padding;
    rule(pen.page, MARGIN.left, RIGHT, pen.y, RULE);
  });
  pen.onNewPage = null;

  // The totals, right-aligned, kept together.
  const none = `${SYMBOL[cur] ?? cur} -`;
  const totals: { label: string; value: string; grand?: boolean }[] = [
    { label: "Total Excl VAT", value: amount(t.net, cur) },
    ...(t.groups.length
      ? t.groups.map((g) => ({
          label: `VAT ${num(g.rate, 0)}%`,
          value: g.tax ? amount(g.tax, cur) : none,
        }))
      : [{ label: "VAT", value: none }]),
    ...(t.rounding
      ? [{ label: "Rounding", value: amount(t.rounding, cur) }]
      : []),
    {
      label: "Total Incl VAT",
      value: amount(t.gross + t.rounding, cur),
      grand: true,
    },
    ...(s.vatCurrency && t.vatInVatCurrency !== null
      ? [
          {
            label: `VAT in ${s.vatCurrency}`,
            value: amount(t.vatInVatCurrency, s.vatCurrency),
          },
        ]
      : []),
  ];
  const styleOf = (r: (typeof totals)[number]) => (r.grand ? strong : body);
  const valueWidth = Math.max(
    ...totals.map((r) => widthOf(r.value, styleOf(r))),
  );
  const labelsWidth = Math.max(
    ...totals.map((r) => widthOf(r.label, styleOf(r))),
  );
  const labelX = RIGHT - valueWidth - px(24) - labelsWidth;
  const totalRow = (r: (typeof totals)[number]) =>
    styleOf(r).lead + px(4) + (r.grand ? px(2) : 0);
  pen.y -= px(12);
  pen.keep(totals.reduce((h, r) => h + totalRow(r), 0));
  for (const r of totals) {
    if (r.grand) {
      rule(pen.page, labelX - px(24), RIGHT, pen.y, INK);
      pen.y -= px(2);
    }
    pen.text(r.label, labelX, pen.y - px(2), styleOf(r));
    pen.text(r.value, RIGHT, pen.y - px(2), styleOf(r), "right");
    pen.y -= styleOf(r).lead + px(4);
  }

  // How to pay, the legal mentions, the terms and the notes.
  const notes = [
    p.meansText,
    ...printedMentions(s),
    p.remittance && p.remittance !== s.number
      ? `Reference: ${p.remittance}`
      : null,
    s.paymentTerms,
    s.notes,
  ].filter((n): n is string => !!n);
  if (notes.length) {
    pen.y -= px(18);
    pen.keep(
      notes.reduce(
        (h, n) => h + wrap(n, body, CONTENT).length * body.lead + px(3),
        0,
      ),
    );
    for (const note of notes) {
      pen.flow(note, body);
      pen.y -= px(3);
    }
  }

  // The footer: what the file holds, who sent it, and the page.
  const foot = style(regular, 9, MUTED);
  const from = `${seller.name ?? ""} - ${kind}`;
  pen.pages.forEach((page, i) => {
    put(page, NOTICE, MARGIN.left, MARGIN.bottom + foot.lead, foot);
    put(page, from, MARGIN.left, MARGIN.bottom, foot);
    put(
      page,
      `Pag. ${i + 1}/${pen.pages.length}`,
      RIGHT,
      MARGIN.bottom,
      foot,
      "right",
    );
  });
}

async function embedFace(
  doc: PDFDocument,
  bytes: Uint8Array,
  name: string,
): Promise<Face> {
  // A subset's name starts with a six-letter tag; a fixed one keeps the bytes the same.
  const font = await doc.embedFont(bytes, { subset: true, customName: name });
  return { font, glyphs: new Set(font.getCharacterSet()) };
}

/** PDF/A-3b: the XMP metadata, and sRGB as the output intent for the DeviceRGB drawing. */
function markPdfA(
  doc: PDFDocument,
  icc: Uint8Array,
  meta: Parameters<typeof facturXXmp>[0],
) {
  const { context, catalog } = doc;
  // Uncompressed, as PDF/A asks, so that any tool can read it.
  const xmp = context.stream(new TextEncoder().encode(facturXXmp(meta)), {
    Type: "Metadata",
    Subtype: "XML",
  });
  catalog.set(PDFName.of("Metadata"), context.register(xmp));
  const profile = context.register(context.flateStream(icc, { N: 3 }));
  const intent = context.obj({
    Type: "OutputIntent",
    S: "GTS_PDFA1",
    OutputConditionIdentifier: PDFString.of("sRGB"),
    DestOutputProfile: profile,
  });
  catalog.set(
    PDFName.of("OutputIntents"),
    context.obj([context.register(intent)]),
  );
}

/**
 * The trailer's file identifier: the first 16 bytes of a SHA-256 of the
 * seller and the invoice number, which together name an invoice (the state
 * carries no id of its own). Both halves the same: the file is never updated.
 */
async function fileId(doc: PDFDocument, s: InvoiceState): Promise<PDFArray> {
  const key = new TextEncoder().encode(`${s.seller.name ?? ""}|${s.number}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", key));
  const id = PDFHexString.of(
    [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
  return doc.context.obj([id, id]);
}

/**
 * The embedded file's key in the name tree as plain ASCII, as Factur-X
 * files have it, rather than pdf-lib's UTF-16: a key is compared byte by byte.
 */
function plainFileKey(doc: PDFDocument) {
  const names = doc.catalog
    .lookup(PDFName.of("Names"), PDFDict)
    .lookup(PDFName.of("EmbeddedFiles"), PDFDict)
    .lookup(PDFName.of("Names"), PDFArray);
  names.set(0, PDFString.of(FILE_NAME));
}

/** A TrueType program's stream says how long the program is (ISO 32000-1, table 127). */
function setFontLengths(doc: PDFDocument) {
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.get(PDFName.of("Type")) !== PDFName.of("FontDescriptor"))
      continue;
    const program = object.lookup(PDFName.of("FontFile2"));
    if (!(program instanceof PDFRawStream)) continue;
    const length = decodePDFRawStream(program).decode().length;
    program.dict.set(PDFName.of("Length1"), PDFNumber.of(length));
  }
}

/** The invoice as a ZUGFeRD PDF (PDF/A-3b, factur-x.xml of profile EN 16931). */
export async function buildZugferdPdf(
  state: InvoiceState,
  assets: PdfAssets,
): Promise<Uint8Array> {
  if (!state.issuedAt || !state.number) {
    throw new Error(
      "Issue the invoice first: an e-invoice needs its number and date.",
    );
  }
  const issued = new Date(state.issuedAt);
  const kind = state.kind === "CREDIT_NOTE" ? "Credit note" : "Invoice";
  const title = `${kind} ${state.number}`;

  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit(fontkit);
  const regular = await embedFace(
    doc,
    assets.regular,
    "SKTRRG+NotoSans-Regular",
  );
  const bold = await embedFace(doc, assets.bold, "SKTRBD+NotoSans-Bold");
  drawInvoice(doc, state, regular, bold);

  doc.setTitle(title);
  doc.setProducer(PRODUCER);
  doc.setCreator(PRODUCER);
  doc.setCreationDate(issued);
  doc.setModificationDate(issued);
  doc.setLanguage("en");
  await doc.attach(
    new TextEncoder().encode(toCii(toEn16931(state))),
    FILE_NAME,
    {
      mimeType: "text/xml",
      description: "Factur-X/ZUGFeRD e-invoice, profile EN 16931",
      creationDate: issued,
      modificationDate: issued,
      afRelationship: AFRelationship.Alternative,
    },
  );
  markPdfA(doc, assets.icc, {
    title,
    producer: PRODUCER,
    creator: PRODUCER,
    created: issued,
  });
  doc.context.trailerInfo.ID = await fileId(doc, state);

  // Embeds the fonts and the XML now, to finish what pdf-lib writes for them.
  await doc.flush();
  setFontLengths(doc);
  plainFileKey(doc);
  return doc.save({ useObjectStreams: false });
}
