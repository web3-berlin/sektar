# Stablecoin Payments (Crypto Wallets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sektar watches Ethereum addresses and brings their USDC, USDT, DAI and EURC transfers in as transactions on `WALLET` accounts (one per address and token), synced like the bank, valued in USD/EUR, matched to invoices automatically when exactly one fits, and remembers which client pays from which address.

**Architecture:** A new piece `pieces/etherscan` (allow-list, EIP-55 address helpers, a pure `tokentx` parser, a thin fetch layer, a pure matching rule and a `sync-wallet` action that imports and matches through the reactor); a reconciler provider `etherscan` that builds the scheduled workflow from the integration's existing `TransactionsSource`; small model additions on bank-account and contact; one finance-index column and query; the setup in the Integrations create flow; paying addresses on the contact page and on manual matches. User docs page first, in the docs worktree.

**Tech Stack:** TypeScript (nodenext, strict), React, Powerhouse document models (`ph-cli generate`), `@powerhousedao/pieces-framework`, Kysely + PGlite (index tests), vitest, `@noble/hashes` (Keccak-256).

**Spec:** `docs/superpowers/specs/2026-12-19-crypto-wallets-design.md` (read it first).

## Global Constraints

- Branch `feat/crypto-wallets` (from `main` 701e7d5) in this repo; docs branch `docs/crypto-wallets` in the docs worktree, the sibling checkout `../sektar-marketing-site-crypto` (already created). Other checkouts are not touched.
- Repo rules from `CLAUDE.md`: relative imports end in `.js`; document-model symbols only from barrels; never edit `gen/`; existing files keep their formatting, new files `npx oxfmt <file>`; `npm run tsc`, `npm run lint`, `npm run test:coverage` (reducers ≥ 95 % lines/branches/functions/statements).
- Model changes as commit `9b15fec`: the same edit in `document-models/<m>/<m>.json` and `specs/<m>.json` (contact's two files differ today only by a trailing newline; keep each file's ending), the model's `v1/schema.graphql`, `npx ph-cli generate document-model --dir <m>`, revert generated drift in other models and in `powerhouse.manifest.json`, reducers in `src/`, tests. No version bump. Every new state field nullable (stored documents lack it). The reactor MCP is not available; the PR says so.
- Chain: Ethereum mainnet, `chainid=1`, CAIP-2 prefix `eip155:1`.
- Tokens (`pieces/etherscan/lib/tokens.ts`, the only place they are written). **Before shipping, verify each contract address and its decimals on etherscan.io (Task 7).**

  | symbol | contract | decimals | currency |
  |---|---|---|---|
  | `USDC` | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` | 6 | `USD` |
  | `USDT` | `0xdAC17F958D2ee523a2206206994597C13D831ec7` | 6 | `USD` |
  | `DAI` | `0x6B175474E89094C44Da98b954EedeAC495271d0F` | 18 | `USD` |
  | `EURC` | `0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c` | 6 | `EUR` |

- Transfers: `https://api.etherscan.io/v2/api?chainid=1&module=account&action=tokentx&contractaddress=<token, lower case>&address=<wallet, lower case>&startblock=<n>&page=1&offset=1000&sort=asc&apikey=<key>`. Key check: `https://api.etherscan.io/v2/api?chainid=1&module=proxy&action=eth_blockNumber&apikey=<key>`. Empty answer: `{"status":"0","message":"No transactions found","result":[]}`; any other `status "0"` is an error whose text is `result`.
- `MIN_CONFIRMATIONS = 64`; `PAGE_SIZE = 1000`; amounts rounded to 6 decimals; match tolerance `0.01`; payment method `OTHER`.
- Names: `AccountKind.WALLET`; `BankAccountState.wallet: WalletDetails`; `Transaction.token`, `.blockNumber`, `.transferIndex`; operations `SET_WALLET`, `SET_WALLET_CONTACTS` (bank-account, module `account`), `ADD_PAYING_ADDRESS`, `REMOVE_PAYING_ADDRESS` (contact, module `profile`); `ContactState.payingAddresses`. Piece `@powerhousedao/etherscan-piece` in `pieces/etherscan`, display name `Etherscan`, action `sync-wallet` ("Sync Wallet Account"), auth prop `apiKey` ("API Key"). Connector id `@powerhousedao/etherscan-piece#etherscan-piece` (Distyra's shape; confirm in Workflow Studio's connector list once registered). Reconciler provider id `etherscan`, label `Etherscan`, workflow `<name> · transfers`, steps `sync_<n>` named `Sync <SYMBOL>`. Integration source: `bankConnectionId` `eip155:1:<address, lower case>`; per token `accountId` = contract (lower case), `accountKey` `eip155:1:<address, lower case>:<SYMBOL>`, `label` = symbol.
- UI copy (plain English, "you"): provider tile `Crypto wallet`, lead `Stablecoins on Ethereum`; access option `Watch only`, can `See USDC, USDT, DAI and EURC transfers in and out of the address`, cannot `Move funds or sign anything: Sektar never has your keys`, permission `Etherscan: public chain data, with your API key`; fields `Etherscan connection`, `Etherscan API key` (button `Check key`), `Wallet address`; panel `Which tokens?`; field `Linked clients`; `Check every`: `15 minutes`, `hour`, `6 hours`, `day` (default hour); account kind label `Crypto wallet`; contact section `Paying addresses`, button `Add address`; link `View on Etherscan`. Errors: `That is not an Ethereum address: 0x followed by 40 letters and digits.`, `The capital letters don't match this address's checksum. Copy the address again from your wallet.`, `This wallet is already connected.`
- Secrets: the key exists only in the workflow runtime's secret store. It never appears in a document, a step config or output, a thrown message, a log line or a fixture. Test key in fixtures: `TESTKEY1234567890ABCDEFGHIJKLMNOPQ`.
- Privacy: made-up addresses (`0x1111…1111` our wallet, `0x2222…`, `0x3333…` counterparties, `0x4444…` a look-alike token), made-up hashes (`0x` + 64 × one hex letter), made-up contact and invoice ids. Real addresses allowed: the four contracts and the EIP-55 test vectors. No absolute local paths in any committed file.
- New dependency: `pnpm add @noble/hashes@^1.8.0` (the lockfile's version); import `keccak_256` from `@noble/hashes/sha3.js`.

## Review Focus

1. **A look-alike or poisoning transfer** (a token named "USDC" at another contract, or a zero-value transfer from the real USDC contract) → never imported, counted as `otherToken` / `zero` → Task 3 test `ignores look-alikes, other tokens and zero-value transfers`.
2. **Decimals and sign** (DAI's 18 decimals, 1 unit of USDC, money going out) → exact to 6 decimals via BigInt, outgoing negative → Task 3 test `amounts from token units`.
3. **Re-sync and batch payouts** (the start block is fetched again; one transaction pays the wallet twice; paging cuts a block in half) → nothing twice, nothing lost, `transferIndex` 0 survives → Task 2 test `keys on hash and transfer index`, Task 3 tests `two transfers in one transaction`, `re-sync imports nothing`, `pages without losing or doubling a block`.
4. **A wrong automatic match** (two equal invoices, an invoice in EUR for a USDC payment, a part-paid invoice, an unlinked client, money going out) → left for you; exactly one fit → matched once → Task 4 test `pickInvoice` table.
5. **The API key leaking** (Etherscan says "Invalid API Key", HTTP 500, network failure) → the thrown message and the step output hold neither the key nor the URL → Task 3 test `errors never carry the key`, Task 4 test `output never carries the key`.

---

### Task 1: User docs page (docs worktree, Planned)

**Files:**
- Create: `../sektar-marketing-site-crypto/docs/crypto-wallets.mdx`
- Modify: `../sektar-marketing-site-crypto/lib/docs.ts` (entry, `preliminary: true`), `../sektar-marketing-site-crypto/docs/GAPS.md` (a `## Crypto wallets` section with rows)

**Interfaces:** Produces page slug `crypto-wallets`, title `# Crypto wallets`, URL `https://sektar.io/docs/crypto-wallets`, named in the code PR.

- [ ] **Step 1:** Read `docs/README.md`, `docs/where-sektar-runs.mdx` (voice, `{/* */}` header comment, `<Planned />`) and `lib/docs.ts` in the docs worktree.
- [ ] **Step 2: Write the page.** Header comment: "Planned on 2026-12-19 from docs/superpowers/specs/2026-12-19-crypto-wallets-design.md in sektar; not yet in the product." Sections: what it does (stablecoin payments in and out, next to your bank transactions); what you need (a free Etherscan API key; your wallet's address; Sektar never asks for a key or seed phrase); adding a wallet (Integrations → Add → Bank transactions → `Crypto wallet`, with the labels from Global Constraints); what comes in (the four tokens on Ethereum, one account per token, + and −, date = block time, counterparty = the other address with the client's name when known, reference = transaction hash, after about 13 minutes, everything else ignored including look-alike tokens and zero-value transfers); euro value (USD tokens as USD, EURC as EUR, converted with the books' daily rates); matching (the automatic rule in the spec's words, otherwise by hand; `Paying addresses` remembered and editable on the contact); sync (schedule, Sync now); what Sektar doesn't do (other chains, ETH, gas fees, NFTs, sending, balance from the chain). Every behaviour sentence ends with `<Planned />`.
- [ ] **Step 3:** GAPS.md rows in its table format (`Gap | Today | Where`): wallet accounts, sync, matching, paying addresses: "planned, not built", pointing at the sektar spec. `lib/docs.ts` entry like its neighbour.
- [ ] **Step 4: Verify:** `pnpm test && pnpm lint && pnpm typecheck` → pass.
- [ ] **Step 5: Commit** `docs: crypto wallets page, planned`.

### Task 2: Models: wallet accounts and paying addresses

**Files:**
- Modify: `document-models/bank-account/bank-account.json`, `specs/bank-account.json`, `document-models/bank-account/v1/schema.graphql`, `document-models/bank-account/v1/src/reducers/account.ts`, `.../feed.ts`; `document-models/contact/contact.json`, `specs/contact.json`, `document-models/contact/v1/schema.graphql`, `document-models/contact/v1/src/reducers/profile.ts`; `editors/sektar/kit/format.ts` (`ACCOUNT_KIND.WALLET: "Crypto wallet"`), `editors/sektar/kit/data.ts`
- Regenerated: `document-models/bank-account/v1/gen/**`, `document-models/contact/v1/gen/**`
- Test: `document-models/bank-account/v1/tests/wallet.test.ts`, `document-models/contact/v1/tests/paying-addresses.test.ts`

**Interfaces:** Produces:

```graphql
# bank-account
enum AccountKind { CURRENT SAVINGS CREDIT_CARD WALLET }
type BankAccountState { …; "The watched address and token of a WALLET account; null for a bank account" wallet: WalletDetails }
type WalletDetails { chainId: Int!  "As entered, EIP-55" address: String!  "e.g. USDC" token: String!  tokenContract: String!  "Contacts this wallet receives from" contactIds: [String!]! }
type Transaction { …; "The stablecoin moved; null for a bank transaction" token: String  blockNumber: Int  "Which of the transaction's transfers of this token for this wallet; with reference (the hash) it keys the row" transferIndex: Int }
input ImportedTransactionInput { …; token: String  blockNumber: Int  transferIndex: Int  "The contact the transaction is from or to, when known" contactId: String }
input SetWalletInput { chainId: Int!  address: String!  token: String!  tokenContract: String! }      # errors InvalidWalletAddressError, WalletLockedError
input SetWalletContactsInput { contactIds: [String!]! }                                           # error NotAWalletError
# contact
type ContactState { …; "Addresses this contact pays from, lower case; null on contacts made before" payingAddresses: [String!] }
input AddPayingAddressInput { address: String! }      # error InvalidPayingAddressError
input RemovePayingAddressInput { address: String! }
```

`kit/data.ts` (same return shape as `matchTransaction`): `setWallet(accountId: string, wallet: SetWalletInput)`, `setWalletContacts(accountIds: readonly string[], contactIds: readonly string[]): Promise<void>`, `addPayingAddress(contactId: string, address: string)`, `removePayingAddress(contactId: string, address: string)`.

Reducer rules: an address is `/^0x[0-9a-fA-F]{40}$/`. `SET_WALLET` sets `kind = "WALLET"` and keeps `contactIds`; a different chain, address or contract (compared lower case) once transactions exist → `WalletLockedError`. `SET_WALLET_CONTACTS` stores unique ids in the given order. Import copies the new fields with `?? null` (0 is a valid index and block) and keys duplicates on `reference` alone, or on `` `${reference}#${transferIndex}` `` when `transferIndex` is set. `ADD_PAYING_ADDRESS` lower-cases, ignores one already there, works when the field is null or missing; `REMOVE_PAYING_ADDRESS` removes case-insensitively, absent is a no-op.

- [ ] **Step 1: Failing tests.** `wallet.test.ts`:
  - `makes a wallet account`: `setAccountDetails({ name: "Client wallet · USDC", currency: "USD" })`, `setWallet({ chainId: 1, address: "0x1111111111111111111111111111111111111111", token: "USDC", tokenContract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" })` → `kind "WALLET"`, `wallet.contactIds []`; `setWalletContacts({ contactIds: ["c-1", "c-2", "c-1"] })` → `["c-1", "c-2"]`; `setWallet` again with the same values in lower case keeps the contacts.
  - `keys on hash and transfer index`: import two rows with `reference "0xaaaa…"` (64 a's), `transferIndex 0` and `1`, `token "USDC"`, `blockNumber 21000000`, `contactId "c-1"` → both held, the first's `transferIndex` is `0` (not null), `contactId "c-1"`; importing `(0xaaaa…, 0)` again → operation error `DuplicateTransactionError`, state unchanged; two bank rows (no `transferIndex`) with one reference → still `DuplicateTransactionError`.
  - `locks the wallet`: after an import, `setWallet` with address `0x2222…` → `WalletLockedError`; `"0x123"` → `InvalidWalletAddressError`; `setWalletContacts` on a fresh document → `NotAWalletError`.

  `paying-addresses.test.ts`: `addPayingAddress({ address: "0xABCDEF0000000000000000000000000000000001" })` → `["0xabcdef0000000000000000000000000000000001"]`; adding it again in upper case → one entry; `removePayingAddress` in mixed case → `[]`; on a document whose state has no `payingAddresses` key (delete it from `utils.createDocument()`'s state before dispatching) the add works; `"bob"` → `InvalidPayingAddressError`. Errors are asserted with the operation-index pattern in `CLAUDE.md`.
- [ ] **Step 2:** `npx vitest run document-models/bank-account document-models/contact` → FAIL.
- [ ] **Step 3:** Edit schemas and spec JSONs, generate both models, implement the reducers, add `ACCOUNT_KIND.WALLET` and the kit helpers.
- [ ] **Step 4:** `npm run test:coverage && npm run tsc && npm run lint` → PASS, coverage ≥ 95 %.
- [ ] **Step 5: Commit** `feat(bank-account, contact): wallet accounts and paying addresses`.

### Task 3: Etherscan piece: tokens, addresses, parser, fetch, key

**Files:**
- Create: `npx ph-cli generate piece etherscan --id @powerhousedao/etherscan-piece --auth custom --description "Stablecoin transfers of an Ethereum address, from Etherscan" --skip-install` (keeps its `pieces/index.ts` and manifest entries), then `pieces/etherscan/lib/{tokens,address,parse,client,auth,fixtures}.ts`
- Modify: `package.json` (`@noble/hashes`)
- Test: `pieces/etherscan/lib/{tokens,address,parse,client,auth}.spec.ts`

**Interfaces:** Produces:

```ts
// tokens.ts
export const ETHEREUM_CHAIN_ID = 1;
export type Stablecoin = { symbol: "USDC" | "USDT" | "DAI" | "EURC"; contract: string /* EIP-55 */; decimals: number; currency: "USD" | "EUR" };
export const STABLECOINS: readonly Stablecoin[];
export function stablecoinByContract(contract: string): Stablecoin | null; // case-insensitive
export function stablecoinBySymbol(symbol: string): Stablecoin | null;
// address.ts
export function checksumAddress(address: string): string; // EIP-55; throws on a bad shape
export type AddressCheck = { ok: true; address: string } | { ok: false; problem: "shape" | "checksum" };
export function checkAddress(input: string): AddressCheck; // trims; all-lower or all-upper accepted and checksummed; mixed case must match
export function sameAddress(a: string | null | undefined, b: string | null | undefined): boolean;
export function shortAddress(address: string): string; // "0x5aAe…eAed"
// parse.ts
export type EtherscanTransfer = { blockNumber: string; timeStamp: string; hash: string; from: string; to: string; contractAddress: string; value: string; tokenSymbol: string; tokenDecimal: string; confirmations: string };
export type WalletRow = { id: string; bookedAt: string; amount: number; counterparty: string; description: null; reference: string; token: string; blockNumber: number; transferIndex: number };
export type WalletPlan = { rows: WalletRow[]; counts: { received: number; otherToken: number; zero: number; self: number; notOurs: number; unconfirmed: number; known: number; toImport: number } };
export const MIN_CONFIRMATIONS = 64;
export function tokenAmount(value: string, decimals: number): number;
export function transferKey(hash: string, transferIndex: number): string; // `${hash lower}#${index}`
export function planWalletImport(transfers: unknown, options: { wallet: string; token: Stablecoin; known: ReadonlySet<string>; newId: () => string }): WalletPlan;
// client.ts
export const ETHERSCAN_API = "https://api.etherscan.io/v2/api";
export const PAGE_SIZE = 1000;
export class EtherscanError extends Error {}
export function readEnvelope(body: unknown): unknown[]; // rows, [] for "No transactions found", else throws EtherscanError
export async function fetchTokenTransfers(params: { apiKey: string; chainId: number; address: string; contract: string; startBlock: number }, deps?: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; pageSize?: number }): Promise<EtherscanTransfer[]>;
export async function latestBlock(apiKey: string, deps?: { fetch?: typeof fetch }): Promise<number>;
// auth.ts
export const etherscanAuth; // PieceAuth.CustomAuth, props { apiKey: SecretText "API Key" }; validate via latestBlock; identifier `Key ····<last 4>`
```

Parser rules: keep a row only when its `contractAddress` is the token's contract, the wallet is `from` or `to` (not both), `value` is not 0 and `confirmations ≥ 64`. `transferIndex` is computed before any filtering: group the rows of the token's contract by hash, sort each group by `from`, `to`, then `value` (numeric, as BigInt) and number them from 0. Amount: `to` = wallet → `+`, `from` = wallet → `−`; `counterparty` = the other address checksummed; `reference` = hash in lower case; `bookedAt` = `timeStamp` seconds as ISO. Client: requests are spaced 250 ms apart; a full page continues from its last block, dropping that block's rows already collected; "Max rate limit reached…" waits 1 s and retries once; every error is an `EtherscanError` whose message is Etherscan's `result` text or `HTTP <status>`, never the URL or key.

- [ ] **Step 1: Failing tests** (fixtures in `fixtures.ts`: a recorded-shape `tokentx` envelope builder `envelope(rows)` and `transfer(partial)` with every field Etherscan sends, made-up values):
  - `tokens.spec`: each contract equals `checksumAddress(contract)`; decimals `6, 6, 18, 6`; currencies `USD, USD, USD, EUR`; `stablecoinByContract` on the lower-case USDC contract → USDC; on `0x4444…` → null.
  - `address.spec`: the EIP-55 vectors `0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed`, `0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359`, `0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB`, `0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb` round-trip from lower case; `checkAddress` of a vector with one letter's case flipped → `{ ok: false, problem: "checksum" }`; `"0x123"` and `"hello"` → `"shape"`; `" 0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed "` → ok with the checksummed form.
  - `parse.spec` `incoming and outgoing`: 1500 USDC to `0x1111…` from `0x2222…` → `amount 1500`, `counterparty "0x2222222222222222222222222222222222222222"`, `token "USDC"`, `blockNumber 21000000`, `bookedAt` from the timestamp; 200 USDC from the wallet → `-200`.
  - `amounts from token units`: `tokenAmount("1234567890123456789012", 18) === 1234.56789`; `("1999999500000000000", 18) === 2`; `("1", 6) === 0.000001`; `("1500000000", 6) === 1500`.
  - `ignores look-alikes, other tokens and zero-value transfers`: a row with `tokenSymbol "USDC"` at `0x4444…` → `otherToken 1`; value `"0"` at the real contract → `zero 1`; a row between two other addresses → `notOurs 1`; `from = to =` wallet → `self 1`; none in `rows`.
  - `waits for 64 confirmations`: `"63"` → `unconfirmed 1`, not imported; `"64"` → imported.
  - `two transfers in one transaction`: one hash, values 100 and 250 to the wallet → two rows with `transferIndex` 0 (100) and 1 (250); the same rows listed in reverse order give the same indexes.
  - `re-sync imports nothing`: `known` = the first plan's `transferKey`s → second plan `rows []`, `known 2`.
  - `client.spec` (injected `fetch`, no network) `asks for one token from the start block`: the URL has exactly the Global Constraints parameters with `startblock=21000000`, lower-case address and contract.
  - `pages without losing or doubling a block` (`pageSize 3`): page 1 = blocks 10, 11, 12; the second request has `startblock=12` and answers 12, 12, 13 → result blocks `10, 11, 12, 12, 13`, the first page's block-12 row not doubled.
  - `no transactions found is empty`.
  - `errors never carry the key`: `{ status: "0", message: "NOTOK", result: "Invalid API Key" }`, an HTTP 500 and a rejected `fetch` each throw `EtherscanError`; its message contains neither `TESTKEY1234567890ABCDEFGHIJKLMNOPQ` nor `apikey`.
  - `rate limit retries once`: a rate-limit answer then a page → the page; two rate-limit answers → `EtherscanError`.
  - `auth.spec`: validate with a `result` of `"0x1406f40"` → valid; with "Invalid API Key" → `{ valid: false, error }` without the key; identifier for the test key → `Key ····NOPQ`.
- [ ] **Step 2:** `npx vitest run pieces/etherscan` → FAIL.
- [ ] **Step 3:** `pnpm add @noble/hashes@^1.8.0`; generate the piece; implement the modules (`fetch` from Node 24 rather than the framework's `httpClient`, so no error ever prints a URL).
- [ ] **Step 4:** `npx vitest run pieces/etherscan && npm run tsc && npm run lint` → PASS.
- [ ] **Step 5: Commit** `feat(etherscan): stablecoin transfers from Etherscan, allow-listed`.

### Task 4: Matching, the finance index, and the sync step

**Files:**
- Modify: `processors/finance-index/schema.ts` (`ContactRow.paying_addresses: string`, JSON array, lower case, default `"[]"`), `migrations.ts` (add the column when missing, as `rates` is added), `rows.ts` (`contactRow`), `queries.ts` (`MatchCandidate.contactId`, `loadWalletMatch`), `subgraphs/finance-index/schema.ts`, `resolvers.ts`, `index.ts` (access entry `"FinanceIndexQueries.walletMatch": { rows: "derived", column: "document_id" }`), `editors/sektar/kit/finance-index.ts` (`MATCH_QUERY` asks `contactId`); `pieces/etherscan/index.ts` (register the action)
- Create: `pieces/etherscan/lib/match.ts`, `lib/sync.ts`, `lib/index-query.ts`, `lib/actions/sync-wallet.ts`
- Test: `processors/finance-index/rows.spec.ts`, `processors/finance-index/queries.spec.ts`, `pieces/etherscan/lib/match.spec.ts`, `pieces/etherscan/lib/actions/sync-wallet.spec.ts`

**Interfaces:** Consumes Task 2's fields and operations, Task 3's `planWalletImport`, `fetchTokenTransfers`, `etherscanAuth`, `stablecoinByContract`, `sameAddress`. Produces:

```ts
// processors/finance-index/queries.ts
export interface WalletMatchFacts {
  contacts: { id: string; payingAddresses: string[] }[];
  invoices: { id: string; number: string | null; contactId: string | null; currency: string; gross: number; outstanding: number }[];
}
export async function loadWalletMatch(db: FinanceQueryBuilder, args: { addresses: string[]; contactIds: string[]; currency: string }, restrict?: QueryRestriction): Promise<WalletMatchFacts>;
// contacts: ACTIVE, paying_addresses holding any address; invoices: OPEN, OUTGOING, that currency, counterparty_contact_id in contactIds ∪ those contacts
// subgraph: walletMatch(driveId: String!, addresses: [String!]!, contactIds: [String!]!, currency: String!): FinanceWalletMatch!
//           FinanceMatchCandidate gains contactId: String
// pieces/etherscan/lib/match.ts (the piece imports nothing from processors/: it declares the same shapes)
export const MATCH_TOLERANCE = 0.01;
export type OpenInvoice = { id: string; number: string | null; contactId: string | null; currency: string; gross: number; outstanding: number };
export type MatchFacts = { contacts: { id: string; payingAddresses: string[] }[]; invoices: OpenInvoice[] };
export function senderContact(sender: string, contacts: readonly { id: string; payingAddresses: readonly string[] }[]): string | null; // exactly one contact holds it
export function pickInvoice(t: { amount: number; currency: string; linkedContactIds: readonly string[]; senderContactId: string | null }, invoices: readonly OpenInvoice[], taken: ReadonlySet<string>): OpenInvoice | null;
// pieces/etherscan/lib/sync.ts
export type WalletAccount = { chainId: number; address: string; token: Stablecoin; currency: string; contactIds: string[]; known: Set<string>; startBlock: number };
export function walletAccountOf(doc: { header: { documentType: string }; state: unknown }): WalletAccount; // throws for a non-WALLET document or a token off the allow-list
export type SyncWalletResult = { bankAccountId: string; token: string; fromBlock: number; imported: number; identified: number; matched: { transactionId: string; invoiceId: string }[]; matchSkipped: string | null; counts: WalletPlan["counts"] };
export function buildSync(account: WalletAccount, plan: WalletPlan, facts: MatchFacts, opts: { batchId: string; now: string; newId: () => string }): {
  importInput: { batchId: string; importedAt: string; transactions: (WalletRow & { contactId: string | null })[] } | null;
  payments: { invoiceId: string; input: { id: string; paidAt: string; amount: number; method: "OTHER"; transactionId: string } }[];
  matches: { id: string; documentId: string; kind: "INVOICE" }[];
};
// pieces/etherscan/lib/index-query.ts
export async function queryWalletMatch(reactor: { query: (r: { subgraph: string; query: string; variables?: Record<string, unknown> }) => Promise<{ data?: unknown; errors?: { message: string }[] }> }, args: { driveId: string; addresses: string[]; contactIds: string[]; currency: string }): Promise<MatchFacts>; // throws on GraphQL errors
// pieces/etherscan/lib/actions/sync-wallet.ts
export const etherscanSyncWalletAction; // name "sync-wallet", auth etherscanAuth, requireReactor "write", props bankAccountId, driveId (ShortText, required); returns SyncWalletResult
```

Rules: `pickInvoice` considers only `amount > 0`; candidates are invoices whose `contactId` is in `linkedContactIds` or equals `senderContactId`, whose `currency` equals the account's, `|gross − amount| ≤ 0.01` (compared in cents), nothing paid yet (`|outstanding − gross| ≤ 0.01`) and not in `taken`; exactly one → it, else null. `buildSync`: a row's `contactId` = the matched invoice's contact, else `senderContact` for incoming rows, else null; payments record `min(amount, outstanding)` at the row's `bookedAt`. The action: read the account, fetch from `startBlock` (the highest `blockNumber` held, else 0), plan, query the index for the incoming rows' senders (an index failure imports anyway and sets `matchSkipped`), execute `IMPORT_TRANSACTIONS` on the account, then `RECORD_PAYMENT` on each invoice, then the `MATCH_TRANSACTION`s whose payment succeeded, in one batch. Global actions are built like `toGlobalAction` in `pieces/distyra/lib/osc/client.ts`. Nothing new → nothing executed.

- [ ] **Step 1: Failing tests:**
  - `rows.spec` `keeps paying addresses for the lookup`: a contact with `["0xABCDEF0000000000000000000000000000000001"]` → `paying_addresses '["0xabcdef0000000000000000000000000000000001"]'`; `payingAddresses` missing → `"[]"`.
  - `queries.spec` `finds who pays from an address and their open invoices`: contacts A (paying `0x2222…`) and B (linked); OPEN OUTGOING USD invoices for A (1500) and B (900), an EUR one for A, a PAID one for B, an OPEN one for C → `loadWalletMatch(db, { addresses: ["0x2222…"], contactIds: ["B"], currency: "USD" })` returns contact A and exactly the 1500 and 900 invoices; `loadMatchCandidates` rows carry `contactId`; a `WALLET` account in USD with one transaction puts `USD` in `loadCurrenciesInUse` from that day (the rate keeper then makes the pair; no change there).
  - `match.spec` `pickInvoice` table (each a `taken` of `new Set()` unless said): one linked invoice of 1500 USD and amount 1500.004 → it; two linked invoices of 1500 → null; the only 1500 invoice in EUR → null; part-paid (gross 1500, outstanding 500) → null; invoice of an unlinked contact with no sender match → null; the same invoice found through `senderContactId` → it; amount −1500 → null; the invoice in `taken` → null. `senderContact`: address on one contact → its id; on two → null; case-insensitive.
  - `sync-wallet.spec` (fake reactor as in `pieces/distyra/lib/bank/import-to-bank-account.spec.ts`, `fetchTokenTransfers` mocked as in `pieces/distyra/lib/actions/read-balances.test.ts`): `imports new transfers and names the sender` (held row at block 100 → fetched with `startBlock 100`; the held transfer is skipped, two new rows imported with `token`, `blockNumber`, `transferIndex`, and `contactId "A"` for the sender on contact A); `matches exactly one invoice` (1500 in, one fitting invoice `inv-1` → `RECORD_PAYMENT` on `inv-1` with `amount 1500`, `method "OTHER"`, `transactionId` = the imported row's id, then `MATCH_TRANSACTION { documentId: "inv-1", kind: "INVOICE" }` on the account); `leaves two equal invoices for you` (no payment, no match); `refuses a document that is not a wallet account`; `nothing new sends nothing`; `imports when the index cannot answer` (`matchSkipped` set, rows imported); `output never carries the key` (`JSON.stringify(result)` lacks the test key).
- [ ] **Step 2:** `npx vitest run processors/finance-index pieces/etherscan` → FAIL.
- [ ] **Step 3:** Implement the column, migration, row, query, subgraph field, and the piece modules; register the action in `pieces/etherscan/index.ts`.
- [ ] **Step 4:** `npx vitest run processors/finance-index pieces/etherscan subgraphs && npm run tsc && npm run lint` → PASS.
- [ ] **Step 5: Commit** `feat(etherscan): import wallet transfers and match invoices`.

### Task 5: Setup in Integrations, and the scheduled sync

**Files:**
- Create: `processors/integration-reconciler/providers/etherscan.ts`, `editors/integrations/components/WalletSetup.tsx`, `editors/sektar/kit/wallet.ts`, `editors/sektar/kit/etherscan-connection.ts`
- Modify: `processors/integration-reconciler/providers/index.ts` (add to `PROVIDERS`), `providers/types.ts` (`drive?: "mail" | "calendar" | "sektar"`), `reconcile.ts` (`DRIVE_MISSING.sektar` = "The Business drive the wallet's accounts are in is not on this computer yet", `DRIVE_MISSING_HERE.sektar` the same with "in this environment"), `pieces.ts` (`ETHERSCAN_PIECE = "@powerhousedao/etherscan-piece"`, `ETHERSCAN_PIECE_VERSION = "1.0.0"`); `editors/sektar/kit/integrations.ts` (provider, access option, copy, choices), `editors/sektar/kit/workflow-runtime.ts`, `editors/integrations/components/CreateFlow.tsx`, `IntegrationDetail.tsx`
- Test: `processors/integration-reconciler/providers/providers.spec.ts`, `editors/integrations/components/WalletSetup.test.ts`, `editors/sektar/kit/integrations.test.ts`, `editors/sektar/kit/etherscan-connection.test.ts`

**Interfaces:** Consumes Task 2's `setWallet`, `setWalletContacts`, `createAccount` (kind `"WALLET"`), Task 3's `checkAddress`, `checksumAddress`, `STABLECOINS`, Task 4's action `sync-wallet` and its props. Produces:

```ts
// providers/etherscan.ts: id "etherscan", label "Etherscan", auth "apiKey", drive "sektar", connection() → null, backfillSteps() → []
// live(ctx): { name: `${ctx.name} · transfers`, trigger: scheduleTrigger(ctx.state), config: scheduleWords, addMissingSteps: true,
//   steps: per source account i: { key: `sync_${i+1}`, name: `Sync ${label}`, pieceName: ETHERSCAN_PIECE, pieceVersion: ETHERSCAN_PIECE_VERSION,
//     actionName: "sync-wallet", connectionId: ctx.connectionId, reactorConnectionId: ctx.reactorConnectionId,
//     config: { bankAccountId, driveId: ctx.driveId } } }
// kit/integrations.ts
export const PROVIDER_COPY: Partial<Record<string, Partial<KindCopy>>>; // etherscan: sourceLabel "Tokens", sourceMeta "The stablecoins you pick, each onto an account in Sektar", liveMeta "New transfers", thing "your wallet", every { value: 1, unit: "HOURS" }, intervals 15 MINUTES "15 minutes", 1 HOURS "hour", 6 HOURS "6 hours", 1 DAYS "day"
export function copyFor(kind: IntegrationKind, provider: string): KindCopy; // defaultChoices uses it
// CreateChoices gains: wallet?: { address: string; tokens: Stablecoin["symbol"][]; contactIds: string[] }  (tokens default: all four)
// ProviderInfo gains icon?: IconName; etherscan: label "Crypto wallet", lead "Stablecoins on Ethereum", badge "Every hour", mark "", icon "wallet"
// kit/wallet.ts
export function walletSourceKey(chainId: number, address: string): string;            // "eip155:1:<lower>"
export function walletOfSource(bankConnectionId: string): { chainId: number; address: string } | null; // address checksummed
export function walletChoices(name: string, wallet: NonNullable<CreateChoices["wallet"]>): { bankConnectionId: string; accounts: BankAccountChoice[] };
//   per token: { accountId: contract lower, accountKey: `${walletSourceKey}:${symbol}`, label: symbol, bankAccountId: null, name: `${name} · ${symbol}`, currency, ibanMasked: null, kind: "WALLET" }
export function addressProblem(input: string, connected: readonly string[]): string | null; // the three error texts of Global Constraints
export async function createWalletAccounts(drive: DocumentDriveDocument, name: string, wallet: NonNullable<CreateChoices["wallet"]>): Promise<{ bankConnectionId: string; accounts: BankAccountChoice[] }>; // createAccount (institution "Ethereum", kind WALLET) + setWallet + setWalletContacts
export function etherscanAddressUrl(address: string): string; // https://etherscan.io/address/<address>
export function etherscanTxUrl(hash: string): string;         // https://etherscan.io/tx/<hash>
// kit/workflow-runtime.ts
export async function createSecret(url: string, documentId: string, value: string, label: string): Promise<{ ref: string }>; // workflowRuntime.createSecret(value, label, documentId)
export async function checkConnection(url: string, connectionId: string): Promise<{ ok: boolean; detail: string | null; accountLabel: string | null }>;
// kit/etherscan-connection.ts
export const ETHERSCAN_CONNECTOR = "@powerhousedao/etherscan-piece#etherscan-piece";
export type KeyDeps = { addConnection(name: string): Promise<string>; dispatch(id: string, actions: Action[]): Promise<unknown>; createSecret(documentId: string, value: string, label: string): Promise<{ ref: string }>; checkConnection(id: string): Promise<{ ok: boolean; detail: string | null }> };
export async function saveEtherscanKey(deps: KeyDeps, apiKey: string): Promise<{ connectionId: string; ok: boolean; detail: string | null }>;
//   addConnection("Etherscan") in the Workflows drive → setConnectionName, setConnector({ connectorId: ETHERSCAN_CONNECTOR, authType: "CUSTOM_AUTH" }) → createSecret(id, key, "Etherscan · API Key") → setSecretRef({ id, name: "apiKey", ref }) → checkConnection
```

- [ ] **Step 1: Failing tests:**
  - `providers.spec` `etherscan`: `auth "apiKey"`, `drive "sektar"`, `connection()` null, `backfillSteps` `[]`; for an integration initialised `TRANSACTIONS`/`etherscan` with two source accounts (USDC, EURC) and live every 1 HOURS: trigger config `{ mode: "interval", unit: "hours", every: 1, timezone: "UTC" }`, steps `sync_1`/`sync_2` named `Sync USDC`/`Sync EURC`, each with `connectionId`, `reactorConnectionId` and `config { bankAccountId, driveId }`.
  - `WalletSetup.test` `walletChoices`: name `Client wallet`, address `0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed`, tokens `USDC`, `EURC` → `bankConnectionId "eip155:1:0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed"`, USDC account `{ accountId: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", accountKey: "eip155:1:0x5aae…aed:USDC", name: "Client wallet · USDC", currency: "USD", kind: "WALLET" }`, EURC `currency "EUR"`; `createActions` on those choices dispatched onto a fresh integration (as `BankSetup.test.ts` does) → `provider "etherscan"`, source with both links, live every 1 HOURS, backfill off. `addressProblem`: bad shape, flipped case, an address already in `connected` (any case) → the three texts; a valid one → null. `walletOfSource` round-trips with `walletSourceKey`.
  - `integrations.test` `copy per provider`: `defaultChoices("TRANSACTIONS", "etherscan", now).every` → `{ value: 1, unit: "HOURS" }`; Distyra's stays 8 HOURS; `accessOptions("etherscan")[0].label === "Watch only"`.
  - `etherscan-connection.test` `the key goes only to the secret store`: fake deps record calls; `saveEtherscanKey(deps, TESTKEY…)` → `createSecret` got the key, no `dispatch` call's JSON contains it, the last dispatch is `SET_SECRET_REF` with `name "apiKey"` and the returned ref, the result is `checkConnection`'s answer.
- [ ] **Step 2:** `npx vitest run processors/integration-reconciler editors/integrations editors/sektar/kit` → FAIL.
- [ ] **Step 3:** Implement the provider, the kit, and the UI. `CreateFlow`: branch on `choices.provider === "etherscan"` before the bank branches. Connect panel: `WalletConnect` (an `Etherscan connection` select of `runtimeConnections` with `ETHERSCAN_CONNECTOR`; when none, or on "Use another key", an `Etherscan API key` password field and `Check key`, which runs `saveEtherscanKey` and shows its `detail` on failure and clears the field either way; `Wallet address` with `addressProblem`, checksummed on blur; Continue disabled until both are good). Second panel `Which tokens?`: four checkboxes (all on), `Linked clients` (multi-select over `useContactOptions`), live switch and `Check every` from `copyFor`. Create: `createWalletAccounts` first, then the integration with `createActions` as for a bank. `IntegrationDetail` for `etherscan`: the address (checksummed, linking to `etherscanAddressUrl`), the tokens, and `Linked clients`, editable through `setWalletContacts` over all the integration's accounts (read the current ids from the first account with `useBankAccountDocumentById`). Sync now is the existing button.
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint && npm run build` → PASS. By hand: start Vetra as `CLAUDE.md` says (`ph vetra --strictPort --watch`), register the piece in the runtime, add a crypto wallet with your own key and a public address you choose (record neither anywhere), press Sync now, see the transfers on the new accounts and nothing doubled on a second Sync now. If the runtime refuses a step that has both a connection and the reactor connection, stop and report; the fallback is a fetch step (key only) followed by an import step (reactor only), as Distyra's pull and import are split.
- [ ] **Step 5: Commit** `feat(integrations): add a crypto wallet`.

### Task 6: Paying addresses: manual matches, the contact page, the wallet's transactions

**Files:**
- Modify: `editors/sektar/kit/wallet.ts`, `editors/sektar/components/TransactionDetail.tsx` (method per account kind; remember the sender; `View on Etherscan`; the token), `editors/sektar/components/ContactDetail.tsx` (`Paying addresses`), `hosts/connect/routes/_app/finops/transactions.tsx` and `editors/bank-account-editor/editor.tsx` (icon `wallet` for `WALLET`)
- Test: `editors/sektar/kit/wallet.test.ts`

**Interfaces:** Consumes `MatchCandidate.contactId` (Task 4), `addPayingAddress`/`removePayingAddress` (Task 2), `checkAddress`/`checksumAddress` (Task 3). Produces:

```ts
export function paymentMethodFor(kind: AccountKind): PaymentMethod; // CREDIT_CARD → CARD, WALLET → OTHER, else BANK_TRANSFER
export function senderToRemember(tx: { amount: number; counterparty: string }, accountKind: AccountKind, candidate: { kind: string; contactId: string | null }): { contactId: string; address: string } | null;
```

- [ ] **Step 1: Failing tests** `wallet.test.ts`: `paymentMethodFor` for all four kinds; `senderToRemember`: a WALLET, `amount 1500`, counterparty `0x2222…`, INVOICE candidate with `contactId "c-1"` → `{ contactId: "c-1", address: "0x2222222222222222222222222222222222222222" }` (lower case); outgoing → null; a CURRENT account → null; an EXPENSE candidate → null; no `contactId` → null; counterparty `"ACME GmbH"` → null.
- [ ] **Step 2:** `npx vitest run editors/sektar/kit/wallet.test.ts` → FAIL.
- [ ] **Step 3:** Implement; in `TransactionDetail`'s Match handler use `paymentMethodFor(account.kind)` and, after `matchTransaction`, `addPayingAddress` when `senderToRemember` answers. `ContactDetail`: a `Paying addresses` section listing `checksumAddress` of each with a remove button, an input with `Add address` that shows `checkAddress`'s problem in the Global Constraints words.
- [ ] **Step 4:** Tests PASS; `npm run tsc && npm run lint` → PASS. By hand: match a wallet transfer to an invoice; the contact now lists the sender; the next sync names the contact on a transfer from that address.
- [ ] **Step 5: Commit** `feat(contacts): remember the addresses a client pays from`.

### Task 7: Ship: PRs in the fork

- [ ] **Step 1: Verify the tokens** on etherscan.io: open each contract's token page and confirm the symbol, the contract and the decimals in Global Constraints. Write the date and result in the PR's test plan. A mismatch stops the ship.
- [ ] **Step 2: Checks** in this repo: `npm run tsc`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build` → all pass. In the docs worktree: `pnpm test && pnpm lint && pnpm typecheck`.
- [ ] **Step 3: Private data**, on the added lines of both branches (`git diff main...HEAD -U0 | grep '^+'`): `grep -nE '/(home|Users)/|[A-Z]:\\\\'` finds no absolute local path, no e-mail address, no name of a real person or client, no `apikey=` with a value, nothing that looks like an Etherscan key except `TESTKEY1234567890ABCDEFGHIJKLMNOPQ`. List every `0x` + 40 hex string in the added lines; each must be one of the four contracts, an EIP-55 test vector or a made-up repeated-digit fixture (`0x1111…`, `0x2222…`, `0x3333…`, `0x4444…`, `0xabcdef00…01`). Any other hit stops the ship.
- [ ] **Step 4: Squash** each branch to one commit: `git reset --soft $(git merge-base HEAD main) && git commit`; code: `feat: stablecoin payments from Ethereum wallets`, docs: `docs: crypto wallets page, planned`.
- [ ] **Step 5: Push and open PRs in the fork only.** `git fetch web3` and check that `web3/main` is an ancestor of each branch; if not, stop and report rather than pushing to the fork's `main`. Then `git push web3 docs/crypto-wallets` and `gh pr create --repo web3-berlin/sektar-marketing-site --base main --head docs/crypto-wallets --title "docs: crypto wallets (planned)"` (body: what the page promises, the sektar spec path, "the `<Planned />` marks come off with the sektar PR's release"); `git push web3 feat/crypto-wallets` and `gh pr create --repo web3-berlin/sektar --base main --head feat/crypto-wallets --title "feat: stablecoin payments from Ethereum wallets"` (body: the page it follows and the docs PR link, spec and plan paths, what changed per task, the reactor-MCP note, a test plan with what ran, the token check of Step 1, the manual sync of Task 5, and unchecked anything not run).
