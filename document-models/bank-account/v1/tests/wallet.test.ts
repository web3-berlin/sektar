import {
  importTransactions,
  reducer,
  setAccountDetails,
  setWallet,
  setWalletContacts,
  utils,
} from "document-models/bank-account/v1";
import { describe, expect, it } from "vitest";

const OURS = "0x1111111111111111111111111111111111111111";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const HASH = `0x${"a".repeat(64)}`;

const wallet = {
  chainId: 1,
  address: OURS,
  token: "USDC",
  tokenContract: USDC,
};

const row = (id: string, transferIndex?: number) => ({
  id,
  bookedAt: "2026-12-01T10:00:00.000Z",
  amount: 100,
  counterparty: "0x2222222222222222222222222222222222222222",
  reference: HASH,
  token: "USDC",
  blockNumber: 21000000,
  transferIndex,
  contactId: "c-1",
});

const batch = (transactions: ReturnType<typeof row>[]) =>
  importTransactions({
    batchId: "b-1",
    importedAt: "2026-12-01T11:00:00.000Z",
    transactions,
  });

describe("wallet accounts", () => {
  it("makes a wallet account", () => {
    let doc = utils.createDocument();
    doc = reducer(
      doc,
      setAccountDetails({ name: "Client wallet · USDC", currency: "USD" }),
    );
    doc = reducer(doc, setWallet(wallet));
    expect(doc.operations.global[1].error).toBeUndefined();
    expect(doc.state.global.kind).toBe("WALLET");
    expect(doc.state.global.wallet?.contactIds).toEqual([]);

    doc = reducer(
      doc,
      setWalletContacts({ contactIds: ["c-1", "c-2", "c-1"] }),
    );
    expect(doc.state.global.wallet?.contactIds).toEqual(["c-1", "c-2"]);

    doc = reducer(
      doc,
      setWallet({
        ...wallet,
        address: OURS.toLowerCase(),
        tokenContract: USDC.toLowerCase(),
      }),
    );
    expect(doc.operations.global[3].error).toBeUndefined();
    expect(doc.state.global.wallet?.contactIds).toEqual(["c-1", "c-2"]);
  });

  it("keys on hash and transfer index", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, batch([row("t-1", 0), row("t-2", 1)]));
    expect(doc.operations.global[0].error).toBeUndefined();
    expect(doc.state.global.transactions).toHaveLength(2);
    const first = doc.state.global.transactions[0];
    expect(first.transferIndex).toBe(0);
    expect(first.contactId).toBe("c-1");
    expect(first.token).toBe("USDC");
    expect(first.blockNumber).toBe(21000000);

    const before = doc.state.global;
    doc = reducer(doc, batch([row("t-3", 0)]));
    expect(doc.operations.global[1].error).toContain("imported before");
    expect(doc.state.global).toEqual(before);

    let bank = utils.createDocument();
    bank = reducer(bank, batch([row("t-1"), row("t-2")]));
    expect(bank.operations.global[0].error).toContain("imported before");
  });

  it("locks the wallet", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, setWallet(wallet));
    doc = reducer(doc, batch([row("t-1", 0)]));

    doc = reducer(
      doc,
      setWallet({
        ...wallet,
        address: "0x2222222222222222222222222222222222222222",
      }),
    );
    expect(doc.operations.global[2].error).toContain("cannot change");
    doc = reducer(doc, setWallet({ ...wallet, chainId: 10 }));
    expect(doc.operations.global[3].error).toContain("cannot change");
    doc = reducer(
      doc,
      setWallet({
        ...wallet,
        tokenContract: "0x4444444444444444444444444444444444444444",
      }),
    );
    expect(doc.operations.global[4].error).toContain("cannot change");
    doc = reducer(doc, setWallet({ ...wallet, address: "0x123" }));
    expect(doc.operations.global[5].error).toContain("not an Ethereum address");
    doc = reducer(doc, setWallet({ ...wallet, tokenContract: "USDC" }));
    expect(doc.operations.global[6].error).toContain("token contract");
    expect(doc.state.global.wallet?.address).toBe(OURS);

    let bank = utils.createDocument();
    bank = reducer(bank, batch([row("t-1")]));
    bank = reducer(bank, setWallet(wallet));
    expect(bank.operations.global[1].error).toContain("cannot change");

    let fresh = utils.createDocument();
    fresh = reducer(fresh, setWalletContacts({ contactIds: ["c-1"] }));
    expect(fresh.operations.global[0].error).toContain("not a wallet");
  });
});
