// Seller and buyer: a card each, edited in a modal (a party is one thing to
// get right, not twelve fields to commit one by one). The other party can
// come from a contact; our side from the last invoice.
import {
  actions,
  type InvoiceAction,
  type InvoiceParty,
  type InvoiceState,
  type SetBuyerInput,
} from "document-models/invoice";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  partyFromContactRow,
  useContactOptions,
  useLatestOurParty,
} from "../../kit/finance-index.js";
import { ourDetails, useBusiness } from "../../kit/business.js";
import { currentLanguage } from "../../i18n/index.js";
import { SCHEMES } from "../../kit/invoice.js";
import { Button, cx, Field, Icon, Input, Modal, Select } from "../../kit/ui.js";

type Dispatch = (action: InvoiceAction | InvoiceAction[]) => void;
type PartyKey = keyof SetBuyerInput;

const COUNTRIES = ["BE", "NL", "LU", "FR", "DE", "DK", "CH", "GB", "IE", "ES", "IT", "PT", "AT", "SE", "NO", "FI", "PL", "US", "CA"];

function regionName(code: string): string {
  try {
    return new Intl.DisplayNames([currentLanguage()], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function lines(p: InvoiceParty): string[] {
  const city = [p.postalCode, p.city].filter(Boolean).join(" ");
  return [p.street, p.additionalStreet, [city, p.region].filter(Boolean).join(", "), p.country && regionName(p.country)].filter(
    (x): x is string => !!x,
  );
}

export function PartyCards({
  state,
  dispatch,
  locked,
  flagged,
}: {
  state: InvoiceState;
  dispatch: Dispatch;
  locked: boolean;
  flagged: { seller: boolean; buyer: boolean };
}) {
  const { t } = useTranslation("invoice");
  const [editing, setEditing] = useState<"seller" | "buyer" | null>(null);
  const outgoing = state.direction === "OUTGOING";
  const cards = [
    { key: "seller" as const, title: t("party.from"), party: state.seller, ours: outgoing },
    { key: "buyer" as const, title: state.kind === "CREDIT_NOTE" ? t("party.creditedTo") : t("party.billTo"), party: state.buyer, ours: !outgoing },
  ];
  return (
    <div className="sk-inv-parties">
      {cards.map((c) => (
        <PartyCard
          key={c.key}
          title={c.title}
          ours={c.ours}
          party={c.party}
          locked={locked}
          flagged={flagged[c.key]}
          onEdit={() => setEditing(c.key)}
        />
      ))}
      {editing && (
        <PartyModal
          which={editing}
          state={state}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            if (Object.keys(patch).length)
              dispatch(editing === "seller" ? actions.setSeller(patch) : actions.setBuyer(patch));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * A party read in full, for a preview pane: who, where, and every identifier
 * the invoice carries for them. Nothing to edit here; the editor does that.
 */
export function PartyDetails({ role, party, ours }: { role: string; party: InvoiceParty; ours: boolean }) {
  const { t } = useTranslation("invoice");
  const ids: [string, string | null][] = [
    [t("party.vatNumber"), party.vatId ?? null],
    [t("party.taxNumber"), party.taxNumber ?? null],
    [t("party.registration"), party.registrationId ? `${party.registrationScheme ? `${party.registrationScheme}: ` : ""}${party.registrationId}` : null],
    [t("party.peppolAddress"), party.endpointId ? `${party.endpointScheme ? `${party.endpointScheme}:` : ""}${party.endpointId}` : null],
    [t("party.email"), party.email ?? null],
    [t("party.phone"), party.phone ?? null],
  ];
  return (
    <div className="sk-inv-partyview">
      <div className="sk-inv-party__top">
        <span className="sk-eyebrow">{role}</span>
        {ours && <span className="sk-inv-party__ours">{t("party.ours")}</span>}
      </div>
      {party.name ? (
        <>
          <h3 className="sk-inv-partyview__name">{party.name}</h3>
          <address className="sk-inv-partyview__address">
            {lines(party).map((l) => (
              <span key={l}>{l}</span>
            ))}
          </address>
          <dl className="sk-inv-partyview__ids">
            {ids.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={cx(!value && "sk-text-muted")}>{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="sk-small sk-text-muted">{t("party.notFilled")}</p>
      )}
    </div>
  );
}

function PartyCard({
  title,
  ours,
  party,
  locked,
  flagged,
  onEdit,
}: {
  title: string;
  ours: boolean;
  party: InvoiceParty;
  locked: boolean;
  flagged: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation("invoice");
  const empty = !party.name;
  const body = (
    <>
      <span className="sk-inv-party__top">
        <span className="sk-eyebrow">{title}</span>
        {ours && <span className="sk-inv-party__ours">{t("party.ours")}</span>}
        {flagged && <span className="sk-inv-flag" title={t("party.check")}>!</span>}
        {!locked && <Icon name="chevron-right" className="sk-inv-party__go" />}
      </span>
      {empty ? (
        <span className="sk-inv-party__empty">
          <Icon name="plus-circle" />
          {ours ? t("party.addOurs") : t("party.addTheirs")}
        </span>
      ) : (
        <>
          <span className="sk-inv-party__name">{party.name}</span>
          {lines(party).map((l) => (
            <span key={l} className="sk-inv-party__line">
              {l}
            </span>
          ))}
          <span className="sk-inv-party__ids">
            {party.vatId && <span>{t("party.vatShort", { id: party.vatId })}</span>}
            {party.registrationId && party.registrationId !== party.vatId && <span>{t("party.noShort", { id: party.registrationId })}</span>}
            {party.endpointId && (
              <span title={t("party.peppolAddress")}>
                {t("party.peppolShort", { id: `${party.endpointScheme ? `${party.endpointScheme}:` : ""}${party.endpointId}` })}
              </span>
            )}
          </span>
        </>
      )}
    </>
  );
  return locked ? (
    <div className={cx("sk-inv-party", empty && "is-empty")}>{body}</div>
  ) : (
    <button type="button" className={cx("sk-inv-party", empty && "is-empty", flagged && "is-flagged")} onClick={onEdit}>
      {body}
    </button>
  );
}

function PartyModal({
  which,
  state,
  onClose,
  onSave,
}: {
  which: "seller" | "buyer";
  state: InvoiceState;
  onClose: () => void;
  onSave: (patch: SetBuyerInput) => void;
}) {
  const { t } = useTranslation("invoice");
  const { t: common } = useTranslation("common");
  const current = state[which];
  const ours = (which === "seller") === (state.direction === "OUTGOING");
  const [draft, setDraft] = useState<Record<PartyKey, string>>(() => toDraft(current));
  // The active contacts, and the latest invoice's details as the fallback for ours, from the finance index.
  const pool = useContactOptions();
  const { business } = useBusiness();
  const lastInvoice = useLatestOurParty(state.direction);
  const last = ourDetails(business, lastInvoice);
  const set = (key: PartyKey) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));
  // Copies what the source has; fields it leaves out keep what was typed.
  const fill = (p: SetBuyerInput) =>
    setDraft((d) => {
      const next = { ...d };
      for (const k of KEYS) if (p[k] !== undefined) next[k] = p[k] ?? "";
      return next;
    });

  const save = () => {
    const patch: SetBuyerInput = {};
    for (const key of Object.keys(draft) as PartyKey[]) {
      const next = draft[key].trim() || null;
      if (next !== (current[key] ?? null)) patch[key] = next;
    }
    onSave(patch);
  };

  return (
    <Modal
      title={ours ? t("party.modalOurs") : which === "buyer" ? t("party.modalBuyer") : t("party.modalSeller")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {common("actions.cancel")}
          </Button>
          <Button variant="primary" onClick={save}>
            {common("actions.save")}
          </Button>
        </>
      }
    >
      <div className="sk-inv-form sk-inv-party-form">
        {!ours && pool.length > 0 && (
          <Field label={t("party.fromContact")} hint={t("party.fromContactHint")} className="sk-inv-form__wide">
            <Select
              value={draft.contactId}
              onChange={(e) => {
                const c = pool.find((x) => x.id === e.target.value);
                if (c) fill(partyFromContactRow(c));
                else setDraft((d) => ({ ...d, contactId: "" }));
              }}
            >
              <option value="">{t("party.noContact")}</option>
              {pool.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ?? t("party.unnamedContact")}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {ours && last && (
          <div className="sk-inv-form__wide sk-inv-hintbar">
            <span className="sk-small">
              {business?.name
                ? t("party.businessDetails", { name: last.name })
                : t("party.lastInvoice", { name: last.name })}
            </span>
            <Button size="sm" variant="soft" onClick={() => fill(last)}>
              {t("party.useThem")}
            </Button>
          </div>
        )}
        <Field label={t("party.name")} required className="sk-inv-form__wide">
          <Input value={draft.name} onChange={set("name")} placeholder={t("party.namePlaceholder")} autoFocus />
        </Field>
        <Field label={t("party.street")}>
          <Input value={draft.street} onChange={set("street")} />
        </Field>
        <Field label={t("party.street2")}>
          <Input value={draft.additionalStreet} onChange={set("additionalStreet")} />
        </Field>
        <div className="sk-inv-form__pair">
          <Field label={t("party.postalCode")}>
            <Input value={draft.postalCode} onChange={set("postalCode")} />
          </Field>
          <Field label={t("party.city")}>
            <Input value={draft.city} onChange={set("city")} />
          </Field>
        </div>
        <div className="sk-inv-form__pair">
          <Field label={t("party.region")}>
            <Input value={draft.region} onChange={set("region")} />
          </Field>
          <Field label={t("party.country")} required hint={t("party.countryHint")}>
            <Input
              value={draft.country}
              onChange={set("country")}
              list="sk-inv-countries"
              maxLength={2}
              style={{ textTransform: "uppercase" }}
            />
          </Field>
        </div>
        <datalist id="sk-inv-countries">
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {regionName(c)}
            </option>
          ))}
        </datalist>
        <Field label={t("party.vatNumber")} hint={t("party.vatHint")}>
          <Input value={draft.vatId} onChange={set("vatId")} />
        </Field>
        {which === "seller" && (draft.country.trim().toUpperCase() === "DE" || draft.taxNumber) && (
          <Field label={t("party.taxNumber")} hint={ours ? t("party.taxHint") : undefined}>
            <Input value={draft.taxNumber} onChange={set("taxNumber")} />
          </Field>
        )}
        <div className="sk-inv-form__pair">
          <Field label={t("party.companyNumber")}>
            <Input value={draft.registrationId} onChange={set("registrationId")} />
          </Field>
          <Field label={t("party.numberScheme")}>
            <SchemeSelect value={draft.registrationScheme} onChange={set("registrationScheme")} />
          </Field>
        </div>
        <div className="sk-inv-form__pair">
          <Field label={t("party.peppolAddress")} hint={t("party.peppolHint")}>
            <Input value={draft.endpointId} onChange={set("endpointId")} placeholder={draft.registrationId || undefined} />
          </Field>
          <Field label={t("party.addressScheme")}>
            <SchemeSelect value={draft.endpointScheme} onChange={set("endpointScheme")} />
          </Field>
        </div>
        <Field label={t("party.email")}>
          <Input type="email" value={draft.email} onChange={set("email")} />
        </Field>
        <Field label={t("party.phone")}>
          <Input value={draft.phone} onChange={set("phone")} />
        </Field>
      </div>
    </Modal>
  );
}

function SchemeSelect({ value, onChange }: { value: string; onChange: (e: { target: { value: string } }) => void }) {
  const { t } = useTranslation("invoice");
  const known = SCHEMES.some((s) => s.code === value);
  return (
    <Select value={value} onChange={onChange}>
      <option value="">{t("party.none")}</option>
      {!known && value && <option value={value}>{value}</option>}
      {SCHEMES.map((s) => (
        <option key={s.code} value={s.code}>
          {s.label}
        </option>
      ))}
    </Select>
  );
}

const KEYS: PartyKey[] = [
  "name",
  "contactId",
  "vatId",
  "taxNumber",
  "registrationId",
  "registrationScheme",
  "endpointId",
  "endpointScheme",
  "email",
  "phone",
  "street",
  "additionalStreet",
  "postalCode",
  "city",
  "region",
  "country",
];

function toDraft(p: Partial<Record<PartyKey, string | null | undefined>>): Record<PartyKey, string> {
  return Object.fromEntries(KEYS.map((k) => [k, p[k] ?? ""])) as Record<PartyKey, string>;
}
