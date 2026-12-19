/**
 * The fetch layer, against an injected fetch: no network, no real key.
 */
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import {
  ETHERSCAN_API,
  EtherscanError,
  PAGE_SIZE,
  fetchTokenTransfers,
  latestBlock,
  readEnvelope,
} from "./client.js";
import {
  BLOCK_NUMBER,
  INVALID_KEY,
  NO_TRANSACTIONS,
  RATE_LIMITED,
  RATE_LIMITED_PER_SECOND,
  TEST_KEY,
  envelope,
  hashOf,
  json,
  transfer,
  urlOf,
} from "./fixtures.js";

const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

/** A fetch answering from a list, recording each URL it was asked. */
function scripted(
  answers: ReadonlyArray<(url: string) => Response | Promise<Response>>,
) {
  const urls: string[] = [];
  const sleeps: number[] = [];
  const fetch: typeof globalThis.fetch = (input) => {
    const url = urlOf(input);
    urls.push(url);
    const answer = answers.at(urls.length - 1);
    if (!answer) throw new Error(`unexpected request ${String(urls.length)}`);
    return Promise.resolve(answer(url));
  };
  const sleep = (ms: number) => {
    sleeps.push(ms);
    return Promise.resolve();
  };
  return { fetch, sleep, urls, sleeps };
}

function params(startBlock = 0) {
  return {
    apiKey: TEST_KEY,
    chainId: 1,
    address: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    contract: USDC,
    startBlock,
  };
}

describe("fetchTokenTransfers", () => {
  it("asks for one token from the start block", async () => {
    const io = scripted([() => json(envelope([transfer()]))]);
    const rows = await fetchTokenTransfers(params(21000000), io);
    expect(io.urls).toEqual([
      `${ETHERSCAN_API}?chainid=1&module=account&action=tokentx` +
        "&contractaddress=0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" +
        "&address=0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed" +
        `&startblock=21000000&page=1&offset=${String(PAGE_SIZE)}&sort=asc` +
        `&apikey=${TEST_KEY}`,
    ]);
    expect(PAGE_SIZE).toBe(1000);
    expect(rows).toEqual([transfer()]);
    expect(io.sleeps).toEqual([]);
  });

  it("pages without losing or doubling a block", async () => {
    // Etherscan in miniature: the rows from the start block, a page at a time.
    const chain = [
      transfer({ blockNumber: "10", hash: hashOf("a") }),
      transfer({ blockNumber: "11", hash: hashOf("b") }),
      transfer({ blockNumber: "12", hash: hashOf("c"), value: "1000000" }),
      transfer({ blockNumber: "12", hash: hashOf("c"), value: "2000000" }),
      transfer({ blockNumber: "13", hash: hashOf("d") }),
    ];
    const answer = (url: string) => {
      const query = new URL(url).searchParams;
      const start = Number(query.get("startblock"));
      const page = chain
        .filter((row) => Number(row.blockNumber) >= start)
        .slice(0, Number(query.get("offset")));
      return json(page.length > 0 ? envelope(page) : NO_TRANSACTIONS);
    };
    const io = scripted([answer, answer, answer]);
    const rows = await fetchTokenTransfers(params(10), { ...io, pageSize: 3 });
    expect(
      io.urls.map((u) => new URL(u).searchParams.get("startblock")),
    ).toEqual(["10", "12", "13"]);
    expect(rows.map((r) => [r.blockNumber, r.value])).toEqual([
      ["10", "1500000000"],
      ["11", "1500000000"],
      ["12", "1000000"],
      ["12", "2000000"],
      ["13", "1500000000"],
    ]);
    expect(io.sleeps).toEqual([250, 250]);
  });

  it("stops rather than loop when one block holds more than a page", async () => {
    const full = envelope([
      transfer({ blockNumber: "12", value: "1" }),
      transfer({ blockNumber: "12", value: "2" }),
    ]);
    const io = scripted([() => json(full), () => json(full)]);
    const error = await fetchTokenTransfers(params(12), {
      ...io,
      pageSize: 2,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EtherscanError);
    expect(io.urls).toHaveLength(1);
  });

  it("no transactions found is empty", async () => {
    const io = scripted([() => json(NO_TRANSACTIONS)]);
    await expect(fetchTokenTransfers(params(), io)).resolves.toEqual([]);
    expect(readEnvelope(NO_TRANSACTIONS)).toEqual([]);
  });

  it("errors never carry the key", async () => {
    const answers: Array<
      [string, (url: string) => Response | Promise<Response>]
    > = [
      ["Invalid API Key", () => json(INVALID_KEY)],
      [
        "HTTP 500",
        () => new Response("Internal Server Error", { status: 500 }),
      ],
      [
        "Could not reach Etherscan",
        (url) => Promise.reject(new TypeError(`fetch failed: ${url}`)),
      ],
      [
        "Etherscan sent an answer that is not JSON",
        () => new Response(`<html>${TEST_KEY}</html>`, { status: 200 }),
      ],
      [
        "Invalid API Key ····",
        () => json({ ...INVALID_KEY, result: `Invalid API Key ${TEST_KEY}` }),
      ],
      [
        "Etherscan sent an answer this step cannot read",
        () => json({ status: "1", message: "OK", result: "nope" }),
      ],
    ];
    for (const [message, answer] of answers) {
      const io = scripted([answer]);
      const error = await fetchTokenTransfers(params(), io).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(EtherscanError);
      expect((error as Error).message).toBe(message);
      const shown = inspect(error);
      expect(shown).not.toContain(TEST_KEY);
      expect(shown).not.toContain("apikey");
      expect(shown).not.toContain("5aaeb6053f3e94c9b9a09f33669435e7ef1beaed");
    }
  });

  it("rate limit retries once", async () => {
    const page = envelope([transfer()]);
    const once = scripted([() => json(RATE_LIMITED), () => json(page)]);
    await expect(fetchTokenTransfers(params(), once)).resolves.toEqual([
      transfer(),
    ]);
    expect(once.sleeps).toEqual([1000]);
    expect(once.urls[1]).toBe(once.urls[0]);

    const twice = scripted([
      () => json(RATE_LIMITED_PER_SECOND),
      () => json(RATE_LIMITED_PER_SECOND),
    ]);
    const error = await fetchTokenTransfers(params(), twice).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(EtherscanError);
    expect((error as Error).message).toBe(RATE_LIMITED_PER_SECOND.result);
  });
});

describe("latestBlock", () => {
  it("reads the chain's last block through the proxy", async () => {
    const io = scripted([() => json(BLOCK_NUMBER)]);
    await expect(latestBlock(TEST_KEY, io)).resolves.toBe(21000000);
    expect(io.urls).toEqual([
      `${ETHERSCAN_API}?chainid=1&module=proxy&action=eth_blockNumber&apikey=${TEST_KEY}`,
    ]);
  });

  it("says what Etherscan refused, without the key", async () => {
    for (const [body, message] of [
      [INVALID_KEY, "Invalid API Key"],
      [
        { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "busy" } },
        "busy",
      ],
      [
        { jsonrpc: "2.0", id: 1, result: "soon" },
        "Etherscan sent an answer this step cannot read",
      ],
    ] as const) {
      const io = scripted([() => json(body)]);
      const error = await latestBlock(TEST_KEY, io).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(EtherscanError);
      expect((error as Error).message).toBe(message);
    }
  });
});
