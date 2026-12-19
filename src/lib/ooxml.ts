import type { Sheet } from "./types";

export interface DocxParagraph {
  text: string;
  bold?: boolean;
  sizeHalfPoints?: number;
  pageBreakBefore?: boolean;
}

export interface EpubChapter {
  title: string;
  paragraphs: string[];
}

export function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function newArchive() {
  const { default: JSZip } = await import("jszip");
  return new JSZip();
}

export async function buildDocx(paragraphs: DocxParagraph[]): Promise<Blob> {
  const archive = await newArchive();
  const body = paragraphs
    .map((paragraph) => {
      const properties = paragraph.pageBreakBefore ? "<w:pPr><w:pageBreakBefore/></w:pPr>" : "";
      const run = [paragraph.bold ? "<w:b/>" : "", paragraph.sizeHalfPoints ? `<w:sz w:val="${paragraph.sizeHalfPoints}"/>` : ""].join("");
      const runProperties = run ? `<w:rPr>${run}</w:rPr>` : "";
      return `<w:p>${properties}<w:r>${runProperties}<w:t xml:space="preserve">${escapeXml(paragraph.text)}</w:t></w:r></w:p>`;
    })
    .join("");
  archive.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  archive.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  archive.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  );
  return archive.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    compression: "DEFLATE"
  });
}

function columnName(index: number): string {
  let name = "";
  let remaining = index + 1;
  while (remaining > 0) {
    const digit = (remaining - 1) % 26;
    name = String.fromCharCode(65 + digit) + name;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return name;
}

function columnIndex(reference: string): number {
  const letters = reference.replace(/[^A-Z]/gi, "").toUpperCase();
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function uniqueSheetNames(sheets: Sheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((sheet, position) => {
    const cleaned = sheet.name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || `Sheet ${position + 1}`;
    let candidate = cleaned;
    let counter = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${cleaned.slice(0, 25)} ${counter}`;
      counter += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export async function buildXlsx(sheets: Sheet[]): Promise<Blob> {
  const archive = await newArchive();
  const names = uniqueSheetNames(sheets);
  const overrides = sheets
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("");
  archive.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}</Types>`
  );
  archive.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
  );
  archive.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
      .join("")}</sheets></workbook>`
  );
  archive.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, index) =>
          `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
      )
      .join("")}</Relationships>`
  );
  sheets.forEach((sheet, sheetIndex) => {
    const rows = sheet.rows
      .map((row, rowIndex) => {
        const cells = row
          .map((value, columnPosition) => {
            const reference = `${columnName(columnPosition)}${rowIndex + 1}`;
            if (value === "" || value === undefined) return "";
            const asText = String(value);
            const numeric = typeof value === "number" || (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(asText) && asText.length < 16);
            return numeric
              ? `<c r="${reference}"><v>${asText}</v></c>`
              : `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(asText)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rowIndex + 1}">${cells}</row>`;
      })
      .join("");
    archive.file(
      `xl/worksheets/sheet${sheetIndex + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`
    );
  });
  return archive.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE"
  });
}

function parseXml(source: string): Document {
  return new DOMParser().parseFromString(source, "application/xml");
}

export async function readXlsx(file: Blob): Promise<Sheet[]> {
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const workbookSource = await archive.file("xl/workbook.xml")?.async("string");
  if (!workbookSource) throw new Error("This file is not a valid XLSX workbook.");
  const relationsSource = (await archive.file("xl/_rels/workbook.xml.rels")?.async("string")) ?? "";
  const sharedSource = await archive.file("xl/sharedStrings.xml")?.async("string");

  const sharedStrings = sharedSource
    ? [...parseXml(sharedSource).getElementsByTagName("si")].map((item) =>
        [...item.getElementsByTagName("t")].map((node) => node.textContent ?? "").join("")
      )
    : [];

  const targets = new Map<string, string>();
  [...parseXml(relationsSource).getElementsByTagName("Relationship")].forEach((relation) => {
    const id = relation.getAttribute("Id");
    const target = relation.getAttribute("Target");
    if (id && target) targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  });

  const sheets: Sheet[] = [];
  for (const sheetNode of [...parseXml(workbookSource).getElementsByTagName("sheet")]) {
    const relationId = sheetNode.getAttribute("r:id") ?? sheetNode.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const path = relationId ? targets.get(relationId) : undefined;
    const source = path ? await archive.file(path)?.async("string") : undefined;
    if (!source) continue;
    const rows: string[][] = [];
    for (const rowNode of [...parseXml(source).getElementsByTagName("row")]) {
      const row: string[] = [];
      for (const cell of [...rowNode.getElementsByTagName("c")]) {
        const position = columnIndex(cell.getAttribute("r") ?? "");
        const type = cell.getAttribute("t");
        let value = "";
        if (type === "inlineStr") {
          value = [...cell.getElementsByTagName("t")].map((node) => node.textContent ?? "").join("");
        } else {
          const raw = cell.getElementsByTagName("v")[0]?.textContent ?? "";
          value = type === "s" ? sharedStrings[Number.parseInt(raw, 10)] ?? "" : raw;
        }
        if (position >= 0) row[position] = value;
      }
      rows.push(Array.from(row, (cell) => cell ?? ""));
    }
    sheets.push({ name: sheetNode.getAttribute("name") ?? `Sheet ${sheets.length + 1}`, rows });
  }
  return sheets;
}

export async function buildEpub(title: string, chapters: EpubChapter[], language = "en"): Promise<Blob> {
  const archive = await newArchive();
  archive.file("mimetype", "application/epub+zip", { compression: "STORE" });
  archive.file(
    "META-INF/container.xml",
    '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
  );
  const identifier = `urn:uuid:${crypto.randomUUID()}`;
  const manifestItems = chapters
    .map((_, index) => `<item id="chapter${index + 1}" href="chapter${index + 1}.xhtml" media-type="application/xhtml+xml"/>`)
    .join("");
  const spineItems = chapters.map((_, index) => `<itemref idref="chapter${index + 1}"/>`).join("");
  archive.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${identifier}</dc:identifier><dc:title>${escapeXml(title)}</dc:title><dc:language>${language}</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifestItems}</manifest><spine>${spineItems}</spine></package>`
  );
  archive.file(
    "OEBPS/nav.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(title)}</title></head><body><nav epub:type="toc"><ol>${chapters
      .map((chapter, index) => `<li><a href="chapter${index + 1}.xhtml">${escapeXml(chapter.title)}</a></li>`)
      .join("")}</ol></nav></body></html>`
  );
  chapters.forEach((chapter, index) => {
    archive.file(
      `OEBPS/chapter${index + 1}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(chapter.title)}</title></head><body><h2>${escapeXml(chapter.title)}</h2>${chapter.paragraphs
        .map((paragraph) => `<p>${escapeXml(paragraph)}</p>`)
        .join("")}</body></html>`
    );
  });
  return archive.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE" });
}
