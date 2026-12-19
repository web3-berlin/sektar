// The app's language. Importing this module sets up i18next (the app shell
// imports it once): English is bundled and is every language's fallback,
// the others load when chosen. The language starts as the one stored in
// this browser, else the browser's own (languages.ts). Components translate
// with react-i18next's `useTranslation`, other code with `t`; formats use
// `appLocale()` for dates and `appNumberLocale()` for numbers.
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import english from "./locales/en/index.js";
import {
  DEFAULT_LANGUAGE,
  detectLanguage,
  isLanguage,
  LANGUAGES,
  type Language,
} from "./languages.js";

export { t } from "i18next";
export { detectLanguage, LANGUAGES, type Language } from "./languages.js";

/** Where this browser keeps the chosen language. */
const STORAGE_KEY = "sektar.language";

/** A language's files: area → its keys. */
type Bundle = Readonly<Record<string, object>>;

const LOAD: Record<Language, () => Promise<Bundle>> = {
  en: () => Promise.resolve(english),
  de: () => import("./locales/de/index.js").then((m) => m.default),
};

const loaded = new Set<Language>([DEFAULT_LANGUAGE]);

/** The language asked for last: a slower load of an earlier choice gives way. */
let wanted: Language = DEFAULT_LANGUAGE;

i18next.on("languageChanged", (language) => {
  if (typeof document !== "undefined") document.documentElement.lang = language;
});

void i18next.use(initReactI18next).init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGES.map((l) => l.code),
  resources: { [DEFAULT_LANGUAGE]: english },
  ns: Object.keys(english),
  defaultNS: "common",
  // React escapes what it renders; code that builds HTML escapes `t`'s text.
  interpolation: { escapeValue: false },
});

async function apply(language: Language): Promise<void> {
  wanted = language;
  if (!loaded.has(language)) {
    const bundle = await LOAD[language]();
    for (const [area, keys] of Object.entries(bundle)) {
      i18next.addResourceBundle(language, area, keys, true, true);
    }
    loaded.add(language);
  }
  if (wanted === language) await i18next.changeLanguage(language);
}

function storedLanguage(): string | null {
  try {
    return typeof localStorage === "undefined"
      ? null
      : localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

const browserLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : navigator.languages;

const start = detectLanguage(storedLanguage(), browserLanguages());
// Until its files are in, the app shows English.
if (start !== DEFAULT_LANGUAGE) apply(start).catch(() => undefined);

/** The language the app shows now. */
export function currentLanguage(): Language {
  const language = i18next.resolvedLanguage ?? i18next.language;
  return isLanguage(language) ? language : DEFAULT_LANGUAGE;
}

/** Switches the app to `language` and remembers it for this browser. */
export async function setLanguage(language: Language): Promise<void> {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, language);
    }
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
  await apply(language);
}

/** The locale of `language`'s dates, the app's language by default. */
export function appLocale(language: Language = currentLanguage()): string {
  return LANGUAGES.find((l) => l.code === language)?.locale ?? "en-GB";
}

/** The locale of `language`'s numbers and amounts, the app's language by default. */
export function appNumberLocale(
  language: Language = currentLanguage(),
): string {
  return LANGUAGES.find((l) => l.code === language)?.numberLocale ?? "en-IE";
}
