export type Maybe<T> = T | null | undefined;
export type InputMaybe<T> = T | null | undefined;
export type Exact<T extends { [key: string]: unknown }> = {
  [K in keyof T]: T[K];
};
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]?: Maybe<T[SubKey]>;
};
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]: Maybe<T[SubKey]>;
};
export type MakeEmpty<
  T extends { [key: string]: unknown },
  K extends keyof T,
> = { [_ in K]?: never };
export type Incremental<T> =
  | T
  | {
      [P in keyof T]?: P extends " $fragmentName" | "__typename" ? T[P] : never;
    };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  Address: { input: `${string}:0x${string}`; output: `${string}:0x${string}` };
  Amount: {
    input: { unit?: string; value?: number };
    output: { unit?: string; value?: number };
  };
  Amount_Crypto: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Currency: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Fiat: {
    input: { unit: string; value: number };
    output: { unit: string; value: number };
  };
  Amount_Money: { input: number; output: number };
  Amount_Percentage: { input: number; output: number };
  Amount_Tokens: { input: number; output: number };
  AttachmentRef: {
    input: `attachment://v${number}:${string}`;
    output: `attachment://v${number}:${string}`;
  };
  Currency: { input: string; output: string };
  Date: { input: string; output: string };
  DateTime: { input: string; output: string };
  EmailAddress: { input: string; output: string };
  EthereumAddress: { input: string; output: string };
  OID: { input: string; output: string };
  OLabel: { input: string; output: string };
  PHID: { input: string; output: string };
  URL: { input: string; output: string };
  Unknown: { input: unknown; output: unknown };
  Upload: { input: File; output: File };
};

export type BooksSettingsState = {
  /** The currency the books add up in (ISO 4217) */
  baseCurrency: Scalars["String"]["output"];
  /** When the main currency last changed */
  baseCurrencyChangedAt: Maybe<Scalars["DateTime"]["output"]>;
  /** Your own business details; null until entered */
  business: Maybe<BusinessDetails>;
  /** When Sektar offers e-invoices; null means AUTOMATIC */
  eInvoices: Maybe<EInvoiceMode>;
  /** ISO 3166-1 alpha-2 country whose VAT rules the books follow; null means BE */
  vatCountry: Maybe<Scalars["String"]["output"]>;
  /** The VAT rates offered, the standard rate first; null means the country's rates */
  vatRates: Maybe<Array<Scalars["Float"]["output"]>>;
};

export type BusinessDetails = {
  /** Account holder */
  accountName: Maybe<Scalars["String"]["output"]>;
  /** Address line 2 */
  additionalStreet: Maybe<Scalars["String"]["output"]>;
  /** BIC */
  bic: Maybe<Scalars["String"]["output"]>;
  /** City */
  city: Maybe<Scalars["String"]["output"]>;
  /** ISO 3166-1 alpha-2 country code */
  country: Maybe<Scalars["String"]["output"]>;
  /** Email address */
  email: Maybe<Scalars["String"]["output"]>;
  /** IBAN, upper case without spaces */
  iban: Maybe<Scalars["String"]["output"]>;
  /** Your business name */
  name: Maybe<Scalars["String"]["output"]>;
  /** Phone number */
  phone: Maybe<Scalars["String"]["output"]>;
  /** Postcode */
  postalCode: Maybe<Scalars["String"]["output"]>;
  /** Region or state */
  region: Maybe<Scalars["String"]["output"]>;
  /** Company registration number */
  registrationId: Maybe<Scalars["String"]["output"]>;
  /** Scheme of the company number */
  registrationScheme: Maybe<Scalars["String"]["output"]>;
  /** Street and house number */
  street: Maybe<Scalars["String"]["output"]>;
  /** Tax number as typed */
  taxNumber: Maybe<Scalars["String"]["output"]>;
  /** VAT number, upper case without spaces */
  vatId: Maybe<Scalars["String"]["output"]>;
};

export type EInvoiceMode = "ALWAYS" | "AUTOMATIC" | "OFF";

export type SetBaseCurrencyInput = {
  changedAt: Scalars["DateTime"]["input"];
  currency: Scalars["String"]["input"];
};

export type SetBusinessInput = {
  accountName?: InputMaybe<Scalars["String"]["input"]>;
  additionalStreet?: InputMaybe<Scalars["String"]["input"]>;
  bic?: InputMaybe<Scalars["String"]["input"]>;
  city?: InputMaybe<Scalars["String"]["input"]>;
  country?: InputMaybe<Scalars["String"]["input"]>;
  email?: InputMaybe<Scalars["String"]["input"]>;
  iban?: InputMaybe<Scalars["String"]["input"]>;
  name?: InputMaybe<Scalars["String"]["input"]>;
  phone?: InputMaybe<Scalars["String"]["input"]>;
  postalCode?: InputMaybe<Scalars["String"]["input"]>;
  region?: InputMaybe<Scalars["String"]["input"]>;
  registrationId?: InputMaybe<Scalars["String"]["input"]>;
  registrationScheme?: InputMaybe<Scalars["String"]["input"]>;
  street?: InputMaybe<Scalars["String"]["input"]>;
  taxNumber?: InputMaybe<Scalars["String"]["input"]>;
  vatId?: InputMaybe<Scalars["String"]["input"]>;
};

export type SetEInvoiceModeInput = {
  mode: EInvoiceMode;
};

export type SetVatInput = {
  country: Scalars["String"]["input"];
  rates?: InputMaybe<Array<Scalars["Float"]["input"]>>;
};
