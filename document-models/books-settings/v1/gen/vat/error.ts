export type ErrorCode = "INVALID_VAT_COUNTRY" | "INVALID_VAT_RATES";

export interface ReducerError {
  errorCode: ErrorCode;
}

export class InvalidVatCountryError extends Error implements ReducerError {
  errorCode = "INVALID_VAT_COUNTRY" as ErrorCode;
  constructor(message = "InvalidVatCountryError") {
    super(message);
  }
}

export class InvalidVatRatesError extends Error implements ReducerError {
  errorCode = "INVALID_VAT_RATES" as ErrorCode;
  constructor(message = "InvalidVatRatesError") {
    super(message);
  }
}

export const errors = {
  SetVat: { InvalidVatCountryError, InvalidVatRatesError },
};
