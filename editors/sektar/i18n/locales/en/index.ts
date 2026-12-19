// English, bundled with the app as every language's fallback: one JSON file
// per area.
import common from "./common.json" with { type: "json" };
import invoice from "./invoice.json" with { type: "json" };
import settings from "./settings.json" with { type: "json" };

export default { common, invoice, settings };
