export type ErrorCode = "INVALID_BUSINESS_COUNTRY";

export interface ReducerError {
  errorCode: ErrorCode;
}

export class InvalidBusinessCountryError extends Error implements ReducerError {
  errorCode = "INVALID_BUSINESS_COUNTRY" as ErrorCode;
  constructor(message = "InvalidBusinessCountryError") {
    super(message);
  }
}

export const errors = {
  SetBusiness: { InvalidBusinessCountryError },
};
