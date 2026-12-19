# VAT Country Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The books get a VAT country (Germany or Belgium to start) that decides the rates offered on invoice lines, a new line's rate, the New invoice form's first rate, the VAT worked out on expenses and the legal mention presets; rates stay editable in Settings → VAT.

**Architecture:** Two optional fields and one operation on books-settings v1; a pure country table and profile function in `editors/sektar/kit/vat.ts`; a shared books-settings hook; consumers read the profile. Docs page first in `sektar-marketing-site`.

**Tech Stack:** TypeScript (nodenext, strict), React, Powerhouse document models (`ph-cli generate`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-vat-country-design.md` (read it first).

## Global Constraints

- Branch `feat/vat-country` (stacked on `feat/e-invoices-zugferd`); docs branch `docs/vat` (stacked on `docs/e-invoices`).
- Model changes: edit `document-models/books-settings/books-settings.json` and `specs/books-settings.json` identically, `v1/schema.graphql`, regenerate only this model (`ph-cli generate doc --dir document-models/books-settings`; create an empty `gen/<module>` dir first if the generator needs it), revert unrelated generator drift and `powerhouse.manifest.json`, reducers in `src/`, tests; no version bump.
- Existing files keep their current formatting (change only needed lines); new files formatted with `npx oxfmt <files>`; lint touched files; relative imports end in `.js`; document-model symbols only from barrels; reducer coverage ≥ 95 % (`npm run test:coverage`).
- No real personal or business data (names, tax numbers, client names) in committed files.
- Countries and rates exactly: Germany `DE` rates `[19, 7]`; Belgium `BE` rates `[21, 12, 6]`; null/unknown country → Belgium; the first rate is the standard rate.
- German legal mentions exactly (code, text): `VATEX-EU-AE` "Reverse charge: the recipient is liable for the VAT (§ 13b UStG)"; `VATEX-EU-IC` "Tax-free intra-Community supply (§ 4 Nr. 1b, § 6a UStG)"; `VATEX-EU-G` "Tax-free export delivery (§ 4 Nr. 1a, § 6 UStG)"; `VATEX-EU-O` "Not taxable in Germany: the place of supply is abroad (§ 3a Abs. 2 UStG)"; EXEMPT `""` "VAT exempt (§ 4 UStG)"; EXEMPT `""` "No VAT charged under the small-business rule (§ 19 UStG)".
- UI copy: settings tab label `VAT`, field labels `Country` and `Rates`, hint "Separate rates with commas; the first is the standard rate.", action `Use the country's rates`.

## Review Focus

1. **Existing books without a VAT country** must behave exactly as today (Belgian rates, Belgian texts, 21 % expense VAT) → Task 3 test `belgium matches today's presets`.
2. **Custom rates in another order** (`[7, 19]`) → standard is 7 → Task 3 test `custom rates`.
3. **An existing line whose rate isn't in the list** (21 % line on German books) must keep showing its rate in the line's choices → Task 3 test `rate options keep the current rate`, used by Task 4.
4. **Bad rate input** (`19, 19`, `abc`, `-1`, `100`, empty list) → rejected by the reducer and by the settings form → Task 2 error tests, Task 3 `parseRates` tests.
5. **Gross amounts on expenses** (`119` at 19 → `19.00`, `107` at 7 → `7.00`, `121` at 21 → `21.00`) → Task 3 test `vat from gross`.

---

### Task 1: User docs page (sektar-marketing-site)

**Files:** Create `docs/vat.mdx`; modify `lib/docs.ts`, `docs/GAPS.md` (in `../sektar-marketing-site`, branch `docs/vat`).

**Interfaces:** Produces page slug `vat`, title `# VAT`.

- [ ] **Step 1:** Read `docs/README.md` and `docs/e-invoices.mdx` (voice, header comment, `<Planned />`).
- [ ] **Step 2: Write the page**: what the VAT country decides (rates on invoice lines, the rate a new line starts with, the New invoice form, VAT on new expenses, legal mentions for lines without VAT); the two countries and their rates; Settings → VAT (`Country`, `Rates`, the hint, `Use the country's rates`); existing invoices and expenses keep their rates and texts; what's not covered (rates that change over time, OSS, other countries). Every behaviour sentence ends with `<Planned />`. Header comment: planned on 2026-12-19 from `docs/superpowers/specs/2026-12-19-vat-country-design.md` in sektar.
- [ ] **Step 3:** GAPS.md rows in the existing format; `lib/docs.ts` entry like its neighbours (`preliminary: true`).
- [ ] **Step 4:** `pnpm test`, `pnpm lint`, `pnpm typecheck` pass.
- [ ] **Step 5: Commit** `docs: VAT country page, planned`.

### Task 2: books-settings: `vatCountry`, `vatRates`, `SET_VAT`

**Files:** Modify both spec JSONs, `document-models/books-settings/v1/schema.graphql`, new reducer in `v1/src/reducers/` (module `vat`), `editors/sektar/kit/data.ts`; regenerated `gen/`. Test: `document-models/books-settings/v1/tests/vat.test.ts`.

**Interfaces:** Produces:
- `BooksSettingsState.vatCountry: String` ("ISO 3166-1 alpha-2 country whose VAT rules the books follow; null means BE"), `vatRates: [Float!]` ("The VAT rates offered, the standard rate first; null means the country's rates"); initial values null.
- `input SetVatInput { country: String!, rates: [Float!] }` → `actions.setVat({ country, rates })`. Errors `InvalidVatCountry`, `InvalidVatRates`.
- `setVat(drive: DocumentDriveDocument, settingsId: string | null, country: string, rates: number[] | null): Promise<string>` in `kit/data.ts`, same shape as `setEInvoiceMode`.

- [ ] **Step 1: Failing tests** in `vat.test.ts`: `sets the country and rates` (`setVat({ country: "de", rates: [19, 7] })` → `vatCountry "DE"`, `vatRates [19, 7]`); `null rates use the country's` (`rates: null` → `vatRates null`); `rejects a bad country` (`"Germany"`, `""` → operation error `InvalidVatCountry`, state unchanged); `rejects bad rates` (`[]`, `[-1]`, `[100]`, `[19, 19]` → `InvalidVatRates`, state unchanged). Use the operation-error pattern of the repo's existing reducer tests.
- [ ] **Step 2:** `npx vitest run document-models/books-settings` → FAIL.
- [ ] **Step 3:** Schema + spec JSON + generate + reducer (country trimmed and upper-cased, must match `/^[A-Z]{2}$/`; rates: each finite, ≥ 0 and < 100, unique, non-empty when given) + `setVat`. Update existing tests that assert the full initial state.
- [ ] **Step 4:** `npm run test:coverage`, `npm run tsc`, lint touched files → PASS.
- [ ] **Step 5: Commit** `feat(books-settings): the VAT country and rates`.

### Task 3: VAT profile (kit)

**Files:** Create `editors/sektar/kit/vat.ts`, `editors/sektar/kit/vat.test.ts`, `editors/sektar/kit/use-books-settings.ts`, `editors/sektar/kit/use-vat-profile.ts`. Modify `editors/sektar/kit/einvoice/use-e-invoice-mode.ts` to use the shared hook (its tests keep passing).

**Interfaces:** Consumes `BooksSettingsState` (books-settings barrel), `VatCategory` (invoice barrel), `useBookSettings` (`kit/finance-index.ts`), `useBooksSettingsDocumentById`. Produces:

```ts
export type VatPreset = { code: string; text: string };
export type VatProfile = { country: string; rates: readonly number[]; standard: number; mentions: (category: VatCategory) => readonly VatPreset[] };
export const VAT_COUNTRIES: readonly { country: "DE" | "BE"; label: string; rates: readonly number[] }[]; // [Germany, Belgium]
export function vatProfile(settings: { vatCountry?: string | null; vatRates?: readonly number[] | null } | null | undefined): VatProfile;
export function rateOptions(rates: readonly number[], current: number | null | undefined): number[];
export function vatFromGross(gross: number, rate: number): number; // round to cents
export function parseRates(input: string): number[] | null; // "19, 7" → [19, 7]; "" → null; throws Error("…") on anything else invalid
// use-books-settings.ts
export function booksSettingsState(bookSettings: { documentId: string | null } | undefined, doc: { state: { global: BooksSettingsState } } | undefined): { state: BooksSettingsState | null; settingsId: string | null; loading: boolean };
export function useBooksSettingsState(): ReturnType<typeof booksSettingsState>;
// use-vat-profile.ts
export function useVatProfile(): VatProfile & { loading: boolean; settingsId: string | null; vatCountry: string | null; vatRates: number[] | null };
```

- [ ] **Step 1: Failing tests** in `vat.test.ts`:
  - `belgium by default`: `vatProfile(null)` and `vatProfile({ vatCountry: "FR" })` → country `BE`, rates `[21, 12, 6]`, standard 21.
  - `germany`: `vatProfile({ vatCountry: "DE" })` → rates `[19, 7]`, standard 19.
  - `custom rates`: `{ vatCountry: "DE", vatRates: [7, 19] }` → rates `[7, 19]`, standard 7.
  - `belgium matches today's presets`: for every `VatCategory`, `vatProfile(null).mentions(c)` deep-equals `VATEX_PRESETS[c]` from `./invoice.js` (same entries, same order).
  - `german mentions`: `vatProfile({ vatCountry: "DE" }).mentions(c)` = the EU entries of today's presets (those without Belgian law references) followed by the German entries from the Global Constraints, per category; no text contains `W.btw`.
  - `rate options keep the current rate`: `rateOptions([19, 7], 21)` → `[19, 7, 21]`; `rateOptions([19, 7], 7)` → `[19, 7]`; `rateOptions([19, 7], null)` → `[19, 7]`.
  - `vat from gross`: `vatFromGross(119, 19)` 19; `vatFromGross(107, 7)` 7; `vatFromGross(121, 21)` 21; `vatFromGross(10, 19)` 1.6.
  - `parseRates`: `"19, 7"` → `[19, 7]`; `" 7.5 ,19 "` → `[7.5, 19]`; `""` → null; `"abc"`, `"19, 19"`, `"-1"`, `"100"` → throws.
  - `booksSettingsState`: index not answered → loading; `documentId: null` → not loading, state null; id but doc not open → loading; doc open → state.
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/vat.test.ts` → FAIL.
- [ ] **Step 3:** Implement. EU entries = today's `VATEX_PRESETS` entries without a Belgian law reference (`W.btw`, `BTW`, `Autoliquidation`); Belgium's own = the rest, in today's order, so `mentions` for BE reproduces today exactly. Leave `VATEX_PRESETS` in `invoice.ts` for now (Task 4 removes it).
- [ ] **Step 4:** Tests PASS (incl. `editors/sektar/kit/einvoice`); `npm run tsc`; lint touched files.
- [ ] **Step 5: Commit** `feat(vat): the VAT profile of the books`.

### Task 4: Wire the profile in, and Settings → VAT

**Files:** Modify `editors/sektar/components/invoice/LineEditor.tsx` (~33-38), `hosts/connect/routes/-shared/forms.tsx` (~69, ~246), `editors/sektar/components/ExpenseDetail.tsx` (~326), `editors/sektar/components/invoice/InvoiceSections.tsx` (~34, ~475), `editors/sektar/kit/invoice.ts` (remove `VATEX_PRESETS` and move the Task 3 compat test to compare against a frozen copy or drop it if no longer meaningful — keep the BE-equality assertion against literal expected entries). Create `hosts/connect/routes/_app/settings/vat.tsx`.

**Interfaces:** Consumes Task 2 `setVat`, Task 3 `useVatProfile`, `vatProfile`, `rateOptions`, `vatFromGross`, `parseRates`, `VAT_COUNTRIES`.

- [ ] **Step 1:** LineEditor: offered rates = `rateOptions(profile.rates, line.vatRate)`; a new line starts with the last line's category and rate, else `{ vatCategory: "STANDARD", vatRate: profile.standard }` (make the existing default helper take `standard` as a parameter and test it). forms.tsx: the first line's `vatRate` = `profile.standard`. ExpenseDetail: `vatAmount: vatFromGross(Number(amount), profile.standard)`. InvoiceSections: presets = `profile.mentions(category)`.
- [ ] **Step 2:** Settings tab `vat.tsx` modelled on `settings/e-invoices.tsx`: `createFileRoute("/_app/settings/vat")`, `staticData: { settings: { label: "VAT", order: 52 } }`; while `loading` show the existing loading line; `Country` select from `VAT_COUNTRIES` (current: `vatCountry ?? "BE"`); `Rates` input prefilled with the profile's rates joined by ", ", the hint text, saved on blur/submit via `parseRates` + `setVat(drive, settingsId, country, rates)` (show the parse error inline, don't write); changing the country writes `setVat(drive, settingsId, country, null)`; `Use the country's rates` writes rates null.
- [ ] **Step 3:** `npx vitest run editors/sektar/kit`, `npm run tsc`, lint touched files, full `npm test`, `npm run build` → PASS.
- [ ] **Step 4: Commit** `feat(vat): the books' VAT country decides rates, mentions and expense VAT`.

### Task 5: Ship

- [ ] **Step 1:** Whole-branch checks (tsc, test:coverage, build); private-data grep on added lines.
- [ ] **Step 2:** Push `docs/vat`, open docs PR (base `docs/e-invoices`, title `docs: VAT country (planned)`).
- [ ] **Step 3:** Push `feat/vat-country`, open code PR (base `feat/e-invoices-zugferd`, title `feat: the books' VAT country (Germany, Belgium)`), naming the page, spec and plan, test plan with the UI click-through unchecked.
