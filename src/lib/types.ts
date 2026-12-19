export type StandardFontKey =
  | "Helvetica"
  | "HelveticaBold"
  | "HelveticaOblique"
  | "HelveticaBoldOblique"
  | "TimesRoman"
  | "TimesRomanBold"
  | "TimesRomanItalic"
  | "TimesRomanBoldItalic"
  | "Courier"
  | "CourierBold"
  | "CourierOblique"
  | "CourierBoldOblique";

export type OptionValue = string | number | boolean;
export type OptionValues = Record<string, OptionValue>;

interface FieldBase {
  name: string;
  label: string;
  hint?: string;
  showWhen?: { name: string; equals: OptionValue };
}

export type OptionField =
  | (FieldBase & { kind: "number"; defaultValue: number; min?: number; max?: number; step?: number })
  | (FieldBase & { kind: "range"; defaultValue: number; min: number; max: number; step: number })
  | (FieldBase & { kind: "text"; defaultValue: string; placeholder?: string })
  | (FieldBase & { kind: "password"; defaultValue: string })
  | (FieldBase & { kind: "select"; defaultValue: string; choices: { value: string; label: string }[] })
  | (FieldBase & { kind: "checkbox"; defaultValue: boolean })
  | (FieldBase & { kind: "color"; defaultValue: string });

export type ToolCategory = "pdf" | "convert" | "image" | "media" | "translate";
export type ToolExecution = "browser" | "server";
export type InputMode = "files" | "text" | "pdf-editor" | "pdf-signer";

export type ProcessorId =
  | "mergePdf"
  | "splitPdf"
  | "compressPdf"
  | "deletePages"
  | "cropPdf"
  | "unlockPdf"
  | "rotatePdf"
  | "watermarkPdf"
  | "removeWatermarkPdf"
  | "wordToPdf"
  | "excelToPdf"
  | "pptxToPdf"
  | "rtfToPdf"
  | "htmlToPdf"
  | "epubToPdf"
  | "imagesToPdf"
  | "scanToPdf"
  | "pdfToWord"
  | "pdfToExcel"
  | "pdfToPptx"
  | "pdfToRtf"
  | "pdfToHtml"
  | "pdfToEpub"
  | "pdfToPng"
  | "pdfToJpg"
  | "imageToExcel"
  | "mergeImages"
  | "compressImages"
  | "imageToText"
  | "watermarkImage"
  | "enhanceImage"
  | "convertImage"
  | "convertToAudio"
  | "convertToVideo"
  | "compressVideo"
  | "videoToGif"
  | "transcribeAudio"
  | "transcribeVideo"
  | "youtubeTranscript"
  | "vocalRemover"
  | "noiseRemover"
  | "textToSpeech"
  | "musicGenerator"
  | "translatePdf"
  | "qrCode";

export interface ToolDefinition {
  slug: string;
  title: string;
  summary: string;
  category: ToolCategory;
  execution: ToolExecution;
  input: InputMode;
  processor?: ProcessorId;
  accept?: string;
  multiple?: boolean;
  sortable?: boolean;
  capture?: boolean;
  minFiles?: number;
  actionLabel: string;
  options: OptionField[];
  textLabel?: string;
  textPlaceholder?: string;
  textRows?: number;
  showMetadata?: boolean;
  modelNote?: string;
}

export interface ToolOutput {
  name: string;
  blob?: Blob;
  url?: string;
  text?: string;
  note?: string;
}

export interface ProcessorInput {
  files: File[];
  text: string;
}

export interface ProcessorContext {
  report: (fraction: number, label?: string) => void;
  signal: AbortSignal;
}

export type Processor = (
  input: ProcessorInput,
  options: OptionValues,
  context: ProcessorContext
) => Promise<ToolOutput[]>;

export interface TextCell {
  text: string;
  x: number;
}

export interface TextLine {
  text: string;
  cells: TextCell[];
  x: number;
  y: number;
  size: number;
}

export interface PdfPageText {
  pageNumber: number;
  width: number;
  height: number;
  lines: TextLine[];
}

export type PdfAnnotation =
  | { id: string; kind: "text"; page: number; x: number; y: number; text: string; size: number; color: string; fontKey: StandardFontKey }
  | { id: string; kind: "rect"; page: number; x: number; y: number; width: number; height: number; color: string; opacity: number }
  | {
      id: string;
      kind: "image";
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
      bytes: Uint8Array;
      mime: "image/png" | "image/jpeg";
      previewUrl: string;
    };

export interface PageProjector {
  scale: number;
  project: (x: number, y: number) => [number, number];
}

export interface Block {
  kind: "heading" | "paragraph" | "bullet" | "pagebreak";
  text?: string;
  level?: 1 | 2 | 3;
}

export interface Sheet {
  name: string;
  rows: (string | number)[][];
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}
