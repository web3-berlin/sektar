// The XMP metadata of a ZUGFeRD PDF: PDF/A-3b identification, the document
// info mirrored (title, producer, creator tool, dates), and the Factur-X
// properties with the PDF/A extension schema that describes them, as
// Factur-X 1.07 / ZUGFeRD 2.3 specify. Every invoice of profile EN 16931,
// credit notes included, is document type INVOICE.
import { esc } from "./xml.js";

const FX_NAMESPACE = "urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#";

/** The Factur-X properties: name, value, description. */
const FX_PROPERTIES = [
  ["DocumentFileName", "factur-x.xml", "The name of the embedded XML document"],
  [
    "DocumentType",
    "INVOICE",
    "The type of the hybrid document in capital letters, e.g. INVOICE or ORDER",
  ],
  [
    "Version",
    "1.0",
    "The actual version of the standard applying to the embedded XML document",
  ],
  [
    "ConformanceLevel",
    "EN 16931",
    "The conformance level of the embedded XML document",
  ],
] as const;

/** 2026-12-31T12:00:00Z: in UTC, as the Info dictionary's D:20261231120000Z. */
function xmpDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function facturXXmp(meta: {
  title: string;
  producer: string;
  creator: string;
  created: Date;
}): string {
  const date = xmpDate(meta.created);
  const descriptions = FX_PROPERTIES.map(
    ([name, , description]) => `        <rdf:li rdf:parseType="Resource">
         <pdfaProperty:name>${name}</pdfaProperty:name>
         <pdfaProperty:valueType>Text</pdfaProperty:valueType>
         <pdfaProperty:category>external</pdfaProperty:category>
         <pdfaProperty:description>${esc(description)}</pdfaProperty:description>
        </rdf:li>`,
  ).join("\n");
  const values = FX_PROPERTIES.map(
    ([name, value]) => `   <fx:${name}>${esc(value)}</fx:${name}>`,
  ).join("\n");
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>3</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(meta.title)}</rdf:li></rdf:Alt></dc:title>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>${esc(meta.producer)}</pdf:Producer>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:CreatorTool>${esc(meta.creator)}</xmp:CreatorTool>
   <xmp:CreateDate>${date}</xmp:CreateDate>
   <xmp:ModifyDate>${date}</xmp:ModifyDate>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
   <pdfaExtension:schemas>
    <rdf:Bag>
     <rdf:li rdf:parseType="Resource">
      <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
      <pdfaSchema:namespaceURI>${FX_NAMESPACE}</pdfaSchema:namespaceURI>
      <pdfaSchema:prefix>fx</pdfaSchema:prefix>
      <pdfaSchema:property>
       <rdf:Seq>
${descriptions}
       </rdf:Seq>
      </pdfaSchema:property>
     </rdf:li>
    </rdf:Bag>
   </pdfaExtension:schemas>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:fx="${FX_NAMESPACE}">
${values}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}
