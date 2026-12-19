import { describe, expect, it } from "vitest";
import {
  ADDRESS_PROBLEMS,
  paymentMethodFor,
  payingAddressProblem,
  rememberedSenderNote,
  senderToRemember,
  walletCounterparty,
} from "./wallet.js";

const SENDER = "0x2222222222222222222222222222222222222222";
const invoice = { kind: "INVOICE", contactId: "c-1" };

describe("paymentMethodFor", () => {
  it("names the method after the account kind", () => {
    expect(paymentMethodFor("CREDIT_CARD")).toBe("CARD");
    expect(paymentMethodFor("WALLET")).toBe("OTHER");
    expect(paymentMethodFor("CURRENT")).toBe("BANK_TRANSFER");
    expect(paymentMethodFor("SAVINGS")).toBe("BANK_TRANSFER");
  });
});

describe("senderToRemember", () => {
  const incoming = { amount: 1500, counterparty: SENDER };

  it("answers the sender of an incoming wallet transfer, in lower case", () => {
    expect(senderToRemember(incoming, "WALLET", invoice)).toEqual({
      contactId: "c-1",
      address: SENDER,
    });
    expect(
      senderToRemember(
        { amount: 1, counterparty: "0x" + "ABCDEF".repeat(6) + "1234" },
        "WALLET",
        invoice,
      )?.address,
    ).toBe("0x" + "abcdef".repeat(6) + "1234");
  });

  it("answers null when nothing should be remembered", () => {
    expect(
      senderToRemember({ ...incoming, amount: -1500 }, "WALLET", invoice),
    ).toBeNull();
    expect(senderToRemember(incoming, "CURRENT", invoice)).toBeNull();
    expect(
      senderToRemember(incoming, "WALLET", {
        kind: "EXPENSE",
        contactId: "c-1",
      }),
    ).toBeNull();
    expect(
      senderToRemember(incoming, "WALLET", {
        kind: "INVOICE",
        contactId: null,
      }),
    ).toBeNull();
    expect(
      senderToRemember(
        { amount: 1500, counterparty: "ACME GmbH" },
        "WALLET",
        invoice,
      ),
    ).toBeNull();
  });
});

describe("rememberedSenderNote", () => {
  it("says which address was remembered for which client", () => {
    expect(
      rememberedSenderNote(
        "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed",
        "Acme GmbH",
      ),
    ).toBe("Remembered 0x5aAe…eAed as a paying address of Acme GmbH.");
    expect(rememberedSenderNote(SENDER, null)).toBe(
      "Remembered 0x2222…2222 as a paying address of the client.",
    );
  });
});

describe("payingAddressProblem", () => {
  it("says an address the contact pays from already is listed", () => {
    expect(payingAddressProblem(SENDER, [SENDER])).toBe(
      "This address is already listed.",
    );
    expect(payingAddressProblem(` ${SENDER} `, [SENDER.toUpperCase()])).toBe(
      ADDRESS_PROBLEMS.listed,
    );
  });

  it("takes a new address and refuses what is no address", () => {
    expect(payingAddressProblem(SENDER, [])).toBeNull();
    expect(payingAddressProblem("0x1234", [])).toBe(ADDRESS_PROBLEMS.shape);
  });
});

describe("walletCounterparty", () => {
  it("shows the contact's name when known, else the short address", () => {
    expect(walletCounterparty(SENDER, "Acme GmbH")).toBe("Acme GmbH");
    expect(walletCounterparty(SENDER, null)).toBe("0x2222…2222");
    expect(walletCounterparty("ACME GmbH", null)).toBe("ACME GmbH");
  });
});
