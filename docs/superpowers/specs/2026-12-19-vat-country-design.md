# VAT country: rates and legal mentions per country

Date: 2026-12-19. Status: approved.

## Intent

Sektar's VAT is Belgian: invoice lines offer 21 %, 12 % and 6 % and start at
21 %, the New invoice form starts at 21 %, expenses work their VAT out at 21 %,
and the legal mentions for invoices without VAT cite Belgian law. A German
business needs 19 % and 7 % and German legal mentions (UStG). The books get a
VAT country that decides all of this, with rates you can still edit.

## Goals

1. **Setting.** Books settings get `vatCountry` (ISO 3166-1 alpha-2; null means
   Belgium, so existing books behave as today) and `vatRates` (null means the
   country's rates; the first rate is the standard rate). One operation,
   `SET_VAT`.
2. **Countries.** Germany: 19, 7 (standard 19). Belgium: 21, 12, 6 (standard
   21). A small table in the editor kit; adding a country is one entry.
3. **Settings → VAT** tab (next to Currency and E-invoices): a country select
   and the rates, prefilled from the country and editable.
4. **Where it applies:** the rates an invoice line offers; the rate a new line
   starts with (the last line's, otherwise the standard rate); the first line
   of the New invoice form; the VAT worked out on a new expense
   (`amount × rate / (100 + rate)` at the standard rate); the legal mention
   presets for lines without VAT.
5. **Legal mentions.** The EU-wide presets stay for every country; each
   country adds its own. Belgium keeps today's Belgian entries. Germany adds:

   | Category | VATEX | Text |
   |---|---|---|
   | REVERSE_CHARGE | VATEX-EU-AE | Reverse charge: the recipient is liable for the VAT (art. 196 Council Directive 2006/112/EC) |
   | REVERSE_CHARGE | VATEX-EU-AE | Reverse charge within Germany: the recipient is liable for the VAT (§ 13b UStG) |
   | INTRA_COMMUNITY | VATEX-EU-IC | Tax-free intra-Community supply (§ 4 Nr. 1b, § 6a UStG) |
   | EXPORT | VATEX-EU-G | Tax-free export delivery (§ 4 Nr. 1a, § 6 UStG) |
   | OUTSIDE_SCOPE | VATEX-EU-O | Not taxable in Germany: the place of supply is abroad (§ 3a Abs. 2 UStG) |
   | EXEMPT | (none) | VAT exempt (§ 4 UStG) |
   | EXEMPT | (none) | No VAT charged under the small-business rule (§ 19 UStG) |

6. **Docs first.** A page `vat` in `sektar-marketing-site/docs`, marked
   `<Planned />`, with GAPS.md rows; the code PR names it.

## Non-goals

- Changing existing invoices or expenses (their rates and texts stay).
- Rates that change over time; other EU countries' rates for selling to
  consumers (OSS); more countries than Germany and Belgium.

## Constraints

- Same rules as the e-invoice work: model changes via the spec JSON (both
  copies), `schema.graphql`, regenerate one model, reducers and tests, no
  version bump; existing files keep their formatting, new files oxfmt;
  document-model symbols from barrels; relative imports with `.js`; reducer
  coverage ≥ 95 %.
- No real personal or business data in committed files.
- Stacked on `feat/e-invoices-zugferd` (both change books-settings); docs
  stacked on `docs/e-invoices`.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A (chosen)** | A VAT country in settings decides rates, legal mentions and expense VAT; rates editable | One choice fixes everything; a small country table to maintain |
| B | Only a list of rates in settings | Smaller; Belgian legal mentions and 21 % expense VAT stay wrong for German books |

## The how *(calls)*

- `editors/sektar/kit/vat.ts`: the country table and `vatProfile(settings)`
  (country, rates, standard rate, `mentions(category)` = EU presets + the
  country's); unknown or null country → Belgium.
- A hook reading the books settings the way `useEInvoiceMode` does, with a
  loading state; consumers use the profile.
- `SET_VAT` validates: country is two capital letters; each rate is
  ≥ 0 and < 100; rates unique; a given list is not empty.
- Settings tab `hosts/connect/routes/_app/settings/vat.tsx`, label `VAT`,
  order 52; rates entered as a comma-separated list; a "Use the country's
  rates" action resets them.
