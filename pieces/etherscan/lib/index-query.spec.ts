/**
 * The finance-index lookup: asked in the shape the subgraph answers, in
 * chunks the subgraph accepts, and an answer the step cannot read in full is
 * never matched against.
 */
import { buildASTSchema, parse, validate } from "graphql";
import { describe, expect, it } from "vitest";
import { schema } from "../../../subgraphs/finance-index/schema.js";
import { ALICE, BOB, WALLET } from "./fixtures.js";
import {
  queryWalletMatch,
  WALLET_MATCH_CHUNK,
  WALLET_MATCH_QUERY,
} from "./index-query.js";

const ARGS = {
  driveId: "sektar",
  addresses: [ALICE],
  contactIds: ["B"],
  currency: "USD",
};

const INVOICE = {
  id: "inv-1",
  number: null,
  contactId: "A",
  currency: "USD",
  gross: 1500,
  outstanding: 1500,
  issuedAt: "2026-10-01T00:00:00.000Z",
};

const answering = (walletMatch: unknown) => ({
  query: () =>
    Promise.resolve({ data: { financeIndex: { walletMatch } } } as {
      data?: unknown;
      errors?: { message: string }[];
    }),
});

describe("queryWalletMatch", () => {
  it("asks in the shape the finance-index subgraph answers", () => {
    expect(validate(buildASTSchema(schema), parse(WALLET_MATCH_QUERY))).toEqual(
      [],
    );
  });

  it("reads the contacts, invoices and own wallet addresses", async () => {
    const facts = await queryWalletMatch(
      answering({
        contacts: [{ id: "A", payingAddresses: [ALICE] }],
        invoices: [INVOICE, { ...INVOICE, id: "inv-2", issuedAt: null }],
        ownAddresses: [WALLET],
      }),
      ARGS,
    );
    expect(facts).toEqual({
      contacts: [{ id: "A", payingAddresses: [ALICE] }],
      invoices: [INVOICE, { ...INVOICE, id: "inv-2", issuedAt: null }],
      ownAddresses: [WALLET],
    });
  });

  it("throws on a row it cannot read rather than leave it out", async () => {
    const unreadable = [
      { contacts: [{ payingAddresses: [] }], invoices: [], ownAddresses: [] },
      {
        contacts: [{ id: "A", payingAddresses: [ALICE, 7] }],
        invoices: [],
        ownAddresses: [],
      },
      {
        contacts: [],
        invoices: [{ ...INVOICE, gross: "1500" }],
        ownAddresses: [],
      },
      {
        contacts: [],
        invoices: [{ ...INVOICE, issuedAt: 20261001 }],
        ownAddresses: [],
      },
      { contacts: [], invoices: "none", ownAddresses: [] },
      // an index that does not say which wallets are the books' own
      { contacts: [], invoices: [] },
      { contacts: [], invoices: [], ownAddresses: [WALLET, null] },
    ];
    for (const answer of unreadable) {
      await expect(queryWalletMatch(answering(answer), ARGS)).rejects.toThrow(
        /cannot read/,
      );
    }
  });

  it("throws when the index refuses or sends no answer", async () => {
    const refusing = {
      query: () => Promise.resolve({ errors: [{ message: "Forbidden" }] }),
    };
    await expect(queryWalletMatch(refusing, ARGS)).rejects.toThrow(
      "The finance index refused the lookup: Forbidden",
    );
    await expect(queryWalletMatch(answering(null), ARGS)).rejects.toThrow(
      "no answer",
    );
  });

  it("asks for many senders in chunks and joins the answers", async () => {
    const addresses = Array.from(
      { length: WALLET_MATCH_CHUNK * 2 + 1 },
      (_, i) => `0x${i.toString(16).padStart(40, "0")}`,
    );
    const asked: string[][] = [];
    const reactor = {
      query: (request: { variables?: Record<string, unknown> }) => {
        const chunk = request.variables?.addresses as string[];
        asked.push(chunk);
        // each chunk names its own payer; the linked contact's invoice comes every time
        return Promise.resolve({
          data: {
            financeIndex: {
              walletMatch: {
                contacts: [
                  {
                    id: `payer-${String(asked.length)}`,
                    payingAddresses: [chunk[0]],
                  },
                ],
                invoices: [INVOICE],
                ownAddresses: [WALLET],
              },
            },
          },
        });
      },
    };
    const facts = await queryWalletMatch(reactor, { ...ARGS, addresses });
    expect(asked.map((chunk) => chunk.length)).toEqual([
      WALLET_MATCH_CHUNK,
      WALLET_MATCH_CHUNK,
      1,
    ]);
    expect(asked.flat()).toEqual(addresses);
    expect(facts.contacts.map((c) => c.id)).toEqual([
      "payer-1",
      "payer-2",
      "payer-3",
    ]);
    expect(facts.invoices).toEqual([INVOICE]);
    expect(facts.ownAddresses).toEqual([WALLET]);
    // a contact named in two chunks keeps every address it was found by
    const twice = {
      query: (request: { variables?: Record<string, unknown> }) => {
        const chunk = request.variables?.addresses as string[];
        return Promise.resolve({
          data: {
            financeIndex: {
              walletMatch: {
                contacts: [
                  {
                    id: "A",
                    payingAddresses: [chunk.includes(BOB) ? BOB : ALICE],
                  },
                ],
                invoices: [],
                ownAddresses: [],
              },
            },
          },
        });
      },
    };
    const both = await queryWalletMatch(twice, {
      ...ARGS,
      addresses: [ALICE, ...addresses.slice(0, WALLET_MATCH_CHUNK - 1), BOB],
    });
    expect(both.contacts).toEqual([{ id: "A", payingAddresses: [ALICE, BOB] }]);
  });
});
