import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFRawStream,
  PDFStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  rgb
} from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import QRCode from "qrcode";
import type { PageProjector, PdfAnnotation, PdfPageText, TextLine } from "./types";

export type ImageFormat = "jpeg" | "png" | "webp";

export interface PageRange {
  start: number;
  end: number;
}

export interface WatermarkOptions {
  text: string;
  fontSize: number;
  opacity: number;
  rotationDegrees: number;
  layout: "center" | "tile";
}

export interface CropMargins {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface QrOptions {
  text: string;
  size: number;
  darkColor: string;
  lightColor: string;
  margin: number;
  correction: "L" | "M" | "Q" | "H";
}

export interface RasterizeOptions {
  scale: number;
  quality: number;
  password?: string;
  onProgress?: (fraction: number) => void;
}

const mimeTypeByFormat: Record<ImageFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp"
};

const A4_PORTRAIT: [number, number] = [595.28, 841.89];

export async function readBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

function toPdfBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes], { type: "application/pdf" });
}

async function loadPdf(file: Blob): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await readBytes(file));
  } catch (error) {
    if (error instanceof Error && error.name === "EncryptedPDFError") {
      throw new Error("This PDF is protected. Run it through Unlock PDF first.");
    }
    throw new Error("This file could not be read as a PDF.");
  }
}

export async function getPdfPageCount(file: Blob): Promise<number> {
  return (await loadPdf(file)).getPageCount();
}

export function parsePageRanges(input: string): PageRange[] {
  const ranges = input
    .split(",")
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const [from, to] = segment.split("-").map((value) => Number.parseInt(value.trim(), 10));
      return { start: from, end: Number.isNaN(to) || to === undefined ? from : to };
    })
    .filter(({ start, end }) => Number.isInteger(start) && Number.isInteger(end) && start > 0 && end > 0);
  if (ranges.length === 0) throw new Error("Enter page numbers such as 1-3, 5, 8-10.");
  return ranges;
}

function expandRanges(ranges: PageRange[], pageCount: number): number[] {
  const indices = new Set<number>();
  for (const { start, end } of ranges) {
    const first = Math.max(1, Math.min(start, end));
    const last = Math.min(pageCount, Math.max(start, end));
    for (let page = first; page <= last; page += 1) indices.add(page - 1);
  }
  return [...indices].sort((a, b) => a - b);
}

export async function mergePdfs(files: Blob[]): Promise<Blob> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const source = await loadPdf(file);
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  return toPdfBlob(await merged.save());
}

export async function extractPdfPages(file: Blob, ranges: PageRange[]): Promise<Blob> {
  const source = await loadPdf(file);
  const indices = expandRanges(ranges, source.getPageCount());
  if (indices.length === 0) throw new Error("None of those pages exist in this PDF.");
  const part = await PDFDocument.create();
  const pages = await part.copyPages(source, indices);
  pages.forEach((page) => part.addPage(page));
  return toPdfBlob(await part.save());
}

export async function splitPdfByRanges(file: Blob, ranges: PageRange[]): Promise<Blob[]> {
  const outputs: Blob[] = [];
  for (const range of ranges) outputs.push(await extractPdfPages(file, [range]));
  return outputs;
}

export async function deletePdfPages(file: Blob, ranges: PageRange[]): Promise<Blob> {
  const document = await loadPdf(file);
  const doomed = expandRanges(ranges, document.getPageCount()).reverse();
  if (doomed.length === 0) throw new Error("None of those pages exist in this PDF.");
  if (doomed.length >= document.getPageCount()) throw new Error("At least one page must remain.");
  doomed.forEach((index) => document.removePage(index));
  return toPdfBlob(await document.save());
}

export async function rotatePdfPages(
  file: Blob,
  rotationDegrees: 90 | 180 | 270,
  ranges?: PageRange[]
): Promise<Blob> {
  const document = await loadPdf(file);
  const pages = document.getPages();
  const targets = ranges?.length ? expandRanges(ranges, pages.length) : pages.map((_, index) => index);
  targets.forEach((index) => {
    const page = pages[index];
    page.setRotation(degrees((page.getRotation().angle + rotationDegrees) % 360));
  });
  return toPdfBlob(await document.save());
}

export async function cropPdfPages(file: Blob, margins: CropMargins): Promise<Blob> {
  const document = await loadPdf(file);
  document.getPages().forEach((page) => {
    const { width, height } = page.getSize();
    const left = (width * margins.left) / 100;
    const right = (width * margins.right) / 100;
    const top = (height * margins.top) / 100;
    const bottom = (height * margins.bottom) / 100;
    const cropped = { x: left, y: bottom, width: Math.max(1, width - left - right), height: Math.max(1, height - top - bottom) };
    page.setCropBox(cropped.x, cropped.y, cropped.width, cropped.height);
    page.setMediaBox(cropped.x, cropped.y, cropped.width, cropped.height);
  });
  return toPdfBlob(await document.save());
}

const supportedCharacters = new WeakMap<PDFFont, Set<number>>();

export function toWinAnsi(font: PDFFont, text: string): string {
  let allowed = supportedCharacters.get(font);
  if (!allowed) {
    allowed = new Set(font.getCharacterSet());
    supportedCharacters.set(font, allowed);
  }
  let result = "";
  for (const character of text.replace(/\t/g, "    ")) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < 32) continue;
    if (allowed.has(codePoint)) {
      result += character;
      continue;
    }
    const stripped = character.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const fallback = stripped.codePointAt(0);
    result += fallback !== undefined && allowed.has(fallback) ? stripped[0] : "?";
  }
  return result;
}

function hexToRgb(hex: string) {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? [...value].map((digit) => digit + digit).join("") : value;
  const parsed = Number.parseInt(full, 16);
  return rgb(((parsed >> 16) & 255) / 255, ((parsed >> 8) & 255) / 255, (parsed & 255) / 255);
}

export async function addPdfTextWatermark(file: Blob, options: WatermarkOptions): Promise<Blob> {
  const document = await loadPdf(file);
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  const text = toWinAnsi(font, options.text);
  const textWidth = font.widthOfTextAtSize(text, options.fontSize);
  const angle = (options.rotationDegrees * Math.PI) / 180;
  const color = rgb(0.45, 0.47, 0.55);
  document.getPages().forEach((page) => {
    const { width, height } = page.getSize();
    const centers: [number, number][] = [];
    if (options.layout === "tile") {
      const stepX = textWidth + options.fontSize * 2;
      const stepY = options.fontSize * 4;
      for (let y = stepY / 2; y < height + stepY; y += stepY) {
        for (let x = stepX / 2; x < width + stepX; x += stepX) centers.push([x, y]);
      }
    } else {
      centers.push([width / 2, height / 2]);
    }
    centers.forEach(([cx, cy]) => {
      const offsetX = (textWidth / 2) * Math.cos(angle) - (options.fontSize / 3) * Math.sin(angle);
      const offsetY = (textWidth / 2) * Math.sin(angle) + (options.fontSize / 3) * Math.cos(angle);
      page.drawText(text, {
        x: cx - offsetX,
        y: cy - offsetY,
        size: options.fontSize,
        font,
        color,
        opacity: options.opacity,
        rotate: degrees(options.rotationDegrees)
      });
    });
  });
  return toPdfBlob(await document.save());
}

function bytesToLatin1(bytes: Uint8Array): string {
  let result = "";
  for (let index = 0; index < bytes.length; index += 8192) {
    result += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  return result;
}

function latin1ToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 255;
  return bytes;
}

function visibleTextOfBlock(block: string): string {
  let collected = "";
  for (const literal of block.matchAll(/\((?:\\.|[^\\)])*\)/g)) {
    collected += literal[0]
      .slice(1, -1)
      .replace(/\\([0-7]{1,3})/g, (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)))
      .replace(/\\([nrtbf()\\])/g, (_, escaped: string) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" })[escaped] ?? escaped);
  }
  for (const hex of block.matchAll(/(?<!<)<([0-9A-Fa-f\s]+)>(?!>)/g)) {
    const digits = hex[1].replace(/\s/g, "");
    for (let index = 0; index + 1 < digits.length; index += 2) {
      collected += String.fromCharCode(Number.parseInt(digits.slice(index, index + 2), 16));
    }
  }
  return collected;
}

function stripWatermarkText(content: string, needle: string): { content: string; removed: number } {
  const normalizedNeedle = needle.toLowerCase().replace(/\s+/g, "");
  let removed = 0;
  const cleaned = content.replace(/\bBT\b[\s\S]*?\bET\b/g, (block) => {
    const visible = visibleTextOfBlock(block).toLowerCase().replace(/[\s\0]+/g, "");
    if (visible.includes(normalizedNeedle)) {
      removed += 1;
      return "";
    }
    return block;
  });
  return { content: cleaned, removed };
}

export async function removePdfTextWatermark(
  file: Blob,
  text: string,
  removeAnnotations: boolean
): Promise<{ blob: Blob; removed: number }> {
  const document = await loadPdf(file);
  let removed = 0;
  for (const page of document.getPages()) {
    const contents = page.node.Contents();
    const entries: { stream: PDFStream; slot: number | null }[] = [];
    if (contents instanceof PDFArray) {
      contents.asArray().forEach((reference, slot) => {
        const stream = document.context.lookup(reference, PDFStream);
        entries.push({ stream, slot });
      });
    } else if (contents instanceof PDFStream) {
      entries.push({ stream: contents, slot: null });
    }
    for (const { stream, slot } of entries) {
      let bytes: Uint8Array;
      try {
        bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
      } catch {
        continue;
      }
      if (text.trim()) {
        const result = stripWatermarkText(bytesToLatin1(bytes), text);
        if (result.removed > 0) {
          removed += result.removed;
          const replacement = document.context.register(document.context.flateStream(latin1ToBytes(result.content)));
          if (slot === null) page.node.set(PDFName.of("Contents"), replacement);
          else (contents as PDFArray).set(slot, replacement);
        }
      }
    }
    if (removeAnnotations) {
      const annotations = page.node.Annots();
      if (annotations) {
        for (let index = annotations.size() - 1; index >= 0; index -= 1) {
          const annotation = annotations.lookupMaybe(index, PDFDict);
          const subtype = annotation?.get(PDFName.of("Subtype"));
          if (subtype instanceof PDFName && subtype.decodeText() === "Watermark") {
            annotations.remove(index);
            removed += 1;
          }
        }
      }
    }
  }
  return { blob: toPdfBlob(await document.save()), removed };
}

export async function compressPdfLossless(file: Blob): Promise<Blob> {
  const document = await loadPdf(file);
  document.setTitle("");
  document.setAuthor("");
  document.setSubject("");
  document.setKeywords([]);
  document.setProducer("");
  document.setCreator("");
  return toPdfBlob(await document.save({ useObjectStreams: true }));
}

async function loadPdfJs() {
  const library = await import("pdfjs-dist");
  library.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
  return library;
}

export async function openPdfForReading(file: Blob, password?: string): Promise<PDFDocumentProxy> {
  const library = await loadPdfJs();
  try {
    return await library.getDocument({
      data: await readBytes(file),
      password,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      cMapUrl: "/pdfjs/cmaps/",
      cMapPacked: true
    }).promise;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new Error(password ? "That password is incorrect." : "This PDF needs a password to open.");
    }
    throw new Error("This file could not be read as a PDF.");
  }
}

export async function rebuildPdfAsImages(file: Blob, options: RasterizeOptions): Promise<Blob> {
  const source = await openPdfForReading(file, options.password);
  const output = await PDFDocument.create();
  const invisibleFont = await output.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    const page = await source.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: options.scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const jpeg = await canvasToBlob(canvas, "jpeg", options.quality);
    const image = await output.embedJpg(await readBytes(jpeg));
    const target = output.addPage([baseViewport.width, baseViewport.height]);
    target.drawImage(image, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });
    if (page.rotate % 360 === 0) {
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const safe = toWinAnsi(invisibleFont, item.str);
        if (!safe.trim()) continue;
        const size = Math.max(1, Math.hypot(item.transform[0], item.transform[1]));
        target.drawText(safe, { x: item.transform[4], y: item.transform[5], size, font: invisibleFont, opacity: 0 });
      }
    }
    page.cleanup();
    options.onProgress?.(pageNumber / source.numPages);
  }
  await source.destroy();
  return toPdfBlob(await output.save({ useObjectStreams: true }));
}

export async function imagesToPdf(images: Blob[], pageSize: "a4" | "original" = "original"): Promise<Blob> {
  const document = await PDFDocument.create();
  for (const image of images) {
    const bitmap = await createImageBitmap(image);
    const canvas = createCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const embedded = await document.embedJpg(await readBytes(await canvasToBlob(canvas, "jpeg", 0.92)));
    if (pageSize === "original") {
      const page = document.addPage([embedded.width * 0.75, embedded.height * 0.75]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width * 0.75, height: embedded.height * 0.75 });
      continue;
    }
    const landscape = embedded.width > embedded.height;
    const [pageWidth, pageHeight] = landscape ? [A4_PORTRAIT[1], A4_PORTRAIT[0]] : A4_PORTRAIT;
    const margin = 28;
    const ratio = Math.min((pageWidth - margin * 2) / embedded.width, (pageHeight - margin * 2) / embedded.height);
    const width = embedded.width * ratio;
    const height = embedded.height * ratio;
    const page = document.addPage([pageWidth, pageHeight]);
    page.drawImage(embedded, { x: (pageWidth - width) / 2, y: (pageHeight - height) / 2, width, height });
  }
  return toPdfBlob(await document.save());
}

export async function renderPdfToImages(
  file: Blob,
  format: ImageFormat,
  scale: number,
  quality: number,
  onProgress?: (fraction: number) => void
): Promise<Blob[]> {
  const source = await openPdfForReading(file);
  const outputs: Blob[] = [];
  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    const page = await source.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    outputs.push(await canvasToBlob(canvas, format, quality));
    page.cleanup();
    onProgress?.(pageNumber / source.numPages);
  }
  await source.destroy();
  return outputs;
}

export async function extractPdfPageText(file: Blob, password?: string): Promise<PdfPageText[]> {
  const source = await openPdfForReading(file, password);
  const pages: PdfPageText[] = [];
  for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
    const page = await source.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items.filter((item): item is TextItem => "str" in item && item.str.length > 0);
    pages.push({ pageNumber, width: viewport.width, height: viewport.height, lines: groupTextLines(items) });
    page.cleanup();
  }
  await source.destroy();
  return pages;
}

function groupTextLines(items: TextItem[]): TextLine[] {
  const positioned = items
    .filter((item) => item.str.trim().length > 0)
    .map((item) => ({
      text: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: item.width,
      size: Math.max(1, Math.hypot(item.transform[0], item.transform[1]))
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: (typeof positioned)[] = [];
  for (const item of positioned) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - item.y) <= item.size * 0.5) row.push(item);
    else rows.push([item]);
  }

  return rows
    .map((row) => {
      const ordered = [...row].sort((a, b) => a.x - b.x);
      const cells: { text: string; x: number }[] = [];
      let previousEnd = Number.NEGATIVE_INFINITY;
      for (const item of ordered) {
        const gap = item.x - previousEnd;
        const last = cells[cells.length - 1];
        if (!last || gap > item.size * 1.5) {
          cells.push({ text: item.text, x: item.x });
        } else {
          const needsSpace = gap > item.size * 0.15 && !last.text.endsWith(" ") && !item.text.startsWith(" ");
          last.text += (needsSpace ? " " : "") + item.text;
        }
        previousEnd = item.x + item.width;
      }
      const size = Math.max(...ordered.map((item) => item.size));
      const trimmed = cells.map((cell) => ({ text: cell.text.trim(), x: cell.x })).filter((cell) => cell.text.length > 0);
      return { text: trimmed.map((cell) => cell.text).join(" "), cells: trimmed, x: ordered[0].x, y: ordered[0].y, size };
    })
    .filter((line) => line.text.length > 0);
}

export async function convertImageFormat(file: Blob, format: ImageFormat, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  if (format === "jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvasToBlob(canvas, format, quality);
}

export async function compressImage(
  file: Blob,
  format: "jpeg" | "webp",
  quality: number,
  maxDimension: number
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const ratio = maxDimension > 0 ? Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height)) : 1;
  const canvas = createCanvas(Math.max(1, Math.round(bitmap.width * ratio)), Math.max(1, Math.round(bitmap.height * ratio)));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  if (format === "jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvasToBlob(canvas, format, quality);
}

export async function mergeImages(
  images: Blob[],
  direction: "vertical" | "horizontal",
  gap: number,
  background: string
): Promise<Blob> {
  const bitmaps = await Promise.all(images.map((image) => createImageBitmap(image)));
  const vertical = direction === "vertical";
  const crossSize = Math.max(...bitmaps.map((bitmap) => (vertical ? bitmap.width : bitmap.height)));
  const mainSize = bitmaps.reduce((total, bitmap) => total + (vertical ? bitmap.height : bitmap.width), 0) + gap * (bitmaps.length - 1);
  const canvas = createCanvas(vertical ? crossSize : mainSize, vertical ? mainSize : crossSize);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  let offset = 0;
  for (const bitmap of bitmaps) {
    if (vertical) {
      context.drawImage(bitmap, Math.round((crossSize - bitmap.width) / 2), offset);
      offset += bitmap.height + gap;
    } else {
      context.drawImage(bitmap, offset, Math.round((crossSize - bitmap.height) / 2));
      offset += bitmap.width + gap;
    }
    bitmap.close();
  }
  return canvasToBlob(canvas, "png");
}

export async function addImageTextWatermark(
  file: Blob,
  options: { text: string; opacity: number; rotationDegrees: number }
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.drawImage(bitmap, 0, 0);
  const fontSize = Math.max(16, Math.round(bitmap.width / 12));
  context.globalAlpha = options.opacity;
  context.fillStyle = "#ffffff";
  context.strokeStyle = "#1e293b";
  context.lineWidth = Math.max(1, fontSize / 18);
  context.lineJoin = "round";
  context.font = `700 ${fontSize}px system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((options.rotationDegrees * Math.PI) / 180);
  context.strokeText(options.text, 0, 0);
  context.fillText(options.text, 0, 0);
  bitmap.close();
  return canvasToBlob(canvas, "png");
}

export async function enhanceImage(
  file: Blob,
  options: { contrast: number; saturation: number; brightness: number; sharpen: boolean }
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const frame = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = frame;
  for (let index = 0; index < data.length; index += 4) {
    const gray = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    for (let channel = 0; channel < 3; channel += 1) {
      const saturated = gray + (data[index + channel] - gray) * options.saturation;
      const contrasted = (saturated - 128) * options.contrast + 128;
      data[index + channel] = Math.min(255, Math.max(0, contrasted * options.brightness));
    }
  }
  context.putImageData(frame, 0, 0);
  if (options.sharpen) applySharpen(context, canvas.width, canvas.height);
  return canvasToBlob(canvas, "png");
}

function applySharpen(context: CanvasRenderingContext2D, width: number, height: number): void {
  const source = context.getImageData(0, 0, width, height);
  const output = context.createImageData(width, height);
  output.data.set(source.data);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const center = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value =
          5 * source.data[center + channel] -
          source.data[center - 4 + channel] -
          source.data[center + 4 + channel] -
          source.data[center - width * 4 + channel] -
          source.data[center + width * 4 + channel];
        output.data[center + channel] = Math.min(255, Math.max(0, value));
      }
    }
  }
  context.putImageData(output, 0, 0);
}

export async function applyScanFilter(file: Blob, filter: "original" | "document" | "blackwhite"): Promise<Blob> {
  if (filter === "original") return file;
  const bitmap = await createImageBitmap(file);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const frame = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = frame;
  const gray = new Uint8Array(data.length / 4);
  const histogram = new Array<number>(256).fill(0);
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const value = Math.round(0.299 * data[pixel * 4] + 0.587 * data[pixel * 4 + 1] + 0.114 * data[pixel * 4 + 2]);
    gray[pixel] = value;
    histogram[value] += 1;
  }
  const lowCut = percentileValue(histogram, gray.length, 0.02);
  const highCut = Math.max(lowCut + 1, percentileValue(histogram, gray.length, 0.9));
  const threshold = otsuThreshold(histogram, gray.length);
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const stretched = Math.min(255, Math.max(0, ((gray[pixel] - lowCut) / (highCut - lowCut)) * 255));
    const value = filter === "blackwhite" ? (gray[pixel] > threshold ? 255 : 0) : stretched;
    data[pixel * 4] = value;
    data[pixel * 4 + 1] = value;
    data[pixel * 4 + 2] = value;
  }
  context.putImageData(frame, 0, 0);
  return canvasToBlob(canvas, "png");
}

function percentileValue(histogram: number[], total: number, fraction: number): number {
  let seen = 0;
  for (let value = 0; value < 256; value += 1) {
    seen += histogram[value];
    if (seen >= total * fraction) return value;
  }
  return 255;
}

function otsuThreshold(histogram: number[], total: number): number {
  let sum = 0;
  for (let value = 0; value < 256; value += 1) sum += value * histogram[value];
  let backgroundWeight = 0;
  let backgroundSum = 0;
  let best = 0;
  let threshold = 127;
  for (let value = 0; value < 256; value += 1) {
    backgroundWeight += histogram[value];
    if (backgroundWeight === 0) continue;
    const foregroundWeight = total - backgroundWeight;
    if (foregroundWeight === 0) break;
    backgroundSum += value * histogram[value];
    const difference = backgroundSum / backgroundWeight - (sum - backgroundSum) / foregroundWeight;
    const variance = backgroundWeight * foregroundWeight * difference * difference;
    if (variance > best) {
      best = variance;
      threshold = value;
    }
  }
  return threshold;
}

export interface OcrWord {
  text: string;
  x0: number;
  x1: number;
}

export interface OcrLine {
  text: string;
  height: number;
  words: OcrWord[];
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
}

export async function recognizeImage(
  file: Blob,
  language: string,
  onProgress?: (fraction: number) => void
): Promise<OcrResult> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(language, 1, {
    logger: (message) => {
      if (message.status === "recognizing text") onProgress?.(message.progress);
    }
  });
  try {
    const { data } = await worker.recognize(file);
    return {
      text: data.text,
      lines: data.lines.map((line) => ({
        text: line.text,
        height: line.bbox.y1 - line.bbox.y0,
        words: line.words.map((word) => ({ text: word.text, x0: word.bbox.x0, x1: word.bbox.x1 }))
      }))
    };
  } finally {
    await worker.terminate();
  }
}

export async function generateQrCode(options: QrOptions, format: "png" | "svg"): Promise<Blob> {
  const settings = {
    width: options.size,
    margin: options.margin,
    errorCorrectionLevel: options.correction,
    color: { dark: options.darkColor, light: options.lightColor }
  } as const;
  if (format === "svg") {
    const markup = await QRCode.toString(options.text, { ...settings, type: "svg" });
    return new Blob([markup], { type: "image/svg+xml" });
  }
  const dataUrl = await QRCode.toDataURL(options.text, settings);
  return (await fetch(dataUrl)).blob();
}

export async function stampPdfAnnotations(
  file: Blob,
  annotations: PdfAnnotation[],
  projectors: Map<number, PageProjector>
): Promise<Blob> {
  const document = await loadPdf(file);
  const fontCache = new Map<string, PDFFont>();
  const fontFor = async (key: string) => {
    const cached = fontCache.get(key);
    if (cached) return cached;
    const embedded = await document.embedFont(StandardFonts[key as keyof typeof StandardFonts]);
    fontCache.set(key, embedded);
    return embedded;
  };
  for (const annotation of annotations) {
    const projector = projectors.get(annotation.page);
    if (!projector) continue;
    const page = document.getPage(annotation.page - 1);
    if (annotation.kind === "text") {
      const font = await fontFor(annotation.fontKey);
      const lines = annotation.text.split("\n");
      lines.forEach((line, index) => {
        const [x, y] = projector.project(
          annotation.x,
          annotation.y + annotation.size * projector.scale * (0.85 + index * 1.2)
        );
        page.drawText(toWinAnsi(font, line), { x, y, size: annotation.size, font, color: hexToRgb(annotation.color) });
      });
      continue;
    }
    const [x1, y1] = projector.project(annotation.x, annotation.y);
    const [x2, y2] = projector.project(annotation.x + annotation.width, annotation.y + annotation.height);
    const box = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
    if (annotation.kind === "rect") {
      page.drawRectangle({ ...box, color: hexToRgb(annotation.color), opacity: annotation.opacity, borderWidth: 0 });
    } else {
      const image =
        annotation.mime === "image/png" ? await document.embedPng(annotation.bytes) : await document.embedJpg(annotation.bytes);
      page.drawImage(image, box);
    }
  }
  return toPdfBlob(await document.save());
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function zipBlobs(entries: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const archive = new JSZip();
  const used = new Map<string, number>();
  entries.forEach(({ name, blob }) => {
    const count = used.get(name) ?? 0;
    used.set(name, count + 1);
    const dot = name.lastIndexOf(".");
    const unique = count === 0 || dot < 0 ? name : `${name.slice(0, dot)}-${count}${name.slice(dot)}`;
    archive.file(unique, blob);
  });
  return archive.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, format: ImageFormat, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`Your browser cannot encode ${format.toUpperCase()} images.`))),
      mimeTypeByFormat[format],
      quality
    );
  });
}
