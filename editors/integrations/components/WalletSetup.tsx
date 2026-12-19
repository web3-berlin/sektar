import {
  addDocument,
  dispatchActions,
  useDocumentSafe,
  useSelectedDrive,
} from "@powerhousedao/reactor-browser";
import { isBankAccountDocument } from "document-models/bank-account";
import { useEffect, useMemo, useState } from "react";
import { checkAddress } from "../../../pieces/etherscan/lib/address.js";
import { STABLECOINS } from "../../../pieces/etherscan/lib/tokens.js";
import { setWalletContacts } from "../../sektar/kit/data.js";
import {
  ETHERSCAN_CONNECTOR,
  saveEtherscanKey,
} from "../../sektar/kit/etherscan-connection.js";
import {
  useContactOptions,
  type ContactRow,
} from "../../sektar/kit/finance-index.js";
import {
  useHubDrive,
  useIntegrationItems,
  type IntegrationItem,
} from "../../sektar/kit/integration-index.js";
import { copyFor, type CreateChoices } from "../../sektar/kit/integrations.js";
import {
  Alert,
  Button,
  Dl,
  Field,
  Icon,
  Input,
  Select,
  Switch,
} from "../../sektar/kit/ui.js";
import {
  addressProblem,
  connectedWalletAddresses,
  etherscanAddressUrl,
  walletOfSource,
  type WalletChoice,
} from "../../sektar/kit/wallet.js";
import {
  checkConnection,
  createSecret,
  runtimeConnections,
  useWorkflowRuntimeUrl,
  type RuntimeConnection,
} from "../../sektar/kit/workflow-runtime.js";

const CONNECTION_TYPE = "powerhouse/connection";
const NO_WALLET: WalletChoice = { address: "", tokens: [], contactIds: [] };

type Patch = (p: Partial<CreateChoices>) => void;

/**
 * The addresses of the wallets already brought in, by any integration not
 * being removed. A removed wallet's accounts do not count: added again, it
 * takes them up.
 */
export function useConnectedWallets(): string[] {
  const [drive] = useSelectedDrive();
  const integrations = useIntegrationItems(drive);
  return useMemo(
    () => connectedWalletAddresses(integrations ?? []),
    [integrations],
  );
}

/**
 * Connect, for a crypto wallet: the Etherscan key (one already on this
 * computer, or a new one saved and checked in place) and the address to
 * watch, checked as it is typed and stored with EIP-55's capitals.
 */
export function WalletConnect({
  choices,
  patch,
  connected,
}: {
  choices: CreateChoices;
  patch: Patch;
  /** The addresses already brought in */
  connected: readonly string[];
}) {
  const url = useWorkflowRuntimeUrl();
  const workflows = useHubDrive("workflows");
  const wallet = choices.wallet ?? NO_WALLET;
  const [keys, setKeys] = useState<RuntimeConnection[] | null>(null);
  const [asked, setAsked] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  // A key saved and checked in this flow, working before the list says so
  const [verified, setVerified] = useState<string | null>(null);
  const [another, setAnother] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [checking, setChecking] = useState(false);
  const [keyProblem, setKeyProblem] = useState<string | null>(null);
  // The connection a key that did not work was saved on: the next one goes there
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let stopped = false;
    runtimeConnections(url)
      .then((all) => {
        if (stopped) return;
        const etherscan = all.filter(
          (c) => c.connectorId === ETHERSCAN_CONNECTOR,
        );
        setKeys(etherscan);
        const working = etherscan.filter((c) => c.status === "OK");
        if (!choices.connectionId && working.length === 1) {
          patch({ connectionId: working[0].id });
        }
      })
      .catch((e: unknown) => !stopped && setListError(String(e)));
    return () => {
      stopped = true;
    };
    // once per runtime, and after a key is saved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, asked]);

  const works = (k: RuntimeConnection) =>
    k.status === "OK" || k.id === verified;
  const working = (keys ?? []).filter(works);
  const adding = keys !== null && (working.length === 0 || another);

  const check = async () => {
    const value = apiKey;
    // Out of the field at once, whatever the check says
    setApiKey("");
    if (!value.trim()) return;
    if (!workflows) {
      setKeyProblem("The Workflows drive is not open");
      return;
    }
    setChecking(true);
    setKeyProblem(null);
    try {
      const result = await saveEtherscanKey(
        {
          addConnection: async (name) =>
            (await addDocument(workflows.header.id, name, CONNECTION_TYPE)).id,
          dispatch: (id, actions) => dispatchActions(actions, id),
          createSecret: (id, secret, label) =>
            createSecret(url, id, secret, label),
          checkConnection: (id) => checkConnection(url, id),
        },
        value,
        failed,
      );
      if (result.ok) {
        setFailed(undefined);
        setVerified(result.connectionId);
        setAnother(false);
        patch({ connectionId: result.connectionId });
        setAsked((n) => n + 1);
      } else {
        setFailed(result.connectionId);
        setKeyProblem(result.detail ?? "Etherscan did not take the key.");
      }
    } catch (e) {
      setKeyProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const problem = addressProblem(wallet.address, connected);
  const typed = wallet.address.trim();
  const showProblem =
    typed !== "" && (touched || typed.length >= 42) ? problem : null;

  return (
    <div className="sk-stack sk-stack--4">
      {keys !== null && keys.length > 0 && !adding && (
        <Field label="Etherscan connection">
          <Select
            value={choices.connectionId ?? ""}
            onChange={(e) => patch({ connectionId: e.target.value })}
          >
            <option value="" disabled>
              Pick one
            </option>
            {keys.map((k) => (
              <option key={k.id} value={k.id} disabled={!works(k)}>
                {[k.name, k.accountLabel].filter(Boolean).join(" · ") || k.id}
                {works(k) ? "" : " (not working)"}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {keys !== null && !adding && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAnother(true);
              setKeyProblem(null);
              patch({ connectionId: undefined });
            }}
          >
            Use another key
          </Button>
        </div>
      )}
      {adding && (
        <div className="sk-stack sk-stack--2">
          <Field
            label="Etherscan API key"
            error={keyProblem ?? undefined}
            hint="A free key from etherscan.io, under API Dashboard → API Keys. It is kept in the workflow runtime's secret store, never in a document."
          >
            <Input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && apiKey.trim() && !checking) {
                  e.preventDefault();
                  void check();
                }
              }}
              autoComplete="off"
              spellCheck={false}
              disabled={checking}
            />
          </Field>
          <div className="sk-row sk-row--2">
            <Button
              variant="secondary"
              onClick={() => void check()}
              disabled={checking || !apiKey.trim()}
            >
              {checking ? "Checking…" : "Check key"}
            </Button>
            {working.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  setAnother(false);
                  setApiKey("");
                  setKeyProblem(null);
                }}
                disabled={checking}
              >
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}
      {keys === null && !listError && (
        <p className="sk-small sk-text-muted">Looking for Etherscan keys…</p>
      )}
      {listError && (
        <Alert tone="danger" title="Could not ask the workflow runtime">
          {listError}
        </Alert>
      )}
      <Field
        label="Wallet address"
        error={showProblem ?? undefined}
        hint="The address you receive and pay with. Sektar only reads it."
      >
        <Input
          className="sk-font-mono"
          value={wallet.address}
          placeholder="0x…"
          onChange={(e) =>
            patch({ wallet: { ...wallet, address: e.target.value } })
          }
          onBlur={() => {
            setTouched(true);
            const c = checkAddress(wallet.address);
            if (c.ok && c.address !== wallet.address) {
              patch({ wallet: { ...wallet, address: c.address } });
            }
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
    </div>
  );
}

/**
 * Which tokens, for a crypto wallet: the four stablecoins (each its own
 * account in Sektar), the clients who pay from it, and how often to check.
 */
export function WalletTokens({
  choices,
  patch,
}: {
  choices: CreateChoices;
  patch: Patch;
}) {
  const copy = copyFor(choices.kind, choices.provider);
  const wallet = choices.wallet ?? NO_WALLET;
  const contacts = useContactOptions();
  const interval = `${choices.every.value}-${choices.every.unit}`;
  const tick = (symbol: WalletChoice["tokens"][number], on: boolean) =>
    patch({
      wallet: {
        ...wallet,
        tokens: on
          ? [...wallet.tokens.filter((t) => t !== symbol), symbol]
          : wallet.tokens.filter((t) => t !== symbol),
      },
    });

  return (
    <div className="sk-stack sk-stack--4">
      <fieldset className="sk-intg-fieldset sk-stack sk-stack--3">
        <legend className="sk-label sk-mb-1">{copy.sourceLabel}</legend>
        {STABLECOINS.map((t) => (
          <label key={t.symbol} className="sk-check">
            <input
              type="checkbox"
              checked={wallet.tokens.includes(t.symbol)}
              onChange={(e) => tick(t.symbol, e.target.checked)}
            />{" "}
            {t.symbol}
            <span className="sk-text-muted"> · booked as {t.currency}</span>
          </label>
        ))}
      </fieldset>
      <ClientPicker
        value={wallet.contactIds}
        options={contacts}
        onChange={(contactIds) => patch({ wallet: { ...wallet, contactIds } })}
        hint="Optional. A payment from this wallet settles an open invoice of these clients when exactly one asks for the amount."
      />
      <div className="sk-intg-row">
        <div>
          <div className="sk-integration__label">Changes as they happen</div>
          <div className="sk-integration__meta">{copy.liveMeta}</div>
        </div>
        <Switch
          checked={choices.live}
          onChange={(live) => patch({ live })}
          label="Live updates"
        />
      </div>
      {choices.live && (
        <Field label="Check every">
          <Select
            value={interval}
            onChange={(e) => {
              const found = copy.intervals?.find(
                (i) => `${i.value}-${i.unit}` === e.target.value,
              );
              if (found)
                patch({ every: { value: found.value, unit: found.unit } });
            }}
            style={{ maxWidth: 240 }}
          >
            {(copy.intervals ?? []).map((i) => (
              <option
                key={`${i.value}-${i.unit}`}
                value={`${i.value}-${i.unit}`}
              >
                {i.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}

/** The clients a wallet is linked to: each one with a way to unlink it, and a select to add another. */
export function ClientPicker({
  value,
  options,
  onChange,
  disabled,
  hint,
}: {
  value: readonly string[];
  options: readonly ContactRow[];
  onChange: (contactIds: string[]) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const rest = options.filter((o) => !value.includes(o.id));
  return (
    <fieldset className="sk-intg-fieldset sk-stack sk-stack--2">
      <legend className="sk-label sk-mb-1">Linked clients</legend>
      {value.length > 0 && (
        <div className="sk-row sk-row--2 sk-row--wrap">
          {value.map((id) => {
            const name = options.find((o) => o.id === id)?.name ?? "A contact";
            return (
              <span
                key={id}
                className="sk-badge sk-badge--outline sk-row sk-row--2"
                style={{ gap: 4 }}
              >
                {name}
                <button
                  type="button"
                  aria-label={`Unlink ${name}`}
                  disabled={disabled}
                  onClick={() => onChange(value.filter((x) => x !== id))}
                  style={{
                    border: 0,
                    background: "none",
                    cursor: "pointer",
                    display: "inline-flex",
                  }}
                >
                  <Icon name="close" size={16} mono />
                </button>
              </span>
            );
          })}
        </div>
      )}
      <Select
        value=""
        aria-label="Add a client"
        onChange={(e) => {
          if (e.target.value) onChange([...value, e.target.value]);
        }}
        disabled={disabled || rest.length === 0}
        style={{ maxWidth: 320 }}
      >
        <option value="">
          {options.length === 0
            ? "No contacts yet"
            : rest.length === 0
              ? "Every contact is linked"
              : "Add a client…"}
        </option>
        {rest.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name ?? o.id}
          </option>
        ))}
      </Select>
      {hint && <span className="sk-hint">{hint}</span>}
    </fieldset>
  );
}

/**
 * A crypto wallet on its integration's page: the address it watches (on
 * Etherscan, where anyone can look), its tokens, and the clients who pay
 * from it, changed on every token's account at once.
 */
export function WalletCard({ integration }: { integration: IntegrationItem }) {
  const source = integration.state.intent.source as {
    bankConnectionId?: string;
    accounts?: { bankAccountId: string; label?: string | null }[];
  } | null;
  const wallet = walletOfSource(source?.bankConnectionId ?? "");
  const accounts = source?.accounts ?? [];
  const ids = accounts.map((a) => a.bankAccountId);
  // Every token's account holds the same clients: the first one says them.
  // Read without suspending: the page shows while it loads, or if the
  // Business drive is not on this device.
  const { data } = useDocumentSafe(ids[0]);
  const first = data && isBankAccountDocument(data) ? data : undefined;
  const linked = first?.state.global.wallet?.contactIds ?? [];
  const contacts = useContactOptions();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (contactIds: string[]) => {
    setSaving(true);
    setError(null);
    try {
      await setWalletContacts(ids, contactIds);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="sk-card">
      <div className="sk-card__header">
        <div>
          <h3 className="sk-card__title">Wallet</h3>
          <p className="sk-small sk-text-muted sk-mt-1">
            On Ethereum. Its whole history came in with the first sync
          </p>
        </div>
      </div>
      <Dl
        rows={[
          {
            label: "Address",
            value: wallet ? (
              <span className="sk-stack sk-stack--1">
                <span
                  className="sk-font-mono"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {wallet.address}
                </span>
                <a
                  href={etherscanAddressUrl(wallet.address)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sk-row sk-row--2"
                  style={{ display: "inline-flex" }}
                >
                  View on Etherscan
                  <Icon name="arrow-up-right" size={16} mono />
                </a>
              </span>
            ) : (
              "Not known"
            ),
          },
          {
            label: "Tokens",
            value:
              accounts
                .map((a) => a.label)
                .filter(Boolean)
                .join(", ") || "None",
          },
        ]}
      />
      <div className="sk-mt-4">
        <ClientPicker
          value={linked}
          options={contacts}
          onChange={(contactIds) => void change(contactIds)}
          disabled={!first || saving}
          hint="A payment from this wallet settles an open invoice of these clients when exactly one asks for the amount."
        />
      </div>
      {error && (
        <div className="sk-mt-4">
          <Alert tone="danger" title="Could not change the linked clients">
            {error}
          </Alert>
        </div>
      )}
    </section>
  );
}
