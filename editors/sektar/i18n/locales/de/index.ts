// German, loaded when someone chooses it: one JSON file per area.
import common from "./common.json" with { type: "json" };
import invoice from "./invoice.json" with { type: "json" };
import settings from "./settings.json" with { type: "json" };

export default { common, invoice, settings };
