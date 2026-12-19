/**
 * Etherscan `tokentx` rows to a wallet account's IMPORT_TRANSACTIONS rows.
 *
 * Pure, so a test shows exactly which transfers a sync would book. A row is
 * kept only when it moved the account's own token (by contract, never by
 * name), into or out of the wallet but not both, for more than nothing, and
 * at least MIN_CONFIRMATIONS blocks ago.
 *
 * `tokentx` carries no log index, so a transfer is keyed by its transaction
 * hash and its place among that transaction's transfers of the token, sorted
 * by sender, receiver and value. Identical transfers are interchangeable, so
 * the key does not depend on the order Etherscan lists them in. The model
 * refuses a whole import when one key was imported before, so rows the
 * account already holds are left out here rather than refused there.
 */
import { checksumAddress } from "./address.js";
import type { Stablecoin } from "./tokens.js";

/** One `tokentx` row, the fields read here (Etherscan sends more). */
export type EtherscanTransfer = {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  contractAddress: string;
  value: string;
  tokenSymbol: string;
  tokenDecimal: string;
  confirmations: string;
};

export type WalletRow = {
  id: string;
  bookedAt: string;
  amount: number;
  counterparty: string;
  description: null;
  reference: string;
  token: string;
  blockNumber: number;
  transferIndex: number;
};

export type WalletPlan = {
  rows: WalletRow[];
  counts: {
    received: number;
    /** Another contract, look-alikes named like the token included. */
    otherToken: number;
    /** Nothing moved, or less than a millionth: address poisoning. */
    zero: number;
    /** From the wallet to itself. */
    self: number;
    notOurs: number;
    unconfirmed: number;
    known: number;
    toImport: number;
  };
};

/** About 13 minutes: a reorganised block never lands. */
export const MIN_CONFIRMATIONS = 64;

/** Amounts are booked to this many decimals. */
const BOOKED_DECIMALS = 6;

/** Token units to tokens, exact through BigInt, rounded half up to 6 decimals. */
export function tokenAmount(value: string, decimals: number): number {
  if (!/^\d+$/.test(value)) throw new Error(`Not a token amount: ${value}`);
  const units = BigInt(value);
  let micro: bigint;
  if (decimals >= BOOKED_DECIMALS) {
    const step = 10n ** BigInt(decimals - BOOKED_DECIMALS);
    micro = (units + step / 2n) / step;
  } else {
    micro = units * 10n ** BigInt(BOOKED_DECIMALS - decimals);
  }
  const whole = micro / 1_000_000n;
  const fraction = (micro % 1_000_000n).toString().padStart(6, "0");
  // The decimal text parses to the double nearest the exact amount.
  return Number(`${whole.toString()}.${fraction}`);
}

/** The key the account's import checks: `<hash in lower case>#<index>`. */
export function transferKey(hash: string, transferIndex: number): string {
  return `${hash.toLowerCase()}#${String(transferIndex)}`;
}

/**
 * The keys an account's transactions hold, exactly as its import compares
 * them: a chain transfer by `<reference>#<transferIndex>`, a bank row by its
 * reference. Pass the result as `known` to leave those rows out.
 */
export function knownTransferKeys(
  transactions: ReadonlyArray<{
    reference?: string | null;
    transferIndex?: number | null;
  }>,
): Set<string> {
  const keys = new Set<string>();
  for (const t of transactions) {
    if (!t.reference) continue;
    keys.add(
      t.transferIndex === undefined || t.transferIndex === null
        ? t.reference
        : `${t.reference}#${String(t.transferIndex)}`,
    );
  }
  return keys;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const DIGITS = /^\d+$/;

type Row = Record<string, unknown>;

function text(row: Row, field: string): string {
  const value = row[field];
  return typeof value === "string" ? value : "";
}

/** A row of the token's contract must be readable: money is never guessed. */
function readable(row: Row): EtherscanTransfer {
  const checks: Array<[string, RegExp]> = [
    ["hash", HASH],
    ["from", ADDRESS],
    ["to", ADDRESS],
    ["value", DIGITS],
    ["blockNumber", DIGITS],
    ["timeStamp", DIGITS],
  ];
  for (const [field, shape] of checks) {
    if (!shape.test(text(row, field))) {
      throw new Error(
        `Etherscan sent a transfer this step cannot read: its ${field} is "${text(row, field)}"`,
      );
    }
  }
  return {
    blockNumber: text(row, "blockNumber"),
    timeStamp: text(row, "timeStamp"),
    hash: text(row, "hash").toLowerCase(),
    from: text(row, "from").toLowerCase(),
    to: text(row, "to").toLowerCase(),
    contractAddress: text(row, "contractAddress").toLowerCase(),
    value: text(row, "value"),
    tokenSymbol: text(row, "tokenSymbol"),
    tokenDecimal: text(row, "tokenDecimal"),
    confirmations: text(row, "confirmations"),
  };
}

function compare(a: EtherscanTransfer, b: EtherscanTransfer): number {
  if (a.from !== b.from) return a.from < b.from ? -1 : 1;
  if (a.to !== b.to) return a.to < b.to ? -1 : 1;
  const x = BigInt(a.value);
  const y = BigInt(b.value);
  return x === y ? 0 : x < y ? -1 : 1;
}

export function planWalletImport(
  transfers: unknown,
  options: {
    wallet: string;
    token: Stablecoin;
    known: ReadonlySet<string>;
    newId: () => string;
  },
): WalletPlan {
  // Untyped on the way in: a Json prop holds whatever the expression gave.
  const list: Row[] = (
    Array.isArray(transfers) ? (transfers as unknown[]) : []
  ).filter(
    (entry): entry is Row => typeof entry === "object" && entry !== null,
  );
  const wallet = options.wallet.trim().toLowerCase();
  const contract = options.token.contract.toLowerCase();
  const counts = {
    received: list.length,
    otherToken: 0,
    zero: 0,
    self: 0,
    notOurs: 0,
    unconfirmed: 0,
    known: 0,
    toImport: 0,
  };

  // The token's rows, numbered within their transaction before any is left
  // out, so a row's index never depends on what else is filtered.
  const ours: EtherscanTransfer[] = [];
  for (const row of list) {
    if (text(row, "contractAddress").toLowerCase() !== contract) {
      counts.otherToken += 1;
      continue;
    }
    ours.push(readable(row));
  }
  const byHash = new Map<string, EtherscanTransfer[]>();
  for (const t of ours) {
    const group = byHash.get(t.hash) ?? [];
    group.push(t);
    byHash.set(t.hash, group);
  }
  const indexOf = new Map<EtherscanTransfer, number>();
  for (const group of byHash.values()) {
    [...group].sort(compare).forEach((t, i) => indexOf.set(t, i));
  }

  const rows: WalletRow[] = [];
  for (const t of ours) {
    const incoming = t.to === wallet;
    const outgoing = t.from === wallet;
    if (incoming && outgoing) {
      counts.self += 1;
      continue;
    }
    if (!incoming && !outgoing) {
      counts.notOurs += 1;
      continue;
    }
    const amount = tokenAmount(t.value, options.token.decimals);
    if (amount === 0) {
      counts.zero += 1;
      continue;
    }
    if (!(Number(t.confirmations) >= MIN_CONFIRMATIONS)) {
      counts.unconfirmed += 1;
      continue;
    }
    const transferIndex = indexOf.get(t) ?? 0;
    if (options.known.has(transferKey(t.hash, transferIndex))) {
      counts.known += 1;
      continue;
    }
    rows.push({
      id: options.newId(),
      bookedAt: new Date(Number(t.timeStamp) * 1000).toISOString(),
      amount: incoming ? amount : -amount,
      counterparty: checksumAddress(incoming ? t.from : t.to),
      description: null,
      reference: t.hash,
      token: options.token.symbol,
      blockNumber: Number(t.blockNumber),
      transferIndex,
    });
  }
  counts.toImport = rows.length;
  return { rows, counts };
}
