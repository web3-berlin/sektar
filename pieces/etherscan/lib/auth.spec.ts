/**
 * The Etherscan connection: checked with one cheap call, named by its tail.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { etherscanAuth } from "./auth.js";
import {
  BLOCK_NUMBER,
  INVALID_KEY,
  TEST_KEY,
  json,
  urlOf,
} from "./fixtures.js";

const server = {} as never;

function answer(body: unknown) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", (input: string | URL | Request) => {
    urls.push(urlOf(input));
    return Promise.resolve(json(body));
  });
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("etherscanAuth", () => {
  it("asks for one secret, the API key", () => {
    expect(Object.keys(etherscanAuth.props)).toEqual(["apiKey"]);
    expect(etherscanAuth.props.apiKey.displayName).toBe("API Key");
  });

  it("accepts a key Etherscan answers with a block number", async () => {
    const urls = answer(BLOCK_NUMBER);
    await expect(
      etherscanAuth.validate?.({ auth: { apiKey: ` ${TEST_KEY} ` }, server }),
    ).resolves.toEqual({ valid: true });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("action=eth_blockNumber");
    expect(urls[0]).toContain(`apikey=${TEST_KEY}`);
  });

  it("refuses a key Etherscan refuses, without repeating it", async () => {
    answer({ ...INVALID_KEY, result: `Invalid API Key ${TEST_KEY}` });
    const result = await etherscanAuth.validate?.({
      auth: { apiKey: TEST_KEY },
      server,
    });
    expect(result).toEqual({ valid: false, error: "Invalid API Key ····" });
    expect(JSON.stringify(result)).not.toContain(TEST_KEY);
  });

  it("refuses an empty key without asking", async () => {
    const urls = answer(BLOCK_NUMBER);
    const result = await etherscanAuth.validate?.({
      auth: { apiKey: "  " },
      server,
    });
    expect(result).toMatchObject({ valid: false });
    expect(urls).toEqual([]);
  });

  it("names a connection by the key's last four characters", async () => {
    await expect(
      etherscanAuth.getConnectionIdentifier?.({
        auth: { apiKey: TEST_KEY },
        server,
      }),
    ).resolves.toBe("Key ····NOPQ");
  });
});
