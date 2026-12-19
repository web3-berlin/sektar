/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import { createAction } from "document-model";
import { SetVatInputSchema } from "../schema/zod.js";
import type { SetVatInput } from "../types.js";
import type { SetVatAction } from "./actions.js";

export const setVat = (input: SetVatInput) =>
  createAction<SetVatAction>(
    "SET_VAT",
    { ...input },
    undefined,
    SetVatInputSchema,
    "global",
  );
