// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../i18n/index.js";
import { germanDomestic } from "../../kit/einvoice/fixtures.js";
import { InvoicePaper } from "./InvoicePaper.js";

function render(): { text: () => string; unmount: () => void } {
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  act(() => root.render(<InvoicePaper state={germanDomestic()} />));
  return {
    text: () => document.body.textContent ?? "",
    unmount: () => act(() => root.unmount()),
  };
}

afterEach(async () => {
  await setLanguage("en");
});

describe("InvoicePaper", () => {
  it("reads in English", () => {
    const view = render();
    expect(view.text()).toContain("Invoice no.");
    expect(view.text()).toContain("How to pay");
    view.unmount();
  });

  it("follows the app language", async () => {
    await setLanguage("de");
    const view = render();
    expect(view.text()).toContain("Rechnungsnr.");
    expect(view.text()).toContain("Gesamt");
    expect(view.text()).not.toContain("Invoice no.");
    view.unmount();
  });
});
