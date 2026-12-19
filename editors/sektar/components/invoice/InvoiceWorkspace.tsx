// The invoice, edited: the details pane (parties, what it is, lines,
// currency, VAT, payment, documents) beside a preview pane that shows the
// invoice as the customer reads it, what Peppol would still ask for, and any
// attached document. Stacked under 800px of width, the preview is a level
// deeper. A draft is edited in place; once issued, what was invoiced is
// fixed, while payments and documents stay open.
import { makeNodeSlug, openTarget, upgradeDocument } from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import {
  actions,
  computeTotals,
  type InvoiceAction,
  type InvoiceDocument,
  type InvoiceState,
  type PaymentMethod,
} from "document-models/invoice";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { appLocale } from "../../i18n/index.js";
import { useFillHeight, useNarrow } from "../../../backfills/components/measure.js";
import { duplicateInvoice, SEKTAR_DRIVE_SLUG } from "../../kit/data.js";
import { useInvoiceNumbers, useNextInvoiceNumber } from "../../kit/finance-index.js";
import { counterparty, fmtDate, fromDateInput, INVOICE_STATUS, isOverdue, money, PAYMENT_METHOD, relativeDays, toDateInput } from "../../kit/format.js";
import { eInvoiceRequirement, type EInvoiceRules } from "../../kit/einvoice/requirement.js";
import { useEInvoiceMode } from "../../kit/einvoice/use-e-invoice-mode.js";
import { CHECK_TONE, checkParty, invoiceChecks, invoiceDocuments, termsDays, type Check } from "../../kit/invoice.js";
import { Menu } from "../../kit/menu.js";
import { Alert, Badge, Button, cx, EmptyState, Field, Input, Modal, Select, Selector } from "../../kit/ui.js";
import { Pane, Workspace } from "../../kit/workspace.js";
import { FilePreviewFrame } from "./InvoicePreview.js";
import { InvoicePrintPreview } from "./InvoicePrintPreview.js";
import { AttachmentSection, CurrencySection, DetailsSection, NotesSection, PaymentSection, VatSection } from "./InvoiceSections.js";
import { LineList } from "./LineEditor.js";
import { PartyCards } from "./PartyEditor.js";
import { SendActions } from "./SendActions.js";
import { Section } from "./fields.js";
import { useDocumentLocation } from "../FilePreview.js";

type Dispatch = (action: InvoiceAction | InvoiceAction[]) => void;

/** What the preview pane shows: the invoice, the checks, or one attached document. */
type PreviewKey = "invoice" | "checks" | `doc:${string}`;

/** A v1 invoice has one counterparty and no seller: it needs the upgrade first. */
function isCurrent(state: unknown): state is InvoiceState {
  return typeof state === "object" && state !== null && "buyer" in state && "seller" in state;
}

export function InvoiceWorkspace({ doc, dispatch }: { doc: InvoiceDocument; dispatch: Dispatch }) {
  if (!isCurrent(doc.state.global)) return <UpgradeNotice doc={doc} />;
  return <Editor doc={doc} dispatch={dispatch} />;
}

function UpgradeNotice({ doc }: { doc: InvoiceDocument }) {
  const { t } = useTranslation("invoice");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="sk-inv-upgrade">
      <EmptyState
        icon="invoice"
        title={t("upgrade.title")}
        action={
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              upgradeDocument(doc.header.id, 2)
                .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? t("upgrade.busy") : t("upgrade.action")}
          </Button>
        }
      >
        {t("upgrade.text")}
      </EmptyState>
      {error && <p className="sk-small sk-text-danger">{error}</p>}
    </div>
  );
}

function Editor({ doc, dispatch }: { doc: InvoiceDocument; dispatch: Dispatch }) {
  const { t: tr, i18n } = useTranslation("invoice");
  const s = doc.state.global;
  const [preview, setPreview] = useState<PreviewKey>("invoice");
  const [level, setLevel] = useState(1);
  const [previewPref, setPreviewPref] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState<"issue" | "pay" | "void" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const height = useFillHeight(root, true);
  const narrow = useNarrow(root, 900, true);
  const stacked = useNarrow(root, 800, true);
  // Beside a drive tree the two panes are too narrow for the invoice: the
  // preview starts folded there, a click away.
  const compact = useNarrow(root, 1080, true);
  const previewCollapsed = !stacked && (previewPref ?? compact);
  const { mode } = useEInvoiceMode();
  const rules = eInvoiceRequirement(s, mode).rules;
  // The checks' texts follow the language.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const checks = useMemo(() => invoiceChecks(s, rules), [s, rules, i18n.language]);
  const all = useMemo(() => invoiceDocuments(s), [s]);

  // A removed document takes the preview back to the invoice.
  useEffect(() => {
    if (preview.startsWith("doc:") && !all.some((a) => `doc:${a.attachment.id}` === preview)) setPreview("invoice");
  }, [preview, all]);

  /** Back to the details, scrolled to a section: only the details pane scrolls. */
  const goTo = (section: Check["section"]) => {
    setLevel(1);
    requestAnimationFrame(() => {
      const target = document.getElementById(`inv-${section}`);
      const pane = target?.closest(".sk-pane__body");
      if (!target || !pane) return;
      const top = pane.scrollTop + target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 8;
      pane.scrollTo({ top, behavior: "smooth" });
    });
  };

  const show = (key: PreviewKey) => {
    setPreview(key);
    setPreviewPref(false);
    setLevel(2);
  };

  const t = computeTotals(s);
  const options = [
    { value: "invoice", name: s.kind === "CREDIT_NOTE" ? tr("workspace.creditNote") : tr("workspace.invoice"), meta: money(t.gross + t.rounding, s.currency), icon: "invoice" as const },
    {
      value: "checks",
      name: tr("workspace.checks"),
      meta: checks.length ? tr("workspace.toLookAt", { count: checks.filter((c) => c.level !== "info").length || checks.length }) : readyFor(tr, rules),
      icon: "check-circle" as const,
    },
    ...all.map(({ attachment: a, line }) => ({
      value: `doc:${a.id}`,
      name: a.fileName,
      meta: line ? tr("workspace.line", { line }) : tr("workspace.invoice"),
      icon: "upload" as const,
    })),
  ];

  const active = preview.startsWith("doc:") ? preview.slice(4) : null;
  const shown = active ? all.find((x) => x.attachment.id === active)?.attachment : undefined;

  return (
    <div ref={root} className={cx("sk-file-view sk-inv-view", narrow && "is-narrow")} style={{ height: height ? `${height}px` : undefined }}>
      <Workspace level={level}>
        <Pane grow={1.25} title={<Heading state={s} />} header={<HeaderMenu doc={doc} onVoid={() => setDialog("void")} />}>
          <Details
            doc={doc}
            dispatch={dispatch}
            checks={checks}
            rules={rules}
            activeDocument={active}
            onShow={show}
            onDialog={setDialog}
            showPreview={stacked || previewCollapsed}
          />
        </Pane>
        <Pane
          side="end"
          grow={1}
          collapsed={previewCollapsed}
          onToggle={() => setPreviewPref(!previewCollapsed)}
          onBack={() => setLevel(1)}
          backLabel={tr("workspace.backToInvoice")}
          collapsedTitle={tr("workspace.preview")}
          header={<Selector value={preview} options={options} onChange={(v) => setPreview(v as PreviewKey)} label={tr("workspace.preview")} />}
        >
          {preview === "invoice" && <InvoicePrintPreview state={s} />}
          {preview === "checks" && <ChecksPanel checks={checks} rules={rules} onGo={(section) => goTo(section)} />}
          {shown && <FilePreviewFrame documentId={doc.header.id} attachment={shown} />}
        </Pane>
      </Workspace>
      {dialog === "issue" && <IssueDialog doc={doc} checks={checks} rules={rules} onClose={() => setDialog(null)} dispatch={dispatch} onChecks={() => { setDialog(null); show("checks"); }} />}
      {dialog === "pay" && <PaymentDialog state={s} onClose={() => setDialog(null)} dispatch={dispatch} />}
      {dialog === "void" && <VoidDialog onClose={() => setDialog(null)} dispatch={dispatch} />}
    </div>
  );
}

function StatusBadge({ state }: { state: InvoiceState }) {
  const { t } = useTranslation("invoice");
  if (isOverdue(state)) return <Badge tone="danger" dot>{t("status.overdue")}</Badge>;
  const { label, tone } = INVOICE_STATUS[state.status];
  return (
    <Badge tone={tone} dot={state.status === "OPEN"}>
      {label}
    </Badge>
  );
}

function Heading({ state }: { state: InvoiceState }) {
  const { t } = useTranslation("invoice");
  return (
    <span className="sk-file-heading">
      <span className="sk-eyebrow">
        {state.kind === "CREDIT_NOTE" ? t("workspace.creditNote") : state.direction === "OUTGOING" ? t("workspace.salesInvoice") : t("workspace.supplierBill")}
      </span>
      <StatusBadge state={state} />
    </span>
  );
}

function HeaderMenu({ doc, onVoid }: { doc: InvoiceDocument; onVoid: () => void }) {
  const { t } = useTranslation("invoice");
  const s = doc.state.global;
  const location = useDocumentLocation(doc.header.id, SEKTAR_DRIVE_SLUG);
  const [busy, setBusy] = useState(false);
  const copy = (credit: boolean) => {
    if (!location) return;
    setBusy(true);
    void duplicateInvoice(location.drive.header.id, location.node.parentFolder, doc, { credit })
      .then((node) =>
        openTarget({ driveSlug: location.drive.header.slug || location.drive.header.id, nodeSlug: makeNodeSlug(node) }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <>
      <span className="sk-pane__spacer" />
      <Menu
        label={t("workspace.invoiceActions")}
        align="end"
        items={[
          { label: t("workspace.duplicate"), disabled: !location || busy, onSelect: () => copy(false) },
          {
            label: t("workspace.credit"),
            disabled: !location || busy || s.kind === "CREDIT_NOTE" || s.status === "DRAFT",
            onSelect: () => copy(true),
          },
          {
            label: s.status === "DRAFT" ? t("workspace.voidDraft") : t("workspace.voidInvoice"),
            danger: true,
            section: t("workspace.status"),
            disabled: s.status === "PAID" || s.status === "VOID",
            onSelect: onVoid,
          },
          ...(s.status === "PAID"
            ? [{ label: t("workspace.paidReopen"), disabled: true, onSelect: () => undefined }]
            : []),
        ]}
        trigger={(open, toggle) => (
          <button type="button" className="sk-more" aria-haspopup="menu" aria-expanded={open} aria-label={t("workspace.invoiceActions")} onClick={toggle}>
            <span />
          </button>
        )}
      />
    </>
  );
}

/** "Ready for e-invoice" or "Ready for Peppol": what the checks are for. */
const readyFor = (t: TFunction, rules: EInvoiceRules) => t(rules === "zugferd" ? "ready.einvoice" : "ready.peppol");

/* -------------------------------------------------------------- details */

function Details({
  doc,
  dispatch,
  checks,
  rules,
  activeDocument,
  onShow,
  onDialog,
  showPreview,
}: {
  doc: InvoiceDocument;
  dispatch: Dispatch;
  checks: Check[];
  rules: EInvoiceRules;
  activeDocument: string | null;
  onShow: (key: PreviewKey) => void;
  onDialog: (d: "issue" | "pay" | "void") => void;
  /** The preview is not beside the details: offer it */
  showPreview: boolean;
}) {
  const { t: tr } = useTranslation("invoice");
  const s = doc.state.global;
  const locked = s.status !== "DRAFT";
  const closed = s.status === "PAID" || s.status === "VOID";
  const t = computeTotals(s);
  const other = counterparty(s);
  const flags = (section: Check["section"]) => checks.filter((c) => c.section === section && c.level !== "info").length;
  const errors = checks.filter((c) => c.level === "error");
  const sellerFlag = checks.some((c) => c.section === "parties" && c.level !== "info" && checkParty(c) === "seller");
  const buyerFlag = checks.some((c) => c.section === "parties" && c.level !== "info" && checkParty(c) === "buyer");
  const credit = s.kind === "CREDIT_NOTE";
  const title = s.number
    ? tr(credit ? "hero.titleNumberCredit" : s.direction === "OUTGOING" ? "hero.titleNumberInvoice" : "hero.titleNumberBill", { number: s.number })
    : credit
      ? tr("hero.draftCredit")
      : s.direction === "OUTGOING"
        ? tr("hero.draftInvoice")
        : tr("hero.draftBill");

  return (
    <div className="sk-file-details sk-inv-details">
      <header className="sk-inv-hero">
        <h1 className="sk-inv-title">{title}</h1>
        <p className="sk-inv-sub">
          {other.name ? <>{s.direction === "OUTGOING" ? tr("hero.to") : tr("hero.from")} <b>{other.name}</b></> : <span className="sk-text-muted">{s.direction === "OUTGOING" ? tr("hero.noCustomer") : tr("hero.noSupplier")}</span>}
          {s.subject && <> · {s.subject}</>}
        </p>
        <div className="sk-inv-figures">
          <Figure label={credit ? tr("hero.credit") : tr("hero.total")} value={money(t.gross + t.rounding, s.currency)} strong />
          {s.vatCurrency && t.vatInVatCurrency !== null && <Figure label={tr("hero.vatIn", { currency: s.vatCurrency })} value={money(t.vatInVatCurrency, s.vatCurrency)} />}
          {s.status !== "DRAFT" && <Figure label={tr("hero.paid")} value={money(t.paid, s.currency)} />}
          {s.status === "OPEN" && <Figure label={tr("hero.due")} value={money(Math.max(0, t.due), s.currency)} />}
          {s.dueAt && s.status === "OPEN" && <Figure label={tr("hero.dueDate")} value={`${fmtDate(s.dueAt)} · ${relativeDays(s.dueAt)}`} />}
          {s.issuedAt && <Figure label={tr("hero.issued")} value={fmtDate(s.issuedAt)} />}
        </div>
        <div className="sk-inv-cta">
          {s.status === "DRAFT" && (
            <Button variant="primary" icon="arrow-right" disabled={s.lines.length === 0} onClick={() => onDialog("issue")}>
              {s.direction === "OUTGOING" ? (credit ? tr("hero.issueCredit") : tr("hero.issueInvoice")) : tr("hero.approveBill")}
            </Button>
          )}
          {s.status === "OPEN" && (
            <Button variant="primary" icon="check" onClick={() => onDialog("pay")}>
              {tr("hero.recordPayment")}
            </Button>
          )}
          {s.direction === "OUTGOING" && <SendActions doc={doc} />}
          {showPreview && (
            <Button variant="secondary" icon="invoice" onClick={() => onShow("invoice")}>
              {tr("hero.preview")}
            </Button>
          )}
          {checks.length > 0 && (
            <button type="button" className={cx("sk-inv-checkchip", errors.length ? "is-error" : "is-ok")} onClick={() => onShow("checks")}>
              {errors.length
                ? tr(rules === "zugferd" ? "toFix.einvoice" : "toFix.peppol", { count: errors.length })
                : checks.some((c) => c.level === "warning")
                  ? tr("hero.warnings", { count: checks.filter((c) => c.level === "warning").length })
                  : tr("hero.noWarnings")}
            </button>
          )}
          {checks.length === 0 && <span className="sk-inv-checkchip is-ok">{readyFor(tr, rules)}</span>}
        </div>
        {s.status === "VOID" && (
          <Alert tone="warning" title={tr("hero.void")}>
            {s.voidReason ?? tr("hero.voided")}
          </Alert>
        )}
        {locked && !closed && (
          <p className="sk-caption sk-inv-lockline">
            {tr("hero.lockLine")}
          </p>
        )}
      </header>

      <Section id="parties" title={tr("sections.parties")} flags={flags("parties")}>
        <PartyCards state={s} dispatch={dispatch} locked={locked} flagged={{ seller: sellerFlag, buyer: buyerFlag }} />
      </Section>

      <Section id="details" title={tr("sections.details")} caption={tr("sections.detailsCaption")} flags={flags("details")}>
        <DetailsSection state={s} dispatch={dispatch} locked={locked} closed={closed} />
      </Section>

      <Section id="lines" title={tr("sections.lines")} count={s.lines.length} caption={tr("sections.linesCaption")} flags={flags("lines")}>
        <LineList
          state={s}
          documentId={doc.header.id}
          dispatch={dispatch}
          locked={locked}
          attachmentsOpen={s.status !== "VOID"}
          activeAttachment={activeDocument}
          onShowAttachment={(id) => onShow(`doc:${id}`)}
        />
        <Totals state={s} />
      </Section>

      <Section id="currency" title={tr("sections.currency")} caption={tr("sections.currencyCaption")} flags={flags("currency")}>
        <CurrencySection state={s} dispatch={dispatch} locked={locked} />
      </Section>

      <Section id="vat" title={tr("sections.vat")} caption={tr("sections.vatCaption")} flags={flags("vat")}>
        <VatSection state={s} dispatch={dispatch} locked={locked} />
      </Section>

      <Section id="payment" title={tr("sections.payment")} caption={tr("sections.paymentCaption")} flags={flags("payment")}>
        <PaymentSection state={s} dispatch={dispatch} locked={locked} closed={closed} onRecord={() => onDialog("pay")} />
      </Section>

      <Section id="attachments" title={tr("sections.attachments")} count={s.attachments.length} caption={tr("sections.attachmentsCaption")} flags={flags("attachments")}>
        <AttachmentSection
          state={s}
          documentId={doc.header.id}
          dispatch={dispatch}
          open={s.status !== "VOID"}
          active={activeDocument}
          onShow={(id) => onShow(`doc:${id}`)}
        />
      </Section>

      <Section id="notes" title={tr("sections.notes")}>
        <NotesSection state={s} dispatch={dispatch} closed={closed} />
      </Section>

      <dl className="sk-file-meta">
        <div>
          <dt>{tr("meta.created")}</dt>
          <dd>{new Date(doc.header.createdAtUtcIso).toLocaleString(appLocale())}</dd>
        </div>
        <div>
          <dt>{tr("meta.modified")}</dt>
          <dd>{new Date(doc.header.lastModifiedAtUtcIso).toLocaleString(appLocale())}</dd>
        </div>
        <div>
          <dt>{tr("meta.document")}</dt>
          <dd className="sk-font-mono">{doc.header.id}</dd>
        </div>
      </dl>
    </div>
  );
}

function Figure({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={cx("sk-inv-figure", strong && "is-strong")}>
      <span className="sk-inv-figure__label">{label}</span>
      <span className="sk-inv-figure__value">{value}</span>
    </div>
  );
}

function Totals({ state }: { state: InvoiceState }) {
  const { t: tr } = useTranslation("invoice");
  const t = computeTotals(state);
  if (state.lines.length === 0) return null;
  const cur = state.currency;
  return (
    <dl className="sk-inv-totals">
      <div>
        <dt>{tr("totals.exclVat")}</dt>
        <dd>{money(t.net, cur)}</dd>
      </div>
      <div>
        <dt>{tr("totals.vat")}</dt>
        <dd>{money(t.vat, cur)}</dd>
      </div>
      {t.rounding !== 0 && (
        <div>
          <dt>{tr("totals.rounding")}</dt>
          <dd>{money(t.rounding, cur)}</dd>
        </div>
      )}
      <div className="is-strong">
        <dt>{tr("totals.total")}</dt>
        <dd>{money(t.gross + t.rounding, cur)}</dd>
      </div>
    </dl>
  );
}

/* --------------------------------------------------------------- checks */

function ChecksPanel({ checks, rules, onGo }: { checks: Check[]; rules: EInvoiceRules; onGo: (section: Check["section"]) => void }) {
  const { t } = useTranslation("invoice");
  if (checks.length === 0)
    return (
      <EmptyState
        icon="check-circle"
        title={readyFor(t, rules)}
      >
        {rules === "zugferd" ? t("checks.zugferdAll") : t("checks.peppolAll")}
      </EmptyState>
    );
  const order: Check["level"][] = ["error", "warning", "info"];
  const titles = { error: t("checks.toFix"), warning: t("checks.toLookAt"), info: t("checks.recommended") };
  return (
    <div className="sk-inv-checks">
      <p className="sk-small sk-text-secondary">
        {rules === "zugferd" ? t("checks.zugferdIntro") : t("checks.peppolIntro")} {t("checks.fixes")}
      </p>
      {order.map((level) => {
        const items = checks.filter((c) => c.level === level);
        if (!items.length) return null;
        return (
          <section key={level} className="sk-inv-checks__group">
            <h3 className="sk-file-section__title">
              {titles[level]} <span className="sk-pane__count">{items.length}</span>
            </h3>
            <ul className="sk-inv-checks__list">
              {items.map((c) => (
                <li key={c.text} className={`sk-inv-check sk-inv-check--${c.level}`}>
                  <Badge tone={CHECK_TONE[c.level]}>{t(`sections.${c.section}`)}</Badge>
                  <span>{c.text}</span>
                  <button
                    type="button"
                    className="sk-btn sk-btn--link sk-btn--sm"
                    onClick={() => onGo(c.section)}
                  >
                    {t("checks.goThere")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------- dialogs */

export function IssueDialog({
  doc,
  checks,
  rules = "peppol",
  onClose,
  onChecks,
  dispatch,
}: {
  doc: InvoiceDocument;
  checks: Check[];
  rules?: EInvoiceRules;
  onClose: () => void;
  onChecks: () => void;
  dispatch: Dispatch;
}) {
  const { t } = useTranslation("invoice");
  const { t: common } = useTranslation("common");
  const s = doc.state.global;
  // The numbers in use and the next one come from the finance index, not
  // from every invoice document.
  const used = useInvoiceNumbers(s.direction);
  const next = useNextInvoiceNumber(s.direction, doc.header.id);
  const today = toDateInput(new Date().toISOString());
  const [typed, setNumber] = useState<string | null>(null);
  // A sale proposes the next in its sequence until a number is typed; a bill takes theirs.
  const number = typed ?? (s.direction === "OUTGOING" ? (next ?? "") : "");
  const [issued, setIssued] = useState(today);
  const days = termsDays(s.paymentTerms) ?? 30;
  const [due, setDue] = useState(() => toDateInput(s.dueAt) || toDateInput(new Date(Date.now() + days * 86_400_000).toISOString()));
  const taken = used.some((i) => i.id !== doc.header.id && i.number === number.trim());
  const errors = checks.filter((c) => c.level === "error");
  const incoming = s.direction === "INCOMING";
  return (
    <Modal
      title={incoming ? t("issue.titleApprove") : s.kind === "CREDIT_NOTE" ? t("issue.titleCredit") : t("issue.titleInvoice")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {common("actions.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={!number.trim() || !issued || taken}
            onClick={() => {
              dispatch(actions.issueInvoice({ number: number.trim(), issuedAt: fromDateInput(issued), dueAt: due ? fromDateInput(due) : null }));
              onClose();
            }}
          >
            {incoming ? t("issue.approve") : t("issue.issue")}
          </Button>
        </>
      }
    >
      <div className="sk-inv-form">
        <Field label={incoming ? t("issue.theirNumber") : t("issue.number")} required error={taken ? t("issue.taken") : undefined} hint={incoming ? undefined : t("issue.nextHint")} className="sk-inv-form__wide">
          <Input value={number} onChange={(e) => setNumber(e.target.value)} autoFocus />
        </Field>
        <Field label={t("issue.issueDate")}>
          <Input type="date" value={issued} onChange={(e) => setIssued(e.target.value)} />
        </Field>
        <Field label={t("issue.dueDate")} hint={s.paymentTerms ?? t("issue.days", { count: days })}>
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <p className="sk-small sk-text-secondary sk-inv-form__wide">
          {t("issue.fixedNote")}
        </p>
        {errors.length > 0 && (
          <div className="sk-inv-form__wide">
            <Alert tone="warning" title={t(rules === "zugferd" ? "issue.refusedEinvoice" : "issue.refusedPeppol", { count: errors.length })}>
              <ul className="sk-inv-issue-list">
                {errors.slice(0, 4).map((c) => (
                  <li key={c.text}>{c.text}</li>
                ))}
              </ul>
              <Button size="sm" variant="link" onClick={onChecks}>
                {t("issue.seeAll")}
              </Button>
            </Alert>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Records a payment on an open invoice; also offered on the Invoices page. */
export function PaymentDialog({ state, onClose, dispatch }: { state: InvoiceState; onClose: () => void; dispatch: Dispatch }) {
  const { t } = useTranslation("invoice");
  const { t: common } = useTranslation("common");
  const due = Math.max(0, computeTotals(state).due);
  const [amount, setAmount] = useState(due ? String(due) : "");
  const [date, setDate] = useState(toDateInput(new Date().toISOString()));
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [tx, setTx] = useState("");
  const n = Number(amount.replace(",", "."));
  const ok = Number.isFinite(n) && n > 0 && !!date;
  return (
    <Modal
      title={t("pay.title")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {common("actions.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => {
              dispatch(actions.recordPayment({ id: generateId(), paidAt: fromDateInput(date), amount: n, method, transactionId: tx.trim() || null }));
              onClose();
            }}
          >
            {ok ? t("pay.recordAmount", { amount: money(n, state.currency) }) : t("pay.record")}
          </Button>
        </>
      }
    >
      <div className="sk-inv-form">
        <Field label={t("pay.amount", { currency: state.currency })} hint={t("pay.isDue", { amount: money(due, state.currency) })}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label={t("pay.paidOn")}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("pay.method")}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {(Object.keys(PAYMENT_METHOD) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("pay.bankReference")} hint={t("pay.bankReferenceHint")}>
          <Input value={tx} onChange={(e) => setTx(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function VoidDialog({ onClose, dispatch }: { onClose: () => void; dispatch: Dispatch }) {
  const { t } = useTranslation("invoice");
  const [reason, setReason] = useState("");
  return (
    <Modal
      title={t("void.title")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("void.keep")}
          </Button>
          <Button
            variant="danger"
            disabled={!reason.trim()}
            onClick={() => {
              dispatch(actions.voidInvoice({ reason: reason.trim() }));
              onClose();
            }}
          >
            {t("void.void")}
          </Button>
        </>
      }
    >
      <Field label={t("void.why")} hint={t("void.whyHint")}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus placeholder={t("void.placeholder")} />
      </Field>
    </Modal>
  );
}
