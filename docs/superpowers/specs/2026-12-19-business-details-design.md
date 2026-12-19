# Your business details in Settings

Date: 2026-12-19. Status: approved.

## Intent

Sektar has no place for your own business details. A new invoice copies "your
details" from the seller of your most recent outgoing invoice (the finance
index's `our_party`), and so does the seller editor's "Use them". On fresh
books, or after a move, they are wrong until fixed by hand on an invoice. The
books get one place for them: **Settings → Business**.

## Goals

1. **Model**: books-settings v1 gets `business` (nullable) with `name`,
   `street`, `additionalStreet`, `postalCode`, `city`, `region`, `country`
   (ISO 3166-1 alpha-2), `vatId`, `taxNumber`, `registrationId`,
   `registrationScheme`, `email`, `phone`, `iban`, `bic`, `accountName`; one
   operation `SET_BUSINESS` (every input field optional: omitted keeps, null or
   blank clears). Normalisation like the invoice party: country and VAT id
   upper-cased, VAT id and IBAN without spaces, tax number kept as typed
   (trimmed). Error `InvalidBusinessCountry` for a country that isn't two
   letters.
2. **Settings → Business** tab (label `Business`, order 5): the fields above in
   three groups (Business, Tax, Bank), saved per field on blur.
3. **The one source**: the New invoice form and the seller editor's
   `Use them` take your details from the business settings when they hold a
   name; otherwise they fall back to today's copy from the last invoice. A new
   invoice also gets the bank details as payment instructions (credit
   transfer, code 58, when an IBAN is set) unless it already has some.
4. **VAT default**: when the books have no VAT country and the business
   country is one Sektar knows (DE, BE), the VAT profile follows the business
   country.
5. **Existing invoices are not changed.**
6. **Docs first**: page `business` in `sektar-marketing-site/docs`, marked
   `<Planned />`, GAPS.md rows.

## Non-goals

- A logo, several businesses per books, letterhead layout, contact person.

## Constraints

- Same rules as the VAT work: spec JSONs edited identically, one model
  regenerated, reducers and tests, no version bump; the shared books-settings
  create in `kit/data.ts`; existing files keep their formatting; new files
  oxfmt; no personal or business data in committed files (fixtures use
  made-up values).
- Stacked on `feat/vat-country` (docs on `docs/vat`); PRs upstream and in the
  fork.

## Approaches

| | What | Trade-off |
|---|---|---|
| **Books settings (chosen)** | `business` on the books' settings document | Shared by everyone on the books, synced, same pattern as VAT |
| A contact marked "us" | Reuse the contact model | Contacts mix clients and suppliers; no bank fields; a second place to look |
| Keep copying from the last invoice | No change | Wrong on fresh books and after a move |
