import type { DocumentDriveDocument } from "@powerhousedao/shared/document-drive";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  booksSettingsId,
  createInvoice,
  createdBooksSettingsId,
  onBooksSettingsCreated,
  setBookCurrency,
  setBusiness,
  setEInvoiceMode,
  setVat,
} from "./data.js";

const addDocument = vi.fn();
const dispatchActions = vi.fn();
const addFolder = vi.fn();

vi.mock("@powerhousedao/reactor-browser", () => ({
  addFolder: (...args: unknown[]) => addFolder(...args) as unknown,
  addDocument: (...args: unknown[]) => addDocument(...args) as unknown,
  dispatchActions: (...args: unknown[]) => dispatchActions(...args) as unknown,
  loadDriveNodes: () => Promise.resolve([]),
}));

const drive = (id: string) =>
  ({ header: { id } }) as unknown as DocumentDriveDocument;

/** A create that finishes when the test says so. */
function pendingCreate() {
  let finish!: (id: string) => void;
  addDocument.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = (id) => resolve({ id });
    }),
  );
  return (id: string) => finish(id);
}

beforeEach(() => {
  addDocument.mockReset();
  addFolder.mockReset().mockResolvedValue({ id: "f1" });
  dispatchActions.mockReset().mockResolvedValue(undefined);
});

describe("booksSettingsId", () => {
  it("writes to the document the finance index names", async () => {
    await expect(booksSettingsId(drive("d1"), "s1")).resolves.toBe("s1");
    expect(addDocument).not.toHaveBeenCalled();
  });

  it("makes one document for every write before the index names one", async () => {
    const finish = pendingCreate();
    const heard = vi.fn();
    const stop = onBooksSettingsCreated(heard);
    const writes = [
      booksSettingsId(drive("d2"), null),
      booksSettingsId(drive("d2"), null),
    ];
    expect(createdBooksSettingsId("d2")).toBeNull();
    finish("c2");
    await expect(Promise.all(writes)).resolves.toEqual(["c2", "c2"]);
    await expect(booksSettingsId(drive("d2"), null)).resolves.toBe("c2");
    expect(addDocument).toHaveBeenCalledTimes(1);
    expect(addDocument).toHaveBeenCalledWith(
      "d2",
      "Books settings",
      "sektar/books-settings",
    );
    expect(createdBooksSettingsId("d2")).toBe("c2");
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("keeps drives apart", async () => {
    addDocument
      .mockResolvedValueOnce({ id: "c3" })
      .mockResolvedValueOnce({ id: "c4" });
    await expect(booksSettingsId(drive("d3"), null)).resolves.toBe("c3");
    await expect(booksSettingsId(drive("d4"), null)).resolves.toBe("c4");
    expect(createdBooksSettingsId("d3")).toBe("c3");
    expect(createdBooksSettingsId(undefined)).toBeNull();
  });

  it("tries again after a create fails", async () => {
    addDocument
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: "c5" });
    await expect(booksSettingsId(drive("d5"), null)).rejects.toThrow("offline");
    expect(createdBooksSettingsId("d5")).toBeNull();
    await expect(booksSettingsId(drive("d5"), null)).resolves.toBe("c5");
  });

  it("stops calling a listener that stopped listening", async () => {
    addDocument.mockResolvedValueOnce({ id: "c6" });
    const heard = vi.fn();
    onBooksSettingsCreated(heard)();
    await booksSettingsId(drive("d6"), null);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("the settings setters", () => {
  it("share one new document when the VAT, e-invoice and currency tabs write at once", async () => {
    const finish = pendingCreate();
    const writes = Promise.all([
      setVat(drive("d7"), null, "DE", null),
      setEInvoiceMode(drive("d7"), null, "OFF"),
      setBookCurrency(drive("d7"), null, "EUR"),
      setBusiness(drive("d7"), null, { name: "Acme" }),
    ]);
    finish("c7");
    await expect(writes).resolves.toEqual(["c7", "c7", "c7", "c7"]);
    expect(addDocument).toHaveBeenCalledTimes(1);
    expect(dispatchActions).toHaveBeenCalledTimes(4);
    for (const [, id] of dispatchActions.mock.calls) expect(id).toBe("c7");
  });
});

describe("setBusiness", () => {
  it("rejects with the first error the reducer reports", async () => {
    dispatchActions.mockImplementation(
      (_a: unknown, _id: unknown, onErrors?: (e: Error[]) => void) => {
        onErrors?.([new Error("bad country"), new Error("other")]);
        return Promise.resolve(undefined);
      },
    );
    await expect(
      setBusiness(drive("d8"), "s8", { country: "Germany" }),
    ).rejects.toThrow("bad country");
  });

  it("resolves with the document id when nothing is rejected", async () => {
    await expect(setBusiness(drive("d8"), "s8", { city: "Berlin" })).resolves.toBe(
      "s8",
    );
  });
});

describe("createInvoice payment instructions", () => {
  const payment = {
    meansCode: "58" as const,
    account: "DE00123",
    bic: null,
    accountName: null,
  };
  const create = async (direction: "OUTGOING" | "INCOMING", pay?: typeof payment | null) => {
    addDocument.mockResolvedValueOnce({ id: "i1" });
    await createInvoice(drive("d9"), {
      direction,
      party: { name: "Customer" },
      payment: pay,
      lines: [],
    });
    const actions = dispatchActions.mock.calls[0][0] as { type: string }[];
    return actions.filter((a) => a.type === "SET_PAYMENT_INSTRUCTIONS");
  };

  it("sets them on a sales invoice", async () => {
    const found = await create("OUTGOING", payment);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ input: payment });
  });

  it("leaves a bill without them", async () => {
    expect(await create("INCOMING", payment)).toHaveLength(0);
  });

  it("adds no action without a business IBAN", async () => {
    expect(await create("OUTGOING", null)).toHaveLength(0);
    expect(await create("OUTGOING")).toHaveLength(0);
  });
});

describe("createInvoice", () => {
  const input = (currency?: string) => ({
    direction: "OUTGOING" as const,
    party: { name: "Client" },
    currency,
    lines: [],
  });
  const actionTypes = () =>
    (dispatchActions.mock.calls[0]![0] as { type: string; input: unknown }[]).map(
      (a) => a.type,
    );

  beforeEach(() => {
    addDocument.mockResolvedValue({ id: "inv" });
  });

  it("sets the chosen currency when it is not the initial one", async () => {
    await createInvoice(drive("d8"), input("USD"));
    const set = (
      dispatchActions.mock.calls[0]![0] as { type: string; input: unknown }[]
    ).find((a) => a.type === "SET_CURRENCY");
    expect(set?.input).toEqual({ currency: "USD" });
  });

  it("leaves the initial currency alone", async () => {
    await createInvoice(drive("d8"), input("EUR"));
    expect(actionTypes()).not.toContain("SET_CURRENCY");
  });
});
