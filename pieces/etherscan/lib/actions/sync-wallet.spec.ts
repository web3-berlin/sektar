/**
 * The sync step against a fake reactor and a mocked Etherscan: what it
 * imports, what it matches, and what it leaves for you.
 *
 * `.spec.ts` so codegen never claims the filename.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Client from "../client.js";
import { EtherscanError } from "../client.js";
import { ALICE, BOB, TEST_KEY, WALLET, hashOf, transfer } from "../fixtures.js";
import type { SyncWalletResult } from "../sync.js";

const fetched = vi.hoisted(() => ({
  calls: [] as Record<string, unknown>[],
  rows: [] as unknown[],
  fail: null as Error | null,
}));

vi.mock("../client.js", async (original) => ({
  ...(await original<typeof Client>()),
  fetchTokenTransfers: (params: Record<string, unknown>) => {
    fetched.calls.push(params);
    return fetched.fail
      ? Promise.reject(fetched.fail)
      : Promise.resolve(fetched.rows);
  },
}));

const { etherscanSyncWalletAction } = await import("./sync-wallet.js");

const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

type Sent = {
  documentId: string;
  actions: { type: string; scope: string; input: Record<string, unknown> }[];
};
type Facts = {
  contacts: { id: string; payingAddresses: string[] }[];
  invoices: {
    id: string;
    number: string | null;
    contactId: string | null;
    currency: string;
    gross: number;
    outstanding: number;
    issuedAt: string | null;
  }[];
  /** The books' own wallet addresses; none when left out. */
  ownAddresses?: string[];
};

/** An open sales invoice the index knows, issued before the fixtures' transfers. */
const open = (id: string, over: Partial<Facts["invoices"][number]> = {}) => ({
  id,
  number: id.toUpperCase(),
  contactId: "B",
  currency: "USD",
  gross: 1500,
  outstanding: 1500,
  issuedAt: "2024-10-01T00:00:00.000Z",
  ...over,
});

/** The invoice as the reactor has it now: open and unpaid unless said. */
const invoiceDoc = (over: Record<string, unknown> = {}) => ({
  header: { documentType: "sektar/invoice" },
  state: { global: { status: "OPEN", payments: [], ...over } },
});

/** The transfer the account holds already, at block 100. */
const HELD = {
  id: "held-1",
  bookedAt: "2024-10-27T03:33:20.000Z",
  amount: 20,
  counterparty: ALICE,
  reference: hashOf("a"),
  status: "NEW",
  token: "USDC",
  blockNumber: 100,
  transferIndex: 0,
};

function walletDoc(over: Record<string, unknown> = {}) {
  return {
    header: { documentType: "sektar/bank-account" },
    state: {
      global: {
        kind: "WALLET",
        currency: "USD",
        transactions: [HELD],
        wallet: {
          chainId: 1,
          address: WALLET,
          token: "USDC",
          tokenContract: USDC,
          contactIds: ["B"],
        },
        ...over,
      },
    },
  };
}

function fakeReactor(
  options: {
    doc?: unknown;
    invoices?: Record<string, unknown>;
    facts?: Facts;
    index?: "throws" | "errors";
    refuse?: string[];
    refuseMatch?: boolean;
  } = {},
) {
  const sent: Sent[] = [];
  const queries: {
    subgraph: string;
    query: string;
    variables?: Record<string, unknown>;
  }[] = [];
  const reactor = {
    get: (id: string) =>
      Promise.resolve(
        id === "acc-usdc"
          ? (options.doc ?? walletDoc())
          : (options.invoices?.[id] ?? invoiceDoc()),
      ),
    execute: (
      documentId: string,
      _branch: string,
      actions: Sent["actions"],
    ) => {
      sent.push({ documentId, actions });
      if (options.refuseMatch && actions[0]?.type === "MATCH_TRANSACTION") {
        return Promise.reject(new Error("Transaction t-9 not found"));
      }
      return options.refuse?.includes(documentId)
        ? Promise.reject(new Error("Payments apply to open invoices only"))
        : Promise.resolve({});
    },
    query: (request: (typeof queries)[number]) => {
      queries.push(request);
      if (options.index === "throws") {
        return Promise.reject(new Error("finance-index is not served here"));
      }
      if (options.index === "errors") {
        return Promise.resolve({ errors: [{ message: "Forbidden" }] });
      }
      return Promise.resolve({
        data: {
          financeIndex: {
            walletMatch: {
              contacts: [],
              invoices: [],
              ownAddresses: [],
              ...options.facts,
            },
          },
        },
      });
    },
  };
  return { reactor, sent, queries };
}

function run(reactor: unknown): Promise<SyncWalletResult> {
  return etherscanSyncWalletAction.run({
    auth: { props: { apiKey: TEST_KEY } },
    propsValue: { bankAccountId: " acc-usdc ", driveId: "sektar" },
    reactor,
  } as never) as Promise<SyncWalletResult>;
}

/** A payment of `value` USDC units from `from` in block 101. */
const incoming = (value: string, from = ALICE, letter = "c") =>
  transfer({ blockNumber: "101", hash: hashOf(letter), from, value });

const imported = (sent: Sent[]) =>
  sent[0].actions[0].input.transactions as Record<string, unknown>[];

beforeEach(() => {
  fetched.calls = [];
  fetched.rows = [];
  fetched.fail = null;
});

describe("Sync Wallet Account", () => {
  it("imports new transfers and names the sender", async () => {
    fetched.rows = [
      // held already: block 100 is fetched again, its rows dropped by key
      transfer({ blockNumber: "100", hash: hashOf("a"), value: "20000000" }),
      incoming("250000000"),
      transfer({
        blockNumber: "102",
        hash: hashOf("d"),
        from: WALLET,
        to: BOB,
        value: "40000000",
      }),
    ];
    const { reactor, sent, queries } = fakeReactor({
      facts: {
        contacts: [{ id: "A", payingAddresses: [ALICE] }],
        invoices: [],
      },
    });
    const result = await run(reactor);

    expect(fetched.calls).toEqual([
      {
        apiKey: TEST_KEY,
        chainId: 1,
        address: WALLET,
        contract: USDC,
        startBlock: 100,
      },
    ]);
    expect(queries).toHaveLength(1);
    expect(queries[0].subgraph).toBe("finance-index");
    expect(queries[0].variables).toEqual({
      driveId: "sektar",
      addresses: [ALICE],
      contactIds: ["B"],
      currency: "USD",
    });
    expect(
      sent.map((s) => [s.documentId, s.actions.map((a) => a.type)]),
    ).toEqual([["acc-usdc", ["IMPORT_TRANSACTIONS"]]]);
    expect(sent[0].actions[0].scope).toBe("global");
    expect(imported(sent)).toMatchObject([
      {
        reference: hashOf("c"),
        amount: 250,
        counterparty: ALICE,
        token: "USDC",
        blockNumber: 101,
        transferIndex: 0,
        contactId: "A",
      },
      {
        reference: hashOf("d"),
        amount: -40,
        counterparty: BOB,
        token: "USDC",
        blockNumber: 102,
        transferIndex: 0,
        contactId: null,
      },
    ]);
    expect(result).toMatchObject({
      bankAccountId: "acc-usdc",
      token: "USDC",
      fromBlock: 100,
      imported: 2,
      identified: 1,
      matched: [],
      matchSkipped: null,
      paymentsRefused: [],
    });
    expect(result.counts).toMatchObject({ known: 1, toImport: 2 });
  });

  it("matches exactly one invoice", async () => {
    fetched.rows = [incoming("1500000000")];
    const { reactor, sent } = fakeReactor({
      facts: {
        contacts: [],
        invoices: [open("inv-1")],
      },
    });
    const result = await run(reactor);

    const [row] = imported(sent);
    expect(row).toMatchObject({ amount: 1500, contactId: "B" });
    expect(
      sent.map((s) => [s.documentId, s.actions.map((a) => a.type)]),
    ).toEqual([
      ["acc-usdc", ["IMPORT_TRANSACTIONS"]],
      ["inv-1", ["RECORD_PAYMENT"]],
      ["acc-usdc", ["MATCH_TRANSACTION"]],
    ]);
    const payment = sent[1].actions[0].input;
    expect(typeof payment.id).toBe("string");
    expect(payment).toEqual({
      id: payment.id,
      paidAt: row.bookedAt,
      amount: 1500,
      method: "OTHER",
      transactionId: row.id,
    });
    expect(sent[2].actions[0].input).toEqual({
      id: row.id,
      documentId: "inv-1",
      kind: "INVOICE",
    });
    expect(result.matched).toEqual([
      { transactionId: row.id, invoiceId: "inv-1", due: 0 },
    ]);
    expect(result.identified).toBe(1);
  });

  it("matches nothing when two transfers fit the one invoice", async () => {
    fetched.rows = [
      incoming("1500000000"),
      transfer({ blockNumber: "102", hash: hashOf("d"), value: "1500000000" }),
    ];
    const { reactor, sent } = fakeReactor({
      facts: { contacts: [], invoices: [open("inv-1")] },
    });
    const result = await run(reactor);

    expect(sent.map((s) => s.actions.map((a) => a.type))).toEqual([
      ["IMPORT_TRANSACTIONS"],
    ]);
    expect(imported(sent)).toHaveLength(2);
    expect(result.matched).toEqual([]);
  });

  it("shows what is left to pay after a payment a cent short", async () => {
    fetched.rows = [incoming("1499990000")];
    const { reactor, sent } = fakeReactor({
      facts: { contacts: [], invoices: [open("inv-1")] },
    });
    const result = await run(reactor);

    expect(sent[1].actions[0].input.amount).toBe(1499.99);
    expect(result.matched).toEqual([
      { transactionId: imported(sent)[0].id, invoiceId: "inv-1", due: 0.01 },
    ]);
  });

  it("reads the invoice again and leaves it when it was paid meanwhile", async () => {
    const changed = {
      "a payment recorded by hand": invoiceDoc({
        payments: [{ id: "p-1", amount: 1500 }],
      }),
      "paid since the index was read": invoiceDoc({ status: "PAID" }),
      voided: invoiceDoc({ status: "VOID" }),
    };
    for (const [why, doc] of Object.entries(changed)) {
      fetched.rows = [incoming("1500000000")];
      const { reactor, sent } = fakeReactor({
        facts: { contacts: [], invoices: [open("inv-1")] },
        invoices: { "inv-1": doc },
      });
      const result = await run(reactor);

      expect(
        sent.map((s) => s.actions.map((a) => a.type)),
        why,
      ).toEqual([["IMPORT_TRANSACTIONS"]]);
      expect(result.matched, why).toEqual([]);
      expect(result.paymentsRefused, why).toEqual([
        {
          invoiceId: "inv-1",
          transactionId: imported(sent)[0].id,
          reason: expect.stringMatching(/no longer open and unpaid/) as unknown,
        },
      ]);
    }
  });

  it("says which matches may be missing when the account refuses them", async () => {
    fetched.rows = [incoming("1500000000")];
    const { reactor } = fakeReactor({
      facts: { contacts: [], invoices: [open("inv-1")] },
      refuseMatch: true,
    });
    await expect(run(reactor)).rejects.toThrow(
      /payments on inv-1 are recorded.*some or all of their transfers may not be matched/i,
    );
  });

  it("never matches or names money from one of the books' own wallets", async () => {
    const OWN = "0x5555555555555555555555555555555555555555";
    fetched.rows = [incoming("1500000000", OWN)];
    const { reactor, sent } = fakeReactor({
      facts: {
        // even when a client lists the address as one it pays from
        contacts: [{ id: "B", payingAddresses: [OWN] }],
        invoices: [open("inv-1")],
        ownAddresses: [WALLET.toLowerCase(), OWN],
      },
    });
    const result = await run(reactor);

    expect(sent.map((s) => s.actions.map((a) => a.type))).toEqual([
      ["IMPORT_TRANSACTIONS"],
    ]);
    expect(imported(sent)[0]).toMatchObject({ amount: 1500, contactId: null });
    expect(result).toMatchObject({ imported: 1, identified: 0, matched: [] });
  });

  it("still matches a client's payment beside one from an own wallet", async () => {
    const OWN = "0x5555555555555555555555555555555555555555";
    fetched.rows = [
      incoming("1500000000", OWN),
      transfer({ blockNumber: "102", hash: hashOf("d"), value: "1500000000" }),
    ];
    const { reactor, sent } = fakeReactor({
      facts: { contacts: [], invoices: [open("inv-1")], ownAddresses: [OWN] },
    });
    const result = await run(reactor);

    const [fromOwn, fromClient] = imported(sent);
    expect(fromOwn.contactId).toBeNull();
    expect(result.matched).toEqual([
      { transactionId: fromClient.id, invoiceId: "inv-1", due: 0 },
    ]);
  });

  it("leaves an invoice that a transfer from an earlier sync also fits", async () => {
    /** A 1500 payment from Bob the account holds, booked after the invoice was issued. */
    const earlier = (over: Record<string, unknown> = {}) => ({
      ...HELD,
      id: "held-2",
      reference: hashOf("e"),
      amount: 1500,
      counterparty: BOB,
      contactId: null,
      ...over,
    });
    const cases = [
      { why: "still NEW, unmatched", held: earlier(), matched: 0 },
      {
        why: "matched to another invoice",
        held: earlier({
          status: "MATCHED",
          matchedDocumentId: "inv-0",
          matchedKind: "INVOICE",
        }),
        matched: 1,
      },
      { why: "excluded", held: earlier({ status: "EXCLUDED" }), matched: 1 },
      {
        why: "booked before the invoice was issued",
        held: earlier({ bookedAt: "2024-09-30T00:00:00.000Z" }),
        matched: 1,
      },
      {
        why: "named after another client",
        held: earlier({ contactId: "C" }),
        matched: 1,
      },
      {
        why: "from one of the books' own wallets",
        held: earlier({ counterparty: WALLET }),
        matched: 1,
      },
    ];
    for (const { why, held, matched } of cases) {
      fetched.rows = [incoming("1500000000")];
      const { reactor, queries } = fakeReactor({
        doc: walletDoc({ transactions: [HELD, held] }),
        facts: { contacts: [], invoices: [open("inv-1")] },
      });
      const result = await run(reactor);

      expect(result.matched, why).toHaveLength(matched);
      expect(result.imported, why).toBe(1);
      if (why === "still NEW, unmatched") {
        // who sent it is asked for too
        expect(queries[0].variables?.addresses).toEqual([ALICE, BOB]);
      }
    }
  });

  it("counts an earlier transfer as from the client its address names now", async () => {
    // Bob's address was added to client C after his payment came in
    fetched.rows = [incoming("1500000000")];
    const { reactor } = fakeReactor({
      doc: walletDoc({
        transactions: [
          HELD,
          {
            ...HELD,
            id: "held-2",
            reference: hashOf("e"),
            amount: 1500,
            counterparty: BOB,
          },
        ],
      }),
      facts: {
        contacts: [{ id: "C", payingAddresses: [BOB] }],
        invoices: [open("inv-1")],
      },
    });
    const result = await run(reactor);
    expect(result.matched.map((m) => m.invoiceId)).toEqual(["inv-1"]);
  });

  it("leaves two equal invoices for you", async () => {
    fetched.rows = [incoming("1500000000")];
    const { reactor, sent } = fakeReactor({
      facts: { contacts: [], invoices: [open("inv-1"), open("inv-2")] },
    });
    const result = await run(reactor);

    expect(sent.map((s) => s.actions.map((a) => a.type))).toEqual([
      ["IMPORT_TRANSACTIONS"],
    ]);
    expect(imported(sent)[0].contactId).toBeNull();
    expect(result.matched).toEqual([]);
  });

  it("leaves a transfer unmatched when its invoice refuses the payment", async () => {
    fetched.rows = [incoming("1500000000")];
    const { reactor, sent } = fakeReactor({
      facts: {
        contacts: [],
        invoices: [open("inv-1")],
      },
      refuse: ["inv-1"],
    });
    const result = await run(reactor);

    expect(
      sent.map((s) => [s.documentId, s.actions.map((a) => a.type)]),
    ).toEqual([
      ["acc-usdc", ["IMPORT_TRANSACTIONS"]],
      ["inv-1", ["RECORD_PAYMENT"]],
    ]);
    expect(result.matched).toEqual([]);
    expect(result.paymentsRefused).toEqual([
      {
        invoiceId: "inv-1",
        transactionId: imported(sent)[0].id,
        reason: "Payments apply to open invoices only",
      },
    ]);
  });

  it("refuses a document that is not a wallet account", async () => {
    fetched.rows = [incoming("1500000000")];
    const bank = fakeReactor({
      doc: walletDoc({ kind: "CURRENT", wallet: null }),
    });
    await expect(run(bank.reactor)).rejects.toThrow(/not a wallet account/i);
    const invoice = fakeReactor({
      doc: {
        header: { documentType: "sektar/invoice" },
        state: { global: {} },
      },
    });
    await expect(run(invoice.reactor)).rejects.toThrow(/not a wallet account/i);
    expect(fetched.calls).toEqual([]);
    expect([...bank.sent, ...invoice.sent]).toEqual([]);
  });

  it("refuses a token off the allow-list", async () => {
    const { reactor, sent } = fakeReactor({
      doc: walletDoc({
        wallet: {
          chainId: 1,
          address: WALLET,
          token: "USDC",
          tokenContract: "0x4444444444444444444444444444444444444444",
          contactIds: [],
        },
      }),
    });
    await expect(run(reactor)).rejects.toThrow(/not .*stablecoins/i);
    expect(fetched.calls).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("nothing new sends nothing", async () => {
    fetched.rows = [
      transfer({ blockNumber: "100", hash: hashOf("a"), value: "20000000" }),
    ];
    const { reactor, sent, queries } = fakeReactor();
    const result = await run(reactor);

    expect(sent).toEqual([]);
    expect(queries).toEqual([]);
    expect(result).toMatchObject({ imported: 0, identified: 0, matched: [] });
    expect(result.counts).toMatchObject({ known: 1, toImport: 0 });
  });

  it("starts a new account at block 0", async () => {
    const { reactor } = fakeReactor({ doc: walletDoc({ transactions: [] }) });
    const result = await run(reactor);
    expect(fetched.calls[0].startBlock).toBe(0);
    expect(result.fromBlock).toBe(0);
  });

  it("imports when the index cannot answer", async () => {
    for (const index of ["throws", "errors"] as const) {
      fetched.rows = [incoming("1500000000")];
      const { reactor, sent } = fakeReactor({ index });
      const result = await run(reactor);

      expect(sent.map((s) => s.actions.map((a) => a.type))).toEqual([
        ["IMPORT_TRANSACTIONS"],
      ]);
      expect(imported(sent)).toHaveLength(1);
      expect(result.imported).toBe(1);
      expect(result.matchSkipped).toMatch(
        index === "throws" ? /not served here/ : /Forbidden/,
      );
    }
  });

  it("stops with Etherscan's reason when a block is too full to page", async () => {
    const reason =
      "Block 100 holds 1000 or more transfers of this token; Etherscan cannot page through them";
    fetched.fail = new EtherscanError(reason);
    const { reactor, sent } = fakeReactor();
    await expect(run(reactor)).rejects.toThrow(reason);
    expect(sent).toEqual([]);
  });

  it("output never carries the key", async () => {
    fetched.rows = [
      incoming("1500000000"),
      transfer({ blockNumber: "200", hash: hashOf("e"), confirmations: "3" }),
    ];
    const { reactor } = fakeReactor({
      facts: {
        contacts: [{ id: "A", payingAddresses: [ALICE] }],
        invoices: [open("inv-1", { contactId: "A" })],
      },
    });
    const result = await run(reactor);

    expect(fetched.calls[0].apiKey).toBe(TEST_KEY);
    expect(result.matched).toHaveLength(1);
    // waiting for confirmations: counted, not imported
    expect(result.counts.unconfirmed).toBe(1);
    expect(JSON.stringify(result)).not.toContain(TEST_KEY);
  });
});
