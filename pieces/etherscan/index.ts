import { createPiece } from "@powerhousedao/pieces-framework";
import { etherscanSyncWalletAction } from "./lib/actions/sync-wallet.js";
import { etherscanAuth } from "./lib/auth.js";
import { ETHERSCAN_LOGO } from "./lib/logo.js";

export const etherscan = createPiece({
  // Name and description shown in the workflow editor's piece list
  displayName: "Etherscan",
  description: "Stablecoin transfers of an Ethereum address, from Etherscan",
  // The connection every action and trigger uses; defined in lib/auth.ts
  auth: etherscanAuth,
  minimumSupportedRelease: "0.30.0",
  logoUrl: ETHERSCAN_LOGO,
  authors: [],
  // ph generate piece-action and piece-trigger add entries here
  actions: [
    // Imports one wallet account's new transfers and matches the invoices
    // they pay beyond doubt: the key for Etherscan, the reactor for the books.
    etherscanSyncWalletAction,
  ],
  triggers: [],
});

export default etherscan;
