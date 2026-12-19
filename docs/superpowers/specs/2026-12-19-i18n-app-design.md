# Sektar in English and German (stage 1: foundation, settings, invoices)

Date: 2026-12-19. Status: approved. Fork-only (web3-berlin/sektar).

## Intent

Sektar is English-only: every text is written into the code, and dates and
numbers use fixed British/Irish formats. German businesses and associations
should be able to use Sektar in German, and more languages should only need
translation files. Stage 1 lays the foundation and translates Settings and
everything around invoices. Stage 2 translates the remaining screens; stage 3
makes the documents (printed invoice, e-invoice PDF) follow the client's
language.

## Goals

1. **Foundation**: i18next + react-i18next; one JSON file per language and
   area (`editors/sektar/i18n/locales/<lang>/<area>.json`); a language
   registry (`en` English, `de` Deutsch); adding a language = adding files and
   one registry entry. Languages load lazily, English is bundled as fallback.
2. **Language choice**: Settings → Language (`Language` / `Sprache`), stored
   per browser (`localStorage` key `sektar.language`), default: the first of
   the browser's languages Sektar supports, else English. The page's `lang`
   attribute follows it.
3. **Formats**: dates, times and numbers follow the app language (`de-DE`,
   `en-GB`); the fixed `en-GB`/`en-IE`/`nl-BE` formats on screen go through
   one locale helper. Printed documents keep their current formats (stage 3).
4. **Translated in stage 1**: the Settings pages (Currency, E-invoices, VAT,
   Language and the settings frame), the invoice screens
   (`editors/sektar/components/invoice/*`, `InvoiceDetail`), the readiness
   check messages, the e-invoice button titles and notes, and the invoice
   parts of the New invoice form.
5. **Quality gates**: a test that every key exists in every language and no
   value is empty; a test that no translated component still renders an
   English literal for the covered keys (spot checks).

## Non-goals (stage 1)

- Other screens (stage 2); printed invoice / e-invoice PDF language (stage 3);
  the Powerhouse Connect frame (not in this repo); user data (names, notes,
  line descriptions) is never translated.

## Constraints

- No build-plugin changes (ph-cli owns the build): runtime-only libraries.
  Pin `i18next` and `react-i18next` exactly.
- Existing files keep their formatting (only changed lines); new files oxfmt;
  relative imports `.js`; barrels; tests with vitest.
- German register: formal "Sie" *(call)*. Glossary (binding): Invoice →
  Rechnung; Credit note → Gutschrift; Draft → Entwurf; Issue → Ausstellen;
  Open → Offen; Paid → Bezahlt; Void → Storniert; Due date → Fälligkeitsdatum;
  Payment terms → Zahlungsbedingungen; Delivery date → Leistungsdatum; Period
  → Leistungszeitraum; Seller → Verkäufer; Buyer → Käufer; Line → Position;
  Quantity → Menge; Unit price → Einzelpreis; Amount → Betrag; VAT → USt.;
  VAT number → USt-IdNr.; Tax number → Steuernummer; Legal mention →
  Rechtlicher Hinweis; Payment means → Zahlungsart; Account → Konto; Settings
  → Einstellungen; Currency → Währung; VAT rates → Steuersätze; Standard rate →
  Regelsteuersatz; Exchange rate → Wechselkurs; Download e-invoice →
  E-Rechnung herunterladen; XML only → Nur XML; Ready for e-invoice → Bereit
  für die E-Rechnung; Print → Drucken; Expenses → Ausgaben; Contacts →
  Kontakte.
- No personal or business data in committed files.
- Stacked on `feat/vat-country`; PR only in the fork.

## Approaches

| | What | Trade-off |
|---|---|---|
| **i18next (chosen)** | Runtime library, JSON per language | No build changes; widely known; extraction tools exist |
| Lingui | Compile-time macros | Smaller runtime, but needs a build plugin ph-cli doesn't expose |
| Own dictionary | Typed object per language | No dependency; plurals, interpolation and lazy loading by hand |

## Left to the builder

Key naming inside an area (`area.section.key`), how the settings frame shows
the tab label, the exact German wording beyond the glossary (plain, formal,
short; a German speaker reviews it in the PR).
