/**
 * Which `tokentx` rows become transactions on a wallet account, and how.
 */
import { describe, expect, it } from "vitest";
import {
  ALICE,
  BOB,
  DAI_LOWER,
  LOOK_ALIKE,
  WALLET,
  hashOf,
  transfer,
} from "./fixtures.js";
import {
  MIN_CONFIRMATIONS,
  knownTransferKeys,
  planWalletImport,
  tokenAmount,
  transferKey,
} from "./parse.js";
import type { Stablecoin } from "./tokens.js";
import { stablecoinBySymbol } from "./tokens.js";

function token(symbol: string): Stablecoin {
  const found = stablecoinBySymbol(symbol);
  if (!found) throw new Error(`no ${symbol}`);
  return found;
}

const USDC = token("USDC");
const DAI = token("DAI");

function plan(
  rows: unknown,
  options: {
    known?: ReadonlySet<string>;
    token?: Stablecoin;
    wallet?: string;
  } = {},
) {
  let n = 0;
  return planWalletImport(rows, {
    wallet: options.wallet ?? WALLET,
    token: options.token ?? USDC,
    known: options.known ?? new Set(),
    newId: () => `tx-${String(++n)}`,
  });
}

const NONE = {
  received: 0,
  otherToken: 0,
  zero: 0,
  self: 0,
  notOurs: 0,
  unconfirmed: 0,
  known: 0,
  toImport: 0,
};

describe("planWalletImport", () => {
  it("incoming and outgoing", () => {
    const p = plan([
      transfer({
        hash: hashOf("a"),
        from: ALICE,
        to: WALLET,
        value: "1500000000",
      }),
      transfer({
        hash: hashOf("c"),
        from: WALLET,
        to: BOB,
        value: "200000000",
        blockNumber: "21000005",
        timeStamp: "1730000060",
      }),
    ]);
    expect(p.rows).toEqual([
      {
        id: "tx-1",
        bookedAt: "2024-10-27T03:33:20.000Z",
        amount: 1500,
        counterparty: "0x2222222222222222222222222222222222222222",
        description: null,
        reference: hashOf("a"),
        token: "USDC",
        blockNumber: 21000000,
        transferIndex: 0,
      },
      {
        id: "tx-2",
        bookedAt: "2024-10-27T03:34:20.000Z",
        amount: -200,
        counterparty: BOB,
        description: null,
        reference: hashOf("c"),
        token: "USDC",
        blockNumber: 21000005,
        transferIndex: 0,
      },
    ]);
    expect(p.counts).toEqual({ ...NONE, received: 2, toImport: 2 });
  });

  it("checksums the counterparty, keeps the hash in lower case, and knows the wallet in any case", () => {
    const sender = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    const p = plan(
      [
        transfer({
          hash: `0x${"A".repeat(64)}`,
          from: sender.toLowerCase(),
          to: WALLET,
        }),
      ],
      { wallet: `0x${"1".repeat(40)}` },
    );
    expect(p.rows[0]?.counterparty).toBe(sender);
    expect(p.rows[0]?.reference).toBe(hashOf("a"));

    const ours = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
    const q = plan([transfer({ from: ALICE, to: ours.toLowerCase() })], {
      wallet: ours,
    });
    expect(q.rows.map((r) => r.amount)).toEqual([1500]);
  });

  it("amounts from token units", () => {
    expect(tokenAmount("1234567890123456789012", 18)).toBe(1234.56789);
    expect(tokenAmount("1999999500000000000", 18)).toBe(2);
    expect(tokenAmount("1", 6)).toBe(0.000001);
    expect(tokenAmount("1500000000", 6)).toBe(1500);
    expect(tokenAmount("0", 18)).toBe(0);
    expect(() => tokenAmount("-1", 6)).toThrow();
    expect(() => tokenAmount("1.5", 6)).toThrow();

    // DAI's 18 decimals come from the allow-list, not from the row.
    const p = plan(
      [
        transfer({
          contractAddress: DAI_LOWER,
          tokenSymbol: "DAI",
          tokenDecimal: "6",
          from: WALLET,
          to: ALICE,
          value: "1234567890123456789012",
        }),
      ],
      { token: DAI },
    );
    expect(p.rows.map((r) => [r.token, r.amount])).toEqual([
      ["DAI", -1234.56789],
    ]);
  });

  it("ignores look-alikes, other tokens and zero-value transfers", () => {
    const p = plan([
      transfer({
        hash: hashOf("c"),
        contractAddress: LOOK_ALIKE,
        tokenName: "USDC",
        tokenSymbol: "USDC",
      }),
      // Address poisoning: a real USDC transfer of nothing "from" the wallet
      transfer({ hash: hashOf("d"), from: WALLET, to: BOB, value: "0" }),
      transfer({ hash: hashOf("e"), from: ALICE, to: BOB }),
      transfer({ hash: hashOf("f"), from: WALLET, to: WALLET }),
    ]);
    expect(p.rows).toEqual([]);
    expect(p.counts).toEqual({
      ...NONE,
      received: 4,
      otherToken: 1,
      zero: 1,
      notOurs: 1,
      self: 1,
    });
  });

  it("counts dust too small to show at six decimals as zero", () => {
    const p = plan(
      [transfer({ contractAddress: DAI_LOWER, value: "400000000000" })],
      { token: DAI },
    );
    expect(p.rows).toEqual([]);
    expect(p.counts.zero).toBe(1);
  });

  it(`waits for ${String(MIN_CONFIRMATIONS)} confirmations`, () => {
    const p = plan([
      transfer({ hash: hashOf("a"), confirmations: "63" }),
      transfer({ hash: hashOf("c"), confirmations: "64" }),
      transfer({ hash: hashOf("d"), confirmations: "" }),
    ]);
    expect(MIN_CONFIRMATIONS).toBe(64);
    expect(p.counts.unconfirmed).toBe(2);
    expect(p.rows.map((r) => r.reference)).toEqual([hashOf("c")]);
  });

  it("two transfers in one transaction", () => {
    const rows = [
      transfer({ hash: hashOf("a"), value: "100000000" }),
      transfer({ hash: hashOf("a"), value: "250000000" }),
    ];
    const forward = plan(rows);
    expect(forward.rows.map((r) => [r.amount, r.transferIndex])).toEqual([
      [100, 0],
      [250, 1],
    ]);
    const backward = plan([...rows].reverse());
    expect(backward.rows.map((r) => [r.amount, r.transferIndex])).toEqual([
      [250, 1],
      [100, 0],
    ]);

    // Values compare as numbers, not text ("10…" sorts before "9…" as text);
    // sender before receiver before value.
    const mixed = plan([
      transfer({ hash: hashOf("c"), value: "10000000" }),
      transfer({ hash: hashOf("c"), value: "9000000" }),
      transfer({
        hash: hashOf("c"),
        from: WALLET,
        to: ALICE,
        value: "1000000",
      }),
    ]);
    expect(mixed.rows.map((r) => [r.amount, r.transferIndex])).toEqual([
      [10, 2],
      [9, 1],
      [-1, 0],
    ]);
  });

  it("numbers a transaction's transfers before leaving any out", () => {
    // The zero-value row is never imported but keeps its place, so the
    // real transfer's key does not depend on what is filtered.
    const p = plan([
      transfer({ hash: hashOf("a"), value: "0" }),
      transfer({ hash: hashOf("a"), value: "5000000" }),
    ]);
    expect(p.rows.map((r) => [r.amount, r.transferIndex])).toEqual([[5, 1]]);
  });

  it("re-sync imports nothing", () => {
    const rows = [
      transfer({ hash: hashOf("a"), value: "100000000" }),
      transfer({ hash: hashOf("a"), value: "250000000" }),
    ];
    const first = plan(rows);
    const known = new Set(
      first.rows.map((r) => transferKey(r.reference, r.transferIndex)),
    );
    const second = plan(rows, { known });
    expect(second.rows).toEqual([]);
    expect(second.counts).toEqual({ ...NONE, received: 2, known: 2 });
  });

  it("takes what is not a list of rows as no rows", () => {
    expect(plan(null)).toEqual({ rows: [], counts: NONE });
    expect(plan([null, "row"]).counts).toEqual(NONE);
  });

  it("stops on a transfer of the token it cannot read", () => {
    expect(() => plan([transfer({ value: "1.5" })])).toThrow(/value/);
    expect(() => plan([transfer({ blockNumber: "" })])).toThrow(/blockNumber/);
    expect(() => plan([transfer({ from: "0x12" })])).toThrow(/from/);
    expect(() => plan([transfer({ hash: "0x12" })])).toThrow(/hash/);
  });
});

describe("keys", () => {
  it("keys a transfer on its hash in lower case and its index", () => {
    expect(transferKey(`0x${"A".repeat(64)}`, 0)).toBe(`${hashOf("a")}#0`);
  });

  it("collects the keys an account holds, as its import checks them", () => {
    const keys = knownTransferKeys([
      { reference: hashOf("a"), transferIndex: 0 },
      { reference: hashOf("a"), transferIndex: 1 },
      { reference: "bank-ref-1", transferIndex: null },
      { reference: null, transferIndex: null },
      { reference: "bank-ref-2" },
    ]);
    expect([...keys]).toEqual([
      `${hashOf("a")}#0`,
      `${hashOf("a")}#1`,
      "bank-ref-1",
      "bank-ref-2",
    ]);
    const p = plan(
      [
        transfer({ hash: hashOf("a"), value: "100000000" }),
        transfer({ hash: hashOf("a"), value: "250000000" }),
        transfer({ hash: hashOf("c") }),
      ],
      { known: keys },
    );
    expect(p.rows.map((r) => r.reference)).toEqual([hashOf("c")]);
    expect(p.counts.known).toBe(2);
  });
});
