// The fonts and the colour profile the e-invoice PDF embeds, fetched when
// someone downloads one. `new URL(…, import.meta.url)` is how both Vite and
// the package build (ph-cli's tsdown) emit a file next to the code and give
// its address; neither the package build nor rolldown understands `?url`.
// Noto Sans is under the SIL Open Font License 1.1 (assets/OFL.txt); the
// sRGB profile is colord's, "free of known copyright restrictions".
import type { PdfAssets } from "./pdf.js";

const REGULAR = new URL("./assets/NotoSans-Regular.ttf", import.meta.url);
const BOLD = new URL("./assets/NotoSans-Bold.ttf", import.meta.url);
const ICC = new URL("./assets/sRGB.icc", import.meta.url);

async function bytes(url: URL): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Could not load ${url.pathname.split("/").pop()} for the e-invoice (${response.status}).`,
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadPdfAssets(): Promise<PdfAssets> {
  const [regular, bold, icc] = await Promise.all([
    bytes(REGULAR),
    bytes(BOLD),
    bytes(ICC),
  ]);
  return { regular, bold, icc };
}
