/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import { createAction } from "document-model";
import { SetBusinessInputSchema } from "../schema/zod.js";
import type { SetBusinessInput } from "../types.js";
import type { SetBusinessAction } from "./actions.js";

export const setBusiness = (input: SetBusinessInput) =>
  createAction<SetBusinessAction>(
    "SET_BUSINESS",
    { ...input },
    undefined,
    SetBusinessInputSchema,
    "global",
  );
