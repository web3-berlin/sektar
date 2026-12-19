// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import i18next from "i18next";
import { afterEach, describe, expect, it } from "vitest";
import { germanDomestic } from "../kit/einvoice/fixtures.js";
import { fmtDate, money, moneyOrNumber } from "../kit/format.js";
import { invoicePrintHtml } from "../kit/invoice-print.js";
import {
  appLocale,
  appNumberLocale,
  currentLanguage,
  detectLanguage,
  LANGUAGES,
  setLanguage,
  t,
} from "./index.js";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "locales");
const NEW_YEARS_EVE = "2026-12-31T12:00:00.000Z";

/** Every area file of a language: area name → its keys flattened to `a.b.c` → value. */
function readLanguage(language: string): Map<string, Map<string, unknown>> {
  const areas = new Map<string, Map<string, unknown>>();
  for (const file of readdirSync(join(LOCALES, language))) {
    if (!file.endsWith(".json")) continue;
    const json: unknown = JSON.parse(
      readFileSync(join(LOCALES, language, file), "utf8"),
    );
    const keys = new Map<string, unknown>();
    flatten(json, "", keys);
    areas.set(file.slice(0, -".json".length), keys);
  }
  return areas;
}

function flatten(value: unknown, prefix: string, into: Map<string, unknown>) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, inner] of Object.entries(value)) {
      flatten(inner, prefix ? `${prefix}.${key}` : key, into);
    }
  } else {
    into.set(prefix, value);
  }
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]).sort();

afterEach(async () => {
  await setLanguage("en");
});

describe("detectLanguage", () => {
  it("takes the first browser language Sektar speaks", () => {
    expect(detectLanguage(null, ["de-AT", "en"])).toBe("de");
  });

  it("falls back to English when Sektar speaks none of them", () => {
    expect(detectLanguage(null, ["fr-FR"])).toBe("en");
  });

  it("prefers the stored choice to the browser's", () => {
    expect(detectLanguage("en", ["de"])).toBe("en");
  });

  it("ignores a stored value that is no language", () => {
    expect(detectLanguage("xx", ["de"])).toBe("de");
  });
});

describe("setLanguage", () => {
  it("switches, remembers the choice and sets the page's language", async () => {
    await setLanguage("de");
    expect(currentLanguage()).toBe("de");
    expect(localStorage.getItem("sektar.language")).toBe("de");
    expect(document.documentElement.lang).toBe("de");
  });

  it("falls back to English", async () => {
    i18next.addResource("en", "common", "test.onlyEnglish", "Only in English");
    await setLanguage("de");
    expect(t("test.onlyEnglish")).toBe("Only in English");
  });
});

describe("the language files", () => {
  const languages = readdirSync(LOCALES);
  const english = readLanguage("en");

  it("are the registry's languages", () => {
    expect([...languages].sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
  });

  it("every key in every language", () => {
    for (const language of languages) {
      const areas = readLanguage(language);
      expect([...areas.keys()].sort(), language).toEqual(
        [...english.keys()].sort(),
      );
      for (const [area, keys] of areas) {
        const where = `${language}/${area}`;
        const reference = english.get(area) ?? new Map<string, unknown>();
        expect([...keys.keys()].sort(), where).toEqual(
          [...reference.keys()].sort(),
        );
        for (const [key, value] of keys) {
          expect(typeof value, `${where}: ${key}`).toBe("string");
          const text = String(value);
          expect(text.trim(), `${where}: ${key}`).not.toBe("");
          expect(placeholders(text), `${where}: ${key}`).toEqual(
            placeholders(String(reference.get(key))),
          );
        }
      }
    }
  });

  it("load with their language, every area", async () => {
    for (const { code } of LANGUAGES) {
      await setLanguage(code);
      for (const area of english.keys()) {
        expect(i18next.hasResourceBundle(code, area), `${code}/${area}`).toBe(
          true,
        );
      }
    }
  });
});

describe("formats", () => {
  it("appLocale gives each language's locale", () => {
    expect(appLocale("de")).toBe("de-DE");
    expect(appLocale("en")).toBe("en-GB");
  });

  it("format helpers write numbers and dates the locale's way", () => {
    expect(moneyOrNumber(1234.56, null, { locale: "de-DE" })).toBe("1.234,56");
    expect(money(1234.56, "EUR", { locale: "de-DE" })).toContain("1.234,56");
    expect(fmtDate(NEW_YEARS_EVE, "de-DE")).toBe("31.12.2026");
  });

  it("format helpers follow the app language", async () => {
    expect(appLocale()).toBe("en-GB");
    expect(fmtDate(NEW_YEARS_EVE)).toBe("31 Dec 2026");
    expect(moneyOrNumber(1234.56, null)).toBe("1,234.56");
    await setLanguage("de");
    expect(appLocale()).toBe("de-DE");
    expect(fmtDate(NEW_YEARS_EVE)).toBe("31.12.2026");
    expect(moneyOrNumber(1234.56, null)).toBe("1.234,56");
  });

  it("English amounts as before, German ones the German way", async () => {
    const compact = (n: number) => money(n, "EUR", { compact: true });
    expect([123_456, 1_234_567, 1_234_567_890].map(compact)).toEqual([
      "€123K",
      "€1M",
      "€1B",
    ]);
    expect(appNumberLocale()).toBe("en-IE");
    await setLanguage("de");
    expect(appNumberLocale()).toBe("de-DE");
    expect([123_456, 1_234_567, 1_234_567_890].map(compact)).toEqual([
      "123.456\u00a0€",
      "1\u00a0Mio.\u00a0€",
      "1\u00a0Mrd.\u00a0€",
    ]);
  });

  it("printed invoice ignores the app language", async () => {
    const english = invoicePrintHtml(germanDomestic());
    await setLanguage("de");
    expect(invoicePrintHtml(germanDomestic())).toBe(english);
  });
});
