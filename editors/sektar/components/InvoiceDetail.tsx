// One invoice at a glance, for the side panels of the Invoices and Contacts
// boards: who, how much, where it stands, and the invoice as the customer
// reads it. Editing happens in the invoice editor, one click away.
import { makeNodeSlug, openTarget } from "@powerhousedao/reactor-browser";
import { useTranslation } from "react-i18next";
import { computeTotals, type InvoiceDocument, type InvoiceState } from "document-models/invoice";
import { SEKTAR_DRIVE_SLUG } from "../kit/data.js";
import type { InvoiceRow } from "../kit/finance-index.js";
import { counterparty, fmtDate, INVOICE_STATUS, isOverdue, money, relativeDays } from "../kit/format.js";
import { eInvoiceRequirement } from "../kit/einvoice/requirement.js";
import { useEInvoiceMode } from "../kit/einvoice/use-e-invoice-mode.js";
import { invoiceChecks } from "../kit/invoice.js";
import { Avatar, Badge, Button, DetailHeader, EmptyState, MetaStrip } from "../kit/ui.js";
import { InvoicePaper } from "./invoice/InvoicePaper.js";
import { useDocumentLocation } from "./FilePreview.js";
import { SendActions } from "./invoice/SendActions.js";

const isCurrent = (state: unknown): state is InvoiceState =>
  typeof state === "object" && state !== null && "buyer" in state;

export function InvoiceStatusBadge({ doc }: { doc: InvoiceDocument }) {
  const { t } = useTranslation("invoice");
  const s = doc.state.global;
  if (!isCurrent(s)) return <Badge tone="outline">{t("detail.olderFormat")}</Badge>;
  if (isOverdue(s))
    return (
      <Badge tone="danger" dot>
        {t("status.overdue")}
      </Badge>
    );
  const { label, tone } = INVOICE_STATUS[s.status];
  return (
    <Badge tone={tone} dot={s.status === "OPEN"}>
      {label}
    </Badge>
  );
}

/** Where an invoice stands, from its index row: as `InvoiceStatusBadge` says it from the document. */
export function InvoiceRowStatusBadge({ row }: { row: InvoiceRow }) {
  const { t } = useTranslation("invoice");
  if (row.overdue)
    return (
      <Badge tone="danger" dot>
        {t("status.overdue")}
      </Badge>
    );
  const known = row.status in INVOICE_STATUS ? INVOICE_STATUS[row.status as keyof typeof INVOICE_STATUS] : null;
  if (!known) return <Badge tone="outline">{row.status}</Badge>;
  return (
    <Badge tone={known.tone} dot={row.status === "OPEN"}>
      {known.label}
    </Badge>
  );
}

export function InvoiceDetail({ doc }: { doc: InvoiceDocument }) {
  const { t: tr } = useTranslation("invoice");
  const location = useDocumentLocation(doc.header.id, SEKTAR_DRIVE_SLUG);
  const open = () =>
    location &&
    openTarget({
      driveSlug: location.drive.header.slug || location.drive.header.id,
      nodeSlug: makeNodeSlug(location.node),
    });
  const s = doc.state.global;
  const { mode } = useEInvoiceMode();
  if (!isCurrent(s))
    return (
      <EmptyState
        icon="invoice"
        title={tr("detail.upgradeTitle")}
        action={
          <Button variant="primary" disabled={!location} onClick={open}>
            {tr("detail.openToUpgrade")}
          </Button>
        }
      >
        {tr("detail.upgradeText")}
      </EmptyState>
    );
  const t = computeTotals(s);
  const other = counterparty(s);
  const rules = eInvoiceRequirement(s, mode).rules;
  const errors = invoiceChecks(s, rules).filter((c) => c.level === "error").length;
  return (
    <div className="sk-stack sk-stack--6">
      <DetailHeader
        media={<Avatar name={other.name} size="lg" variant={s.direction === "OUTGOING" ? "sage" : "forest"} />}
        name={s.number ?? (s.kind === "CREDIT_NOTE" ? tr("hero.draftCredit") : tr("hero.draftInvoice"))}
        sub={
          <>
            <b>{money(t.gross + t.rounding, s.currency)}</b> · {other.name ?? tr("detail.noCounterparty")}
          </>
        }
        tags={
          <>
            {s.kind === "CREDIT_NOTE" && <Badge tone="forest">{tr("workspace.creditNote")}</Badge>}
            <InvoiceStatusBadge doc={doc} />
            {errors > 0 && s.direction === "OUTGOING" && <Badge tone="warning">{tr(rules === "zugferd" ? "toFix.einvoice" : "toFix.peppol", { count: errors })}</Badge>}
          </>
        }
        actions={
          <>
            <Button variant="primary" icon="arrow-up-right" disabled={!location} onClick={open}>
              {tr("detail.openInvoice")}
            </Button>
            {s.direction === "OUTGOING" && <SendActions doc={doc} />}
          </>
        }
      />
      <MetaStrip
        items={[
          { label: tr("hero.issued"), value: fmtDate(s.issuedAt), icon: "calendar" },
          {
            label: tr("hero.due"),
            value: s.dueAt ? `${fmtDate(s.dueAt)}${s.status === "OPEN" ? ` · ${relativeDays(s.dueAt)}` : ""}` : "—",
            icon: "bell",
          },
          { label: tr("hero.paid"), value: money(t.paid, s.currency) },
          {
            label: tr("detail.documents"),
            value: String(s.attachments.length + s.lines.reduce((n, l) => n + l.attachments.length, 0)),
          },
        ]}
      />
      <InvoicePaper state={s} className="sk-inv-paper--compact" />
    </div>
  );
}
