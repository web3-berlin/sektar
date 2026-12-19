import type { Action } from "document-model";
import { describe, expect, it } from "vitest";
import {
  ETHERSCAN_CONNECTOR,
  saveEtherscanKey,
  type KeyDeps,
} from "./etherscan-connection.js";

const TESTKEY = "TESTKEY1234567890ABCDEFGHIJKLMNOPQ";

type Check = { ok: boolean; detail: string | null };

/** Deps that record every call; the checks answer in turn, the last one again. */
function fakes(...checks: Check[]) {
  const calls: { name: string; args: unknown[] }[] = [];
  const dispatched: { id: string; actions: Action[] }[] = [];
  const waits: number[] = [];
  let made = 0;
  const deps: KeyDeps = {
    addConnection: (name) => {
      calls.push({ name: "addConnection", args: [name] });
      return Promise.resolve(`conn-${++made}`);
    },
    dispatch: (id, actions) => {
      calls.push({ name: "dispatch", args: [id] });
      dispatched.push({ id, actions });
      return Promise.resolve();
    },
    createSecret: (documentId, value, label) => {
      calls.push({ name: "createSecret", args: [documentId, value, label] });
      return Promise.resolve({ ref: "secret-ref-1" });
    },
    checkConnection: (id) => {
      calls.push({ name: "checkConnection", args: [id] });
      return Promise.resolve(checks.shift() ?? { ok: true, detail: null });
    },
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  };
  return { deps, calls, dispatched, waits };
}

describe("saving an Etherscan key", () => {
  it("the key goes only to the secret store", async () => {
    const f = fakes({ ok: true, detail: null });
    const result = await saveEtherscanKey(f.deps, `  ${TESTKEY}\n`);
    expect(result).toEqual({ connectionId: "conn-1", ok: true, detail: null });

    // A connection in the Workflows drive, for the Etherscan piece
    expect(f.calls[0]).toEqual({ name: "addConnection", args: ["Etherscan"] });
    const setup = f.dispatched[0].actions;
    expect(setup.map((a) => a.type)).toEqual([
      "SET_CONNECTION_NAME",
      "SET_NAME",
      "SET_CONNECTOR",
    ]);
    expect(setup[2].input).toEqual({
      connectorId: ETHERSCAN_CONNECTOR,
      authType: "CUSTOM_AUTH",
    });
    expect(ETHERSCAN_CONNECTOR).toBe(
      "@powerhousedao/etherscan-piece#etherscan-piece",
    );

    // The value, trimmed, to the runtime's secret store, owned by the connection
    expect(f.calls.filter((c) => c.name === "createSecret")).toEqual([
      {
        name: "createSecret",
        args: ["conn-1", TESTKEY, "Etherscan · API Key"],
      },
    ]);
    // Never into a document: only the reference
    for (const d of f.dispatched) {
      expect(JSON.stringify(d.actions)).not.toContain(TESTKEY);
      expect(d.id).toBe("conn-1");
    }
    const last = f.dispatched.at(-1)!.actions.at(-1)!;
    expect(last.type).toBe("SET_SECRET_REF");
    expect(last.input).toMatchObject({ name: "apiKey", ref: "secret-ref-1" });

    // Checked last, through the piece, once the reference is written
    expect(f.calls.map((c) => c.name)).toEqual([
      "addConnection",
      "dispatch",
      "createSecret",
      "dispatch",
      "checkConnection",
    ]);
  });

  it("answers with what the check said about a key that does not work", async () => {
    const f = fakes({ ok: false, detail: "Invalid API Key" });
    expect(await saveEtherscanKey(f.deps, TESTKEY)).toEqual({
      connectionId: "conn-1",
      ok: false,
      detail: "Invalid API Key",
    });
    expect(f.waits).toEqual([]);
  });

  it("checks again while the switchboard has not got the setup yet", async () => {
    const f = fakes(
      { ok: false, detail: 'Could not resolve a version for piece ""' },
      { ok: false, detail: "Connection is not configured" },
      { ok: true, detail: null },
    );
    const result = await saveEtherscanKey(f.deps, TESTKEY);
    expect(result.ok).toBe(true);
    expect(f.calls.filter((c) => c.name === "checkConnection")).toHaveLength(3);
    expect(f.waits).toEqual([1000, 1000]);

    // and gives up after a while, with what it last said
    const slow = fakes(
      ...Array.from({ length: 20 }, () => ({
        ok: false,
        detail: "Connection is not configured",
      })),
    );
    expect(await saveEtherscanKey(slow.deps, TESTKEY)).toEqual({
      connectionId: "conn-1",
      ok: false,
      detail: "Connection is not configured",
    });
    expect(slow.waits.length).toBeLessThan(20);
  });

  it("puts another key on the connection a failed one made, rather than a new one", async () => {
    const f = fakes({ ok: true, detail: null });
    const result = await saveEtherscanKey(f.deps, TESTKEY, "conn-failed");
    expect(result.connectionId).toBe("conn-failed");
    expect(f.calls.map((c) => c.name)).toEqual([
      "createSecret",
      "dispatch",
      "checkConnection",
    ]);
    expect(f.dispatched[0]).toMatchObject({ id: "conn-failed" });
    expect(f.dispatched[0].actions.map((a) => a.type)).toEqual([
      "SET_SECRET_REF",
    ]);
  });
});
