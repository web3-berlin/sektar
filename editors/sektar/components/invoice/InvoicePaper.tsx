// The invoice as the customer reads it: a sheet with both parties, the
// dates, the lines (re-billed costs with what they cost and the rate), the
// VAT breakdown and its legal mentions, the totals and how to pay. It reads
// the document only, so the preview pane and the side panels share it.
import {
  computeTotals,
  findRate,
  originalRate,
  type InvoiceParty,
  type InvoiceState,
} from "document-models/invoice";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { appLocale } from "../../i18n/index.js";
import { fmtDate, money } from "../../kit/format.js";
import {
  formatAccount,
  meansLabel,
  unitLabel,
  vatCategory,
} from "../../kit/invoice.js";
import { cx } from "../../kit/ui.js";

const fmtRate = (n: number) => String(Number(n.toFixed(6)));

function PartyBlock({ title, party, seller }: { title: string; party: InvoiceParty; seller?: boolean }) {
  const { t } = useTranslation("invoice");
  const city = [party.postalCode, party.city].filter(Boolean).join(" ");
  return (
    <div className="sk-inv-paper__party">
      <div className="sk-inv-paper__eyebrow">{title}</div>
      <div className="sk-inv-paper__party-name">{party.name ?? <span className="sk-inv-paper__missing">{t("paper.name")}</span>}</div>
      {party.street && <div>{party.street}</div>}
      {party.additionalStreet && <div>{party.additionalStreet}</div>}
      {(city || party.region) && <div>{[city, party.region].filter(Boolean).join(", ")}</div>}
      {party.country && <div>{regionName(party.country)}</div>}
      {party.vatId && <div className="sk-inv-paper__id">{t("party.vatShort", { id: party.vatId })}</div>}
      {seller && party.taxNumber && <div className="sk-inv-paper__id">{t("paper.taxNo", { id: party.taxNumber })}</div>}
      {party.registrationId && party.registrationId !== party.vatId && (
        <div className="sk-inv-paper__id">{t("paper.companyNo", { id: party.registrationId })}</div>
      )}
      {party.email && <div className="sk-inv-paper__id">{party.email}</div>}
    </div>
  );
}

function regionName(code: string): string {
  try {
    return new Intl.DisplayNames([appLocale()], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function InvoicePaper({ state, className }: { state: InvoiceState; className?: string }) {
  const { t: tr } = useTranslation("invoice");
  const t = computeTotals(state);
  const cur = state.currency;
  const credit = state.kind === "CREDIT_NOTE";
  const toVat = state.vatCurrency ? findRate(state.exchangeRates, cur, state.vatCurrency) : null;
  const meta: [string, ReactNode][] = [
    [credit ? tr("paper.creditNoteNo") : tr("paper.invoiceNo"), state.number ?? <span key="n" className="sk-inv-paper__missing">{tr("paper.onIssue")}</span>],
    [tr("paper.date"), state.issuedAt ? fmtDate(state.issuedAt) : <span key="d" className="sk-inv-paper__missing">{tr("paper.onIssue")}</span>],
  ];
  if (state.deliveredAt) meta.push([tr("paper.delivery"), fmtDate(state.deliveredAt)]);
  if (state.period?.start || state.period?.end)
    meta.push([tr("paper.period"), `${fmtDate(state.period.start)} – ${fmtDate(state.period.end)}`]);
  if (state.dueAt) meta.push([tr("paper.due"), fmtDate(state.dueAt)]);
  if (state.references.buyerReference) meta.push([tr("paper.yourReference"), state.references.buyerReference]);
  if (state.references.orderReference) meta.push([tr("paper.order"), state.references.orderReference]);
  if (state.references.contractReference) meta.push([tr("paper.contract"), state.references.contractReference]);
  if (state.references.projectReference) meta.push([tr("paper.project"), state.references.projectReference]);

  return (
    <article className={cx("sk-inv-paper", className)} aria-label={tr("paper.preview")}>
      <header className="sk-inv-paper__head">
        <div>
          <div className="sk-inv-paper__seller">{state.seller.name ?? tr("paper.yourCompany")}</div>
          <h1 className="sk-inv-paper__title">{credit ? tr("paper.creditNote") : tr("paper.invoice")}</h1>
          {state.subject && <p className="sk-inv-paper__subject">{state.subject}</p>}
        </div>
        <dl className="sk-inv-paper__meta">
          {meta.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="sk-inv-paper__parties">
        <PartyBlock title={tr("party.from")} party={state.seller} seller />
        <PartyBlock title={credit ? tr("party.creditedTo") : tr("party.billTo")} party={state.buyer} />
      </div>

      {credit && state.precedingInvoices.length > 0 && (
        <p className="sk-inv-paper__note">
          {tr("paper.corrects", {
            count: state.precedingInvoices.length,
            list: state.precedingInvoices
              .map((p) => (p.issuedAt ? tr("paper.numberOfDate", { number: p.number, date: fmtDate(p.issuedAt) }) : p.number))
              .join(", "),
          })}
        </p>
      )}

      <div className="sk-inv-paper__scroll">
      <table className="sk-inv-paper__lines">
        <thead>
          <tr>
            <th>{tr("paper.description")}</th>
            <th className="is-num">{tr("paper.qty")}</th>
            <th className="is-num">{tr("paper.price")}</th>
            <th className="is-num">{tr("paper.vat")}</th>
            <th className="is-num">{tr("paper.amount")}</th>
          </tr>
        </thead>
        <tbody>
          {state.lines.length === 0 && (
            <tr>
              <td colSpan={5} className="sk-inv-paper__missing">
                {tr("paper.noLines")}
              </td>
            </tr>
          )}
          {state.lines.map((l) => {
            const rate = originalRate(state, l);
            return (
              <tr key={l.id}>
                <td>
                  <div className="sk-inv-paper__desc">{l.description}</div>
                  <div className="sk-inv-paper__sub sk-inv-paper__narrow">
                    {l.quantity} × {money(l.unitPrice, cur)} · {l.vatRate} %
                  </div>
                  {l.original && l.original.currency !== cur && (
                    <div className="sk-inv-paper__sub">
                      {money(l.original.amount, l.original.currency)}
                      {rate !== null ? ` × ${fmtRate(rate)}` : ` · ${tr("paper.rateToCome")}`}
                    </div>
                  )}
                  {l.note && <div className="sk-inv-paper__sub">{l.note}</div>}
                  {(l.period?.start || l.period?.end) && (
                    <div className="sk-inv-paper__sub">
                      {fmtDate(l.period.start)} – {fmtDate(l.period.end)}
                    </div>
                  )}
                </td>
                <td className="is-num">
                  {l.quantity} {l.unitCode !== "C62" && <span className="sk-inv-paper__unit">{unitLabel(l.unitCode, l.quantity)}</span>}
                </td>
                <td className="is-num">{money(l.unitPrice, cur)}</td>
                <td className="is-num">{l.vatRate} %</td>
                <td className="is-num">{money(Math.round(l.quantity * l.unitPrice * 100) / 100, cur)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      <div className="sk-inv-paper__foot">
        <div className="sk-inv-paper__legal">
          {t.groups.length > 1 && (
            <table className="sk-inv-paper__vat">
              <thead>
                <tr>
                  <th>{tr("paper.vat")}</th>
                  <th className="is-num">{tr("paper.taxable")}</th>
                  <th className="is-num">{tr("paper.vat")}</th>
                </tr>
              </thead>
              <tbody>
                {t.groups.map((g) => (
                  <tr key={`${g.category}-${g.rate}`}>
                    <td>{g.category === "STANDARD" ? `${g.rate} %` : vatCategory(g.category).label}</td>
                    <td className="is-num">{money(g.taxable, cur)}</td>
                    <td className="is-num">{money(g.tax, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {state.vatReasons
            .filter((r) => state.lines.some((l) => l.vatCategory === r.category))
            .map((r) => (
              <p key={r.category} className="sk-inv-paper__mention">
                {r.text ?? r.code}
              </p>
            ))}
        </div>
        <dl className="sk-inv-paper__totals">
          <div>
            <dt>{tr("paper.exclVat")}</dt>
            <dd>{money(t.net, cur)}</dd>
          </div>
          {t.groups
            .filter((g) => g.category === "STANDARD")
            .map((g) => (
              <div key={g.rate}>
                <dt>{tr("paper.vatRate", { rate: g.rate })}</dt>
                <dd>{money(g.tax, cur)}</dd>
              </div>
            ))}
          {!t.groups.some((g) => g.category === "STANDARD") && (
            <div>
              <dt>{tr("paper.vat")}</dt>
              <dd>{money(0, cur)}</dd>
            </div>
          )}
          {t.rounding !== 0 && (
            <div>
              <dt>{tr("paper.rounding")}</dt>
              <dd>{money(t.rounding, cur)}</dd>
            </div>
          )}
          <div className="sk-inv-paper__grand">
            <dt>{tr("paper.total")}</dt>
            <dd>{money(t.gross + t.rounding, cur)}</dd>
          </div>
          {state.vatCurrency && (
            <div className="sk-inv-paper__fx">
              <dt>{tr("paper.vatIn", { currency: state.vatCurrency })}</dt>
              <dd>{t.vatInVatCurrency === null ? tr("paper.rateToCome") : money(t.vatInVatCurrency, state.vatCurrency)}</dd>
            </div>
          )}
          {state.vatCurrency && toVat !== null && (
            <div className="sk-inv-paper__fx">
              <dt>{tr("paper.rate")}</dt>
              <dd>
                1 {cur} = {fmtRate(toVat)} {state.vatCurrency}
              </dd>
            </div>
          )}
          {t.paid > 0 && (
            <>
              <div>
                <dt>{tr("paper.paid")}</dt>
                <dd>{money(t.paid, cur)}</dd>
              </div>
              <div className="sk-inv-paper__grand">
                <dt>{t.due > 0 ? tr("paper.due") : tr("paper.settled")}</dt>
                <dd>{money(Math.max(0, t.due), cur)}</dd>
              </div>
            </>
          )}
        </dl>
      </div>

      <PaymentBlock state={state} />
      {state.notes && <p className="sk-inv-paper__note">{state.notes}</p>}
    </article>
  );
}

function PaymentBlock({ state }: { state: InvoiceState }) {
  const { t } = useTranslation("invoice");
  const p = state.paymentInstructions;
  const lines = [
    meansLabel(p.meansCode),
    p.meansText,
    p.account && `${/^[A-Z]{2}\d{2}/.test(p.account) ? "IBAN " : ""}${formatAccount(p.account)}`,
    p.bic && `BIC ${p.bic}`,
    p.accountName && t("paper.inTheNameOf", { name: p.accountName }),
    p.remittance && t("paper.reference", { value: p.remittance }),
    state.paymentTerms,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <div className="sk-inv-paper__pay">
      <div className="sk-inv-paper__eyebrow">{t("paper.howToPay")}</div>
      <p>{lines.join(" · ")}</p>
    </div>
  );
}
