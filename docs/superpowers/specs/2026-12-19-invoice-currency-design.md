# Choosing the currency when you create an invoice

Date: 2026-12-19. Status: approved. Small change.

## Intent

An invoice's currency can already be changed while it is a draft (the invoice
editor's Currency section; locked once issued), but the New invoice form has no
currency field and every new invoice starts in euros, whatever the books' main
currency is. You should choose the currency when you create the invoice, with
a sensible default.

## Design

- The New invoice form gets a **Currency** select (`Currency` / `Währung`),
  listing the same currencies as the invoice editor (`CURRENCIES`), plus the
  current value if it isn't in the list.
- **Default**, in this order: the currency of your most recent outgoing invoice
  to the chosen client; otherwise the books' main currency (Settings →
  Currency); otherwise EUR. Choosing another client updates the default unless
  you have picked a currency yourself in this form.
- `createInvoice` sets the chosen currency on the new invoice whenever it
  differs from the model's initial currency (today it only does so for
  non-EUR values).
- Drafts stay editable as today; issued invoices stay locked.
- New labels in English and German (`invoice.json`), formal "Sie".

## Non-goals

Changing the currency of an issued invoice (that needs a correction: credit
note and new invoice); per-client stored default currency.

## Approaches

| | What | Trade-off |
|---|---|---|
| **Select with a derived default (chosen)** | Default from the client's last invoice, then the books' currency | Right most of the time, no new data |
| Default only from the books' currency | Simpler | A client who always pays in USD needs a change every time |
| Store a currency on the contact | Explicit | A model change and a second place to maintain |
