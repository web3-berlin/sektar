# Stablecoin payments from Ethereum wallets

Date: 2026-12-19. Status: approved.
Decisions marked *(call)* were made during implementation planning; each is
easy to revisit in review.

## Intent

Some clients pay in stablecoins. Today that money is invisible to Sektar: it
never appears next to the bank transactions, so the invoice stays open, the
cash position is wrong and the euro value has to be worked out by hand.

This feature watches the Ethereum addresses you receive and pay with and brings
their stablecoin transfers in and out into Sektar as transactions, the way the
bank sync brings in bank transactions. From there they are matched to invoices
and valued in the books' currency with the rates Sektar already keeps.

## Goals

1. **Wallet accounts.** Each watched address becomes accounts of a new kind
   `WALLET`, one per address and token. The account knows its address, token
   and the clients it is linked to.
2. **Transfers as transactions.** Incoming transfers are positive, outgoing
   negative; booked at the block's time; the counterparty is the other address
   (shown with the contact's name when Sektar knows it); the reference is the
   transaction hash; each transaction records its token.
3. **Only real stablecoins.** An allow-list by contract address on Ethereum
   mainnet: USDC, USDT, DAI (booked as USD) and EURC (booked as EUR). Anything
   else, including look-alike tokens with the same name, is ignored.
4. **Euro value.** USD-pegged tokens are USD 1:1, EURC is EUR 1:1. The existing
   exchange-rate keeper converts to the books' currency on the booking day;
   nothing new is needed there.
5. **Sync like the bank.** On a schedule and on Sync now, incrementally from
   the last block seen, never importing a transfer twice.
6. **Invoices found by themselves.** An incoming transfer is matched to an
   invoice only when exactly one open outgoing invoice of the wallet's linked
   clients, or of the client known for the sending address, has that gross
   amount in the account's currency (within 0.01). Otherwise it waits for you.
7. **Sektar learns who pays from where.** Matching a wallet payment by hand
   remembers the sender's address on that contact ("paying addresses"); the
   next payment from it names the client.
8. **Setup in Integrations.** Integrations → Add → Bank transactions →
   Crypto wallet: your Etherscan API key, the address (EIP-55 checksum
   checked), the tokens, the linked clients, how often to check.
9. **Docs first.** A page `crypto-wallets` in `sektar-marketing-site/docs`,
   marked `<Planned />`, with GAPS.md rows; the code PR names it.

## Non-goals

- Other chains (later, through the same Etherscan API with another `chainid`),
  ETH itself, gas fees as expenses, NFTs, sending funds.
- Reading the balance from the chain. The first sync starts at block 0, so the
  transfers add up to the token balance. *(call)*
- Converting across currencies when matching (a EUR invoice paid in USDC is
  matched by hand).
- Adding a token to a wallet after setup; remove and add the wallet again.
  *(call)*

## Anti-goals

- **Holding keys.** Sektar knows addresses only. No private key, seed phrase
  or signature is ever asked for.
- **Leaking the API key.** It lives in the workflow runtime's secret store
  like the Distyra key: never in a document, a step's config or output, a log
  line or an error message, and never in the repository.
- **Counting fake money.** A token with the right name but another contract,
  and the zero-value transfers address-poisoning attacks emit from real token
  contracts, never become transactions. *(call: zero-value)*
- **Guessing a match.** Two equal invoices, an invoice in another currency, a
  part-paid invoice: none is matched automatically. *(call: part-paid)*

## Constraints

- Code style from `CLAUDE.md`: `nodenext` with `.js` extensions, document-model
  barrels, no edits in `gen/`, `oxlint --type-aware`, `oxfmt`, reducer coverage
  ≥ 95 %.
- Model changes as commit `9b15fec` made one: optional, nullable fields and new
  operations within v1, no version bump; spec JSON in
  `document-models/<m>/<m>.json` and `specs/<m>.json` edited identically;
  regenerate only that model. Stored documents must still load, so every new
  state field is nullable (a contact made before `payingAddresses` existed has
  none). The reactor MCP is not available here; the PR says so.
- Privacy: fixtures use made-up addresses, hashes and keys (the EIP-55 test
  vectors and the four token contracts are the only real addresses); no
  personal wallet, name or key in a committed file.
- The contract addresses and decimals below are checked on etherscan.io before
  shipping.
- New runtime dependency: `@noble/hashes` (MIT) for Keccak-256, needed by the
  EIP-55 checksum. It is already in the lockfile through other packages.
- PRs go to the fork only: `web3-berlin/sektar` and
  `web3-berlin/sektar-marketing-site`, base `main`.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A (chosen)** | An Etherscan piece inside Sektar's integration framework: a reconciler provider builds a scheduled workflow whose step fetches `tokentx` and files the transfers | Same machinery as the bank sync (schedule, Sync now, health checks, secrets in the runtime); needs your free Etherscan key; one HTTP call per token per sync |
| B | Public RPC `eth_getLogs` | No key and no third-party indexer, but providers cap block ranges and result sizes, so a first sync walks the chain in thousands of calls; block times need extra calls; more code for decoding and paging |
| C | Manual CSV import of an Etherscan export | Least code; no automation, no incremental sync, easy to import twice |

## The how, as decided

**Tokens** (Ethereum mainnet, `chainid=1`, CAIP-2 `eip155:1`):

| Token | Contract | Decimals | Booked as |
|---|---|---|---|
| USDC | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` | 6 | USD |
| USDT | `0xdAC17F958D2ee523a2206206994597C13D831ec7` | 6 | USD |
| DAI | `0x6B175474E89094C44Da98b954EedeAC495271d0F` | 18 | USD |
| EURC | `0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c` | 6 | EUR |

- **One account per wallet and token.** A Sektar account has one `currency`
  (locked once it holds transactions), its transactions carry no currency of
  their own, and its balance is opening balance plus transactions, checked
  against one reported balance. The chain keeps one balance per token contract.
  So per token, an account adds up to exactly what the chain says, USDC and
  USDT never blur into one "USD" figure, and EURC can be EUR. One account per
  wallet would need a currency per transaction through the index, the rates and
  every balance.
- **Integration source** *(call)*: no change to the integration model. Kind
  `TRANSACTIONS`, provider `etherscan`; `SET_TRANSACTIONS_SOURCE` with
  `bankConnectionId` = `eip155:1:<address, lower case>` and one
  `BankAccountLink` per token (`accountId` = token contract in lower case,
  `accountKey` = `eip155:1:<address>:<SYMBOL>`, `label` = symbol). The address,
  token and linked clients live on each `WALLET` account (`wallet`).
- **Data source.** Etherscan API V2 `tokentx`, one call per token with
  `contractaddress` *(call)*: each account starts from its own last block, a
  token never used costs one empty answer, and only allow-listed contracts are
  asked for. The parser checks the contract again.
- **No log index in `tokentx`** *(call)*: Etherscan's `tokentx` rows carry no
  `logIndex` (checked in its docs on 2026-12-19). The dedupe key is the
  transaction hash plus a **transfer index**: the transfer's place among that
  transaction's transfers of this token for this wallet, sorted by sender,
  receiver and value. Identical transfers are interchangeable, so the key does
  not depend on the order Etherscan lists them in.
- **Incremental sync.** Start block = the highest block the account holds
  (inclusive; the key drops what is already there), 0 for a new account.
  Paging: 1000 rows per call, the next call starts again at the last block of
  the page. A transfer waits for 64 confirmations (about 13 minutes) *(call)*,
  so a reorganised block never lands.
- **Amounts** *(call)*: token units divided exactly (BigInt) and rounded to 6
  decimals, so USDC, USDT and EURC are exact and an account adds up to its
  on-chain balance. Self-transfers are ignored.
- **Matching** runs inside the sync step on the switchboard. It asks the
  finance index (new query `walletMatch`) for the contacts that pay from the
  senders' addresses and the open outgoing invoices of those and the linked
  contacts in the account's currency. An address claimed by more than one
  contact names nobody *(call)*. An invoice is matched only when nothing has
  been paid on it yet, and at most once per run *(call)*. A match records the
  payment on the invoice (`RECORD_PAYMENT`, method `OTHER` *(call)*, at the
  block time, with the transaction id) and then `MATCH_TRANSACTION` on the
  account, the order the app uses.
- **Who sent it.** The import carries a `contactId`: the matched invoice's
  contact, else the one contact paying from the sender's address. The
  transactions list already shows a transaction's contact name.
- **Paying addresses** are stored in lower case on the contact; the contact
  page lists them and lets you add or remove one. A manual match of an incoming
  wallet transfer to an invoice with a contact adds the sender.
- **Secrets.** The Etherscan key is a workflow-runtime connection
  (`CUSTOM_AUTH`, secret field `apiKey`) in the Workflows drive, like the
  Distyra key. The setup offers the keys already on this computer, or saves a
  new one in place and checks it.
- **Schedule.** Every hour by default; 15 minutes, hour, 6 hours or a day.
  *(call)*

## Verification

- Reducer tests for the new fields and operations (bank-account, contact),
  coverage ≥ 95 %.
- Pure tests, no network: the address checksum (EIP-55 test vectors), the
  allow-list, the `tokentx` parser on recorded-shape fixtures (signs, decimals,
  look-alikes, zero value, confirmations, batch transfers, re-sync), the fetch
  layer with an injected `fetch` (URL, paging, errors without the key), the
  matching rule, the sync action against a fake reactor.
- Finance index: the new column and `walletMatch` on PGlite, as the existing
  query tests run.
- Reconciler: the provider's workflow spec.
- By hand, with the builder's own key and a public address of their choosing
  (recorded nowhere in the repository): set up a wallet, Sync now, see the
  transfers, match one by hand, sync again and see nothing doubled.

## Left to the builder

The layout of the setup panels and the wallet section of the integration's
page; hint texts beyond the labels the plan fixes; whether the transactions
list shortens addresses for display; fixture values; how the rate-limit retry
waits.
