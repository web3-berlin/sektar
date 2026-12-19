/**
 * EIP-55 addresses: the checksum, and what the setup accepts.
 */
import { describe, expect, it } from "vitest";
import {
  checkAddress,
  checksumAddress,
  sameAddress,
  shortAddress,
} from "./address.js";

// The test vectors from EIP-55 itself.
const VECTORS = [
  "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
  "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
  "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
  "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
];

/** The vector with its first letter's case flipped. */
function flipOne(address: string): string {
  const i = address.slice(2).search(/[a-fA-F]/) + 2;
  const c = address.charAt(i);
  const flipped = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
  return address.slice(0, i) + flipped + address.slice(i + 1);
}

describe("checksumAddress", () => {
  it("gives the EIP-55 vectors from lower and upper case", () => {
    for (const vector of VECTORS) {
      expect(checksumAddress(vector.toLowerCase())).toBe(vector);
      expect(checksumAddress(`0x${vector.slice(2).toUpperCase()}`)).toBe(
        vector,
      );
    }
  });

  it("throws on something that is not an address", () => {
    expect(() => checksumAddress("0x123")).toThrow();
  });
});

describe("checkAddress", () => {
  it("accepts a checksummed address as it is", () => {
    for (const vector of VECTORS) {
      expect(checkAddress(vector)).toEqual({ ok: true, address: vector });
    }
  });

  it("refuses a capital letter out of place", () => {
    expect(checkAddress(flipOne(VECTORS[0]))).toEqual({
      ok: false,
      problem: "checksum",
    });
  });

  it("refuses what is not 0x and 40 hex digits", () => {
    expect(checkAddress("0x123")).toEqual({ ok: false, problem: "shape" });
    expect(checkAddress("hello")).toEqual({ ok: false, problem: "shape" });
    expect(checkAddress(`0x${"g".repeat(40)}`)).toEqual({
      ok: false,
      problem: "shape",
    });
  });

  it("trims and checksums an address in one case", () => {
    expect(
      checkAddress(" 0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed "),
    ).toEqual({ ok: true, address: VECTORS[0] });
    expect(checkAddress("0x5AAEB6053F3E94C9B9A09F33669435E7EF1BEAED")).toEqual({
      ok: true,
      address: VECTORS[0],
    });
  });
});

describe("sameAddress and shortAddress", () => {
  it("compares in any case, and nothing equals a missing address", () => {
    expect(sameAddress(VECTORS[0], VECTORS[0].toLowerCase())).toBe(true);
    expect(sameAddress(VECTORS[0], VECTORS[1])).toBe(false);
    expect(sameAddress(null, null)).toBe(false);
    expect(sameAddress(undefined, VECTORS[0])).toBe(false);
  });

  it("shortens to the first and last four digits", () => {
    expect(shortAddress(VECTORS[0])).toBe("0x5aAe…eAed");
  });
});
