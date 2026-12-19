// Just enough XML to write an e-invoice: elements that leave themselves out
// when they have nothing to say, written in the order they are given.

/** Characters XML 1.0 cannot carry, escaped or not (control codes, lone surrogates). */
const NOT_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** Text for element content and double-quoted attribute values. */
export function esc(text: string): string {
  return text
    .replace(NOT_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type XmlElement = {
  name: string;
  attrs?: Record<string, string | undefined>;
  text?: string;
  children?: XmlElement[];
};

/** An element holding text; none when there is no text XML can carry. */
export function leaf(
  name: string,
  text: string | undefined,
  attrs?: XmlElement["attrs"],
): XmlElement | undefined {
  const carried = text?.replace(NOT_XML, "");
  return carried ? { name, text: carried, attrs } : undefined;
}

/** An element holding the elements that are there, written even when none is. */
export function required(
  name: string,
  children: (XmlElement | undefined)[],
  attrs?: XmlElement["attrs"],
): XmlElement {
  return { name, attrs, children: children.filter((c) => c !== undefined) };
}

/** An element holding elements; none when none of them is there. */
export function el(
  name: string,
  children: (XmlElement | undefined)[],
  attrs?: XmlElement["attrs"],
): XmlElement | undefined {
  const element = required(name, children, attrs);
  return element.children?.length ? element : undefined;
}

function render(element: XmlElement, indent: string): string {
  const attrs = Object.entries(element.attrs ?? {})
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => ` ${key}="${esc(value)}"`)
    .join("");
  const open = `${indent}<${element.name}${attrs}`;
  if (element.text !== undefined) {
    return `${open}>${esc(element.text)}</${element.name}>\n`;
  }
  const children = element.children ?? [];
  if (children.length === 0) return `${open}/>\n`;
  const inner = children.map((c) => render(c, `${indent}  `)).join("");
  return `${open}>\n${inner}${indent}</${element.name}>\n`;
}

/** A UTF-8 XML document with `root` as its document element. */
export function xmlDocument(root: XmlElement): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${render(root, "")}`;
}
