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

  it("refuses a wallet lookup past its cap rather than drop senders", async () => {
    const { queries } = await import("./resolvers.js");
    const walletMatch = queries["FinanceIndexQueries.walletMatch"];
    const addresses = Array.from(
      { length: 501 },
      (_, i) => `0x${i.toString(16).padStart(40, "0")}`,
    );
    const ask = (args: { addresses: string[]; contactIds: string[] }) =>
      walletMatch({
        db: {},
        restrict: (q: unknown) => q,
        args: { driveId: "d", currency: "USD", ...args },
      } as never);
    await expect(ask({ addresses, contactIds: [] })).rejects.toThrow(
      "at most 500 addresses and 500 contacts",
    );
    await expect(ask({ addresses: [], contactIds: addresses })).rejects.toThrow(
      "at most 500",
    );
  });
});
