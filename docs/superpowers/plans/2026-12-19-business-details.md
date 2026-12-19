# Business Details — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings → Business holds your business details, which new invoices and "Use them" take; the VAT profile defaults to the business country.

**Architecture:** One nullable `business` object and `SET_BUSINESS` on books-settings v1; pure helpers in `editors/sektar/kit/business.ts`; consumers in the New invoice form and the seller editor; a settings tab.

**Tech Stack:** TypeScript (nodenext, strict), React, Powerhouse document models, vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-business-details-design.md`.

## Global Constraints

- Branch `feat/business-details` on `feat/vat-country`; docs branch `docs/business` on `docs/vat` (repo `../sektar-marketing-site`).
- Model changes as in the VAT work (see commit 8854918): both spec JSONs identical, `v1/schema.graphql`, regenerate only books-settings (create an empty `gen/<module>` dir first if the generator needs it), revert unrelated drift and `powerhouse.manifest.json`, reducers + tests, no version bump.
- Existing files keep their formatting; new files `npx oxfmt`; lint touched files; relative imports `.js`; barrels; reducer coverage ≥ 95 %.
- No personal or business data: fixtures use made-up names, `12/345/67890`, `DE123456789`, example IBAN `DE89 3704 0044 0532 0130 00`.
- UI copy: tab `Business`; groups `Business`, `Tax`, `Bank`; field labels `Name`, `Street`, `Address line 2`, `Postcode`, `City`, `Region`, `Country`, `VAT number`, `Tax number`, `Company number`, `Email`, `Phone`, `IBAN`, `BIC`, `Account holder`.

## Review Focus

1. **Books without business details** behave exactly as today (last-invoice copy) → Task 3 test `falls back to the last invoice`.
2. **Partly filled business** (name only) → used, empty fields don't overwrite with blanks on the invoice → Task 3 test.
3. **IBAN with spaces / lower case** → stored normalised; printed on the invoice as today's formatting does → Task 2 + Task 3 tests.
4. **A new invoice that already has payment instructions** keeps them → Task 3 test.
5. **VAT default**: no VAT country + business DE → German rates; VAT country BE + business DE → Belgian (explicit wins) → Task 3 tests.

---

### Task 1: Docs page (sektar-marketing-site)

- [ ] `docs/business.mdx` (what you enter in Settings → Business, the groups and labels, that new invoices and "Use them" take it, the bank details as payment instructions on new invoices, the VAT default, existing invoices unchanged, what's not covered), every behaviour `<Planned />`; GAPS.md rows; `lib/docs.ts` entry (`preliminary: true`); `pnpm test`, `pnpm lint`, `pnpm typecheck`; commit `docs: business details page, planned`.

### Task 2: books-settings `business` + `SET_BUSINESS`

**Interfaces (produces):** `BooksSettingsState.business: BusinessDetails | null` (fields per spec goal 1, each `String` nullable); `input SetBusinessInput` (same fields, all optional); `actions.setBusiness(input)`; error `InvalidBusinessCountry`; `setBusiness(drive, settingsId, patch: SetBusinessInput): Promise<string>` in `kit/data.ts` using the shared books-settings create.

- [ ] Failing tests `v1/tests/business.test.ts`: sets fields; omitted keeps; null and blank clear; `"de"` → `"DE"`; `"Germany"` → error, state unchanged; VAT id `"de 123 456 789"` → `"DE123456789"`; IBAN `"de89 3704 0044 0532 0130 00"` → `"DE89370400440532013000"`; tax number kept as typed (trimmed). Implement; checks; commit `feat(books-settings): your business details`.

### Task 3: Using the business details

**Files:** create `editors/sektar/kit/business.ts` + test; modify `editors/sektar/kit/vat.ts` (`vatProfile` takes the business country as default), `editors/sektar/kit/use-vat-profile.ts`, `hosts/connect/routes/-shared/forms.tsx` (New invoice `us`), `editors/sektar/kit/data.ts` (`createInvoice` sets payment instructions from the business when given and the invoice has none), `editors/sektar/components/invoice/PartyEditor.tsx` ("Use them").

**Interfaces:**
```ts
export function businessParty(b: BusinessDetails | null | undefined): SetSellerInput | null; // null when no name
export function businessPayment(b: BusinessDetails | null | undefined): { meansCode: "58"; account: string; bic: string | null; accountName: string | null } | null; // null without IBAN
export function useBusiness(): { business: BusinessDetails | null; loading: boolean };
// vat.ts: vatProfile(settings) uses settings.vatCountry ?? (business country if DE/BE) ?? BE
```
- [ ] Failing tests: `businessParty` maps every field, null without name, omits empty fields; `businessPayment` null without IBAN; `vatProfile` defaults (Review Focus 5); a pure helper for "who are we" (`ourDetails(business, lastInvoiceParty)`) prefers the business, falls back to the last invoice. Wire the consumers; checks; `npm run build`; commit `feat: new invoices take your business details`.

### Task 4: Settings → Business

- [ ] `hosts/connect/routes/_app/settings/business.tsx` (order 5, modelled on `settings/vat.tsx`: loading guard, busy state, per-field save on blur via `setBusiness`, inline error for the country); checks; commit `feat(settings): your business details`.

### Task 5: Ship

- [ ] Checks; private-data grep on added lines (incl. `/home/`); squash; push to `origin` and the fork; PRs upstream and in the fork (code base `feat/vat-country`, docs base `docs/vat`).
