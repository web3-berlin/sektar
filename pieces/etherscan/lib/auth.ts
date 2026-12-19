import { PieceAuth } from "@powerhousedao/pieces-framework";
import { EtherscanError, latestBlock } from "./client.js";

/** The key is the whole credential: Etherscan reads public chain data, so
 * Sektar never needs a wallet's keys, only the address to watch. The key
 * lives in the workflow runtime's secret store and nowhere else. */
export const etherscanAuth = PieceAuth.CustomAuth({
  description:
    "Create a free API key on etherscan.io under API Dashboard → API Keys. It reads public chain data only: Sektar never asks for a wallet's private key or seed phrase.",
  required: true,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: "API Key",
      description:
        "The key from your Etherscan account. One key works for every wallet.",
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    const key = auth.apiKey.trim();
    if (key === "") {
      return { valid: false, error: "Paste your Etherscan API key." };
    }
    try {
      // The cheapest call that needs a working key.
      await latestBlock(key);
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error:
          error instanceof EtherscanError
            ? error.message
            : "Could not reach Etherscan.",
      };
    }
  },
  getConnectionIdentifier: ({ auth }) =>
    // Tells two keys apart by their tail; never the whole key.
    Promise.resolve(`Key ····${auth.apiKey.trim().slice(-4)}`),
});
