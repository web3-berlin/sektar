/**
 * The thin layer over Etherscan's API V2: one token's transfers for one
 * address, and the chain's last block (the cheapest call that proves a key).
 *
 * The key travels in the URL, so no error here ever carries the URL, the
 * request or the error fetch threw: each is an EtherscanError whose message
 * is Etherscan's own text (with the key masked, should it echo it) or
 * `HTTP <status>`. Nothing is logged. Node's fetch rather than the
 * framework's HTTP client, whose errors print the URL.
 */
import type { EtherscanTransfer } from "./parse.js";
import { ETHEREUM_CHAIN_ID } from "./tokens.js";

export const ETHERSCAN_API = "https://api.etherscan.io/v2/api";

/** Rows a `tokentx` call asks for at once. */
export const PAGE_SIZE = 1000;

/** Free keys allow 5 calls a second; one every 250 ms stays under it. */
const SPACING_MS = 250;
const RATE_LIMIT_WAIT_MS = 1000;

const UNREADABLE = "Etherscan sent an answer this step cannot read";

export class EtherscanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EtherscanError";
  }
}

type Fetch = typeof globalThis.fetch;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function masked(text: string, apiKey: string): string {
  const key = apiKey.trim();
  return key === "" ? text : text.split(key).join("····");
}

function urlOf(query: Record<string, string>): string {
  return `${ETHERSCAN_API}?${new URLSearchParams(query).toString()}`;
}

/** The JSON body of a GET, or an EtherscanError that names no URL. */
async function getJson(url: string, fetch: Fetch): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    // fetch's own error may quote the URL, and with it the key.
    throw new EtherscanError("Could not reach Etherscan");
  }
  if (!response.ok) {
    throw new EtherscanError(`HTTP ${String(response.status)}`);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new EtherscanError("Etherscan sent an answer that is not JSON");
  }
}

/**
 * The rows of an `account` module answer: `[]` for "No transactions found",
 * an EtherscanError carrying Etherscan's text for any other refusal.
 */
export function readEnvelope(body: unknown): unknown[] {
  if (typeof body !== "object" || body === null) {
    throw new EtherscanError(UNREADABLE);
  }
  const { status, message, result } = body as Record<string, unknown>;
  if (status === "1" && Array.isArray(result)) return result as unknown[];
  if (status === "0") {
    if (
      typeof message === "string" &&
      /^No transactions found/i.test(message)
    ) {
      return [];
    }
    if (typeof result === "string" && result.trim() !== "") {
      throw new EtherscanError(result.trim());
    }
    if (typeof message === "string" && message.trim() !== "") {
      throw new EtherscanError(message.trim());
    }
  }
  throw new EtherscanError(UNREADABLE);
}

function isRateLimit(error: unknown): boolean {
  return (
    error instanceof EtherscanError &&
    (/rate limit/i.test(error.message) || error.message === "HTTP 429")
  );
}

/** One page, retried once after a rate-limit answer. */
async function page(
  url: string,
  apiKey: string,
  fetch: Fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<unknown[]> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return readEnvelope(await getJson(url, fetch));
    } catch (error) {
      if (attempt === 0 && isRateLimit(error)) {
        await sleep(RATE_LIMIT_WAIT_MS);
        continue;
      }
      if (error instanceof EtherscanError) {
        throw new EtherscanError(masked(error.message, apiKey));
      }
      throw error;
    }
  }
}

function blockOf(row: unknown): number {
  const block =
    typeof row === "object" && row !== null
      ? (row as Record<string, unknown>).blockNumber
      : undefined;
  if (typeof block !== "string" || !/^\d+$/.test(block)) {
    throw new EtherscanError(UNREADABLE);
  }
  return Number(block);
}

/**
 * Every transfer of one token into or out of an address from a block on,
 * oldest first. A full page continues from its last block, whose rows are
 * taken from the next page, so a block cut in half by a page is neither lost
 * nor doubled.
 */
export async function fetchTokenTransfers(
  params: {
    apiKey: string;
    chainId: number;
    address: string;
    contract: string;
    startBlock: number;
  },
  deps: {
    fetch?: Fetch;
    sleep?: (ms: number) => Promise<void>;
    pageSize?: number;
  } = {},
): Promise<EtherscanTransfer[]> {
  const fetch = deps.fetch ?? globalThis.fetch;
  const sleep = deps.sleep ?? wait;
  const pageSize = deps.pageSize ?? PAGE_SIZE;
  const collected: unknown[] = [];
  let start = params.startBlock;
  for (let request = 0; ; request += 1) {
    if (request > 0) await sleep(SPACING_MS);
    const url = urlOf({
      chainid: String(params.chainId),
      module: "account",
      action: "tokentx",
      contractaddress: params.contract.trim().toLowerCase(),
      address: params.address.trim().toLowerCase(),
      startblock: String(start),
      page: "1",
      offset: String(pageSize),
      sort: "asc",
      apikey: params.apiKey.trim(),
    });
    const rows = await page(url, params.apiKey, fetch, sleep);
    const blocks = rows.map(blockOf);
    if (rows.length < pageSize) {
      collected.push(...rows);
      return collected as EtherscanTransfer[];
    }
    const last = blocks[blocks.length - 1] ?? start;
    if (last <= start) {
      // The next page would be this one again.
      throw new EtherscanError(
        `Block ${String(last)} holds ${String(pageSize)} or more transfers of this token; Etherscan cannot page through them`,
      );
    }
    collected.push(...rows.filter((_, i) => (blocks[i] ?? last) < last));
    start = last;
  }
}

/** The chain's last block: proves a key works without spending much. */
export async function latestBlock(
  apiKey: string,
  deps: { fetch?: Fetch } = {},
): Promise<number> {
  const fetch = deps.fetch ?? globalThis.fetch;
  const url = urlOf({
    chainid: String(ETHEREUM_CHAIN_ID),
    module: "proxy",
    action: "eth_blockNumber",
    apikey: apiKey.trim(),
  });
  const body = await getJson(url, fetch);
  const { status, result, error } =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  if (typeof result === "string" && /^0x[0-9a-f]+$/i.test(result)) {
    return Number.parseInt(result, 16);
  }
  // A refused key comes back in the account module's envelope.
  if (status === "0") {
    try {
      readEnvelope(body);
    } catch (refusal) {
      if (refusal instanceof EtherscanError) {
        throw new EtherscanError(masked(refusal.message, apiKey));
      }
    }
  }
  // A node error comes back as JSON-RPC.
  const rpcMessage =
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>).message
      : undefined;
  if (typeof rpcMessage === "string" && rpcMessage.trim() !== "") {
    throw new EtherscanError(masked(rpcMessage.trim(), apiKey));
  }
  throw new EtherscanError(UNREADABLE);
}
