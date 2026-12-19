import type { DocumentModelGlobalState } from "document-model";

export const documentModel: DocumentModelGlobalState = {
  id: "sektar/bank-account",
  name: "Bank Account",
  author: {
    name: "Sektar",
    website: "https://sektar.example",
  },
  extension: "bank",
  description:
    "A bank or credit-card account with its imported transaction feed, categorised and matched to invoices and expenses.",
  specifications: [
    {
      version: 1,
      changeLog: [],
      state: {
        global: {
          schema:
            'type BankAccountState {\n  name: String\n  institution: String\n  iban: String\n  kind: AccountKind!\n  currency: String!\n  openingBalance: Float!\n  transactions: [Transaction!]!\n  lastImportedAt: DateTime\n  "The balance the bank last reported for the account; null until it has"\n  bankBalance: BankBalance\n  "The watched address and token of a WALLET account; null for a bank account"\n  wallet: WalletDetails\n}\n\ntype WalletDetails {\n  chainId: Int!\n  "As entered, EIP-55"\n  address: String!\n  "e.g. USDC"\n  token: String!\n  tokenContract: String!\n  "Contacts this wallet receives from"\n  contactIds: [String!]!\n}\n\n"A balance as the bank reported it"\ntype BankBalance {\n  "The booked balance, in the account\'s currency"\n  amount: Float!\n  "When it was read from the bank"\n  readAt: DateTime!\n  "Which balance the bank gave, e.g. ITBD (booked during the day) or CLBD (booked at the last close)"\n  kind: String\n}\n\ntype Transaction {\n  id: OID!\n  bookedAt: DateTime!\n  amount: Float!\n  counterparty: String!\n  description: String\n  reference: String\n  category: TransactionCategory!\n  contactId: String\n  matchedDocumentId: String\n  matchedKind: MatchKind\n  status: TransactionStatus!\n  importBatch: String\n  "The stablecoin moved; null for a bank transaction"\n  token: String\n  blockNumber: Int\n  "Which of the transaction\'s transfers of this token for this wallet; with reference (the hash) it keys the row"\n  transferIndex: Int\n}\n\nenum AccountKind {\n  CURRENT\n  SAVINGS\n  CREDIT_CARD\n  WALLET\n}\n\nenum MatchKind {\n  INVOICE\n  EXPENSE\n}\n\nenum TransactionStatus {\n  "Reported by the bank, not booked yet: shown, not counted, not reviewed; the booked entry replaces it"\n  PENDING\n  NEW\n  CATEGORIZED\n  MATCHED\n  EXCLUDED\n}\n\nenum TransactionCategory {\n  UNCATEGORIZED\n  SALES\n  SUPPLIES\n  PAYROLL\n  RENT\n  SOFTWARE\n  TRAVEL\n  MARKETING\n  TAX\n  BANK_FEES\n  TRANSFER\n  OTHER\n}',
          initialValue:
            '{"name": null, "institution": null, "iban": null, "kind": "CURRENT", "currency": "EUR", "openingBalance": 0, "transactions": [], "lastImportedAt": null, "bankBalance": null, "wallet": null}',
          examples: [],
        },
        local: {
          schema: "",
          initialValue: "",
          examples: [],
        },
      },
      modules: [
        {
          id: "a8d8ae0b-6bfd-4dad-9632-420812e20262",
          name: "account",
          description: "Identity of the account",
          operations: [
            {
              id: "7ac91655-417d-49c0-92e3-8f274b54e39b",
              name: "SET_ACCOUNT_DETAILS",
              description: "",
              schema:
                "input SetAccountDetailsInput {\n  name: String\n  institution: String\n  iban: String\n  kind: AccountKind\n  currency: String\n  openingBalance: Float\n}",
              template: "",
              reducer:
                'if (action.input.name !== undefined) state.name = action.input.name;\nif (action.input.institution !== undefined) state.institution = action.input.institution;\nif (action.input.iban !== undefined) state.iban = action.input.iban;\nif (action.input.kind !== undefined && action.input.kind !== null) state.kind = action.input.kind;\nif (action.input.currency !== undefined && action.input.currency !== null) {\n  if (state.transactions.length > 0 && action.input.currency !== state.currency) {\n    throw new CurrencyLockedError("The currency cannot change once transactions exist");\n  }\n  state.currency = action.input.currency;\n}\nif (action.input.openingBalance !== undefined && action.input.openingBalance !== null) state.openingBalance = action.input.openingBalance;',
              errors: [
                {
                  id: "a04f3bdb-603d-4157-97c8-1dc89b4f845f",
                  code: "CURRENCY_LOCKED",
                  name: "CurrencyLockedError",
                  description:
                    "The account already holds transactions in another currency",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "4414e5a0-3637-4924-9f88-255b2752f95b",
              name: "CORRECT_CURRENCY",
              description:
                "Correct the currency the account was filed under. The amounts stay as they are: only what they are amounts of changes.",
              schema:
                'input CorrectCurrencyInput {\n  "The currency the account is really in (ISO 4217)"\n  currency: String!\n}',
              template: "",
              reducer:
                'const code = action.input.currency.trim().toUpperCase();\nif (!/^[A-Z]{3}$/.test(code))\n  throw new InvalidAccountCurrencyError(\n    `"${action.input.currency}" is not a three-letter currency code`,\n  );\nstate.currency = code;',
              errors: [
                {
                  id: "b47d95ac-f842-4dc1-b5af-7e07ef0a9a89",
                  code: "INVALID_ACCOUNT_CURRENCY",
                  name: "InvalidAccountCurrencyError",
                  description:
                    "The currency is not a three-letter ISO 4217 code",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "4f4e8d39-a929-4f36-a1a8-e50960ee5dcb",
              name: "RECORD_BANK_BALANCE",
              description:
                "Record the booked balance the bank reports, and set the opening balance so the account adds up to it. The imported transactions rarely reach back to the day the account was opened, so their sum alone is not the balance.",
              schema:
                'input RecordBankBalanceInput {\n  "The booked balance the bank reports"\n  amount: Float!\n  "The currency the bank gave for it, when it gave one"\n  currency: String\n  "When it was read from the bank"\n  readAt: DateTime!\n  "Which balance the bank gave, e.g. ITBD or CLBD"\n  kind: String\n}',
              template: "",
              reducer:
                'const currency = action.input.currency?.trim().toUpperCase();\nif (currency && currency !== state.currency)\n  throw new BalanceCurrencyMismatchError(\n    `The bank reports a balance in ${currency}; the account is in ${state.currency}`,\n  );\nif (state.bankBalance && action.input.readAt < state.bankBalance.readAt)\n  throw new StaleBalanceError(\n    "The account already holds a later reading of its balance",\n  );\n// What the account adds up to: its booked transactions that count (a pending\n// one is not booked yet, an excluded one is left out), in cents so the sum\n// carries no float error into the opening balance.\nconst counted = state.transactions\n  .filter((t) => t.status !== "EXCLUDED" && t.status !== "PENDING")\n  .reduce((sum, t) => sum + Math.round(t.amount * 100), 0);\nstate.openingBalance = (Math.round(action.input.amount * 100) - counted) / 100;\nstate.bankBalance = {\n  amount: action.input.amount,\n  readAt: action.input.readAt,\n  kind: action.input.kind || null,\n};',
              errors: [
                {
                  id: "38f1ef61-17d7-42a6-910f-e35aed1c0b39",
                  code: "BALANCE_CURRENCY_MISMATCH",
                  name: "BalanceCurrencyMismatchError",
                  description:
                    "The bank reports the balance in another currency than the account is filed under",
                  template: "",
                },
                {
                  id: "539ebbb3-3cf6-46e4-905f-aaa9c7d583b2",
                  code: "STALE_BALANCE",
                  name: "StaleBalanceError",
                  description:
                    "The account already holds a later reading of its balance",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "78e51061-7311-48a3-82ce-6f447ed4d57b",
              name: "SET_WALLET",
              description:
                "Make the account a watched wallet; the chain, address and token are fixed once transactions exist",
              schema:
                "input SetWalletInput {\n  chainId: Int!\n  address: String!\n  token: String!\n  tokenContract: String!\n}",
              template: "",
              reducer:
                'const i = action.input;\nif (!ADDRESS.test(i.address))\n  throw new InvalidWalletAddressError(`"${i.address}" is not an Ethereum address`);\nif (!ADDRESS.test(i.tokenContract))\n  throw new InvalidWalletAddressError(`"${i.tokenContract}" is not a token contract address`);\nconst wallet = state.wallet;\nif (\n  state.transactions.length > 0 &&\n  (!wallet ||\n    wallet.chainId !== i.chainId ||\n    wallet.address.toLowerCase() !== i.address.toLowerCase() ||\n    wallet.tokenContract.toLowerCase() !== i.tokenContract.toLowerCase())\n)\n  throw new WalletLockedError("The chain, address and token cannot change once transactions exist");\nstate.kind = "WALLET";\nstate.wallet = {\n  chainId: i.chainId,\n  address: i.address,\n  token: i.token,\n  tokenContract: i.tokenContract,\n  contactIds: wallet?.contactIds ?? [],\n};',
              errors: [
                {
                  id: "cd613e30-d8f1-4adf-91b7-584a2265b1f5",
                  code: "INVALID_WALLET_ADDRESS",
                  name: "InvalidWalletAddressError",
                  description:
                    "The address or token contract is not 0x followed by 40 hex digits",
                  template: "",
                },
                {
                  id: "1e2feb89-414c-443c-9027-c4d1c386bbc4",
                  code: "WALLET_LOCKED",
                  name: "WalletLockedError",
                  description:
                    "The account holds transactions of another chain, address or token",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "e4b06ce6-0741-47a8-bce4-2c8218072e8c",
              name: "SET_WALLET_CONTACTS",
              description: "The contacts this wallet receives from",
              schema:
                "input SetWalletContactsInput {\n  contactIds: [String!]!\n}",
              template: "",
              reducer:
                'if (!state.wallet) throw new NotAWalletError("The account is not a wallet");\nstate.wallet.contactIds = [...new Set(action.input.contactIds)];',
              errors: [
                {
                  id: "35bf992d-c9e9-4616-a12e-7696a6cecc1b",
                  code: "NOT_A_WALLET",
                  name: "NotAWalletError",
                  description: "The account is not a wallet",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
          ],
        },
        {
          id: "3e7e1a19-dc86-4316-9b90-d3483cae2920",
          name: "feed",
          description: "The imported transaction feed",
          operations: [
            {
              id: "f05b54b8-48bf-43af-9bb2-bccee18891a9",
              name: "IMPORT_TRANSACTIONS",
              description: "",
              schema:
                'input ImportTransactionsInput {\n  batchId: String!\n  importedAt: DateTime!\n  transactions: [ImportedTransactionInput!]!\n}\n\ninput ImportedTransactionInput {\n  id: OID!\n  bookedAt: DateTime!\n  amount: Float!\n  counterparty: String!\n  description: String\n  reference: String\n  "True: the bank has not booked it yet (status PENDING)"\n  pending: Boolean\n  "The stablecoin moved; null for a bank transaction"\n  token: String\n  blockNumber: Int\n  "Which of the transaction\'s transfers of this token for this wallet; with reference (the hash) it keys the row"\n  transferIndex: Int\n  "The contact the transaction is from or to, when known"\n  contactId: String\n}',
              template: "",
              reducer:
                'if (action.input.transactions.length === 0) throw new EmptyImportError("Nothing to import");\nconst known = new Set(state.transactions.map(rowKey).filter((k) => k !== null));\nfor (const t of action.input.transactions) {\n  const key = rowKey(t);\n  if (key && known.has(key)) {\n    throw new DuplicateTransactionError(`Transaction ${key} was imported before`);\n  }\n  if (key) known.add(key);\n  state.transactions.push({\n    id: t.id,\n    bookedAt: t.bookedAt,\n    amount: t.amount,\n    counterparty: t.counterparty,\n    description: t.description || null,\n    reference: t.reference || null,\n    category: "UNCATEGORIZED",\n    contactId: t.contactId ?? null,\n    matchedDocumentId: null,\n    matchedKind: null,\n    status: t.pending ? "PENDING" : "NEW",\n    importBatch: action.input.batchId,\n    token: t.token ?? null,\n    blockNumber: t.blockNumber ?? null,\n    transferIndex: t.transferIndex ?? null,\n  });\n}\nstate.lastImportedAt = action.input.importedAt;',
              errors: [
                {
                  id: "1d6fcd8e-c138-47c1-9645-196bd4092d5a",
                  code: "EMPTY_IMPORT",
                  name: "EmptyImportError",
                  description: "The import batch holds no transactions",
                  template: "",
                },
                {
                  id: "0286161d-cf28-4532-8340-7bff3c9afcbd",
                  code: "DUPLICATE_TRANSACTION",
                  name: "DuplicateTransactionError",
                  description:
                    "A transaction with the same bank reference exists",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "c2436e72-4a56-4296-a352-96233c90d8c4",
              name: "CATEGORIZE_TRANSACTION",
              description: "",
              schema:
                "input CategorizeTransactionInput {\n  id: OID!\n  category: TransactionCategory!\n  contactId: String\n}",
              template: "",
              reducer:
                'const tx = state.transactions.find((t) => t.id === action.input.id);\nif (!tx) throw new TransactionNotFoundError(`Transaction ${action.input.id} not found`);\nif (tx.status === "PENDING") throw new TransactionPendingError("A pending transaction is reviewed once it is booked");\ntx.category = action.input.category;\nif (action.input.contactId !== undefined) tx.contactId = action.input.contactId;\nif (tx.status === "NEW") tx.status = "CATEGORIZED";',
              errors: [
                {
                  id: "57fdb18a-fa1d-43e3-afcf-130015d44525",
                  code: "TRANSACTION_NOT_FOUND",
                  name: "TransactionNotFoundError",
                  description: "No transaction with that id",
                  template: "",
                },
                {
                  id: "b67038d2-fed9-4388-9384-22d3552d1a64",
                  code: "TRANSACTION_PENDING",
                  name: "TransactionPendingError",
                  description:
                    "A pending transaction cannot be reviewed until it is booked",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "00ee7fcf-a3e5-4ee4-a893-5772bb414e3c",
              name: "MATCH_TRANSACTION",
              description: "",
              schema:
                "input MatchTransactionInput {\n  id: OID!\n  documentId: String!\n  kind: MatchKind!\n}",
              template: "",
              reducer:
                'const tx = state.transactions.find((t) => t.id === action.input.id);\nif (!tx) throw new TransactionNotFoundError(`Transaction ${action.input.id} not found`);\nif (tx.status === "PENDING") throw new TransactionPendingError("A pending transaction is reviewed once it is booked");\nif (tx.status === "EXCLUDED") throw new TransactionExcludedError("An excluded transaction cannot be matched");\ntx.matchedDocumentId = action.input.documentId;\ntx.matchedKind = action.input.kind;\ntx.status = "MATCHED";',
              errors: [
                {
                  id: "9703d8d1-a6d3-41a1-b130-8716f81ee28f",
                  code: "TRANSACTION_NOT_FOUND",
                  name: "TransactionNotFoundError",
                  description: "No transaction with that id",
                  template: "",
                },
                {
                  id: "a609837c-4939-4daa-8bed-47ccf382167e",
                  code: "TRANSACTION_EXCLUDED",
                  name: "TransactionExcludedError",
                  description: "The transaction is excluded from bookkeeping",
                  template: "",
                },
                {
                  id: "2856b23f-7559-4153-9796-c2b7d368c79f",
                  code: "TRANSACTION_PENDING",
                  name: "TransactionPendingError",
                  description:
                    "A pending transaction cannot be reviewed until it is booked",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "92ffc36b-4c94-4c00-a26f-78c43e7a1451",
              name: "UNMATCH_TRANSACTION",
              description: "",
              schema: "input UnmatchTransactionInput {\n  id: OID!\n}",
              template: "",
              reducer:
                'const tx = state.transactions.find((t) => t.id === action.input.id);\nif (!tx) throw new TransactionNotFoundError(`Transaction ${action.input.id} not found`);\nif (tx.status === "PENDING") throw new TransactionPendingError("A pending transaction is reviewed once it is booked");\ntx.matchedDocumentId = null;\ntx.matchedKind = null;\ntx.status = tx.category === "UNCATEGORIZED" ? "NEW" : "CATEGORIZED";',
              errors: [
                {
                  id: "a0fc0dda-7982-4d03-9f39-794d5909d0e8",
                  code: "TRANSACTION_NOT_FOUND",
                  name: "TransactionNotFoundError",
                  description: "No transaction with that id",
                  template: "",
                },
                {
                  id: "5963b5e7-6ecd-4afe-868f-17d0bbbb33cf",
                  code: "TRANSACTION_PENDING",
                  name: "TransactionPendingError",
                  description:
                    "A pending transaction cannot be reviewed until it is booked",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "9ba299f9-770d-47de-b937-2194dccb40f5",
              name: "EXCLUDE_TRANSACTION",
              description: "",
              schema:
                "input ExcludeTransactionInput {\n  id: OID!\n  excluded: Boolean!\n}",
              template: "",
              reducer:
                'const tx = state.transactions.find((t) => t.id === action.input.id);\nif (!tx) throw new TransactionNotFoundError(`Transaction ${action.input.id} not found`);\nif (tx.status === "PENDING") throw new TransactionPendingError("A pending transaction is reviewed once it is booked");\nif (action.input.excluded) {\n  tx.matchedDocumentId = null;\n  tx.matchedKind = null;\n  tx.status = "EXCLUDED";\n} else {\n  tx.status = tx.category === "UNCATEGORIZED" ? "NEW" : "CATEGORIZED";\n}',
              errors: [
                {
                  id: "1c0dfd8c-12f7-45c3-b7a8-3b50aaeb949a",
                  code: "TRANSACTION_NOT_FOUND",
                  name: "TransactionNotFoundError",
                  description: "No transaction with that id",
                  template: "",
                },
                {
                  id: "f0ea585f-2c3f-4464-af99-139206084cce",
                  code: "TRANSACTION_PENDING",
                  name: "TransactionPendingError",
                  description:
                    "A pending transaction cannot be reviewed until it is booked",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
            {
              id: "dc47e207-d77b-4b8d-ba4a-954252fa8aab",
              name: "REMOVE_PENDING_TRANSACTIONS",
              description:
                "Drops pending transactions the bank no longer reports: booked since (the booked entry arrives on its own) or cancelled. Ids already gone are skipped.",
              schema:
                "input RemovePendingTransactionsInput {\n  ids: [OID!]!\n}",
              template: "",
              reducer:
                'const ids = new Set(action.input.ids);\nfor (const tx of state.transactions) {\n  if (ids.has(tx.id) && tx.status !== "PENDING") {\n    throw new NotPendingError(`Transaction ${tx.id} is no longer pending`);\n  }\n}\nstate.transactions = state.transactions.filter((t) => !ids.has(t.id));',
              errors: [
                {
                  id: "fe59e522-4896-41f9-ad57-c985d8ff6524",
                  code: "NOT_PENDING",
                  name: "NotPendingError",
                  description: "Only a pending transaction can be removed",
                  template: "",
                },
              ],
              examples: [],
              scope: "global",
            },
          ],
        },
      ],
    },
  ],
};
