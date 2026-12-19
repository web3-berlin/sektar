/**
 * The finance index subgraph declares access for every query field: the
 * definition throws where it is written when one is missing, so importing it
 * is the check.
 *
 * `.spec.ts` so codegen never claims the filename.
 */
import { describe, expect, it } from "vitest";

describe("the finance index subgraph", () => {
  it("is fully declared", async () => {
    const { FinanceIndexSubgraph } = await import("./index.js");
    expect(typeof FinanceIndexSubgraph).toBe("function");
    // importing it loads reactor-api, slow from a linked monorepo checkout
  }, 30_000);

  it("serves every field a new invoice copies for our side", async () => {
    const { Kind } = await import("graphql");
    const { schema } = await import("./schema.js");
    const { PARTY_FIELDS } =
      await import("../../processors/finance-index/queries.js");
    const party = schema.definitions.find(
      (d) =>
        d.kind === Kind.OBJECT_TYPE_DEFINITION &&
        d.name.value === "FinanceParty",
    );
    const fields =
      party && "fields" in party
        ? (party.fields ?? []).map((f) => f.name.value)
        : [];
    expect(fields).toEqual([...PARTY_FIELDS]);
  });
});
