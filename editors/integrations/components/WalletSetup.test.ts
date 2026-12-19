import { reducer, utils } from "document-models/integration/v1";
import { describe, expect, it } from "vitest";
import {
  createActions,
  defaultChoices,
} from "../../sektar/kit/integrations.js";
import {
  addressProblem,
  connectedWalletAddresses,
  connectReady,
  createWalletAccounts,
  existingWalletAccount,
  etherscanAddressUrl,
  etherscanTxUrl,
  walletChoices,
  walletOfSource,
  walletSourceKey,
} from "../../sektar/kit/wallet.js";

// The EIP-55 test vector: checksummed, all lower case, and one letter flipped
const ADDRESS = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const LOWER = "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed";
const FLIPPED = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD";
const SOURCE = `eip155:1:${LOWER}`;

const NOT_AN_ADDRESS =
  "That is not an Ethereum address: 0x followed by 40 letters and digits.";
const BAD_CHECKSUM =
  "The capital letters don't match this address's checksum. Copy the address again from your wallet.";
const CONNECTED = "This wallet is already connected.";

const wallet = {
  address: ADDRESS,
  tokens: ["USDC", "EURC"] as ("USDC" | "EURC")[],
  contactIds: ["contact-a", "contact-b"],
};

describe("a crypto wallet's accounts", () => {
  it("makes one account per token, keyed by the address and the token's contract", () => {
    const { bankConnectionId, accounts } = walletChoices(
      "Client wallet",
      wallet,
    );
    expect(bankConnectionId).toBe(SOURCE);
    expect(accounts).toEqual([
      {
        accountId: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        accountKey: `${SOURCE}:USDC`,
        label: "USDC",
        bankAccountId: null,
        name: "Client wallet · USDC",
        currency: "USD",
        ibanMasked: null,
        kind: "WALLET",
      },
      {
        accountId: "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c",
        accountKey: `${SOURCE}:EURC`,
        label: "EURC",
        bankAccountId: null,
        name: "Client wallet · EURC",
        currency: "EUR",
        ibanMasked: null,
        kind: "WALLET",
      },
    ]);
    // In the allow-list's order, whatever order they were ticked in
    expect(
      walletChoices("W", { ...wallet, tokens: ["DAI", "USDT"] }).accounts.map(
        (a) => a.label,
      ),
    ).toEqual(["USDT", "DAI"]);
  });

  it("writes the key, the wallet and its token accounts, every hour, without a backfill", () => {
    const now = new Date(2026, 11, 19);
    const choices = defaultChoices("TRANSACTIONS", "etherscan", now);
    const made = walletChoices("Client wallet", wallet);
    const ready = {
      ...choices,
      name: "Client wallet",
      connectionId: "etherscan-key",
      bankConnectionId: made.bankConnectionId,
      accounts: made.accounts.map((a) => ({
        ...a,
        bankAccountId: `wallet-${a.label.toLowerCase()}`,
      })),
    };
    const doc = createActions(ready, now, () => "x").reduce(
      (d, a) => reducer(d, a),
      utils.createDocument(),
    );
    expect(doc.operations.global.every((op) => !op.error)).toBe(true);
    const s = doc.state.global;
    expect(s.kind).toBe("TRANSACTIONS");
    expect(s.provider).toBe("etherscan");
    expect(s.intent.access).toBe("READ");
    expect(s.intent.connectionId).toBe("etherscan-key");
    expect(s.intent.source).toEqual({
      bankConnectionId: SOURCE,
      accounts: [
        {
          accountId: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
          accountKey: `${SOURCE}:USDC`,
          bankAccountId: "wallet-usdc",
          label: "USDC",
        },
        {
          accountId: "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c",
          accountKey: `${SOURCE}:EURC`,
          bankAccountId: "wallet-eurc",
          label: "EURC",
        },
      ],
    });
    expect(s.intent.live).toMatchObject({
      enabled: true,
      every: { value: 1, unit: "HOURS" },
    });
    expect(s.intent.backfill).toMatchObject({ enabled: false, items: [] });
  });

  it("creates each account as a wallet of its token, linked to the clients", async () => {
    const calls: unknown[][] = [];
    let n = 0;
    const io = {
      createAccount: (_drive: unknown, input: unknown) => {
        calls.push(["createAccount", input]);
        return Promise.resolve(`account-${++n}`);
      },
      setWallet: (id: string, input: unknown) => {
        calls.push(["setWallet", id, input]);
        return Promise.resolve();
      },
      setWalletContacts: (
        ids: readonly string[],
        contacts: readonly string[],
      ) => {
        calls.push(["setWalletContacts", ids, contacts]);
        return Promise.resolve();
      },
    };
    const made = await createWalletAccounts(
      {} as never,
      "Client wallet",
      { ...wallet, address: LOWER },
      [],
      io,
    );
    expect(made.bankConnectionId).toBe(SOURCE);
    expect(made.accounts.map((a) => a.bankAccountId)).toEqual([
      "account-1",
      "account-2",
    ]);
    expect(calls).toEqual([
      [
        "createAccount",
        {
          name: "Client wallet · USDC",
          institution: "Ethereum",
          kind: "WALLET",
          currency: "USD",
        },
      ],
      [
        "setWallet",
        "account-1",
        {
          chainId: 1,
          // stored as EIP-55, however it was typed
          address: ADDRESS,
          token: "USDC",
          tokenContract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
        },
      ],
      [
        "createAccount",
        {
          name: "Client wallet · EURC",
          institution: "Ethereum",
          kind: "WALLET",
          currency: "EUR",
        },
      ],
      [
        "setWallet",
        "account-2",
        {
          chainId: 1,
          address: ADDRESS,
          token: "EURC",
          tokenContract: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
        },
      ],
      [
        "setWalletContacts",
        ["account-1", "account-2"],
        ["contact-a", "contact-b"],
      ],
    ]);

    // No clients: nothing to link
    calls.length = 0;
    await createWalletAccounts(
      {} as never,
      "W",
      { ...wallet, tokens: ["USDC"], contactIds: [] },
      [],
      io,
    );
    expect(calls.map((c) => c[0])).toEqual(["createAccount", "setWallet"]);
  });

  it("takes up the accounts a removed wallet left, and makes one for a new token", async () => {
    const calls: unknown[][] = [];
    const io = {
      createAccount: (_drive: unknown, input: unknown) => {
        calls.push(["createAccount", input]);
        return Promise.resolve("account-new");
      },
      setWallet: (id: string, input: unknown) => {
        calls.push(["setWallet", id, input]);
        return Promise.resolve();
      },
      setWalletContacts: (
        ids: readonly string[],
        contacts: readonly string[],
      ) => {
        calls.push(["setWalletContacts", ids, contacts]);
        return Promise.resolve();
      },
    };
    const made = await createWalletAccounts(
      {} as never,
      "Client wallet",
      { ...wallet, contactIds: [] },
      [usdcAccount],
      io,
    );
    expect(made.accounts.map((a) => [a.label, a.bankAccountId])).toEqual([
      ["USDC", "kept-usdc"],
      ["EURC", "account-new"],
    ]);
    expect(calls).toEqual([
      [
        "createAccount",
        {
          name: "Client wallet · EURC",
          institution: "Ethereum",
          kind: "WALLET",
          currency: "EUR",
        },
      ],
      [
        "setWallet",
        "account-new",
        {
          chainId: 1,
          address: ADDRESS,
          token: "EURC",
          tokenContract: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
        },
      ],
      // the clients picked now, on the kept account too, even none
      ["setWalletContacts", ["kept-usdc", "account-new"], []],
    ]);
  });
});

/** The USDC account a removed wallet left behind, as the index lists it. */
const usdcAccount = {
  id: "kept-usdc",
  kind: "WALLET",
  walletChainId: 1,
  walletAddress: LOWER,
  walletTokenContract: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
};

describe("a wallet added again", () => {
  const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

  it("finds the account watching the same token at the same address", () => {
    expect(existingWalletAccount([usdcAccount], 1, ADDRESS, USDC)).toBe(
      "kept-usdc",
    );
    expect(
      existingWalletAccount([usdcAccount], 1, LOWER, USDC.toLowerCase()),
    ).toBe("kept-usdc");
  });

  it("finds none for another token, address, chain or a bank account", () => {
    const EURC = "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c";
    const OTHER = "0x2222222222222222222222222222222222222222";
    expect(existingWalletAccount([usdcAccount], 1, ADDRESS, EURC)).toBeNull();
    expect(existingWalletAccount([usdcAccount], 1, OTHER, USDC)).toBeNull();
    expect(existingWalletAccount([usdcAccount], 10, ADDRESS, USDC)).toBeNull();
    expect(
      existingWalletAccount(
        [{ ...usdcAccount, kind: "CURRENT" }],
        1,
        ADDRESS,
        USDC,
      ),
    ).toBeNull();
    expect(
      existingWalletAccount(
        [
          {
            ...usdcAccount,
            walletChainId: null,
            walletAddress: null,
            walletTokenContract: null,
          },
        ],
        1,
        ADDRESS,
        USDC,
      ),
    ).toBeNull();
    expect(existingWalletAccount([], 1, ADDRESS, USDC)).toBeNull();
  });

  it("counts only the wallets still connected as taken", () => {
    const integration = (bankConnectionId: string, archived: boolean) => ({
      state: { intent: { archived, source: { bankConnectionId } } },
    });
    const connected = connectedWalletAddresses([
      integration(SOURCE, true),
      integration("eip155:1:0x2222222222222222222222222222222222222222", false),
      integration("DE89370400440532013000", false),
      { state: { intent: { archived: false, source: null } } },
    ]);
    expect(connected).toEqual(["0x2222222222222222222222222222222222222222"]);
    // the removed one's address can be added again
    expect(addressProblem(ADDRESS, connected)).toBeNull();
  });
});

describe("the wallet address", () => {
  it("says what is wrong with an address, in the person's words", () => {
    expect(
      addressProblem("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAe", []),
    ).toBe(NOT_AN_ADDRESS);
    expect(addressProblem("", [])).toBe(NOT_AN_ADDRESS);
    expect(addressProblem("5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", [])).toBe(
      NOT_AN_ADDRESS,
    );
    expect(addressProblem(FLIPPED, [])).toBe(BAD_CHECKSUM);
    // Connected already, in any letter case
    expect(addressProblem(ADDRESS, [LOWER])).toBe(CONNECTED);
    expect(
      addressProblem(LOWER.toUpperCase().replace("0X", "0x"), [ADDRESS]),
    ).toBe(CONNECTED);
  });

  it("takes a good one, in one letter case or checksummed, with spaces around it", () => {
    expect(addressProblem(ADDRESS, [])).toBeNull();
    expect(addressProblem(LOWER, [])).toBeNull();
    expect(addressProblem(`  ${ADDRESS} `, [])).toBeNull();
    expect(
      addressProblem(ADDRESS, ["0x1111111111111111111111111111111111111111"]),
    ).toBeNull();
  });

  it("finds the wallet in the integration's source, checksummed", () => {
    expect(walletSourceKey(1, ADDRESS)).toBe(SOURCE);
    expect(walletOfSource(walletSourceKey(1, ADDRESS))).toEqual({
      chainId: 1,
      address: ADDRESS,
    });
    expect(walletOfSource("5f3665c9-a1c1-4c15-95f9-566de0c783b8")).toBeNull();
    expect(walletOfSource("eip155:1:0x1234")).toBeNull();
    expect(walletOfSource("")).toBeNull();
  });

  it("lets Continue on once the key and the address are both good", () => {
    const now = new Date(2026, 11, 19);
    const base = defaultChoices("TRANSACTIONS", "etherscan", now);
    const at = (address: string, connectionId?: string) => ({
      ...base,
      connectionId,
      wallet: { ...base.wallet!, address },
    });
    expect(connectReady(at(ADDRESS, "etherscan-key"), [])).toBe(true);
    expect(connectReady(at(ADDRESS), [])).toBe(false);
    expect(connectReady(at(FLIPPED, "etherscan-key"), [])).toBe(false);
    expect(connectReady(at(ADDRESS, "etherscan-key"), [LOWER])).toBe(false);
    expect(
      connectReady(at(ADDRESS, "etherscan-key"), []) &&
        connectReady({ ...at(ADDRESS, "k"), wallet: undefined }, []),
    ).toBe(false);
  });

  it("links to the address and a transaction on Etherscan", () => {
    expect(etherscanAddressUrl(ADDRESS)).toBe(
      `https://etherscan.io/address/${ADDRESS}`,
    );
    const hash = `0x${"a".repeat(64)}`;
    expect(etherscanTxUrl(hash)).toBe(`https://etherscan.io/tx/${hash}`);
  });
});
