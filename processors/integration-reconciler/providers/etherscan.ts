/**
 * Etherscan, for a crypto wallet: on a schedule, one Sync Wallet Account
 * step per token brings that token's account up to date and matches the
 * invoices its new transfers pay beyond doubt. Each step holds both the
 * Etherscan key (its connection) and the reactor (its reactor connection):
 * the account document says which address and token to fetch, and the
 * Business drive's finance index names the senders and lists the open
 * invoices. A new account syncs from the chain's first block, so there is no
 * backfill. The key is a connection the integration is given; the reconciler
 * never deletes it.
 */
import type { IntegrationState } from "document-models/integration";
import { ETHERSCAN_PIECE, ETHERSCAN_PIECE_VERSION } from "../pieces.js";
import type { StepSpec } from "../workflow-spec.js";
import { scheduleTrigger, scheduleWords } from "./schedule.js";
import type { ProviderAdapter, ProviderContext } from "./types.js";

type TokenAccount = {
  accountKey: string;
  bankAccountId: string;
  label?: string | null;
};

/** The wallet's token accounts, as the integration's source links them. */
function tokenAccounts(state: IntegrationState): TokenAccount[] {
  const s = state.intent.source as { accounts?: TokenAccount[] } | null;
  return s?.accounts ?? [];
}

/** "USDC": the link's label, else the token its key ends with. */
function symbolOf(account: TokenAccount): string {
  return account.label || (account.accountKey.split(":").at(-1) ?? "");
}

export const etherscan: ProviderAdapter = {
  id: "etherscan",
  label: "Etherscan",
  auth: "apiKey",
  drive: "sektar",

  connection() {
    return null;
  },

  live(ctx: ProviderContext) {
    const steps: StepSpec[] = tokenAccounts(ctx.state).map((account, i) => ({
      key: `sync_${i + 1}`,
      name: `Sync ${symbolOf(account)}`,
      pieceName: ETHERSCAN_PIECE,
      pieceVersion: ETHERSCAN_PIECE_VERSION,
      actionName: "sync-wallet",
      connectionId: ctx.connectionId,
      reactorConnectionId: ctx.reactorConnectionId,
      config: { bankAccountId: account.bankAccountId, driveId: ctx.driveId },
    }));
    return {
      name: `${ctx.name} · transfers`,
      trigger: scheduleTrigger(ctx.state),
      steps,
      config: scheduleWords,
      // A step missing from a published workflow is added in place
      addMissingSteps: true,
    };
  },

  backfillSteps() {
    return [];
  },
};
