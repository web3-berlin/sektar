# E-invoices (ZUGFeRD) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sektar exports an outgoing invoice as a ZUGFeRD e-invoice (PDF/A-3b with embedded EN 16931 CII XML) and as XML only, with a seller tax number field, a books setting for when e-invoices are offered, and format-aware readiness checks.

**Architecture:** Pure functions in `editors/sektar/kit/einvoice/` (InvoiceState → EN 16931 data → CII XML; requirement and checks), a lazily loaded PDF builder on `pdf-lib`, two small document-model additions (invoice v2 `taxNumber`, books-settings v1 `eInvoices`), and UI wiring in the invoice workspace. User docs page first, in `sektar-marketing-site`.

**Tech Stack:** TypeScript (nodenext, strict), React, Powerhouse document models (`ph-cli generate`), vitest + happy-dom, pdf-lib + @pdf-lib/fontkit, pdfjs-dist (tests), xmllint (optional XSD check).

**Spec:** `docs/superpowers/specs/2026-12-19-e-invoices-zugferd-design.md` (read it first).

## Global Constraints

- Repo rules from `CLAUDE.md`: relative imports end in `.js`; document-model symbols only from barrels (`document-models/invoice`, `document-models/books-settings`); never edit `gen/`; after changes run `npm run tsc`, `npm run lint:fix`, `npm run format`, and `npm run test:coverage` (reducers ≥ 95 % lines/branches/functions/statements).
- Model changes follow commit `9b15fec`: edit `document-models/<m>/<m>.json` **and** `specs/<m>.json` (same edit), the version's `schema.graphql`, run `npm run generate`, update `src/reducers`, add tests. No version bump. (Reactor MCP is not available; say so in the PR.)
- Profile: EN 16931, guideline ID `urn:cen.eu:en16931:2017`. Embedded file name `factur-x.xml`, MIME `text/xml`, AFRelationship `Alternative`. XMP: `pdfaid:part` `3`, `pdfaid:conformance` `B`; Factur-X namespace `urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#` prefix `fx`, `fx:DocumentType` `INVOICE`, `fx:DocumentFileName` `factur-x.xml`, `fx:Version` `1.0`, `fx:ConformanceLevel` `EN 16931`.
- CII namespaces: `rsm` = `urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100`, `ram` = `urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100`, `udt` = `urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100`, `qdt` = `urn:un:unece:uncefact:data:standard:QualifiedDataType:100`. Dates `format="102"` (YYYYMMDD). Amounts 2 decimals.
- Runtime deps added: `pdf-lib`, `@pdf-lib/fontkit` only. Assets: Noto Sans Regular/Bold (SIL OFL 1.1, with `OFL.txt` alongside) and an sRGB ICC profile free of copyright restrictions (colord). Embed fonts as subsets.
- Nothing in the e-invoice path makes a network call. pdf-lib, fonts and ICC load only via dynamic `import()` when an e-invoice is downloaded.
- UI copy: plain English, "you", like the existing checks. Button labels exactly: `Download e-invoice`, `XML only`. Panel title: `Ready for e-invoice`. Setting label `E-invoices`, choices `Automatic`, `Always`, `Off`. Field label `Tax number`.
- Output is deterministic: same invoice state → identical XML and PDF bytes.

## Review Focus

1. **Seller with only a German Steuernummer** (a German freelancer without a VAT number): BR-CO-26 needs BT-29/BT-30/BT-31. Expect: the XML carries the tax number as `SpecifiedTaxRegistration schemeID="FC"` **and** as seller `ram:ID` (BT-29) when there is no VAT number and no registration id → Task 4 test `seller identified by tax number`.
2. **Out-of-scope invoice to a non-EU client with VAT numbers filled** (German seller → Swiss buyer with `CH…MWST`): BR-O-02 forbids BT-31/BT-48. Expect: the mapping drops both VAT ids for an all-`OUTSIDE_SCOPE` invoice instead of producing an invalid file → Task 4 test `out of scope drops VAT ids`.
3. **Characters that break XML** (`&`, `<`, quotes, emoji, umlauts in names/descriptions): expect escaped, well-formed UTF-8 → Task 5 test `escapes markup`.
4. **Non-EUR invoice with VAT accounted in EUR** (USD invoice, `vatCurrency` EUR): expect `TaxCurrencyCode` BT-6 and a second `TaxTotalAmount` in EUR (BT-111) → Task 5 test `vat currency total`.
5. **Many lines** (40 lines): expect the PDF to break across pages without text running off the page → Task 7 test `breaks pages`.

---

### Task 1: User docs page (sektar-marketing-site)

**Files:**
- Create: `../sektar-marketing-site/docs/e-invoices.mdx`
- Modify: `../sektar-marketing-site/lib/docs.ts` (add the page), `../sektar-marketing-site/docs/GAPS.md` (one row per planned behaviour group)

**Interfaces:** Produces: page slug `e-invoices`, title `# E-invoices`. The code PR links `https://sektar.io/docs/e-invoices`.

- [ ] **Step 1:** `cd ../sektar-marketing-site && git checkout -b docs/e-invoices`. Read `docs/README.md`, `docs/where-sektar-runs.mdx` (voice, `{/* */}` header comment, `<Planned />` usage) and `lib/docs.ts`.
- [ ] **Step 2: Write the page.** Sections: what an e-invoice is (ZUGFeRD: a PDF with the data inside); when Sektar offers one (the country table from the spec, goal 5); downloading (`Download e-invoice`, `XML only`; only for issued invoices; blocked while the panel shows errors); the `Ready for e-invoice` panel (German rules: VAT number or tax number; delivery date or period); the `Tax number` field; the `E-invoices` setting (`Automatic`, `Always`, `Off`); what Sektar doesn't do yet (sending over Peppol, XRechnung for public bodies, Portugal). Every behaviour sentence ends with `<Planned />`. Header comment: "Planned on 2026-12-19 from docs/superpowers/specs/2026-12-19-e-invoices-zugferd-design.md in sektar; not yet in the product."
- [ ] **Step 3:** Add rows to `GAPS.md` in its existing format (page `e-invoices`, "planned, not built", link to the sektar spec). Add the page to `lib/docs.ts` like its neighbours.
- [ ] **Step 4: Verify.** Run the site's checks from its `package.json` (`pnpm test` and `pnpm lint` or their equivalents; `pnpm build` if quick). Expected: pass.
- [ ] **Step 5: Commit** `docs: e-invoices page, planned`.

### Task 2: Seller tax number (invoice v2, BT-32)

**Files:**
- Modify: `document-models/invoice/invoice.json`, `specs/invoice.json`, `document-models/invoice/v2/schema.graphql` (field on `InvoiceParty`, `SetSellerInput`, `SetBuyerInput`), `document-models/invoice/v2/src/reducers/parties.ts`, `editors/sektar/components/invoice/PartyEditor.tsx`
- Regenerated: `document-models/invoice/v*/gen/**`
- Test: `document-models/invoice/v2/tests/scenario.test.ts`

**Interfaces:** Produces: `InvoiceParty.taxNumber: string | null | undefined` ("BT-32: the seller's tax registration number, e.g. a German Steuernummer"); `actions.setSeller({ taxNumber })` stores it; omitted input keeps the old value, `null` clears it (same semantics as `vatId`).

- [ ] **Step 1: Failing test** in `scenario.test.ts`: `it("keeps the seller's tax number (BT-32)")`: dispatch `setSeller({ name: "Muster Software", taxNumber: "12/345/67890", country: "DE" })` → `state.global.seller.taxNumber === "12/345/67890"`; then `setSeller({ name: "x" })` keeps it; then `setSeller({ taxNumber: null })` clears it.
- [ ] **Step 2:** `npx vitest run document-models/invoice` → FAIL (unknown field / undefined).
- [ ] **Step 3:** Add `taxNumber: String` (with the description above) to `InvoiceParty`, `SetSellerInput`, `SetBuyerInput` in `schema.graphql` and in the state/operation schema strings of both spec JSON files; `npm run generate`; extend the parties reducer the way it handles `vatId`.
- [ ] **Step 4:** In `PartyEditor.tsx` add a `Tax number` field (hint: "Your Steuernummer, when you have no VAT number") next to the VAT number, shown when editing the seller and the seller's country is `DE` or a tax number is filled; include it in the summary rows like `VAT number`.
- [ ] **Step 5:** `npx vitest run document-models/invoice && npm run test:coverage && npm run tsc && npm run lint` → PASS, coverage ≥ 95 %.
- [ ] **Step 6: Commit** `feat(invoice): the seller's tax number (BT-32)`.

### Task 3: Books setting `E-invoices` (books-settings v1)

**Files:**
- Modify: `document-models/books-settings/books-settings.json`, `specs/books-settings.json` (if present; else only the former), `document-models/books-settings/v1/schema.graphql`, new reducer file `document-models/books-settings/v1/src/reducers/e-invoices.ts` (module name `e_invoices`, as generate expects), `editors/sektar/kit/data.ts`
- Test: `document-models/books-settings/v1/tests/e-invoices.test.ts`

**Interfaces:** Produces:
- `enum EInvoiceMode { AUTOMATIC ALWAYS OFF }`; `BooksSettingsState.eInvoices: EInvoiceMode` nullable ("When Sektar offers e-invoices; null means AUTOMATIC").
- Operation `SET_E_INVOICE_MODE` with `input SetEInvoiceModeInput { mode: EInvoiceMode! }` → `actions.setEInvoiceMode({ mode })`.
- `export async function setEInvoiceMode(drive: DocumentDriveDocument, settingsId: string | null, mode: EInvoiceMode): Promise<string>` in `kit/data.ts`, same shape as `setBookCurrency` (creates "Books settings" when `settingsId` is null).

- [ ] **Step 1: Failing test** `it("sets when e-invoices are offered")`: new document has `eInvoices` null; `setEInvoiceMode({ mode: "OFF" })` → `"OFF"`; then `"ALWAYS"` → `"ALWAYS"`.
- [ ] **Step 2:** `npx vitest run document-models/books-settings` → FAIL.
- [ ] **Step 3:** Add enum, field, input and operation to the schema and spec JSON (new module `e_invoices`), `npm run generate`, implement the reducer, add `setEInvoiceMode` to `data.ts`.
- [ ] **Step 4:** `npm run test:coverage && npm run tsc && npm run lint` → PASS.
- [ ] **Step 5: Commit** `feat(books-settings): when e-invoices are offered`.

### Task 4: EN 16931 layer

**Files:**
- Create: `editors/sektar/kit/einvoice/en16931.ts`
- Test: `editors/sektar/kit/einvoice/en16931.test.ts` (fixtures in `editors/sektar/kit/einvoice/fixtures.ts`: `germanDomestic()` Muster Software → Musterbau, 19 % S, hours `HUR`, IBAN, period; `swissOutOfScope()` Muster Software → Beispiel AG (CH, buyer vatId `CHE-123.456.789 MWST`), USD, category `O`; `creditNote()` with a preceding invoice). Fixtures are `InvoiceState` objects built from the model's initial state.

**Interfaces:** Consumes `InvoiceState`, `computeTotals` from `document-models/invoice`. Produces:

```ts
export type En16931Party = {
  name: string; id?: string /* BT-29/46 */; legalId?: { id: string; scheme?: string } /* BT-30/47 */;
  vatId?: string /* BT-31/48 */; taxNumber?: string /* BT-32 */;
  email?: string; endpoint?: { id: string; scheme: string } /* BT-34/49 */;
  address: { line1?: string; line2?: string; city?: string; postcode?: string; region?: string; country: string };
};
export type En16931Line = {
  id: string /* BT-126, "1".. */; name: string /* BT-153 */; note?: string; quantity: number; unitCode: string;
  netPrice: number /* BT-146 */; netAmount: number /* BT-131 */; vatCategory: "S" | "Z" | "E" | "AE" | "K" | "G" | "O";
  vatRate?: number /* absent for O */; accountingRef?: string /* BT-133 */; period?: { start?: string; end?: string };
};
export type En16931VatBreakdown = { category: En16931Line["vatCategory"]; rate?: number; taxable: number; tax: number; exemptionText?: string; exemptionCode?: string };
export type En16931Invoice = {
  number: string; typeCode: "380" | "381"; issueDate: string /* YYYY-MM-DD */; currency: string; vatCurrency?: string;
  dueDate?: string; deliveryDate?: string; period?: { start?: string; end?: string };
  notes: string[]; buyerReference?: string; orderReference?: string; contractReference?: string; projectReference?: string;
  preceding: { number: string; issueDate?: string }[];
  seller: En16931Party; buyer: En16931Party; lines: En16931Line[]; vat: En16931VatBreakdown[];
  payment: { meansCode?: string; meansText?: string; iban?: string; account?: string; accountName?: string; bic?: string; remittance?: string; terms?: string };
  totals: { lines: number; taxBasis: number; tax: number; taxInVatCurrency?: number; grand: number; prepaid: number; rounding: number; due: number };
};
export function toEn16931(state: InvoiceState): En16931Invoice;
```

- [ ] **Step 1: Failing tests:**
  - `maps a German domestic invoice`: `typeCode "380"`, `issueDate` = `issuedAt` date, seller `taxNumber "12/345/67890"`, line `unitCode "HUR"`, `vat[0]` `{ category: "S", rate: 19 }`, `totals` equal `computeTotals` (`lines`, `tax`, `grand`, `due`), `payment.iban` set (IBAN detected by `/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/` after removing spaces) and `meansCode "58"`.
  - `seller identified by tax number`: seller without `vatId` and `registrationId` → `seller.id === "12/345/67890"`.
  - `out of scope drops VAT ids`: `swissOutOfScope()` → `seller.vatId` and `buyer.vatId` undefined, `lines[0].vatRate` undefined, `vat[0].category "O"`, exemption text from `vatReasons`.
  - `credit note`: `typeCode "381"`, `preceding[0].number`.
  - `deterministic`: `toEn16931(s)` deep-equals a second call.
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/einvoice` → FAIL.
- [ ] **Step 3:** Implement `toEn16931`. VatCategory map: STANDARD S, ZERO_RATED Z, EXEMPT E, REVERSE_CHARGE AE, INTRA_COMMUNITY K, EXPORT G, OUTSIDE_SCOPE O. Totals from `computeTotals` only (no own arithmetic). Dates: ISO date part of the `DateTime`. Line ids "1", "2", … in order. `notes` = `[state.notes]` when set; `paymentTerms` → `payment.terms`. Empty strings become undefined.
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint`.
- [ ] **Step 5: Commit** `feat(einvoice): EN 16931 data from an invoice`.

### Task 5: CII XML (ZUGFeRD EN 16931)

**Files:**
- Create: `editors/sektar/kit/einvoice/cii.ts`, `editors/sektar/kit/einvoice/xml.ts` (`esc(text: string): string`)
- Test: `editors/sektar/kit/einvoice/cii.test.ts` (parse with `new DOMParser()` under `// @vitest-environment happy-dom`)

**Interfaces:** Consumes `En16931Invoice`. Produces `export function toCii(inv: En16931Invoice): string` (UTF-8 XML string with `<?xml version="1.0" encoding="UTF-8"?>`).

- [ ] **Step 1: Failing tests:**
  - `guideline`: `ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID` = `urn:cen.eu:en16931:2017`.
  - `header`: `ExchangedDocument/ID` = number, `TypeCode` 380, `IssueDateTime/DateTimeString[@format=102]` = `20261231` style.
  - `seller tax registrations`: `SellerTradeParty/SpecifiedTaxRegistration/ID[@schemeID="FC"]` = tax number; `[@schemeID="VA"]` when vatId; seller `ram:ID` when set.
  - `monetary summation`: `LineTotalAmount`, `TaxBasisTotalAmount`, `TaxTotalAmount[@currencyID]`, `GrandTotalAmount`, `TotalPrepaidAmount`, `DuePayableAmount` equal `totals` with 2 decimals; `ApplicableTradeTax` per `vat` entry with `CalculatedAmount`, `BasisAmount`, `CategoryCode`, `RateApplicablePercent` (omitted for O), `ExemptionReason`/`ExemptionReasonCode` when set.
  - `payment`: `SpecifiedTradeSettlementPaymentMeans/TypeCode` 58 and `PayeePartyCreditorFinancialAccount/IBANID`; non-IBAN account → `ProprietaryID`; `SpecifiedTradePaymentTerms/Description` and `DueDateDateTime`.
  - `escapes markup`: a line named `R&D <Phase 1> "Kiez" – Größe ✓` round-trips through DOMParser unchanged, no parsererror.
  - `vat currency total`: invoice currency USD, `vatCurrency` EUR → `TaxCurrencyCode` EUR and two `TaxTotalAmount` elements (USD and EUR).
  - `element order`: the order inside `ApplicableHeaderTradeAgreement`, `ApplicableHeaderTradeDelivery`, `ApplicableHeaderTradeSettlement` and `IncludedSupplyChainTradeLineItem` follows the Factur-X EN 16931 XSD sequence (assert the child element names list for the German fixture).
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/einvoice/cii.test.ts` → FAIL.
- [ ] **Step 3:** Implement `toCii` with template strings and `esc`, elements in XSD sequence order; omit empty elements. Optional XSD check: if a dev dependency with the official Factur-X 1.07 EN 16931 XSD can be added with a permissive licence (check `@stafyniaksacha/facturx` and similar on npm), add a test that writes the German fixture's XML to a temp file and runs `xmllint --noout --schema <xsd>`; skip the test when `xmllint` is missing. If no such package exists, record "XSD not checked" for the PR.
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint`.
- [ ] **Step 5: Commit** `feat(einvoice): ZUGFeRD CII XML, profile EN 16931`.

### Task 6: When e-invoices are offered, and format-aware checks

**Files:**
- Create: `editors/sektar/kit/einvoice/requirement.ts`
- Modify: `editors/sektar/kit/invoice.ts` (`invoiceChecks`, `blockers`)
- Test: `editors/sektar/kit/einvoice/requirement.test.ts`, `editors/sektar/kit/einvoice/checks.test.ts`

**Interfaces:** Consumes `EInvoiceMode` (books-settings barrel type), `InvoiceState`. Produces:

```ts
export type EInvoiceRules = "zugferd" | "peppol";
export type EInvoiceAction = "primary" | "secondary" | "hidden";
export function eInvoiceRequirement(
  state: Pick<InvoiceState, "direction" | "seller" | "buyer">,
  mode: EInvoiceMode | null | undefined,
): { rules: EInvoiceRules; action: EInvoiceAction };
export function invoiceChecks(state: InvoiceState, rules?: EInvoiceRules): Check[]; // default: eInvoiceRequirement(state, null).rules
```

Rules: `rules` = `"zugferd"` when `seller.country === "DE"`, else `"peppol"` (keeps today's behaviour for everyone else). `action`: `"hidden"` for `INCOMING` or mode `OFF`; `"primary"` for mode `ALWAYS`, or `AUTOMATIC`/null with seller and buyer both `DE`; otherwise `"secondary"`.

- [ ] **Step 1: Failing tests:** a table test over (seller, buyer, direction, mode) → expected `{ rules, action }`: DE→DE auto primary; DE→CH auto secondary; BE→BE auto `peppol` secondary; US→US auto `peppol` secondary; any INCOMING hidden; OFF hidden; ALWAYS primary. Checks tests with `rules: "zugferd"`:
  - seller with `taxNumber` only and 19 % lines → no "VAT number" error;
  - seller with none of vatId/registrationId/taxNumber → error `"The seller's VAT number or tax number is missing."` (section `parties`);
  - no due date and no terms, amount due > 0 → **error** (BR-CO-25), regardless of status;
  - no delivery date and no period → **warning** `"German invoices say when the service was delivered: add a delivery date or a period."`;
  - VAT number without country prefix → **error**;
  - none of the Peppol-only checks (buyer reference, Peppol address, attachment types) appear;
  - out-of-scope with VAT numbers → no warning (the mapping drops them).
  With `rules: "peppol"` the existing output is unchanged (snapshot today's results for the German fixture before editing, assert equal after).
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/einvoice` → FAIL.
- [ ] **Step 3:** Implement `eInvoiceRequirement`; add the `rules` parameter to `invoiceChecks` and branch only where the rules differ; `blockers(state, rules?)` passes it through.
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint`.
- [ ] **Step 5: Commit** `feat(einvoice): when Sektar offers e-invoices, and the German rules`.

### Task 7: ZUGFeRD PDF/A-3b

**Files:**
- Create: `editors/sektar/kit/einvoice/pdf.ts` (builder, no asset imports), `editors/sektar/kit/einvoice/pdf-assets.ts` (browser loader via `?url` imports + `fetch`), `editors/sektar/kit/einvoice/xmp.ts`, `editors/sektar/kit/einvoice/download.ts`, `editors/sektar/kit/einvoice/assets/{NotoSans-Regular.ttf,NotoSans-Bold.ttf,OFL.txt,sRGB.icc}`
- Modify: `package.json` (`pdf-lib`, `@pdf-lib/fontkit` as dependencies; `pnpm add`)
- Test: `editors/sektar/kit/einvoice/pdf.test.ts` (reads assets with `fs`)

**Interfaces:** Consumes `toEn16931`, `toCii`, print helpers `printedLine`, `LINE_HEADERS`, `invoiceFileName` from `../invoice-print.js`. Produces:

```ts
export type PdfAssets = { regular: Uint8Array; bold: Uint8Array; icc: Uint8Array };
export function buildZugferdPdf(state: InvoiceState, assets: PdfAssets): Promise<Uint8Array>; // pdf.ts
export function loadPdfAssets(): Promise<PdfAssets>;                                        // pdf-assets.ts
export async function downloadEInvoice(state: InvoiceState): Promise<void>;                   // download.ts: dynamic-imports pdf.ts + pdf-assets.ts, saveBlob(<invoiceFileName>.pdf)
export function downloadEInvoiceXml(state: InvoiceState): void;                               // download.ts: saveBlob(<invoiceFileName>.xml, "text/xml")
export function facturXXmp(meta: { title: string; producer: string; creator: string; created: Date }): string; // xmp.ts
```

- [ ] **Step 1: Failing tests** (German fixture, status `OPEN`):
  - `embeds factur-x.xml`: load with `PDFDocument.load`; the `EmbeddedFiles` name tree has `factur-x.xml`; its filespec has `/AFRelationship /Alternative`, `/F` and `/UF`; catalog `/AF` array references it; the embedded stream decodes to exactly `toCii(toEn16931(state))`.
  - `is marked PDF/A-3b and Factur-X`: catalog `/Metadata` XMP contains `<pdfaid:part>3</pdfaid:part>`, `<pdfaid:conformance>B</pdfaid:conformance>`, `<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>`, `<fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>`, the `pdfaExtension:schemas` block for the `fx` namespace; `/OutputIntents[0]` has `/S /GTS_PDFA1` and a `/DestOutputProfile` stream with `/N 3`; trailer `/ID` is an array of two strings; every font is embedded (`FontFile2` present).
  - `info matches xmp`: Info `/Title`, `/Producer`, `/CreationDate` correspond to the XMP `dc:title`, `pdf:Producer`, `xmp:CreateDate` (created = `issuedAt`).
  - `shows the invoice`: text from `pdfjs-dist/legacy/build/pdf.mjs` contains the invoice number, the buyer name and the formatted grand total as printed by `invoice-print.ts` helpers.
  - `breaks pages`: 40 lines → `getPageCount() > 1`, every text item's y within the page margins.
  - `deterministic`: two builds are byte-identical.
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/einvoice/pdf.test.ts` → FAIL.
- [ ] **Step 3:** Copy assets; `pnpm add pdf-lib @pdf-lib/fontkit`. Implement `buildZugferdPdf`: `PDFDocument.create({ updateMetadata: false })`, register fontkit, embed both fonts with `{ subset: true }`, A4 pages, draw in DeviceRGB, set Info (Title `Invoice <number>`, Producer/Creator `Sektar`, CreationDate/ModDate = `issuedAt`), attach the XML (`mimeType "text/xml"`, `afRelationship: AFRelationship.Alternative`, dates = `issuedAt`) and add the catalog `/AF` array if pdf-lib did not, write `/Metadata` (uncompressed XMP stream from `facturXXmp`), `/OutputIntents` with the ICC, trailer `/ID` from a SHA-256 of `<invoice id>|<number>` (first 16 bytes, twice; Web Crypto `crypto.subtle`, available in Node 24 and browsers). Layout: header (seller, "Invoice"/"Credit note", number, dates, period), buyer block, line table with the print columns, VAT breakdown, totals, payment (means, IBAN, BIC, reference, terms, due date), legal mentions (`vatReasons` text), notes, footer `This PDF contains an e-invoice (ZUGFeRD, EN 16931).`
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint`; `npm run build` succeeds and the e-invoice code sits in a lazily loaded chunk (check the build output names).
- [ ] **Step 5: Commit** `feat(einvoice): ZUGFeRD PDF/A-3b drawn in the browser`.

### Task 8: UI wiring

**Files:**
- Modify: `editors/sektar/components/invoice/SendActions.tsx`, `editors/sektar/components/invoice/InvoiceWorkspace.tsx` (panel title/text, `invoiceChecks(s, rules)`), `editors/sektar/components/InvoiceDetail.tsx` (badge `"{n} to fix for e-invoice"` when rules are zugferd, Peppol text otherwise), a books settings control in the invoices area (place it where the invoices list/workspace has its other controls; one select labelled `E-invoices` with `Automatic`/`Always`/`Off`, writing through `setEInvoiceMode`).
- Create: `editors/sektar/kit/einvoice/use-e-invoice-mode.ts`

**Interfaces:** Consumes Tasks 3, 6, 7. Produces `export function useEInvoiceMode(): { mode: EInvoiceMode | null; settingsId: string | null }` reading the first document from `useBooksSettingsDocumentsInSelectedDrive()` (books-settings barrel). If that hook returns nothing inside the Sektar app because the selected drive is not the Sektar drive, fall back to `useBookSettings()` from `kit/finance-index.ts` for `settingsId` and read the document with `useBooksSettingsDocumentById`.

- [ ] **Step 1:** `SendActions`: compute `{ rules, action }` from `eInvoiceRequirement(s, mode)`. When `action !== "hidden"`, render `Download e-invoice` (variant `primary` when `action === "primary"`, else `secondary`) and `XML only` (variant `ghost`). Both disabled when `s.status === "DRAFT"` (title `Issue the invoice first`) or `blockers(s, "zugferd").length > 0` (title `Fix what the e-invoice panel lists first`). Errors from `downloadEInvoice` show in the existing error slot.
- [ ] **Step 2:** `InvoiceWorkspace`: title `Ready for e-invoice` when `rules === "zugferd"`, explanatory line `Checked against EN 16931 and the German rules for e-invoices (ZUGFeRD).`; keep the Peppol wording for `rules === "peppol"`. Pass `rules` to `invoiceChecks`.
- [ ] **Step 3:** `InvoiceDetail` badge text per rules; settings control.
- [ ] **Step 4: Verify:** `npm run tsc && npm run lint && npm test` PASS. Start the app (`npm run connect` or the repo's usual dev command), create a DE→DE invoice with the `germanDomestic()` fixture data, issue it, click `Download e-invoice` and `XML only`; inspect the PDF with `pdfinfo` and `pdfdetach -list` (expect `factur-x.xml`) and the XML with `xmllint --noout`. If the app cannot be started in this environment, generate the same files from a vitest script into the scratchpad and say so.
- [ ] **Step 5: Commit** `feat(invoice): download e-invoices; e-invoice readiness; the E-invoices setting`.

### Task 9: Ship: PRs

- [ ] **Step 1:** Whole-branch checks in `sektar`: `npm run tsc`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build` → all PASS.
- [ ] **Step 2:** Push `docs/e-invoices` and open the docs PR: title `docs: e-invoices (planned)`; body: what the page promises, link to the sektar spec, "the `<Planned />` marks come off with the sektar PR's release".
- [ ] **Step 3:** Push `feat/e-invoices-zugferd` and open the code PR: title `feat: e-invoices (ZUGFeRD, EN 16931)`; body: page it follows (`docs/e-invoices.mdx`, docs PR link), spec and plan paths, what changed (model fields, setting, export, UI), the reactor-MCP note, and a test plan listing what ran and, unchecked, `veraPDF PDF/A-3b validation` and `EN 16931 schematron (Mustang or KoSIT)` (need Java, not run here), plus `XSD check` if it was not done.
