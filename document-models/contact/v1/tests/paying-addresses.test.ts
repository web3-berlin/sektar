import {
  addPayingAddress,
  reducer,
  removePayingAddress,
  utils,
} from "document-models/contact/v1";
import { describe, expect, it } from "vitest";

const ADDRESS = "0xABCDEF0000000000000000000000000000000001";

describe("paying addresses", () => {
  it("adds in lower case, once, and removes in any case", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, addPayingAddress({ address: ADDRESS }));
    expect(doc.state.global.payingAddresses).toEqual([ADDRESS.toLowerCase()]);
    doc = reducer(
      doc,
      addPayingAddress({ address: ADDRESS.toUpperCase().replace("0X", "0x") }),
    );
    expect(doc.operations.global[1].error).toBeUndefined();
    expect(doc.state.global.payingAddresses).toHaveLength(1);
    doc = reducer(doc, removePayingAddress({ address: ADDRESS }));
    expect(doc.state.global.payingAddresses).toEqual([]);
    doc = reducer(doc, removePayingAddress({ address: ADDRESS }));
    expect(doc.operations.global[3].error).toBeUndefined();
    expect(doc.state.global.payingAddresses).toEqual([]);
  });

  it("works on a contact made before the field existed", () => {
    const base = utils.createDocument();
    const old = structuredClone(base);
    delete (old.state.global as { payingAddresses?: unknown }).payingAddresses;
    let doc = reducer(old, removePayingAddress({ address: ADDRESS }));
    expect(doc.state.global.payingAddresses).toBeUndefined();
    doc = reducer(doc, addPayingAddress({ address: ADDRESS }));
    expect(doc.operations.global[1].error).toBeUndefined();
    expect(doc.state.global.payingAddresses).toEqual([ADDRESS.toLowerCase()]);
  });

  it("rejects what is not an address", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, addPayingAddress({ address: "bob" }));
    expect(doc.operations.global[0].error).toContain("not an Ethereum address");
    expect(doc.state.global.payingAddresses ?? null).toBeNull();
  });
});
