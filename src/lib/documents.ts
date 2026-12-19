import { PDFDocument, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { extractPdfPageText, readBytes, renderPdfToImages, toWinAnsi, type OcrResult } from "./client-engine";
import { buildDocx, buildEpub, buildXlsx, escapeXml, readXlsx, type DocxParagraph } from "./ooxml";
import type { Block, PdfPageText, Sheet, TextLine } from "./types";

const PORTRAIT: [number, number] = [595.28, 841.89];
const LANDSCAPE: [number, number] = [841.89, 595.28];

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraphLine of text.split(/\r?\n/)) {
    const words = paragraphLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      let remainder = word;
      while (font.widthOfTextAtSize(remainder, size) > maxWidth && remainder.length > 1) {
        let cut = remainder.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(remainder.slice(0, cut), size) > maxWidth) cut -= 1;
        lines.push(remainder.slice(0, cut));
        remainder = remainder.slice(cut);
      }
      current = remainder;
    }
    if (current) lines.push(current);
  }
  return lines;
}

export async function renderBlocksToPdf(blocks: Block[], options: { landscape?: boolean } = {}): Promise<Blob> {
  const document = await PDFDocument.create();
  const body = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const [pageWidth, pageHeight] = options.landscape ? LANDSCAPE : PORTRAIT;
  const margin = 56;
  const contentWidth = pageWidth - margin * 2;
  let page = document.addPage([pageWidth, pageHeight]);
  let cursor = pageHeight - margin;
  let pageHasContent = false;

  const startPage = () => {
    page = document.addPage([pageWidth, pageHeight]);
    cursor = pageHeight - margin;
    pageHasContent = false;
  };

  const headingSizes = { 1: 22, 2: 17, 3: 14 } as const;

  for (const block of blocks) {
    if (block.kind === "pagebreak") {
      if (pageHasContent) startPage();
      continue;
    }
    const isHeading = block.kind === "heading";
    const size = isHeading ? headingSizes[block.level ?? 2] : 11;
    const font = isHeading ? bold : body;
    const indent = block.kind === "bullet" ? 16 : 0;
    const lineHeight = size * 1.4;
    const safe = toWinAnsiKeepingNewlines(font, block.kind === "bullet" ? block.text ?? "" : block.text ?? "");
    const lines = wrapText(font, safe, size, contentWidth - indent);
    if (isHeading) cursor -= size * 0.5;
    lines.forEach((line, index) => {
      if (cursor - lineHeight < margin) startPage();
      if (block.kind === "bullet" && index === 0) {
        page.drawText(toWinAnsi(body, "•"), { x: margin + 4, y: cursor - size, size, font: body, color: rgb(0.1, 0.12, 0.16) });
      }
      page.drawText(line, { x: margin + indent, y: cursor - size, size, font, color: rgb(0.1, 0.12, 0.16) });
      cursor -= lineHeight;
      pageHasContent = true;
    });
    cursor -= isHeading ? size * 0.3 : 6;
  }
  return new Blob([await document.save()], { type: "application/pdf" });
}

function toWinAnsiKeepingNewlines(font: PDFFont, text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => toWinAnsi(font, line))
    .join("\n");
}

export function htmlToBlocks(html: string): Block[] {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  parsed.querySelectorAll("script,style,noscript,template").forEach((node) => node.remove());
  const selector = "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,tr,figcaption,dt,dd";
  const blocks: Block[] = [];
  const seen = new Set<Element>();
  parsed.body.querySelectorAll(selector).forEach((element) => {
    if (seen.has(element) || element.querySelector(selector)) return;
    seen.add(element);
    const tag = element.tagName.toLowerCase();
    const text =
      tag === "tr"
        ? [...element.querySelectorAll("th,td")].map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim()).join("  |  ")
        : (element.textContent ?? "").replace(tag === "pre" ? /[ \t]+$/gm : /\s+/g, tag === "pre" ? "" : " ").trim();
    if (!text) return;
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number.parseInt(tag.slice(1), 10)) as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, text });
    } else if (tag === "li") {
      blocks.push({ kind: "bullet", text });
    } else {
      blocks.push({ kind: "paragraph", text });
    }
  });
  if (blocks.length === 0) {
    const fallback = (parsed.body.textContent ?? "").replace(/\s+/g, " ").trim();
    if (fallback) blocks.push({ kind: "paragraph", text: fallback });
  }
  return blocks;
}

export async function htmlFileToPdf(file: Blob): Promise<Blob> {
  return renderBlocksToPdf(htmlToBlocks(await file.text()));
}

export async function wordFileToPdf(file: Blob): Promise<Blob> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const blocks = htmlToBlocks(value);
  if (blocks.length === 0) throw new Error("This document does not contain any text.");
  return renderBlocksToPdf(blocks);
}

export async function excelFileToPdf(file: Blob): Promise<Blob> {
  const sheets = await readXlsx(file);
  if (sheets.length === 0) throw new Error("This workbook has no sheets.");
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const [pageWidth, pageHeight] = LANDSCAPE;
  const margin = 36;
  const rowHeight = 16;
  const size = 9;
  for (const sheet of sheets) {
    const rows = sheet.rows.map((row) => row.map((cell) => toWinAnsi(font, String(cell ?? ""))));
    const columnCount = Math.max(1, ...rows.map((row) => row.length));
    const widths = Array.from({ length: columnCount }, (_, column) =>
      Math.min(220, Math.max(36, ...rows.map((row) => font.widthOfTextAtSize(row[column] ?? "", size) + 10)))
    );
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    const squeeze = Math.min(1, (pageWidth - margin * 2) / totalWidth);
    const scaled = widths.map((width) => width * squeeze);
    let page = document.addPage([pageWidth, pageHeight]);
    let cursor = pageHeight - margin;
    page.drawText(toWinAnsi(bold, sheet.name), { x: margin, y: cursor - 12, size: 13, font: bold });
    cursor -= 30;
    rows.forEach((row, rowIndex) => {
      if (cursor - rowHeight < margin) {
        page = document.addPage([pageWidth, pageHeight]);
        cursor = pageHeight - margin;
      }
      let x = margin;
      row.forEach((cell, column) => {
        let text = cell;
        while (text.length > 1 && font.widthOfTextAtSize(text, size) > scaled[column] - 6) text = text.slice(0, -1);
        if (text) page.drawText(text, { x: x + 3, y: cursor - 11, size, font: rowIndex === 0 ? bold : font });
        x += scaled[column];
      });
      page.drawLine({ start: { x: margin, y: cursor - rowHeight + 2 }, end: { x: margin + totalWidth * squeeze, y: cursor - rowHeight + 2 }, thickness: 0.4, color: rgb(0.8, 0.82, 0.86) });
      cursor -= rowHeight;
    });
  }
  return new Blob([await document.save()], { type: "application/pdf" });
}

export async function pptxFileToPdf(file: Blob): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const slideNames = Object.keys(archive.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number.parseInt(a.replace(/\D/g, ""), 10) - Number.parseInt(b.replace(/\D/g, ""), 10));
  if (slideNames.length === 0) throw new Error("This file does not contain any slides.");
  const blocks: Block[] = [];
  for (const [index, name] of slideNames.entries()) {
    const source = await archive.file(name)?.async("string");
    if (!source) continue;
    if (index > 0) blocks.push({ kind: "pagebreak" });
    blocks.push({ kind: "heading", level: 2, text: `Slide ${index + 1}` });
    const paragraphs = [...new DOMParser().parseFromString(source, "application/xml").getElementsByTagName("a:p")];
    paragraphs.forEach((paragraph) => {
      const text = [...paragraph.getElementsByTagName("a:t")].map((node) => node.textContent ?? "").join("").trim();
      if (text) blocks.push({ kind: "paragraph", text });
    });
  }
  return renderBlocksToPdf(blocks, { landscape: true });
}

export function rtfToPlainText(rtf: string): string {
  const skipDestinations = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "footnote", "object", "themedata", "datastore", "latentstyles", "listtable", "listoverridetable", "revtbl"]);
  const stack: { skip: boolean; unicodeSkip: number }[] = [];
  let skip = false;
  let unicodeSkip = 1;
  let pendingSkip = 0;
  let output = "";
  const length = rtf.length;
  let index = 0;
  while (index < length) {
    const character = rtf[index];
    if (character === "{") {
      stack.push({ skip, unicodeSkip });
      index += 1;
      if (rtf[index] === "\\" && rtf[index + 1] === "*") skip = true;
      continue;
    }
    if (character === "}") {
      const previous = stack.pop();
      if (previous) {
        skip = previous.skip;
        unicodeSkip = previous.unicodeSkip;
      }
      index += 1;
      continue;
    }
    if (character === "\\") {
      const next = rtf[index + 1];
      if (next === "'") {
        const code = Number.parseInt(rtf.slice(index + 2, index + 4), 16);
        if (!skip && pendingSkip === 0 && !Number.isNaN(code)) output += new TextDecoder("windows-1252").decode(new Uint8Array([code]));
        if (pendingSkip > 0) pendingSkip -= 1;
        index += 4;
        continue;
      }
      if (next === "\\" || next === "{" || next === "}") {
        if (!skip) output += next;
        index += 2;
        continue;
      }
      if (next === "~") {
        if (!skip) output += " ";
        index += 2;
        continue;
      }
      const match = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(index));
      if (!match) {
        index += 2;
        continue;
      }
      const word = match[1];
      const parameter = match[2] === undefined ? undefined : Number.parseInt(match[2], 10);
      index += match[0].length;
      if (skipDestinations.has(word)) skip = true;
      else if (word === "uc" && parameter !== undefined) unicodeSkip = parameter;
      else if (word === "u" && parameter !== undefined) {
        if (!skip) output += String.fromCodePoint(parameter < 0 ? parameter + 65536 : parameter);
        pendingSkip = unicodeSkip;
      } else if (!skip && (word === "par" || word === "line" || word === "sect" || word === "row")) output += "\n";
      else if (!skip && word === "tab") output += "\t";
      else if (!skip && word === "emdash") output += "—";
      else if (!skip && word === "endash") output += "–";
      else if (!skip && word === "bullet") output += "•";
      else if (!skip && word === "lquote") output += "‘";
      else if (!skip && word === "rquote") output += "’";
      else if (!skip && word === "ldblquote") output += "“";
      else if (!skip && word === "rdblquote") output += "”";
      continue;
    }
    if (character === "\r" || character === "\n") {
      index += 1;
      continue;
    }
    if (pendingSkip > 0) {
      pendingSkip -= 1;
    } else if (!skip) {
      output += character;
    }
    index += 1;
  }
  return output;
}

export async function rtfFileToPdf(file: Blob): Promise<Blob> {
  const text = rtfToPlainText(await file.text());
  const blocks: Block[] = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ kind: "paragraph", text: line }));
  if (blocks.length === 0) throw new Error("This RTF file does not contain any text.");
  return renderBlocksToPdf(blocks);
}

export async function epubFileToPdf(file: Blob): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const container = await archive.file("META-INF/container.xml")?.async("string");
  const rootPath = container ? new DOMParser().parseFromString(container, "application/xml").getElementsByTagName("rootfile")[0]?.getAttribute("full-path") : null;
  if (!rootPath) throw new Error("This EPUB is missing its package file.");
  const packageSource = await archive.file(rootPath)?.async("string");
  if (!packageSource) throw new Error("This EPUB is missing its package file.");
  const packageDocument = new DOMParser().parseFromString(packageSource, "application/xml");
  const manifest = new Map<string, string>();
  [...packageDocument.getElementsByTagName("item")].forEach((item) => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest.set(id, href);
  });
  const baseDirectory = rootPath.includes("/") ? rootPath.slice(0, rootPath.lastIndexOf("/") + 1) : "";
  const blocks: Block[] = [];
  const title = packageDocument.getElementsByTagName("dc:title")[0]?.textContent?.trim();
  if (title) blocks.push({ kind: "heading", level: 1, text: title });
  for (const itemref of [...packageDocument.getElementsByTagName("itemref")]) {
    const href = manifest.get(itemref.getAttribute("idref") ?? "");
    if (!href) continue;
    const path = decodeURIComponent(`${baseDirectory}${href}`.split("#")[0]);
    const chapter = await archive.file(path)?.async("string");
    if (!chapter) continue;
    const chapterBlocks = htmlToBlocks(chapter);
    if (chapterBlocks.length === 0) continue;
    blocks.push({ kind: "pagebreak" }, ...chapterBlocks);
  }
  if (blocks.length === 0) throw new Error("No readable text was found in this EPUB.");
  return renderBlocksToPdf(blocks);
}

function paragraphsFromLines(lines: TextLine[]): { text: string; size: number }[] {
  const paragraphs: { text: string; size: number; lastY: number }[] = [];
  for (const line of lines) {
    const last = paragraphs[paragraphs.length - 1];
    const startsNew = !last || last.lastY - line.y > Math.max(line.size, last.size) * 1.7 || Math.abs(last.size - line.size) > 1.5;
    if (startsNew) paragraphs.push({ text: line.text, size: line.size, lastY: line.y });
    else {
      last.text = `${last.text} ${line.text}`;
      last.lastY = line.y;
    }
  }
  return paragraphs.map(({ text, size }) => ({ text, size }));
}

function medianSize(pages: PdfPageText[]): number {
  const sizes = pages.flatMap((page) => page.lines.map((line) => line.size)).sort((a, b) => a - b);
  return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 11;
}

export async function pdfToDocx(file: Blob): Promise<Blob> {
  const pages = await extractPdfPageText(file);
  const body = medianSize(pages);
  const paragraphs: DocxParagraph[] = [];
  pages.forEach((page, pageIndex) => {
    paragraphsFromLines(page.lines).forEach((paragraph, index) => {
      const heading = paragraph.size > body * 1.25;
      paragraphs.push({
        text: paragraph.text,
        bold: heading,
        sizeHalfPoints: heading ? Math.round(Math.min(paragraph.size, body * 2) * 2) : undefined,
        pageBreakBefore: pageIndex > 0 && index === 0
      });
    });
  });
  if (paragraphs.length === 0) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
  return buildDocx(paragraphs);
}

export async function pdfToXlsx(file: Blob): Promise<Blob> {
  const pages = await extractPdfPageText(file);
  const sheets: Sheet[] = pages
    .map((page) => ({
      name: `Page ${page.pageNumber}`,
      rows: page.lines.map((line) => line.cells.map((cell) => cell.text))
    }))
    .filter((sheet) => sheet.rows.length > 0);
  if (sheets.length === 0) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
  return buildXlsx(sheets);
}

export async function pdfToRtf(file: Blob): Promise<Blob> {
  const pages = await extractPdfPageText(file);
  const escape = (text: string) =>
    [...text]
      .map((character) => {
        const code = character.codePointAt(0) ?? 0;
        if (character === "\\" || character === "{" || character === "}") return `\\${character}`;
        if (code > 127) return `\\u${code > 32767 ? code - 65536 : code}?`;
        return character;
      })
      .join("");
  const body = pages
    .map((page) => paragraphsFromLines(page.lines).map((paragraph) => `${escape(paragraph.text)}\\par`).join("\n"))
    .join("\n\\page\n");
  if (!body.trim()) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
  return new Blob([`{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22\n${body}\n}`], { type: "application/rtf" });
}

export function buildHtmlDocument(title: string, sections: { heading?: string; paragraphs: string[] }[], rtl = false): string {
  const content = sections
    .map(
      (section) =>
        `<section>${section.heading ? `<h2>${escapeXml(section.heading)}</h2>` : ""}${section.paragraphs.map((text) => `<p>${escapeXml(text)}</p>`).join("")}</section>`
    )
    .join("\n");
  return `<!doctype html>\n<html lang="en" dir="${rtl ? "rtl" : "ltr"}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeXml(title)}</title>\n<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#0f172a}section{border-bottom:1px solid #e2e8f0;padding-bottom:1rem;margin-bottom:1rem}h2{font-size:1rem;color:#64748b}</style>\n</head>\n<body>\n${content}\n</body>\n</html>`;
}

export async function pdfToHtml(file: Blob, title: string): Promise<Blob> {
  const pages = await extractPdfPageText(file);
  const sections = pages.map((page) => ({ heading: `Page ${page.pageNumber}`, paragraphs: paragraphsFromLines(page.lines).map((paragraph) => paragraph.text) }));
  if (sections.every((section) => section.paragraphs.length === 0)) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
  return new Blob([buildHtmlDocument(title, sections)], { type: "text/html" });
}

export async function pdfToEpub(file: Blob, title: string): Promise<Blob> {
  const pages = await extractPdfPageText(file);
  const chapters = pages
    .map((page) => ({ title: `Page ${page.pageNumber}`, paragraphs: paragraphsFromLines(page.lines).map((paragraph) => paragraph.text) }))
    .filter((chapter) => chapter.paragraphs.length > 0);
  if (chapters.length === 0) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");
  return buildEpub(title, chapters);
}

export async function pdfToPptx(file: Blob, onProgress?: (fraction: number) => void): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const textPages = await extractPdfPageText(file);
  const images = await renderPdfToImages(file, "jpeg", 1.5, 0.85, onProgress);
  const first = textPages[0];
  const presentation = new PptxGenJS();
  presentation.defineLayout({ name: "PDF_PAGE", width: first.width / 72, height: first.height / 72 });
  presentation.layout = "PDF_PAGE";
  for (const [index, image] of images.entries()) {
    const slide = presentation.addSlide();
    const bytes = await readBytes(image);
    let binary = "";
    for (let position = 0; position < bytes.length; position += 8192) binary += String.fromCharCode(...bytes.subarray(position, position + 8192));
    const page = textPages[index];
    slide.addImage({ data: `image/jpeg;base64,${btoa(binary)}`, x: 0, y: 0, w: page.width / 72, h: page.height / 72 });
    slide.addNotes(page.lines.map((line) => line.text).join("\n"));
  }
  const output = await presentation.write({ outputType: "blob" });
  return output as Blob;
}

export function ocrToRows(result: OcrResult): string[][] {
  return result.lines
    .map((line) => {
      const cells: string[] = [];
      let previousEnd = Number.NEGATIVE_INFINITY;
      for (const word of line.words) {
        const gap = word.x0 - previousEnd;
        if (cells.length === 0 || gap > line.height * 1.2) cells.push(word.text);
        else cells[cells.length - 1] += ` ${word.text}`;
        previousEnd = word.x1;
      }
      return cells;
    })
    .filter((row) => row.length > 0);
}

export async function ocrResultsToXlsx(results: { name: string; result: OcrResult }[]): Promise<Blob> {
  return buildXlsx(results.map(({ name, result }) => ({ name, rows: ocrToRows(result) })));
}
