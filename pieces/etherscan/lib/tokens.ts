/**
 * The stablecoins Sektar books, on Ethereum mainnet. The only place their
 * contracts are written: a token is known by its contract, never by its name,
 * so a look-alike token called "USDC" at another address is never booked.
 */

export const ETHEREUM_CHAIN_ID = 1;

export type Stablecoin = {
  symbol: "USDC" | "USDT" | "DAI" | "EURC";
  /** The token contract, EIP-55 checksummed. */
  contract: string;
  decimals: number;
  /** What one token is booked as. */
  currency: "USD" | "EUR";
};

export const STABLECOINS: readonly Stablecoin[] = [
  {
    symbol: "USDC",
    contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    decimals: 6,
    currency: "USD",
  },
  {
    symbol: "USDT",
    contract: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    decimals: 6,
    currency: "USD",
  },
  {
    symbol: "DAI",
    contract: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    decimals: 18,
    currency: "USD",
  },
  {
    symbol: "EURC",
    contract: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
    decimals: 6,
    currency: "EUR",
  },
];

/** The allow-listed token at this contract, in any letter case. */
export function stablecoinByContract(contract: string): Stablecoin | null {
  const wanted = contract.trim().toLowerCase();
  return STABLECOINS.find((t) => t.contract.toLowerCase() === wanted) ?? null;
}

/** The allow-listed token with this symbol, in any letter case. */
export function stablecoinBySymbol(symbol: string): Stablecoin | null {
  const wanted = symbol.trim().toUpperCase();
  return STABLECOINS.find((t) => t.symbol === wanted) ?? null;
}
