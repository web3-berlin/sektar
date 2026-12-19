/**
 * Sync Wallet Account: bring one wallet account's new stablecoin transfers in
 * from Etherscan, and settle the invoices they pay beyond doubt.
 *
 * One step holds both the Etherscan key (its connection) and the reactor
 * (its reactor connection): the runtime resolves each for the step on its
 * own, and redacts the key's value from anything the step outputs or logs.
 *
 * It reads the account, fetches from the highest block it holds (whose
 * transfers come again and are left out by key), and imports what is new.
 * Incoming transfers are matched only when exactly one open sales invoice
 * fits and it fits no other transfer of the sync, nor one the account still
 * holds unmatched (`match.ts`). The invoice is read again first: one paid or
 * voided since the index was read is left alone. Then the payment is
 * recorded on it and the transfer matched, the order the app uses. A finance
 * index that cannot be asked skips the matching, never the import. Nothing
 * new: nothing sent.
 */
import { createAction, Property } from "@powerhousedao/pieces-framework";
import { etherscanAuth } from "../auth.js";
import { fetchTokenTransfers } from "../client.js";
import { queryWalletMatch } from "../index-query.js";
import type { MatchFacts } from "../match.js";
import { planWalletImport } from "../parse.js";
import {
  buildSync,
  invoiceNoLongerUnpaid,
  type SyncWalletResult,
  walletAccountOf,
} from "../sync.js";

/**
 * A plain, global-scoped action for the reactor client's `execute`, as the
 * Distyra piece builds them. The host signs every action it runs, so a
 * worker-side id and timestamp are fine here: this is piece code, not a
 * reducer.
 */
function toGlobalAction(action: { type: string; input: unknown }) {
  return {
    id: crypto.randomUUID(),
    timestampUtcMs: new Date().toISOString(),
    type: action.type,
    input: action.input,
    scope: "global",
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const NO_FACTS: MatchFacts = { contacts: [], invoices: [], ownAddresses: [] };

export const etherscanSyncWalletAction = createAction({
  auth: etherscanAuth,
  // Saved workflows refer to the action by name: don't rename it once published
  name: "sync-wallet",
  requireReactor: "write",
  displayName: "Sync Wallet Account",
  description:
    "Import a wallet account's new transfers of its stablecoin from Etherscan, from the last block it holds, never one twice. An incoming transfer is matched to an invoice only when exactly one open sales invoice of the client paying from the sender's address (of the wallet's clients when nobody is known for it) asks for that amount in the account's currency; anything else is left for you.",
  props: {
    bankAccountId: Property.ShortText({
      displayName: "Wallet account document",
      description:
        "The sektar/bank-account document of kind WALLET: its address and token say what to fetch.",
      required: true,
    }),
    driveId: Property.ShortText({
      displayName: "Drive",
      description:
        "The drive whose finance index names the senders and lists the open invoices.",
      required: true,
    }),
  },
  async run(context): Promise<SyncWalletResult> {
    const bankAccountId = context.propsValue.bankAccountId.trim();
    const driveId = context.propsValue.driveId.trim();
    const account = walletAccountOf(await context.reactor.get(bankAccountId));

    // An EtherscanError (a refusal, a block too full to page) stops the step
    // with its own text, which never carries the key.
    const transfers = await fetchTokenTransfers({
      apiKey: context.auth.props.apiKey,
      chainId: account.chainId,
      address: account.address,
      contract: account.token.contract,
      startBlock: account.startBlock,
    });
    const plan = planWalletImport(transfers, {
      wallet: account.address,
      token: account.token,
      known: account.known,
      newId: () => crypto.randomUUID(),
    });
    const result: SyncWalletResult = {
      bankAccountId,
      token: account.token.symbol,
      fromBlock: account.startBlock,
      imported: 0,
      identified: 0,
      matched: [],
      matchSkipped: null,
      paymentsRefused: [],
      counts: plan.counts,
    };
    if (plan.rows.length === 0) return result;

    let facts = NO_FACTS;
    const incoming = plan.rows.filter((row) => row.amount > 0);
    // An earlier transfer left unmatched counts against an invoice it fits:
    // who it is from is asked for too, unless the account names someone.
    const senders = [
      ...new Set(
        [
          ...incoming,
          ...account.unmatched.filter((held) => held.contactId === null),
        ].map((row) => row.counterparty.toLowerCase()),
      ),
    ];
    if (incoming.length > 0) {
      try {
        if (driveId === "") throw new Error("no drive was given");
        facts = await queryWalletMatch(context.reactor, {
          driveId,
          addresses: senders,
          contactIds: account.contactIds,
          currency: account.currency,
        });
      } catch (error) {
        result.matchSkipped = `Nothing was matched: the finance index could not be asked (${messageOf(error)}). The transfers are imported; match them by hand.`;
      }
    }

    const now = new Date().toISOString();
    const sync = buildSync(account, plan, facts, {
      batchId: `etherscan-${account.token.symbol}-${now}`,
      now,
      newId: () => crypto.randomUUID(),
    });
    if (!sync.importInput) return result;
    await context.reactor.execute(bankAccountId, "main", [
      toGlobalAction({ type: "IMPORT_TRANSACTIONS", input: sync.importInput }),
    ]);
    const rows = sync.importInput.transactions;
    result.imported = rows.length;
    result.identified = rows.filter((row) => row.contactId !== null).length;

    // Each invoice on its own, read again first: the index can be a moment
    // behind, and one paid or voided since is left for you with its transfer.
    const paid = new Map<string, number>();
    for (const payment of sync.payments) {
      try {
        const problem = invoiceNoLongerUnpaid(
          await context.reactor.get(payment.invoiceId),
        );
        if (problem) throw new Error(problem);
        await context.reactor.execute(payment.invoiceId, "main", [
          toGlobalAction({ type: "RECORD_PAYMENT", input: payment.input }),
        ]);
        paid.set(payment.input.transactionId, payment.due);
      } catch (error) {
        result.paymentsRefused.push({
          invoiceId: payment.invoiceId,
          transactionId: payment.input.transactionId,
          reason: messageOf(error),
        });
      }
    }
    const matches = sync.matches.filter((match) => paid.has(match.id));
    if (matches.length > 0) {
      try {
        await context.reactor.execute(
          bankAccountId,
          "main",
          matches.map((match) =>
            toGlobalAction({ type: "MATCH_TRANSACTION", input: match }),
          ),
        );
      } catch (error) {
        // One batch: the account may have taken some of it before refusing.
        throw new Error(
          `The payments on ${matches.map((m) => m.documentId).join(", ")} are recorded, but the account refused matching their transfers (${messageOf(error)}): some or all of their transfers may not be matched. Match what is left by hand.`,
        );
      }
    }
    result.matched = matches.map((match) => ({
      transactionId: match.id,
      invoiceId: match.documentId,
      due: paid.get(match.id) ?? 0,
    }));
    return result;
  },
});
