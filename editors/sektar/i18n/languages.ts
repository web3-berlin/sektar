// The languages Sektar speaks. Adding one: its files under
// locales/<code>/ (the same areas and keys as English), its code here and
// in `Language`, and its loader in index.ts.

export type Language = "en" | "de";

/**
 * Each language: its code, its name in itself, the locale of its dates and
 * that of its numbers and amounts (English keeps Sektar's €123K, €1M).
 */
export const LANGUAGES: readonly {
  code: Language;
  label: string;
  locale: string;
  numberLocale: string;
}[] = [
  { code: "en", label: "English", locale: "en-GB", numberLocale: "en-IE" },
  { code: "de", label: "Deutsch", locale: "de-DE", numberLocale: "de-DE" },
];

export const DEFAULT_LANGUAGE: Language = "en";

export function isLanguage(
  value: string | null | undefined,
): value is Language {
  return LANGUAGES.some((l) => l.code === value);
}

/**
 * The language to start in: the one stored in this browser, else the first
 * of the browser's languages Sektar speaks (`de-AT` counts as `de`), else
 * English.
 */
export function detectLanguage(
  stored: string | null,
  browser: readonly string[],
): Language {
  if (isLanguage(stored)) return stored;
  for (const tag of browser) {
    const code = tag.split("-")[0]?.toLowerCase();
    if (isLanguage(code)) return code;
  }
  return DEFAULT_LANGUAGE;
}
