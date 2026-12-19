/**
 * Recorded-shape Etherscan answers for tests: every field `tokentx` sends, with
 * made-up addresses, hashes and key. The four token contracts are real.
 */

/** A made-up key: never a real one in the repository. */
export const TEST_KEY = "TESTKEY1234567890ABCDEFGHIJKLMNOPQ";

/** Our wallet, two counterparties and a look-alike token contract. */
export const WALLET = "0x1111111111111111111111111111111111111111";
export const ALICE = "0x2222222222222222222222222222222222222222";
export const BOB = "0x3333333333333333333333333333333333333333";
export const LOOK_ALIKE = "0x4444444444444444444444444444444444444444";

export const USDC_LOWER = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
export const DAI_LOWER = "0x6b175474e89094c44da98b954eedeac495271d0f";

/** A made-up transaction hash: `0x` and 64 times one hex letter. */
export function hashOf(letter: string): string {
  return `0x${letter.repeat(64)}`;
}

/** One `tokentx` row as Etherscan sends it, every value a string. */
export function transfer(
  partial: Partial<Record<string, string>> = {},
): Record<string, string> {
  const row: Record<string, string> = {
    blockNumber: "21000000",
    timeStamp: "1730000000",
    hash: hashOf("a"),
    nonce: "7",
    blockHash: hashOf("b"),
    from: ALICE,
    contractAddress: USDC_LOWER,
    to: WALLET,
    value: "1500000000",
    tokenName: "USDC",
    tokenSymbol: "USDC",
    tokenDecimal: "6",
    transactionIndex: "42",
    gas: "65000",
    gasPrice: "12000000000",
    gasUsed: "52000",
    cumulativeGasUsed: "9000000",
    input: "deprecated",
    methodId: "0xa9059cbb",
    functionName: "transfer(address to, uint256 value)",
    confirmations: "1200",
  };
  for (const [key, value] of Object.entries(partial)) {
    if (value !== undefined) row[key] = value;
  }
  return row;
}

/** A `tokentx` answer holding these rows. */
export function envelope(rows: readonly unknown[]): {
  status: "1";
  message: "OK";
  result: unknown[];
} {
  return { status: "1", message: "OK", result: [...rows] };
}

/** Etherscan's answer when an address has no transfers from the start block. */
export const NO_TRANSACTIONS = {
  status: "0",
  message: "No transactions found",
  result: [],
};

/** Etherscan's refusals: a bad key, and too many calls a second. */
export const INVALID_KEY = {
  status: "0",
  message: "NOTOK",
  result: "Invalid API Key",
};
export const RATE_LIMITED = {
  status: "0",
  message: "NOTOK",
  result: "Max rate limit reached, please use API Key for higher rate limit",
};
export const RATE_LIMITED_PER_SECOND = {
  status: "0",
  message: "NOTOK",
  result: "Max calls per sec rate limit reached (5/sec)",
};

/** `eth_blockNumber` through Etherscan's proxy: block 21000000. */
export const BLOCK_NUMBER = { jsonrpc: "2.0", id: 83, result: "0x1406f40" };

/** A fetch answer with this JSON body. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** The URL a fetch was called with, whatever form it came in. */
export function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}
