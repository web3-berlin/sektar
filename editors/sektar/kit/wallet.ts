/**
 * A crypto wallet as an integration: the address it watches, one Sektar
 * account per stablecoin, and the words for what is wrong with an address.
 * An Ethereum address is the integration's "bank connection" (`eip155:1:` and
 * the address in lower case, as CAIP-10 writes it), and each token is one of
 * its accounts, keyed by the token's contract. Kept free of React so the
 * create flow's rules can be tested on their own.
 */
import type { AccountKind } from "document-models/bank-account";
import type { PaymentMethod } from "document-models/invoice";
import type { DocumentDriveDocument } from "@powerhousedao/shared/document-drive";
import {
  checkAddress,
  checksumAddress,
  sameAddress,
  shortAddress,
} from "../../../pieces/etherscan/lib/address.js";
import {
  ETHEREUM_CHAIN_ID,
  STABLECOINS,
} from "../../../pieces/etherscan/lib/tokens.js";
import { createAccount, setWallet, setWalletContacts } from "./data.js";
import type { BankAccountChoice, CreateChoices } from "./integrations.js";

export type WalletChoice = NonNullable<CreateChoices["wallet"]>;

/** What the address field says, as the person reads it. */
export const ADDRESS_PROBLEMS = {
  shape:
    "That is not an Ethereum address: 0x followed by 40 letters and digits.",
  checksum:
    "The capital letters don't match this address's checksum. Copy the address again from your wallet.",
  connected: "This wallet is already connected.",
  listed: "This address is already listed.",
} as const;

/** The integration's source key for a wallet: "eip155:1:0x5aae…" */
export function walletSourceKey(chainId: number, address: string): string {
  return `eip155:${chainId}:${address.trim().toLowerCase()}`;
}

const SOURCE = /^eip155:(\d+):(0x[0-9a-f]{40})$/i;

/** The wallet a source key names, its address checksummed; null for a bank's. */
export function walletOfSource(
  bankConnectionId: string,
): { chainId: number; address: string } | null {
  const found = SOURCE.exec(bankConnectionId);
  if (!found) return null;
  return {
    chainId: Number(found[1]),
    address: checksumAddress(found[2]),
  };
}

/**
 * The addresses of the wallets still connected: every integration's but
 * those being removed. The accounts a removed wallet left in the books are
 * not counted: adding its address again takes them up
 * (`existingWalletAccount`).
 */
export function connectedWalletAddresses(
  integrations: readonly {
    state: { intent: { archived: boolean; source?: unknown } };
  }[],
): string[] {
  return integrations
    .filter((d) => !d.state.intent.archived)
    .map(
      (d) =>
        walletOfSource(
          (d.state.intent.source as { bankConnectionId?: string } | null)
            ?.bankConnectionId ?? "",
        )?.address,
    )
    .filter((a): a is string => Boolean(a));
}

/**
 * What is wrong with what was typed as the wallet's address, or null when
 * nothing is. `connected`: the addresses of the wallets already brought in.
 */
export function addressProblem(
  input: string,
  connected: readonly string[],
): string | null {
  const check = checkAddress(input);
  if (!check.ok) return ADDRESS_PROBLEMS[check.problem];
  if (connected.some((c) => sameAddress(c, check.address))) {
    return ADDRESS_PROBLEMS.connected;
  }
  return null;
}

/**
 * What is wrong with what was typed as a contact's paying address, or null
 * when nothing is. `listed`: the addresses the contact pays from already.
 */
export function payingAddressProblem(
  input: string,
  listed: readonly string[],
): string | null {
  const check = checkAddress(input);
  if (!check.ok) return ADDRESS_PROBLEMS[check.problem];
  if (listed.some((a) => sameAddress(a, check.address))) {
    return ADDRESS_PROBLEMS.listed;
  }
  return null;
}

/** Whether Connect may go on: a working key, and an address with nothing wrong. */
export function connectReady(
  choices: CreateChoices,
  connected: readonly string[],
): boolean {
  return Boolean(
    choices.connectionId &&
    choices.wallet &&
    addressProblem(choices.wallet.address, connected) === null,
  );
}

/**
 * The wallet's accounts as the create flow brings them in, in the
 * allow-list's order: one per token picked, each a new WALLET account named
 * after the integration and the token, in the token's currency.
 */
export function walletChoices(
  name: string,
  wallet: WalletChoice,
): { bankConnectionId: string; accounts: BankAccountChoice[] } {
  const bankConnectionId = walletSourceKey(ETHEREUM_CHAIN_ID, wallet.address);
  return {
    bankConnectionId,
    accounts: STABLECOINS.filter((t) => wallet.tokens.includes(t.symbol)).map(
      (t) => ({
        accountId: t.contract.toLowerCase(),
        accountKey: `${bankConnectionId}:${t.symbol}`,
        label: t.symbol,
        bankAccountId: null,
        name: `${name} · ${t.symbol}`,
        currency: t.currency,
        ibanMasked: null,
        kind: "WALLET",
      }),
    ),
  };
}

/** An account the books hold, as the finance index lists it. */
export type HeldAccount = {
  id: string;
  kind: string;
  walletChainId: number | null;
  walletAddress: string | null;
  walletTokenContract: string | null;
};

/**
 * The WALLET account already watching this token contract at this address
 * on this chain, or null. A wallet removed and added again takes its
 * accounts up, with their transactions: its sync goes on from the last
 * block they hold, and nothing comes in twice.
 */
export function existingWalletAccount(
  held: readonly HeldAccount[],
  chainId: number,
  address: string,
  tokenContract: string,
): string | null {
  const found = held.find(
    (a) =>
      a.kind === "WALLET" &&
      a.walletChainId === chainId &&
      a.walletAddress !== null &&
      sameAddress(a.walletAddress, address) &&
      a.walletTokenContract !== null &&
      sameAddress(a.walletTokenContract, tokenContract),
  );
  return found?.id ?? null;
}

/** The writes creating a wallet's accounts takes; the kit's own by default. */
export type WalletAccountWrites = {
  createAccount: (
    drive: DocumentDriveDocument,
    input: Parameters<typeof createAccount>[1],
  ) => Promise<string>;
  setWallet: (
    accountId: string,
    wallet: Parameters<typeof setWallet>[1],
  ) => Promise<unknown>;
  setWalletContacts: (
    accountIds: readonly string[],
    contactIds: readonly string[],
  ) => Promise<unknown>;
};

/**
 * Makes the wallet's accounts in the Business drive before the integration
 * that names them: each a WALLET account at "Ethereum" in its token's
 * currency, watching the address (checksummed) and the token's contract,
 * and all of them linked to the clients picked. A token whose account the
 * books hold already (`held`: the wallet was removed and is added again) is
 * that account, as it is: only its clients become the ones picked.
 */
export async function createWalletAccounts(
  drive: DocumentDriveDocument,
  name: string,
  wallet: WalletChoice,
  held: readonly HeldAccount[] = [],
  writes: WalletAccountWrites = { createAccount, setWallet, setWalletContacts },
): Promise<{ bankConnectionId: string; accounts: BankAccountChoice[] }> {
  const { bankConnectionId, accounts } = walletChoices(name, wallet);
  const address = checksumAddress(wallet.address.trim());
  const made: BankAccountChoice[] = [];
  const ids: string[] = [];
  let kept = false;
  for (const account of accounts) {
    const token = STABLECOINS.find((t) => t.symbol === account.label);
    if (!token) continue;
    const existing = existingWalletAccount(
      held,
      ETHEREUM_CHAIN_ID,
      address,
      token.contract,
    );
    if (existing) {
      made.push({ ...account, bankAccountId: existing });
      ids.push(existing);
      kept = true;
      continue;
    }
    const id = await writes.createAccount(drive, {
      name: account.name,
      institution: "Ethereum",
      kind: "WALLET",
      currency: token.currency,
    });
    await writes.setWallet(id, {
      chainId: ETHEREUM_CHAIN_ID,
      address,
      token: token.symbol,
      tokenContract: token.contract,
    });
    made.push({ ...account, bankAccountId: id });
    ids.push(id);
  }
  // A kept account drops the clients it had: the ones picked now are all
  if (wallet.contactIds.length > 0 || kept) {
    await writes.setWalletContacts(ids, wallet.contactIds);
  }
  return { bankConnectionId, accounts: made };
}

/** The address on Etherscan, where anyone can see its transfers. */
export function etherscanAddressUrl(address: string): string {
  return `https://etherscan.io/address/${address}`;
}

/** A transaction on Etherscan, by its hash. */
export function etherscanTxUrl(hash: string): string {
  return `https://etherscan.io/tx/${hash}`;
}

/** How a payment on an account is recorded on an invoice. */
export function paymentMethodFor(kind: AccountKind): PaymentMethod {
  if (kind === "CREDIT_CARD") return "CARD";
  if (kind === "WALLET") return "OTHER";
  return "BANK_TRANSFER";
}

/**
 * The sender to remember on the client when an incoming wallet transfer is
 * matched by hand to an invoice with a contact; null when there is nothing
 * to remember. The address is kept in lower case.
 */
export function senderToRemember(
  tx: { amount: number; counterparty: string },
  accountKind: AccountKind,
  candidate: { kind: string; contactId: string | null },
): { contactId: string; address: string } | null {
  if (accountKind !== "WALLET" || tx.amount <= 0) return null;
  if (candidate.kind !== "INVOICE" || !candidate.contactId) return null;
  const check = checkAddress(tx.counterparty);
  if (!check.ok) return null;
  return {
    contactId: candidate.contactId,
    address: check.address.toLowerCase(),
  };
}

/**
 * What a match by hand says it remembered: the sender's short address and
 * the client it now names, so an address others pay from too (an
 * exchange's) is never pinned on one client unseen.
 */
export function rememberedSenderNote(
  address: string,
  clientName: string | null | undefined,
): string {
  const check = checkAddress(address);
  const shown = shortAddress(check.ok ? check.address : address);
  return `Remembered ${shown} as a paying address of ${clientName || "the client"}.`;
}

/** A wallet transfer's other side: the contact's name, else the short address. */
export function walletCounterparty(
  counterparty: string,
  contactName: string | null | undefined,
): string {
  if (contactName) return contactName;
  return checkAddress(counterparty).ok
    ? shortAddress(counterparty)
    : counterparty;
}
