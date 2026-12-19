/**
 * Ethereum addresses: the EIP-55 checksum, which hides a typo check in the
 * letter case of the hex digits, and the small helpers around it.
 */
import { keccak_256 } from "@noble/hashes/sha3.js";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** The address with EIP-55's letter case; throws when it is not 0x + 40 hex. */
export function checksumAddress(address: string): string {
  if (!ADDRESS.test(address)) throw new Error("Not an Ethereum address");
  const hex = address.slice(2).toLowerCase();
  const hash = keccak_256(new TextEncoder().encode(hex));
  let out = "0x";
  for (let i = 0; i < hex.length; i += 1) {
    const c = hex.charAt(i);
    // Nibble i of the hash: the high half of byte i/2 for even i.
    const byte = hash[i >> 1] ?? 0;
    const nibble = i % 2 === 0 ? byte >> 4 : byte & 0x0f;
    out += nibble >= 8 ? c.toUpperCase() : c;
  }
  return out;
}

export type AddressCheck =
  | { ok: true; address: string }
  | { ok: false; problem: "shape" | "checksum" };

/**
 * What someone typed or pasted as an address. An address in one letter case
 * carries no checksum and is accepted; mixed case must be the checksum.
 */
export function checkAddress(input: string): AddressCheck {
  const address = input.trim();
  if (!ADDRESS.test(address)) return { ok: false, problem: "shape" };
  const checksummed = checksumAddress(address);
  const digits = address.slice(2);
  const oneCase =
    digits === digits.toLowerCase() || digits === digits.toUpperCase();
  if (!oneCase && address !== checksummed) {
    return { ok: false, problem: "checksum" };
  }
  return { ok: true, address: checksummed };
}

/** Whether two addresses are the same, in any letter case. */
export function sameAddress(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** `0x5aAe…eAed`: enough to recognise an address, short enough for a list. */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
