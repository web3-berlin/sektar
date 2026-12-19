/* eslint-disable @typescript-eslint/no-empty-object-type */
/* eslint-disable @typescript-eslint/no-unused-vars */
import * as z from "zod";
import type {
  BooksSettingsState,
  BusinessDetails,
  EInvoiceMode,
  SetBaseCurrencyInput,
  SetBusinessInput,
  SetEInvoiceModeInput,
  SetVatInput,
} from "./types.js";

type Properties<T> = Required<{
  [K in keyof T]: z.ZodType<T[K]>;
}>;

type definedNonNullAny = {};

export const isDefinedNonNullAny = (v: any): v is definedNonNullAny =>
  v !== undefined && v !== null;

export const definedNonNullAnySchema = z
  .any()
  .refine((v) => isDefinedNonNullAny(v));

export const EInvoiceModeSchema = z.enum(["ALWAYS", "AUTOMATIC", "OFF"]);

export function BooksSettingsStateSchema(): z.ZodObject<
  Properties<BooksSettingsState>
> {
  return z.object({
    __typename: z.literal("BooksSettingsState").optional(),
    baseCurrency: z.string(),
    baseCurrencyChangedAt: z.iso.datetime().nullish(),
    business: z.lazy(() => BusinessDetailsSchema().nullish()),
    eInvoices: EInvoiceModeSchema.nullish(),
    vatCountry: z.string().nullish(),
    vatRates: z.array(z.number()).nullish(),
  });
}

export function BusinessDetailsSchema(): z.ZodObject<
  Properties<BusinessDetails>
> {
  return z.object({
    __typename: z.literal("BusinessDetails").optional(),
    accountName: z.string().nullish(),
    additionalStreet: z.string().nullish(),
    bic: z.string().nullish(),
    city: z.string().nullish(),
    country: z.string().nullish(),
    email: z.string().nullish(),
    iban: z.string().nullish(),
    name: z.string().nullish(),
    phone: z.string().nullish(),
    postalCode: z.string().nullish(),
    region: z.string().nullish(),
    registrationId: z.string().nullish(),
    registrationScheme: z.string().nullish(),
    street: z.string().nullish(),
    taxNumber: z.string().nullish(),
    vatId: z.string().nullish(),
  });
}

export function SetBaseCurrencyInputSchema(): z.ZodObject<
  Properties<SetBaseCurrencyInput>
> {
  return z.object({
    changedAt: z.iso.datetime(),
    currency: z.string(),
  });
}

export function SetBusinessInputSchema(): z.ZodObject<
  Properties<SetBusinessInput>
> {
  return z.object({
    accountName: z.string().nullish(),
    additionalStreet: z.string().nullish(),
    bic: z.string().nullish(),
    city: z.string().nullish(),
    country: z.string().nullish(),
    email: z.string().nullish(),
    iban: z.string().nullish(),
    name: z.string().nullish(),
    phone: z.string().nullish(),
    postalCode: z.string().nullish(),
    region: z.string().nullish(),
    registrationId: z.string().nullish(),
    registrationScheme: z.string().nullish(),
    street: z.string().nullish(),
    taxNumber: z.string().nullish(),
    vatId: z.string().nullish(),
  });
}

export function SetEInvoiceModeInputSchema(): z.ZodObject<
  Properties<SetEInvoiceModeInput>
> {
  return z.object({
    mode: EInvoiceModeSchema,
  });
}

export function SetVatInputSchema(): z.ZodObject<Properties<SetVatInput>> {
  return z.object({
    country: z.string(),
    rates: z.array(z.number()).nullish(),
  });
}
