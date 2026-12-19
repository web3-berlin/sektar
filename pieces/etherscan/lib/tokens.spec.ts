/**
 * The allow-list: the only token contracts Sektar books.
 */
import { describe, expect, it } from "vitest";
import { checksumAddress } from "./address.js";
import { LOOK_ALIKE, USDC_LOWER } from "./fixtures.js";
import {
  ETHEREUM_CHAIN_ID,
  STABLECOINS,
  stablecoinByContract,
  stablecoinBySymbol,
} from "./tokens.js";

describe("stablecoins", () => {
  it("lists four tokens on Ethereum, contracts in their checksum form", () => {
    expect(ETHEREUM_CHAIN_ID).toBe(1);
    expect(STABLECOINS.map((t) => t.symbol)).toEqual([
      "USDC",
      "USDT",
      "DAI",
      "EURC",
    ]);
    for (const token of STABLECOINS) {
      expect(token.contract).toBe(checksumAddress(token.contract));
    }
    expect(STABLECOINS.map((t) => t.decimals)).toEqual([6, 6, 18, 6]);
    expect(STABLECOINS.map((t) => t.currency)).toEqual([
      "USD",
      "USD",
      "USD",
      "EUR",
    ]);
  });

  it("finds a token by its contract in any case, never by name alone", () => {
    expect(stablecoinByContract(USDC_LOWER)?.symbol).toBe("USDC");
    expect(
      stablecoinByContract("0XA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48")
        ?.symbol,
    ).toBe("USDC");
    expect(stablecoinByContract(LOOK_ALIKE)).toBeNull();
    expect(stablecoinBySymbol("eurc")?.contract).toBe(
      "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
    );
    expect(stablecoinBySymbol("USDX")).toBeNull();
  });
});
