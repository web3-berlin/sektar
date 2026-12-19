// @vitest-environment happy-dom
import type * as ReactRouter from "@tanstack/react-router";
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as I18n from "../../../../../editors/sektar/i18n/index.js";
import { setLanguage } from "../../../../../editors/sektar/i18n/index.js";
import { Route as BackfillsRoute } from "./backfills.js";
import { Route as BusinessRoute } from "./business.js";
import { Route as CurrencyRoute } from "./currency.js";
import { Route as EInvoicesRoute } from "./e-invoices.js";
import { Route as LanguageRoute } from "./language.js";
import { Route as VatRoute } from "./vat.js";
import { Route as WorkflowsRoute } from "./workflows.js";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof ReactRouter>()),
  createFileRoute: () => (options: object) => ({ options }),
}));

// Calls through, so a test can make one switch fail.
vi.mock("../../../../../editors/sektar/i18n/index.js", async (original) => {
  const real = await original<typeof I18n>();
  return { ...real, setLanguage: vi.fn(real.setLanguage) };
});

type Options = {
  component: ComponentType;
  staticData: { settings: { label: string; order: number } };
};
const optionsOf = (route: { options: object }) => route.options as Options;

const TABS = {
  business: BusinessRoute,
  language: LanguageRoute,
  currency: CurrencyRoute,
  vat: VatRoute,
  eInvoices: EInvoicesRoute,
  workflows: WorkflowsRoute,
  backfills: BackfillsRoute,
};

afterEach(async () => {
  await setLanguage("en");
  document.body.innerHTML = "";
});

describe("settings tabs", () => {
  it("are labelled in English", () => {
    const labels = Object.values(TABS).map(
      (r) => optionsOf(r).staticData.settings.label,
    );
    expect(labels).toEqual([
      "Business",
      "Language",
      "Currency",
      "VAT",
      "E-invoices",
      "Workflows",
      "Backfills",
    ]);
  });

  it("are labelled in German once the language changes", async () => {
    await setLanguage("de");
    const labels = Object.values(TABS).map(
      (r) => optionsOf(r).staticData.settings.label,
    );
    expect(labels).toEqual([
      "Unternehmen",
      "Sprache",
      "Währung",
      "USt.",
      "E-Rechnungen",
      "Workflows",
      "Backfills",
    ]);
  });

  it("put Language first", () => {
    expect(optionsOf(LanguageRoute).staticData.settings.order).toBe(8);
  });
});

describe("Settings → Language", () => {
  it("lists the languages in their own names and switches without a reload", async () => {
    const Page = optionsOf(LanguageRoute).component;
    const root = createRoot(
      document.body.appendChild(document.createElement("div")),
    );
    act(() => root.render(<Page />));
    const select = document.querySelector("select");
    expect(select).not.toBeNull();
    expect([...select!.options].map((o) => o.textContent)).toEqual([
      "English",
      "Deutsch",
    ]);
    expect(document.body.textContent).toContain("Language of Sektar");

    act(() => {
      select!.value = "de";
      select!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("Sprache von Sektar"),
    );
    expect(document.querySelector("select")?.value).toBe("de");
    expect(localStorage.getItem("sektar.language")).toBe("de");
    act(() => root.unmount());
  });

  it("says so when a language cannot be loaded", async () => {
    vi.mocked(setLanguage).mockRejectedValueOnce(new Error("offline"));
    const Page = optionsOf(LanguageRoute).component;
    const root = createRoot(
      document.body.appendChild(document.createElement("div")),
    );
    act(() => root.render(<Page />));
    const select = document.querySelector("select")!;
    await act(async () => {
      select.value = "de";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("could not be loaded");
    act(() => root.unmount());
  });
});
