/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import { createAction } from "document-model";
import { SetEInvoiceModeInputSchema } from "../schema/zod.js";
import type { SetEInvoiceModeInput } from "../types.js";
import type { SetEInvoiceModeAction } from "./actions.js";

export const setEInvoiceMode = (input: SetEInvoiceModeInput) =>
  createAction<SetEInvoiceModeAction>(
    "SET_E_INVOICE_MODE",
    { ...input },
    undefined,
    SetEInvoiceModeInputSchema,
    "global",
  );
