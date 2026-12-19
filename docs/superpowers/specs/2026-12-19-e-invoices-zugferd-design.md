# E-invoices: ZUGFeRD from Sektar

Date: 2026-12-19. Status: approved.
Decisions marked *(call)* were made during implementation planning; each is
easy to revisit in review.

## Intent

A German business that invoices from Sektar has to send e-invoices to German
business clients: optional today, required from 1 January 2027 for businesses
with more than €800k turnover and from 1 January 2028 for everyone. An
e-invoice is a structured file that follows EN 16931; a printed PDF is not one.
The common German form is **ZUGFeRD** (Factur-X): a PDF/A-3 that looks like the
invoice and carries the structured data as an embedded `factur-x.xml` (CII
syntax). Any client can read the PDF; their software reads the XML.

The first case in mind is a German freelancer without a VAT number
(Steuernummer only on the invoices). The feature is for every German Sektar
user.

Sektar's invoice model (v2) already follows EN 16931: fields carry their BT
numbers, totals are computed the EN 16931 way (`computeTotals`), and the editor
checks invoices against EN 16931 / Peppol BIS Billing 3.0. What is missing is
the output: Sektar writes no XML, and invoices are printed through the
browser's "Save as PDF", which cannot produce PDF/A-3 with an attachment.

## Goals

1. **EN 16931 layer.** One function turns an `InvoiceState` into neutral
   EN 16931 invoice data (BT/BG structure, amounts from `computeTotals`). Every
   output format is a serializer on top of it, so a Peppol UBL export can come
   later without redoing the mapping.
2. **ZUGFeRD XML.** A CII serializer, profile **EN 16931** (guideline
   `urn:cen.eu:en16931:2017`, Factur-X 1.07 / ZUGFeRD 2.3 "EN 16931").
   Downloadable on its own as "XML only".
3. **ZUGFeRD PDF.** Sektar draws the invoice as a PDF/A-3b itself, in the
   browser, and embeds the XML as `factur-x.xml` (AFRelationship
   `Alternative`, catalog `/AF`, Factur-X XMP extension schema, sRGB output
   intent, embedded font, trailer `/ID`). Main button: **Download e-invoice**.
4. **Seller tax number (BT-32).** An optional `taxNumber` on the invoice party,
   editable for the seller, written as `SpecifiedTaxRegistration` with
   `schemeID="FC"`. Needed by every German seller without a VAT number.
5. **When Sektar offers e-invoices.** Decided per invoice from the seller's and
   buyer's countries, with a books setting to override:

   | Seller → buyer | Requirement | E-invoice in Sektar |
   |---|---|---|
   | DE → DE | required (by date and size, see above) | main action; readiness panel shows the German rules |
   | DE → elsewhere | none | offered as an extra action |
   | BE → BE | Peppol (UBL, over the network) | unchanged: the Peppol checks; ZUGFeRD offered as an extra |
   | anyone else | none | offered as an extra action |

   Books setting **E-invoices**: *Automatic* (default, the table), *Always*
   (main action on every outgoing invoice), *Off* (no e-invoice actions).
6. **Readiness panel per format.** "Ready for Peppol" becomes "Ready for
   e-invoice": the shared EN 16931 checks, plus the rules of the format that
   applies. German: the seller needs a VAT number **or** a tax number when VAT
   is charged (BR-S-02 and siblings); Peppol-only advice (buyer reference,
   Peppol address, attachment types) only shows for Peppol.
7. **Docs first.** A page `e-invoices` in `sektar-marketing-site/docs`, marked
   `<Planned />`, with a GAPS.md row; the code PR names it.

## Non-goals

- Sending over Peppol, a Peppol UBL export, or receiving/parsing incoming
  ZUGFeRD files.
- XRechnung for German public bodies (Leitweg-ID, seller contact BG-6).
- Portugal (certified software, ATCUD, QR code) and other national systems.
- Embedding line or invoice attachments (BG-24) in the XML.
- Storing the generated file on the invoice automatically. *(call)* Output is
  deterministic instead (same invoice state → same bytes), so it can be made
  again for the archive.

## Anti-goals

- **A file that fails at the client's end.** Download is disabled while the
  readiness panel has errors for the e-invoice format, and for drafts
  ("Issue the invoice first"). *(call)*
- **Changing the printed invoice.** Print stays as it is.
- **Slower start-up.** The PDF library, font and colour profile load only when
  someone downloads an e-invoice.
- **Network calls.** Everything runs in the browser, offline too, in all four
  places Sektar runs (desktop app, cloud, self-hosted, browser trial).

## Constraints

- Code style from `CLAUDE.md`: `nodenext` with `.js` extensions, document-model
  barrels, no edits in `gen/`, `oxlint --type-aware`, `oxfmt`.
- Model changes: invoice v2 gets an optional field the way commit `9b15fec`
  added one (spec JSON in `document-models/invoice/invoice.json` and
  `specs/invoice.json`, `schema.graphql`, regenerate, reducers in `src/`,
  tests), no version bump. `books-settings` v1 gets an optional field and one
  operation the same way. The reactor MCP named in `CLAUDE.md` is not available
  in this session, so the spec JSON is edited directly and regenerated with
  `ph-cli generate`; the PR says so. *(call)*
- Reducer coverage stays ≥ 95 % (`npm run test:coverage`).
- Docs practice from `sektar-marketing-site/docs/README.md`: page first, marked
  `<Planned />`; the mark comes off after the code ships.
- New runtime dependencies: `pdf-lib` and `@pdf-lib/fontkit` (MIT). Assets:
  Noto Sans Regular and Bold (OFL 1.1, licence file alongside) and colord's
  sRGB ICC profile ("free of known copyright restrictions"). Fonts are embedded
  as subsets to keep files small.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A (chosen)** | Sektar draws the PDF/A-3 itself with pdf-lib, embeds the XML | One click, valid PDF/A everywhere; a second layout in code next to the print layout, ~1 MB of lazily loaded assets |
| B | User prints "Save as PDF", drops it on the invoice, Sektar adds the XML and the PDF/A marks | One layout; two steps, and PDF/A validity depends on the browser that printed |
| XML only | Only the CII file, sent with the printed PDF | Smallest and legally enough; the client gets a bare XML |
| Server-side (WeasyPrint/Chromium) | Render on a server | Rejected: the desktop app and browser trial have no such server |

A was chosen. XML only ships too, as the secondary action, because it falls
out of goal 2.

## The how, as decided

- **Module layout** *(call)*: `editors/sektar/kit/einvoice/`:
  - `en16931.ts`: `InvoiceState` → EN 16931 data;
  - `cii.ts`: EN 16931 data → CII XML string (no XML library; escaping helper);
  - `requirement.ts`: `(state, mode) → { format: "zugferd" | "peppol", level: "required" | "optional" | "off" }`;
  - `checks.ts`: format-aware checks, used by `invoiceChecks`;
  - `pdf.ts`: lazy entry that draws the PDF/A-3 and embeds the XML;
  - `assets/`: fonts (+ OFL), ICC profile.
- **Layout of the PDF**: the same content as the printed invoice (parties,
  number, dates, period, lines with the print columns, VAT breakdown, totals,
  payment details, legal mentions, notes), reusing `invoice-print.ts` helpers
  (`printedLine`, `LINE_HEADERS`, `invoiceFileName`) so wording and numbers
  match. A footer line says the PDF carries an EN 16931 e-invoice. Pages break
  when lines do not fit.
- **Determinism**: PDF dates and XMP dates come from `issuedAt`; the trailer
  `/ID` is a hash of the invoice id and number.
- **File names**: `<invoiceFileName>.pdf` and `<invoiceFileName>.xml`; the
  embedded file is always `factur-x.xml`.
- **UI**: `SendActions` gets *Download e-invoice* (primary where the
  requirement is "required", secondary where "optional", absent when "off") and
  *XML only*. The setting sits in a small books settings control reachable from
  the invoices area, following existing UI patterns. The party editor gets a
  "Tax number" field for the seller, shown for German sellers or when filled.
  *(calls)*

## Verification

- Unit tests (vitest) for the mapping, the CII output (structure parsed back,
  sums, codes), the requirement table, the format-aware checks, the new
  reducer paths.
- PDF test: generate, read back with pdf-lib: `factur-x.xml` attached with
  `/AFRelationship /Alternative` and listed in `/AF`; XMP has
  `pdfaid:part 3`, `pdfaid:conformance B`, `fx:ConformanceLevel EN 16931`;
  `/OutputIntents` present; no unembedded fonts; trailer `/ID` present; text
  (via `pdfjs-dist`) contains the invoice number and total.
- XML schema validation with `xmllint` against the Factur-X EN 16931 XSD if a
  package with the official schemas can be added as a dev dependency;
  otherwise recorded as not done.
- **Not verifiable in this environment** (no Java): veraPDF (PDF/A-3b) and the
  EN 16931 schematron (Mustang / KoSIT). Listed in the PR's test plan.

## Left to the builder

Exact PDF typography and spacing; where the books settings control lives;
wording of new checks (plain, "you", like the existing ones); test fixtures;
how the lazy import is split.
