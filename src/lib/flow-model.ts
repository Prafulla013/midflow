import { baseName, extensionOf } from "./format";
import type { OptionValues, ProcessorId } from "./types";

export type FlowKind = "convert" | "merge" | "split" | "shrink" | "refine" | "generate";

export interface FlowPlan {
  kind: FlowKind;
  inputs: string[];
  outputs: string[];
}

interface Rule {
  kind: FlowKind;
  outputs: (name: string, values: OptionValues, count: number) => string[];
}

const single = (suffix: string, extension?: string) => (name: string): string[] => [`${baseName(name)}${suffix}.${extension ?? (extensionOf(name) || "file")}`];
const fixed = (...names: string[]) => () => names;
const pages = (extension: string) => (name: string): string[] => [1, 2, 3].map((page) => `${baseName(name)}-page-${page}.${extension}`);
const imageExtension = (values: OptionValues): string => (values.format === "jpeg" ? "jpg" : String(values.format ?? "png"));

const rules: Partial<Record<ProcessorId, Rule>> = {
  mergePdf: { kind: "merge", outputs: fixed("merged.pdf") },
  mergeImages: { kind: "merge", outputs: fixed("merged.png") },
  splitPdf: { kind: "split", outputs: (name) => [1, 2, 3].map((part) => `${baseName(name)}-part-${part}.pdf`) },
  vocalRemover: { kind: "split", outputs: (name) => [`${baseName(name)}-instrumental.wav`, `${baseName(name)}-vocals.wav`] },
  pdfToPng: { kind: "split", outputs: pages("png") },
  pdfToJpg: { kind: "split", outputs: pages("jpg") },
  compressPdf: { kind: "shrink", outputs: single("-compressed", "pdf") },
  compressImages: { kind: "shrink", outputs: (name, values) => [`${baseName(name)}-compressed.${values.format === "jpeg" ? "jpg" : "webp"}`] },
  compressVideo: { kind: "shrink", outputs: single("-compressed", "mp4") },
  deletePages: { kind: "refine", outputs: single("-trimmed", "pdf") },
  cropPdf: { kind: "refine", outputs: single("-cropped", "pdf") },
  unlockPdf: { kind: "refine", outputs: single("-unlocked", "pdf") },
  rotatePdf: { kind: "refine", outputs: single("-rotated", "pdf") },
  watermarkPdf: { kind: "refine", outputs: single("-watermarked", "pdf") },
  removeWatermarkPdf: { kind: "refine", outputs: single("-clean", "pdf") },
  watermarkImage: { kind: "refine", outputs: single("-watermarked", "png") },
  enhanceImage: { kind: "refine", outputs: single("-enhanced", "png") },
  noiseRemover: { kind: "refine", outputs: single("-clean", "wav") },
  wordToPdf: { kind: "convert", outputs: single("", "pdf") },
  excelToPdf: { kind: "convert", outputs: single("", "pdf") },
  pptxToPdf: { kind: "convert", outputs: single("", "pdf") },
  rtfToPdf: { kind: "convert", outputs: single("", "pdf") },
  htmlToPdf: { kind: "convert", outputs: single("", "pdf") },
  epubToPdf: { kind: "convert", outputs: single("", "pdf") },
  imagesToPdf: { kind: "convert", outputs: fixed("images.pdf") },
  scanToPdf: { kind: "convert", outputs: fixed("scan.pdf") },
  pdfToWord: { kind: "convert", outputs: single("", "docx") },
  pdfToExcel: { kind: "convert", outputs: single("", "xlsx") },
  pdfToPptx: { kind: "convert", outputs: single("", "pptx") },
  pdfToRtf: { kind: "convert", outputs: single("", "rtf") },
  pdfToHtml: { kind: "convert", outputs: single("", "html") },
  pdfToEpub: { kind: "convert", outputs: single("", "epub") },
  imageToExcel: { kind: "convert", outputs: single("", "xlsx") },
  imageToText: { kind: "convert", outputs: single("", "txt") },
  convertImage: { kind: "convert", outputs: (name, values) => [`${baseName(name)}.${imageExtension(values)}`] },
  convertToAudio: { kind: "convert", outputs: (name, values) => [`${baseName(name)}.${values.format === "aac" ? "m4a" : String(values.format ?? "mp3")}`] },
  convertToVideo: { kind: "convert", outputs: (name, values) => [`${baseName(name)}.${String(values.format ?? "mp4")}`] },
  videoToGif: { kind: "convert", outputs: single("", "gif") },
  transcribeAudio: { kind: "convert", outputs: single("", "txt") },
  transcribeVideo: { kind: "convert", outputs: single("", "txt") },
  translatePdf: { kind: "convert", outputs: (name, values) => [`${baseName(name)}-${String(values.target ?? "en")}.pdf`] },
  youtubeTranscript: { kind: "generate", outputs: fixed("transcript.txt") },
  textToSpeech: { kind: "generate", outputs: fixed("speech.wav") },
  musicGenerator: { kind: "generate", outputs: fixed("music.wav") },
  qrCode: { kind: "generate", outputs: (_, values) => [`qr-code.${String(values.format ?? "png")}`] }
};

export function shortName(name: string, max = 18): string {
  if (name.length <= max) return name;
  const extension = extensionOf(name);
  const tail = extension ? `.${extension}` : "";
  const keep = Math.max(3, max - tail.length - 1);
  return `${name.slice(0, keep)}…${tail}`;
}

export function planFlow(processor: ProcessorId | undefined, values: OptionValues, fileNames: string[], text: string): FlowPlan {
  const rule = (processor && rules[processor]) || { kind: "convert" as FlowKind, outputs: single("-result") };
  const textSnippet = text.trim().replace(/\s+/g, " ");
  const sources = fileNames.length > 0 ? fileNames : [textSnippet ? `“${textSnippet.slice(0, 14)}”` : "input"];
  const outputs = rule.outputs(fileNames[0] ?? "result", values, fileNames.length);
  const kind: FlowKind = rule.kind === "merge" && fileNames.length < 2 ? "convert" : rule.kind;
  return { kind, inputs: sources.slice(0, 4).map((name) => shortName(name)), outputs: outputs.slice(0, 4).map((name) => shortName(name)) };
}
