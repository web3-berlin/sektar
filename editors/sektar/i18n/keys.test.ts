import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import english from "./locales/en/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SOURCES = ["editors/sektar", "hosts/connect/routes"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "locales" || name === "node_modules"
        ? []
        : sourceFiles(path);
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every key of the English files: `area.a.b.c`, and `a.b.c` as the areas read it. */
function englishKeys(): Set<string> {
  const keys = new Set<string>();
  const walk = (value: unknown, prefix: string) => {
    if (value !== null && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        walk(inner, prefix ? `${prefix}.${key}` : key);
      }
    } else {
      keys.add(prefix);
    }
  };
  for (const [area, json] of Object.entries(english)) {
    const inner = new Set<string>();
    const before = new Set(keys);
    walk(json, "");
    for (const key of keys) if (!before.has(key)) inner.add(key);
    for (const key of inner) keys.add(`${area}:${key}`);
  }
  return keys;
}

describe("translation keys used in the source", () => {
  it("exist in English (dynamic keys are not checked)", () => {
    const keys = englishKeys();
    const has = (key: string) =>
      [key, `${key}_one`, `${key}_other`].some((k) => keys.has(k));
    const missing: string[] = [];
    let found = 0;
    for (const dir of SOURCES) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        const source = readFileSync(file, "utf8");
        for (const m of source.matchAll(
          /(?<![\w.])(?:t|tr|translate)\(\s*["']([A-Za-z][\w.:-]*)["']/g,
        )) {
          found++;
          const key = m[1];
          if (!has(key)) missing.push(`${file.slice(ROOT.length + 1)}: ${key}`);
        }
      }
    }
    expect(found).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  });
});
