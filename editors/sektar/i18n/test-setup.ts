// Tests run in English whatever the machine's locale: Node takes the
// browser's languages from LANG, and the app would start in that language.
if (typeof navigator !== "undefined") {
  Object.defineProperty(navigator, "languages", {
    value: ["en-GB"],
    configurable: true,
  });
}
