/**
 * The matching rule, pure: an incoming transfer settles an invoice only when
 * exactly one open sales invoice of the wallet's clients fits it.
 */
import { describe, expect, it } from "vitest";
import { ALICE, BOB } from "./fixtures.js";
import {
  MATCH_TOLERANCE,
  matchTransfers,
  type OpenInvoice,
  pickInvoice,
  senderContact,
  toCents,
} from "./match.js";

const invoice = (over: Partial<OpenInvoice> = {}): OpenInvoice => ({
  id: "inv-1",
  number: "INV-1",
  contactId: "A",
  currency: "USD",
  gross: 1500,
  outstanding: 1500,
  issuedAt: "2026-10-01T00:00:00.000Z",
  ...over,
});

const transfer = (
  over: Partial<Parameters<typeof pickInvoice>[0]> = {},
): Parameters<typeof pickInvoice>[0] => ({
  amount: 1500,
  currency: "USD",
  bookedAt: "2026-10-15T09:30:00.000Z",
  linkedContactIds: ["A"],
  senderContactId: null,
  ...over,
});

describe("money in cents", () => {
  it("rounds the decimal as written, not its binary neighbour", () => {
    // 1.005 is stored as 1.00499999999999989…; Math.round(1.005 * 100) is 100
    expect(toCents(1.005)).toBe(101);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1500.004)).toBe(150000);
    expect(toCents(1500.005)).toBe(150001);
    expect(toCents(-1500.005)).toBe(-150001);
    expect(toCents(0)).toBe(0);
    expect(toCents(0.000001)).toBe(0);
    expect(toCents(1e-7)).toBe(0);
  });

  it("stays exact for large amounts", () => {
    expect(toCents(123456789012.34)).toBe(12345678901234);
    expect(toCents(90071992547.4)).toBe(9007199254740);
    expect(toCents(1e21)).toBe(1e23);
  });

  it("refuses what is not an amount", () => {
    expect(() => toCents(Number.NaN)).toThrow();
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("allows a cent either way", () => {
    expect(MATCH_TOLERANCE).toBe(0.01);
  });
});

describe("pickInvoice", () => {
  const none = new Set<string>();

  it.each([
    {
      case: "one linked invoice, the amount within a cent",
      t: transfer({ amount: 1500.004 }),
      invoices: [invoice()],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "a cent short still fits",
      t: transfer({ amount: 1499.99 }),
      invoices: [invoice()],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "two cents short does not",
      t: transfer({ amount: 1499.98 }),
      invoices: [invoice()],
      taken: none,
      picked: null,
    },
    {
      case: "two linked invoices of 1500",
      t: transfer(),
      invoices: [invoice(), invoice({ id: "inv-2", number: "INV-2" })],
      taken: none,
      picked: null,
    },
    {
      case: "the only 1500 invoice is in EUR",
      t: transfer(),
      invoices: [invoice({ currency: "EUR" })],
      taken: none,
      picked: null,
    },
    {
      case: "part-paid",
      t: transfer(),
      invoices: [invoice({ outstanding: 500 })],
      taken: none,
      picked: null,
    },
    {
      case: "an unlinked contact's invoice, the sender unknown",
      t: transfer({ linkedContactIds: [] }),
      invoices: [invoice({ contactId: "C" })],
      taken: none,
      picked: null,
    },
    {
      case: "an invoice with no contact",
      t: transfer(),
      invoices: [invoice({ contactId: null })],
      taken: none,
      picked: null,
    },
    {
      case: "the sender's contact, not linked",
      t: transfer({ linkedContactIds: [], senderContactId: "C" }),
      invoices: [invoice({ contactId: "C" })],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "a known sender, the linked client's equal invoice",
      t: transfer({ linkedContactIds: ["A"], senderContactId: "C" }),
      invoices: [invoice({ contactId: "A" })],
      taken: none,
      picked: null,
    },
    {
      case: "a known sender's own invoice beside the linked client's equal one",
      t: transfer({ linkedContactIds: ["A"], senderContactId: "C" }),
      invoices: [
        invoice({ contactId: "A" }),
        invoice({ id: "inv-c", contactId: "C" }),
      ],
      taken: none,
      picked: "inv-c",
    },
    {
      case: "a known sender who is a linked client, another linked client's equal invoice",
      t: transfer({ linkedContactIds: ["A", "C"], senderContactId: "C" }),
      invoices: [
        invoice({ contactId: "A" }),
        invoice({ id: "inv-c", contactId: "C" }),
      ],
      taken: none,
      picked: "inv-c",
    },
    {
      case: "money going out",
      t: transfer({ amount: -1500 }),
      invoices: [invoice()],
      taken: none,
      picked: null,
    },
    {
      case: "money going out, less than a cent",
      t: transfer({ amount: -0.004 }),
      invoices: [invoice({ gross: 0.01, outstanding: 0.01 })],
      taken: none,
      picked: null,
    },
    {
      case: "the invoice already settled by this run",
      t: transfer(),
      invoices: [invoice()],
      taken: new Set(["inv-1"]),
      picked: null,
    },
    {
      case: "one of two equal invoices settled by this run",
      t: transfer(),
      invoices: [invoice(), invoice({ id: "inv-2" })],
      taken: new Set(["inv-1"]),
      picked: "inv-2",
    },
    {
      case: "paid the day before the invoice was issued",
      t: transfer({ bookedAt: "2026-09-30T23:59:59.000Z" }),
      invoices: [invoice()],
      taken: none,
      picked: null,
    },
    {
      case: "an old payment of the same amount, a year before",
      t: transfer({ bookedAt: "2025-10-15T09:30:00.000Z" }),
      invoices: [invoice()],
      taken: none,
      picked: null,
    },
    {
      case: "paid on the day of issue",
      t: transfer({ bookedAt: "2026-10-01T00:00:01.000Z" }),
      invoices: [invoice({ issuedAt: "2026-10-01T18:00:00.000Z" })],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "an issue date with an offset, compared in UTC",
      t: transfer({ bookedAt: "2026-09-30T23:00:00.000Z" }),
      invoices: [invoice({ issuedAt: "2026-10-01T00:30:00+02:00" })],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "an issue date given as a day",
      t: transfer({ bookedAt: "2026-10-01T08:00:00.000Z" }),
      invoices: [invoice({ issuedAt: "2026-10-01" })],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "an invoice with no issue date",
      t: transfer(),
      invoices: [invoice({ issuedAt: null })],
      taken: none,
      picked: null,
    },
    {
      case: "only the invoice issued before the payment fits",
      t: transfer(),
      invoices: [
        invoice(),
        invoice({ id: "inv-later", issuedAt: "2026-11-01T00:00:00.000Z" }),
      ],
      taken: none,
      picked: "inv-1",
    },
    {
      case: "an invoice with nothing to pay",
      t: transfer({ amount: 0.004 }),
      invoices: [invoice({ gross: 0, outstanding: 0 })],
      taken: none,
      picked: null,
    },
  ])("$case → $picked", ({ t, invoices, taken, picked }) => {
    expect(pickInvoice(t, invoices, taken)?.id ?? null).toBe(picked);
  });

  it("compares currencies in any letter case, never across them", () => {
    expect(
      pickInvoice(transfer({ currency: "usd" }), [invoice()], new Set())?.id,
    ).toBe("inv-1");
    expect(
      pickInvoice(transfer({ currency: "EUR" }), [invoice()], new Set()),
    ).toBeNull();
  });
});

describe("senderContact", () => {
  const contacts = [
    { id: "A", payingAddresses: [ALICE] },
    { id: "B", payingAddresses: [BOB] },
    { id: "C", payingAddresses: [BOB] },
  ];

  it("names the one contact paying from the address", () => {
    expect(senderContact(ALICE, contacts)).toBe("A");
  });

  it("names nobody for an address two contacts claim", () => {
    expect(senderContact(BOB, contacts)).toBeNull();
  });

  it("names nobody for an unknown address", () => {
    expect(
      senderContact("0x5555555555555555555555555555555555555555", contacts),
    ).toBeNull();
  });

  it("ignores letter case", () => {
    const mixed = "0xAbCdEf0000000000000000000000000000000001";
    expect(
      senderContact(mixed, [
        { id: "D", payingAddresses: [mixed.toLowerCase()] },
      ]),
    ).toBe("D");
    expect(
      senderContact(mixed.toLowerCase(), [
        { id: "D", payingAddresses: [mixed] },
      ]),
    ).toBe("D");
  });
});

describe("matchTransfers", () => {
  const t = (
    id: string,
    over: Partial<Parameters<typeof pickInvoice>[0]> = {},
  ) => ({
    id,
    ...transfer(over),
  });
  const matched = (result: ReadonlyMap<string, OpenInvoice>) =>
    Object.fromEntries([...result].map(([id, inv]) => [id, inv.id]));

  it("matches each transfer to the one invoice that only it fits", () => {
    const invoices = [
      invoice(),
      invoice({ id: "inv-2", gross: 900, outstanding: 900 }),
    ];
    expect(
      matched(matchTransfers([t("t1"), t("t2", { amount: 900 })], invoices)),
    ).toEqual({
      t1: "inv-1",
      t2: "inv-2",
    });
  });

  it("matches neither of two transfers that fit the same invoice, whichever came first", () => {
    const transfers = [
      t("old", { bookedAt: "2026-10-02T00:00:00.000Z" }),
      t("new", { bookedAt: "2026-10-20T00:00:00.000Z" }),
    ];
    expect(matched(matchTransfers(transfers, [invoice()]))).toEqual({});
    expect(
      matched(matchTransfers([...transfers].reverse(), [invoice()])),
    ).toEqual({});
  });

  it("does not let a contested invoice make another transfer's choice look unique", () => {
    // t1 fits inv-1 and inv-2; inv-1 is also t2's: t1 is still ambiguous
    const invoices = [invoice(), invoice({ id: "inv-2", contactId: "C" })];
    const transfers = [
      t("t1", { linkedContactIds: ["A", "C"] }),
      t("t2", { senderContactId: "A" }),
    ];
    expect(matched(matchTransfers(transfers, invoices))).toEqual({});
  });

  it("gives a known sender its own invoice, a sender nobody knows the linked client's", () => {
    const invoices = [invoice(), invoice({ id: "inv-c", contactId: "C" })];
    const transfers = [t("from-c", { senderContactId: "C" }), t("unknown")];
    expect(matched(matchTransfers(transfers, invoices))).toEqual({
      "from-c": "inv-c",
      unknown: "inv-1",
    });
  });

  describe("with transfers earlier syncs left unmatched", () => {
    const earlier = (over: Partial<Parameters<typeof pickInvoice>[0]> = {}) =>
      transfer({ bookedAt: "2026-10-05T00:00:00.000Z", ...over });

    it.each([
      {
        case: "an earlier one fits the invoice too",
        held: [earlier()],
        matched: {},
      },
      {
        case: "an earlier one came before the invoice was issued",
        held: [earlier({ bookedAt: "2026-09-30T12:00:00.000Z" })],
        matched: { new: "inv-1" },
      },
      {
        case: "an earlier one on the day of issue",
        held: [earlier({ bookedAt: "2026-10-01T08:00:00.000Z" })],
        matched: {},
      },
      {
        case: "an earlier one of another amount",
        held: [earlier({ amount: 900 })],
        matched: { new: "inv-1" },
      },
      {
        case: "an earlier one from a client known for its address, not the invoice's",
        held: [earlier({ senderContactId: "C" })],
        matched: { new: "inv-1" },
      },
      {
        case: "an earlier one in another currency",
        held: [earlier({ currency: "EUR" })],
        matched: { new: "inv-1" },
      },
      { case: "none", held: [], matched: { new: "inv-1" } },
    ])("$case → $matched", ({ held, matched: expected }) => {
      expect(matched(matchTransfers([t("new")], [invoice()], held))).toEqual(
        expected,
      );
    });

    it("never matches an earlier one itself", () => {
      expect(matched(matchTransfers([], [invoice()], [earlier()]))).toEqual({});
    });
  });

  it("leaves money going out alone", () => {
    expect(
      matched(matchTransfers([t("out", { amount: -1500 })], [invoice()])),
    ).toEqual({});
  });
});
