import { sourceLanguageChoices, targetLanguageChoices } from "./languages";
import type { OptionField, ToolCategory, ToolDefinition } from "./types";

const PDF = "application/pdf,.pdf";
const IMAGES = "image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp";
const VIDEO = "video/*,.mp4,.mov,.mkv,.webm,.avi,.m4v";
const AUDIO = "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac";

export interface Category {
  id: ToolCategory;
  title: string;
  short: string;
  blurb: string;
}

export const categories: Category[] = [
  { id: "pdf", title: "PDF tools", short: "PDF", blurb: "Edit, organize, secure and shrink PDF files." },
  { id: "convert", title: "Convert documents", short: "Convert", blurb: "Move between PDF, Office, EPUB, HTML and RTF." },
  { id: "image", title: "Image tools", short: "Images", blurb: "Merge, compress, scan, enhance and read text from images." },
  { id: "media", title: "Video, audio and AI", short: "Media & AI", blurb: "Convert, compress, transcribe and clean up media." },
  { id: "translate", title: "Translate and QR", short: "Translate & QR", blurb: "Translate whole PDFs and generate QR codes." }
];

export const featuredSlugs = ["edit-pdf", "merge-pdf", "compress-pdf", "pdf-to-word", "sign-pdf"];

export const quickLinks = ["merge-pdf", "compress-pdf", "edit-pdf", "pdf-to-word", "jpg-to-pdf", "translate-pdf"];

const pageRanges = (label: string, defaultValue = ""): OptionField => ({
  kind: "text",
  name: "ranges",
  label,
  defaultValue,
  placeholder: "1-3, 5, 8-10"
});

const outputQuality: OptionField = {
  kind: "range",
  name: "quality",
  label: "Quality",
  defaultValue: 90,
  min: 40,
  max: 100,
  step: 5
};

const ocrLanguage: OptionField = {
  kind: "select",
  name: "language",
  label: "Text language",
  defaultValue: "eng",
  choices: [
    { value: "eng", label: "English" },
    { value: "deu", label: "German" },
    { value: "spa", label: "Spanish" },
    { value: "fra", label: "French" },
    { value: "ita", label: "Italian" },
    { value: "por", label: "Portuguese" },
    { value: "rus", label: "Russian" },
    { value: "ara", label: "Arabic" },
    { value: "hin", label: "Hindi" },
    { value: "nep", label: "Nepali" },
    { value: "chi_sim", label: "Chinese (Simplified)" },
    { value: "jpn", label: "Japanese" },
    { value: "kor", label: "Korean" }
  ]
};

const transcriptionLanguage: OptionField = {
  kind: "select",
  name: "language",
  label: "Spoken language",
  defaultValue: "auto",
  choices: sourceLanguageChoices
};

function translationTool(slug: string, title: string, source: string, target: string): ToolDefinition {
  return {
    slug,
    title,
    summary: "Translate every page of a PDF and download the result as PDF and plain text.",
    category: "translate",
    execution: "browser",
    modelNote: "The first run downloads a translation model (about 100 MB for English with German, Spanish or French, about 600 MB for other pairs). It is kept in your browser afterwards.",
    input: "files",
    accept: PDF,
    processor: "translatePdf",
    actionLabel: "Translate PDF",
    showMetadata: true,
    options: [
      { kind: "select", name: "source", label: "From", defaultValue: source, choices: sourceLanguageChoices },
      { kind: "select", name: "target", label: "To", defaultValue: target, choices: targetLanguageChoices }
    ]
  };
}

export const tools: ToolDefinition[] = [
  {
    slug: "edit-pdf",
    title: "Edit PDF",
    summary: "Click any text in your PDF and rewrite it in the original font. Add text, images, highlights and whiteout boxes too.",
    category: "pdf",
    execution: "browser",
    input: "pdf-editor",
    accept: PDF,
    actionLabel: "Open editor",
    options: []
  },
  {
    slug: "merge-pdf",
    title: "Merge PDF",
    summary: "Combine several PDF files into one document in the order you choose.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    multiple: true,
    sortable: true,
    minFiles: 2,
    processor: "mergePdf",
    actionLabel: "Merge PDFs",
    options: []
  },
  {
    slug: "split-pdf",
    title: "Split PDF",
    summary: "Separate one PDF into several files by page range, fixed size or single pages.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "splitPdf",
    actionLabel: "Split PDF",
    options: [
      {
        kind: "select",
        name: "mode",
        label: "Split method",
        defaultValue: "ranges",
        choices: [
          { value: "ranges", label: "One file per page range" },
          { value: "extract", label: "Extract selected pages into one file" },
          { value: "every", label: "Every N pages" },
          { value: "single", label: "Every page separately" }
        ]
      },
      { ...pageRanges("Page ranges", "1-3, 4-6"), showWhen: { name: "mode", equals: "ranges" } },
      { ...pageRanges("Pages to extract", "1-3"), showWhen: { name: "mode", equals: "extract" } },
      { kind: "number", name: "everyN", label: "Pages per file", defaultValue: 2, min: 1, max: 500, step: 1, showWhen: { name: "mode", equals: "every" } }
    ]
  },
  {
    slug: "compress-pdf",
    title: "Compress PDF",
    summary: "Reduce PDF file size. Stronger levels re-render pages as optimized images.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "compressPdf",
    actionLabel: "Compress PDF",
    options: [
      {
        kind: "select",
        name: "level",
        label: "Compression level",
        defaultValue: "balanced",
        choices: [
          { value: "lossless", label: "Light (keeps text and vectors)" },
          { value: "balanced", label: "Balanced" },
          { value: "strong", label: "Strong" },
          { value: "extreme", label: "Smallest file" }
        ]
      }
    ]
  },
  {
    slug: "delete-pages",
    title: "Delete PDF pages",
    summary: "Remove the pages you do not need and keep the rest.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "deletePages",
    actionLabel: "Delete pages",
    options: [pageRanges("Pages to delete", "2")]
  },
  {
    slug: "rotate-pdf",
    title: "Rotate PDF",
    summary: "Turn all pages, or only selected pages, by 90, 180 or 270 degrees.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "rotatePdf",
    actionLabel: "Rotate PDF",
    options: [
      {
        kind: "select",
        name: "angle",
        label: "Rotation",
        defaultValue: "90",
        choices: [
          { value: "90", label: "90° clockwise" },
          { value: "180", label: "180°" },
          { value: "270", label: "90° counterclockwise" }
        ]
      },
      { ...pageRanges("Pages (empty for all)"), hint: "Leave empty to rotate every page." }
    ]
  },
  {
    slug: "crop-pdf",
    title: "Crop PDF",
    summary: "Trim margins from every page by percentage.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "cropPdf",
    actionLabel: "Crop PDF",
    options: [
      { kind: "range", name: "top", label: "Top margin (%)", defaultValue: 5, min: 0, max: 45, step: 1 },
      { kind: "range", name: "bottom", label: "Bottom margin (%)", defaultValue: 5, min: 0, max: 45, step: 1 },
      { kind: "range", name: "left", label: "Left margin (%)", defaultValue: 5, min: 0, max: 45, step: 1 },
      { kind: "range", name: "right", label: "Right margin (%)", defaultValue: 5, min: 0, max: 45, step: 1 }
    ]
  },
  {
    slug: "unlock-pdf",
    title: "Unlock PDF",
    summary: "Remove a password or editing restrictions. Pages are rebuilt with searchable text.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "unlockPdf",
    actionLabel: "Unlock PDF",
    options: [
      { kind: "password", name: "password", label: "Password (if the file asks for one)", defaultValue: "" },
      { kind: "range", name: "scale", label: "Page resolution", defaultValue: 2, min: 1, max: 3, step: 0.5 }
    ]
  },
  {
    slug: "sign-pdf",
    title: "Sign PDF",
    summary: "Draw or type your signature and place it anywhere on the document.",
    category: "pdf",
    execution: "browser",
    input: "pdf-signer",
    accept: PDF,
    actionLabel: "Open signer",
    options: []
  },
  {
    slug: "watermark-pdf",
    title: "Add watermark to PDF",
    summary: "Stamp a text watermark in the center of each page or tiled across it.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "watermarkPdf",
    actionLabel: "Add watermark",
    options: [
      { kind: "text", name: "text", label: "Watermark text", defaultValue: "CONFIDENTIAL" },
      { kind: "number", name: "fontSize", label: "Font size", defaultValue: 56, min: 8, max: 200, step: 2 },
      { kind: "range", name: "opacity", label: "Opacity", defaultValue: 0.25, min: 0.05, max: 1, step: 0.05 },
      { kind: "range", name: "rotation", label: "Rotation (degrees)", defaultValue: 35, min: 0, max: 90, step: 5 },
      {
        kind: "select",
        name: "layout",
        label: "Layout",
        defaultValue: "center",
        choices: [
          { value: "center", label: "Centered" },
          { value: "tile", label: "Tiled" }
        ]
      }
    ]
  },
  {
    slug: "remove-watermark-pdf",
    title: "Remove watermark from PDF",
    summary: "Delete text watermarks by matching their text, and strip watermark annotations.",
    category: "pdf",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "removeWatermarkPdf",
    actionLabel: "Remove watermark",
    options: [
      { kind: "text", name: "text", label: "Watermark text to remove", defaultValue: "", placeholder: "CONFIDENTIAL" },
      { kind: "checkbox", name: "annotations", label: "Also remove watermark annotations", defaultValue: true }
    ]
  },

  {
    slug: "word-to-pdf",
    title: "Word to PDF",
    summary: "Turn DOCX documents into PDF with headings, lists and paragraphs preserved.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    multiple: true,
    processor: "wordToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "excel-to-pdf",
    title: "Excel to PDF",
    summary: "Print XLSX sheets as tables in a landscape PDF.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    multiple: true,
    processor: "excelToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "pptx-to-pdf",
    title: "PPTX to PDF",
    summary: "Export slide text from PowerPoint decks to a landscape PDF.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    multiple: true,
    processor: "pptxToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "rtf-to-pdf",
    title: "RTF to PDF",
    summary: "Convert Rich Text Format files to PDF.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".rtf,application/rtf,text/rtf",
    multiple: true,
    processor: "rtfToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "html-to-pdf",
    title: "HTML to PDF",
    summary: "Convert saved HTML pages to PDF with headings, lists and tables as text.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".html,.htm,text/html",
    multiple: true,
    processor: "htmlToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "epub-to-pdf",
    title: "EPUB to PDF",
    summary: "Convert e-books to PDF in reading order.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: ".epub,application/epub+zip",
    multiple: true,
    processor: "epubToPdf",
    actionLabel: "Convert to PDF",
    options: []
  },
  {
    slug: "jpg-to-pdf",
    title: "JPG to PDF",
    summary: "Combine JPG photos into one PDF.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: "image/jpeg,.jpg,.jpeg",
    multiple: true,
    sortable: true,
    processor: "imagesToPdf",
    actionLabel: "Create PDF",
    options: [
      {
        kind: "select",
        name: "pageSize",
        label: "Page size",
        defaultValue: "a4",
        choices: [
          { value: "a4", label: "A4 with margins" },
          { value: "original", label: "Match image size" }
        ]
      }
    ]
  },
  {
    slug: "png-to-pdf",
    title: "PNG to PDF",
    summary: "Combine PNG images into one PDF.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: "image/png,.png",
    multiple: true,
    sortable: true,
    processor: "imagesToPdf",
    actionLabel: "Create PDF",
    options: [
      {
        kind: "select",
        name: "pageSize",
        label: "Page size",
        defaultValue: "a4",
        choices: [
          { value: "a4", label: "A4 with margins" },
          { value: "original", label: "Match image size" }
        ]
      }
    ]
  },
  {
    slug: "pdf-to-word",
    title: "PDF to Word",
    summary: "Extract text and headings from a PDF into an editable DOCX.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToWord",
    actionLabel: "Convert to Word",
    options: []
  },
  {
    slug: "pdf-to-excel",
    title: "PDF to Excel",
    summary: "Detect columns in PDF text and export each page as a worksheet.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToExcel",
    actionLabel: "Convert to Excel",
    options: []
  },
  {
    slug: "pdf-to-pptx",
    title: "PDF to PPTX",
    summary: "Turn every PDF page into a slide, with page text kept in speaker notes.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToPptx",
    actionLabel: "Convert to PowerPoint",
    options: []
  },
  {
    slug: "pdf-to-rtf",
    title: "PDF to RTF",
    summary: "Export PDF text as a Rich Text Format document.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToRtf",
    actionLabel: "Convert to RTF",
    options: []
  },
  {
    slug: "pdf-to-html",
    title: "PDF to HTML",
    summary: "Export PDF text as a clean, standalone HTML page.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToHtml",
    actionLabel: "Convert to HTML",
    options: []
  },
  {
    slug: "pdf-to-epub",
    title: "PDF to EPUB",
    summary: "Create a reflowable EPUB e-book from PDF text.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToEpub",
    actionLabel: "Convert to EPUB",
    options: [{ kind: "text", name: "title", label: "Book title (optional)", defaultValue: "" }]
  },
  {
    slug: "pdf-to-jpg",
    title: "PDF to JPG",
    summary: "Render every PDF page as a JPG image.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToJpg",
    actionLabel: "Convert to JPG",
    options: [
      {
        kind: "select",
        name: "dpi",
        label: "Resolution",
        defaultValue: "150",
        choices: [
          { value: "72", label: "72 DPI (screen)" },
          { value: "150", label: "150 DPI" },
          { value: "220", label: "220 DPI" },
          { value: "300", label: "300 DPI (print)" }
        ]
      },
      outputQuality
    ]
  },
  {
    slug: "pdf-to-png",
    title: "PDF to PNG",
    summary: "Render every PDF page as a lossless PNG image.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: PDF,
    processor: "pdfToPng",
    actionLabel: "Convert to PNG",
    options: [
      {
        kind: "select",
        name: "dpi",
        label: "Resolution",
        defaultValue: "150",
        choices: [
          { value: "72", label: "72 DPI (screen)" },
          { value: "150", label: "150 DPI" },
          { value: "220", label: "220 DPI" },
          { value: "300", label: "300 DPI (print)" }
        ]
      }
    ]
  },
  {
    slug: "image-to-excel",
    title: "Image to Excel",
    summary: "Read tables from JPG, JPEG or PNG images with OCR and export them to XLSX.",
    category: "convert",
    execution: "browser",
    input: "files",
    accept: "image/png,image/jpeg,.png,.jpg,.jpeg",
    multiple: true,
    processor: "imageToExcel",
    actionLabel: "Convert to Excel",
    options: [ocrLanguage]
  },

  {
    slug: "merge-images",
    title: "Merge images",
    summary: "Stack or line up several images into a single picture.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    sortable: true,
    minFiles: 2,
    processor: "mergeImages",
    actionLabel: "Merge images",
    options: [
      {
        kind: "select",
        name: "direction",
        label: "Direction",
        defaultValue: "vertical",
        choices: [
          { value: "vertical", label: "Top to bottom" },
          { value: "horizontal", label: "Left to right" }
        ]
      },
      { kind: "number", name: "gap", label: "Gap (px)", defaultValue: 0, min: 0, max: 200, step: 1 },
      { kind: "color", name: "background", label: "Background", defaultValue: "#ffffff" }
    ]
  },
  {
    slug: "compress-image",
    title: "Compress images",
    summary: "Shrink JPG, PNG and WEBP files while keeping them sharp.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    processor: "compressImages",
    actionLabel: "Compress images",
    options: [
      {
        kind: "select",
        name: "format",
        label: "Output format",
        defaultValue: "webp",
        choices: [
          { value: "webp", label: "WEBP (smallest)" },
          { value: "jpeg", label: "JPG (most compatible)" }
        ]
      },
      { ...outputQuality, defaultValue: 75 },
      { kind: "number", name: "maxDimension", label: "Longest side in pixels (0 keeps original)", defaultValue: 0, min: 0, max: 10000, step: 50 }
    ]
  },
  {
    slug: "scan-to-pdf",
    title: "Scan to PDF",
    summary: "Photograph or upload paper documents and turn them into a clean PDF.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    sortable: true,
    capture: true,
    processor: "scanToPdf",
    actionLabel: "Create PDF",
    options: [
      {
        kind: "select",
        name: "filter",
        label: "Scan filter",
        defaultValue: "document",
        choices: [
          { value: "original", label: "Original colors" },
          { value: "document", label: "Document (grayscale, boosted contrast)" },
          { value: "blackwhite", label: "Black and white" }
        ]
      }
    ]
  },
  {
    slug: "image-to-text",
    title: "Image to text (OCR)",
    summary: "Extract editable text from photos and screenshots.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    processor: "imageToText",
    actionLabel: "Extract text",
    options: [ocrLanguage]
  },
  {
    slug: "watermark-image",
    title: "Add watermark to image",
    summary: "Stamp text across your pictures before sharing them.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    processor: "watermarkImage",
    actionLabel: "Add watermark",
    options: [
      { kind: "text", name: "text", label: "Watermark text", defaultValue: "© Your name" },
      { kind: "range", name: "opacity", label: "Opacity", defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 },
      { kind: "range", name: "rotation", label: "Rotation (degrees)", defaultValue: -25, min: -90, max: 90, step: 5 }
    ]
  },
  {
    slug: "enhance-image",
    title: "Enhance image",
    summary: "Improve contrast, color and sharpness in one pass.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    processor: "enhanceImage",
    actionLabel: "Enhance images",
    options: [
      { kind: "range", name: "contrast", label: "Contrast", defaultValue: 1.12, min: 0.6, max: 1.8, step: 0.02 },
      { kind: "range", name: "saturation", label: "Color intensity", defaultValue: 1.1, min: 0, max: 2, step: 0.05 },
      { kind: "range", name: "brightness", label: "Brightness", defaultValue: 1.03, min: 0.6, max: 1.5, step: 0.01 },
      { kind: "checkbox", name: "sharpen", label: "Sharpen details", defaultValue: true }
    ]
  },
  {
    slug: "convert-image",
    title: "Convert image format",
    summary: "Switch between JPG, PNG and WEBP.",
    category: "image",
    execution: "browser",
    input: "files",
    accept: IMAGES,
    multiple: true,
    processor: "convertImage",
    actionLabel: "Convert images",
    options: [
      {
        kind: "select",
        name: "format",
        label: "Convert to",
        defaultValue: "png",
        choices: [
          { value: "png", label: "PNG" },
          { value: "jpeg", label: "JPG" },
          { value: "webp", label: "WEBP" }
        ]
      },
      outputQuality
    ]
  },

  {
    slug: "convert-to-audio",
    title: "Convert to audio",
    summary: "Extract or convert sound from audio and video files into MP3, WAV, AAC, OGG or FLAC.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: `${AUDIO},${VIDEO}`,
    multiple: true,
    processor: "convertToAudio",
    actionLabel: "Convert to audio",
    options: [
      {
        kind: "select",
        name: "format",
        label: "Format",
        defaultValue: "mp3",
        choices: [
          { value: "mp3", label: "MP3" },
          { value: "wav", label: "WAV" },
          { value: "aac", label: "AAC" },
          { value: "ogg", label: "OGG" },
          { value: "flac", label: "FLAC" }
        ]
      },
      {
        kind: "select",
        name: "bitrate",
        label: "Bitrate",
        defaultValue: "192",
        choices: [
          { value: "96", label: "96 kbps" },
          { value: "128", label: "128 kbps" },
          { value: "192", label: "192 kbps" },
          { value: "320", label: "320 kbps" }
        ]
      }
    ]
  },
  {
    slug: "convert-to-video",
    title: "Convert to video",
    summary: "Turn video, audio or a still image into MP4, WEBM or MOV.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: `${VIDEO},${AUDIO},${IMAGES}`,
    multiple: true,
    processor: "convertToVideo",
    actionLabel: "Convert to video",
    options: [
      {
        kind: "select",
        name: "format",
        label: "Format",
        defaultValue: "mp4",
        choices: [
          { value: "mp4", label: "MP4 (H.264)" },
          { value: "webm", label: "WEBM (VP8)" },
          { value: "mov", label: "MOV" }
        ]
      },
      { kind: "number", name: "imageSeconds", label: "Seconds shown for a still image", defaultValue: 5, min: 1, max: 600, step: 1 }
    ]
  },
  {
    slug: "compress-video",
    title: "Compress video",
    summary: "Make a video file smaller without leaving your browser.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: VIDEO,
    processor: "compressVideo",
    actionLabel: "Compress video",
    modelNote: "Large videos take a while because the work happens on your device.",
    options: [
      {
        kind: "select",
        name: "maxHeight",
        label: "Maximum height",
        defaultValue: "720",
        choices: [
          { value: "1080", label: "1080p" },
          { value: "720", label: "720p" },
          { value: "480", label: "480p" },
          { value: "360", label: "360p" }
        ]
      },
      { kind: "range", name: "crf", label: "Compression strength", defaultValue: 28, min: 20, max: 38, step: 1, hint: "Higher values make smaller files with lower quality." }
    ]
  },
  {
    slug: "mp4-to-gif",
    title: "MP4 to GIF",
    summary: "Create an animated GIF from an MP4 clip.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: "video/mp4,.mp4,.m4v",
    processor: "videoToGif",
    actionLabel: "Create GIF",
    options: [
      { kind: "number", name: "start", label: "Start (seconds)", defaultValue: 0, min: 0, max: 36000, step: 0.5 },
      { kind: "number", name: "duration", label: "Length (seconds)", defaultValue: 5, min: 1, max: 30, step: 0.5 },
      { kind: "range", name: "fps", label: "Frames per second", defaultValue: 12, min: 5, max: 24, step: 1 },
      { kind: "range", name: "width", label: "Width (px)", defaultValue: 480, min: 160, max: 960, step: 20 }
    ]
  },
  {
    slug: "video-to-gif",
    title: "Video to GIF",
    summary: "Create an animated GIF from MP4, MOV, WEBM and other video formats.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: VIDEO,
    processor: "videoToGif",
    actionLabel: "Create GIF",
    options: [
      { kind: "number", name: "start", label: "Start (seconds)", defaultValue: 0, min: 0, max: 36000, step: 0.5 },
      { kind: "number", name: "duration", label: "Length (seconds)", defaultValue: 5, min: 1, max: 30, step: 0.5 },
      { kind: "range", name: "fps", label: "Frames per second", defaultValue: 12, min: 5, max: 24, step: 1 },
      { kind: "range", name: "width", label: "Width (px)", defaultValue: 480, min: 160, max: 960, step: 20 }
    ]
  },
  {
    slug: "transcribe-audio",
    title: "Transcribe audio",
    summary: "Turn speech into text and SRT subtitles. The speech model runs in your browser.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: AUDIO,
    processor: "transcribeAudio",
    actionLabel: "Transcribe audio",
    modelNote: "The first run downloads a speech model (40 to 250 MB depending on accuracy). It is kept in your browser afterwards.",
    options: [
      {
        kind: "select",
        name: "model",
        label: "Accuracy",
        defaultValue: "Xenova/whisper-base",
        choices: [
          { value: "Xenova/whisper-tiny", label: "Fast (small download, rougher text)" },
          { value: "Xenova/whisper-base", label: "Balanced" },
          { value: "Xenova/whisper-small", label: "Accurate (larger download, slower)" }
        ]
      },
      transcriptionLanguage,
      { kind: "checkbox", name: "translate", label: "Translate speech to English", defaultValue: false }
    ]
  },
  {
    slug: "transcribe-video",
    title: "Transcribe video",
    summary: "Pull the speech out of a video and get text and SRT subtitles. Runs in your browser.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: VIDEO,
    processor: "transcribeVideo",
    actionLabel: "Transcribe video",
    modelNote: "The first run downloads a speech model (40 to 250 MB depending on accuracy). It is kept in your browser afterwards.",
    options: [
      {
        kind: "select",
        name: "model",
        label: "Accuracy",
        defaultValue: "Xenova/whisper-base",
        choices: [
          { value: "Xenova/whisper-tiny", label: "Fast (small download, rougher text)" },
          { value: "Xenova/whisper-base", label: "Balanced" },
          { value: "Xenova/whisper-small", label: "Accurate (larger download, slower)" }
        ]
      },
      transcriptionLanguage,
      { kind: "checkbox", name: "translate", label: "Translate speech to English", defaultValue: false }
    ]
  },
  {
    slug: "youtube-transcript",
    title: "YouTube transcript generator",
    summary: "Paste a YouTube link and get the captions as text and subtitles.",
    category: "media",
    execution: "server",
    input: "text",
    processor: "youtubeTranscript",
    actionLabel: "Get transcript",
    textLabel: "YouTube link",
    textPlaceholder: "https://www.youtube.com/watch?v=...",
    textRows: 1,
    options: [
      { kind: "text", name: "language", label: "Caption language code", defaultValue: "en", placeholder: "en" },
      { kind: "checkbox", name: "timestamps", label: "Include timestamps in the text", defaultValue: false }
    ]
  },
  {
    slug: "vocal-remover",
    title: "Vocal remover",
    summary: "Cut centered vocals out of a stereo song and get an instrumental. Works best on studio mixes.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: AUDIO,
    processor: "vocalRemover",
    actionLabel: "Remove vocals",
    modelNote: "This cancels sounds that sit in the middle of the stereo image, so results vary by song. It does not use AI.",
    options: [
      { kind: "checkbox", name: "keepLowEnd", label: "Keep bass and kick drum", defaultValue: true },
      { kind: "range", name: "cutoff", label: "Bass cutoff (Hz)", defaultValue: 150, min: 80, max: 300, step: 10, showWhen: { name: "keepLowEnd", equals: true } }
    ]
  },
  {
    slug: "noise-remover",
    title: "Noise remover",
    summary: "Reduce background hiss, hum and room noise in voice recordings.",
    category: "media",
    execution: "browser",
    input: "files",
    accept: `${AUDIO},${VIDEO}`,
    processor: "noiseRemover",
    actionLabel: "Remove noise",
    modelNote: "Uses a small neural noise filter built for speech. Music and other sounds may be reduced too.",
    options: [{ kind: "range", name: "strength", label: "Strength (%)", defaultValue: 100, min: 30, max: 100, step: 5 }]
  },
  {
    slug: "text-to-speech",
    title: "Text to speech",
    summary: "Turn written text into a natural-sounding voice recording. English voices.",
    category: "media",
    execution: "browser",
    input: "text",
    processor: "textToSpeech",
    actionLabel: "Generate speech",
    textLabel: "Text to read aloud",
    textPlaceholder: "Type or paste your text here",
    textRows: 8,
    modelNote: "The first run downloads a voice model (about 90 MB). It is kept in your browser afterwards.",
    options: [
      {
        kind: "select",
        name: "voice",
        label: "Voice",
        defaultValue: "af_heart",
        choices: [
          { value: "af_heart", label: "Heart (US, female)" },
          { value: "af_bella", label: "Bella (US, female)" },
          { value: "af_nicole", label: "Nicole (US, female, soft)" },
          { value: "am_michael", label: "Michael (US, male)" },
          { value: "am_adam", label: "Adam (US, male, deep)" },
          { value: "bf_emma", label: "Emma (UK, female)" },
          { value: "bm_george", label: "George (UK, male)" }
        ]
      },
      { kind: "range", name: "speed", label: "Speed", defaultValue: 1, min: 0.6, max: 1.4, step: 0.05 }
    ]
  },
  {
    slug: "music-generator",
    title: "Music generator",
    summary: "Describe a mood and get an original instrumental track, composed on your device.",
    category: "media",
    execution: "browser",
    input: "text",
    processor: "musicGenerator",
    actionLabel: "Generate music",
    textLabel: "Describe the music",
    textPlaceholder: "Calm lo-fi beat with soft piano, for studying",
    textRows: 3,
    modelNote: "Tracks are built from your keywords (lo-fi, ambient, cinematic, upbeat, jazz, dark) with synthesized instruments, not a trained model.",
    options: [
      { kind: "range", name: "duration", label: "Length (seconds)", defaultValue: 30, min: 10, max: 90, step: 5 },
      { kind: "number", name: "variation", label: "Variation", defaultValue: 1, min: 1, max: 999, step: 1, hint: "Change this number for a different take on the same description." }
    ]
  },

  {
    slug: "translate-pdf",
    title: "Translate PDF",
    summary: "Translate a PDF between 26 languages. The translation model runs in your browser.",
    category: "translate",
    execution: "browser",
    modelNote: "The first run downloads a translation model (about 100 MB for English with German, Spanish or French, about 600 MB for other pairs). It is kept in your browser afterwards.",
    input: "files",
    accept: PDF,
    processor: "translatePdf",
    actionLabel: "Translate PDF",
    showMetadata: true,
    options: [
      { kind: "select", name: "source", label: "From", defaultValue: "auto", choices: sourceLanguageChoices },
      { kind: "select", name: "target", label: "To", defaultValue: "en", choices: targetLanguageChoices }
    ]
  },
  translationTool("english-to-german-pdf", "Translate PDF from English to German", "en", "de"),
  translationTool("german-to-english-pdf", "Translate PDF from German to English", "de", "en"),
  translationTool("english-to-spanish-pdf", "Translate PDF from English to Spanish", "en", "es"),
  translationTool("spanish-to-english-pdf", "Translate PDF from Spanish to English", "es", "en"),
  translationTool("english-to-french-pdf", "Translate PDF from English to French", "en", "fr"),
  translationTool("french-to-english-pdf", "Translate PDF from French to English", "fr", "en"),
  {
    slug: "qr-code",
    title: "Create QR code",
    summary: "Generate QR codes for links, text, Wi-Fi details and more.",
    category: "translate",
    execution: "browser",
    input: "text",
    processor: "qrCode",
    actionLabel: "Create QR code",
    textLabel: "Content",
    textPlaceholder: "https://example.com",
    textRows: 3,
    options: [
      {
        kind: "select",
        name: "format",
        label: "Format",
        defaultValue: "png",
        choices: [
          { value: "png", label: "PNG" },
          { value: "svg", label: "SVG" }
        ]
      },
      { kind: "range", name: "size", label: "Size (px)", defaultValue: 512, min: 128, max: 2048, step: 32 },
      { kind: "number", name: "margin", label: "Margin (modules)", defaultValue: 2, min: 0, max: 10, step: 1 },
      {
        kind: "select",
        name: "correction",
        label: "Error correction",
        defaultValue: "M",
        choices: [
          { value: "L", label: "Low" },
          { value: "M", label: "Medium" },
          { value: "Q", label: "Quartile" },
          { value: "H", label: "High" }
        ]
      },
      { kind: "color", name: "dark", label: "Foreground", defaultValue: "#0f172a" },
      { kind: "color", name: "light", label: "Background", defaultValue: "#ffffff" }
    ]
  }
];

export function findTool(slug: string): ToolDefinition | undefined {
  return tools.find((tool) => tool.slug === slug);
}

export function isPreset(slug: string): boolean {
  return /^(english|german|spanish|french)-to-(english|german|spanish|french)-pdf$/.test(slug);
}

export function relatedTools(tool: ToolDefinition, limit = 4): ToolDefinition[] {
  return tools.filter((entry) => entry.category === tool.category && entry.slug !== tool.slug && !isPreset(entry.slug)).slice(0, limit);
}

export function toolsInCategory(category: ToolCategory): ToolDefinition[] {
  return tools.filter((tool) => tool.category === category);
}

export function defaultOptionValues(options: OptionField[]): Record<string, string | number | boolean> {
  return Object.fromEntries(options.map((field) => [field.name, field.defaultValue]));
}
