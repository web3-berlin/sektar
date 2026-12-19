export type ErrorCode =
  | "CURRENCY_LOCKED"
  | "INVALID_ACCOUNT_CURRENCY"
  | "BALANCE_CURRENCY_MISMATCH"
  | "STALE_BALANCE"
  | "INVALID_WALLET_ADDRESS"
  | "WALLET_LOCKED"
  | "NOT_A_WALLET";

export interface ReducerError {
  errorCode: ErrorCode;
}

export class CurrencyLockedError extends Error implements ReducerError {
  errorCode = "CURRENCY_LOCKED" as ErrorCode;
  constructor(message = "CurrencyLockedError") {
    super(message);
  }
}

export class InvalidAccountCurrencyError extends Error implements ReducerError {
  errorCode = "INVALID_ACCOUNT_CURRENCY" as ErrorCode;
  constructor(message = "InvalidAccountCurrencyError") {
    super(message);
  }
}

export class BalanceCurrencyMismatchError
  extends Error
  implements ReducerError
{
  errorCode = "BALANCE_CURRENCY_MISMATCH" as ErrorCode;
  constructor(message = "BalanceCurrencyMismatchError") {
    super(message);
  }
}

export class StaleBalanceError extends Error implements ReducerError {
  errorCode = "STALE_BALANCE" as ErrorCode;
  constructor(message = "StaleBalanceError") {
    super(message);
  }
}

export class InvalidWalletAddressError extends Error implements ReducerError {
  errorCode = "INVALID_WALLET_ADDRESS" as ErrorCode;
  constructor(message = "InvalidWalletAddressError") {
    super(message);
  }
}

export class WalletLockedError extends Error implements ReducerError {
  errorCode = "WALLET_LOCKED" as ErrorCode;
  constructor(message = "WalletLockedError") {
    super(message);
  }
}

export class NotAWalletError extends Error implements ReducerError {
  errorCode = "NOT_A_WALLET" as ErrorCode;
  constructor(message = "NotAWalletError") {
    super(message);
  }
}

export const errors = {
  SetAccountDetails: { CurrencyLockedError },

  CorrectCurrency: { InvalidAccountCurrencyError },

  RecordBankBalance: { BalanceCurrencyMismatchError, StaleBalanceError },

  SetWallet: { InvalidWalletAddressError, WalletLockedError },

  SetWalletContacts: { NotAWalletError },
};
