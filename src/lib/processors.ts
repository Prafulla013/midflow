import { baseName, extensionOf, formatBytes } from "./format";
import { findLanguage } from "./languages";
import { detectLanguage, planTranslation } from "./translate-models";
import type { SpeechResult, TranscribeResult } from "./ai-messages";
import { toSrt, toTimestampedText } from "./subtitles";
import type {
  OptionValue,
  OptionValues,
  Processor,
  ProcessorContext,
  ProcessorId,
  ToolOutput,
  TranscriptSegment
} from "./types";

const loadEngine = () => import("./client-engine");
const loadDocuments = () => import("./documents");
const loadMedia = () => import("./media");
const loadAi = () => import("./ai-client");
const loadAudioDsp = () => import("./audio-dsp");
const loadAudioIo = () => import("./audio-io");

const asString = (value: OptionValue | undefined, fallback = "") => (value === undefined ? fallback : String(value));
const asNumber = (value: OptionValue | undefined, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const asBoolean = (value: OptionValue | undefined) => value === true || value === "true";

const pdfOutput = (name: string, blob: Blob): ToolOutput => ({ name, blob });

function sizeNote(before: number, after: number): string {
  return `${formatBytes(before)} → ${formatBytes(after)}`;
}

async function forEachFile(
  files: File[],
  context: ProcessorContext,
  handler: (file: File, report: (fraction: number) => void) => Promise<ToolOutput[]>
): Promise<ToolOutput[]> {
  const outputs: ToolOutput[] = [];
  for (const [index, file] of files.entries()) {
    context.report(index / files.length, `Processing ${file.name}`);
    const produced = await handler(file, (fraction) => context.report((index + fraction) / files.length, `Processing ${file.name}`));
    outputs.push(...produced);
  }
  context.report(1);
  return outputs;
}

async function officeToPdf(
  files: File[],
  context: ProcessorContext,
  convertLocally: (file: File) => Promise<Blob>
): Promise<ToolOutput[]> {
  return forEachFile(files, context, async (file) => [pdfOutput(`${baseName(file.name)}.pdf`, await convertLocally(file))]);
}

const processors: Record<ProcessorId, Processor> = {
  async mergePdf({ files }, _options, context) {
    const engine = await loadEngine();
    context.report(0.2, "Merging");
    return [pdfOutput("merged.pdf", await engine.mergePdfs(files))];
  },

  async splitPdf({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const name = baseName(file.name);
    const mode = asString(options.mode, "ranges");
    if (mode === "extract") {
      const ranges = engine.parsePageRanges(asString(options.ranges));
      return [pdfOutput(`${name}-extract.pdf`, await engine.extractPdfPages(file, ranges))];
    }
    if (mode === "ranges") {
      const ranges = engine.parsePageRanges(asString(options.ranges));
      const blobs = await engine.splitPdfByRanges(file, ranges);
      return blobs.map((blob, index) => pdfOutput(`${name}-pages-${ranges[index].start}-${ranges[index].end}.pdf`, blob));
    }
    const pageCount = await engine.getPdfPageCount(file);
    const size = mode === "single" ? 1 : Math.max(1, Math.floor(asNumber(options.everyN, 1)));
    const ranges = [];
    for (let start = 1; start <= pageCount; start += size) ranges.push({ start, end: Math.min(pageCount, start + size - 1) });
    const blobs = await engine.splitPdfByRanges(file, ranges);
    return blobs.map((blob, index) => pdfOutput(`${name}-part-${index + 1}.pdf`, blob));
  },

  async compressPdf({ files }, options, context) {
    const engine = await loadEngine();
    const [file] = files;
    const level = asString(options.level, "balanced");
    let blob: Blob;
    if (level === "lossless") {
      blob = await engine.compressPdfLossless(file);
    } else {
      const presets = { balanced: { scale: 1.5, quality: 0.7 }, strong: { scale: 1.2, quality: 0.5 }, extreme: { scale: 1, quality: 0.35 } } as const;
      const preset = presets[level as keyof typeof presets] ?? presets.balanced;
      blob = await engine.rebuildPdfAsImages(file, { ...preset, onProgress: (fraction) => context.report(fraction, "Optimizing pages") });
    }
    const name = `${baseName(file.name)}-compressed.pdf`;
    if (blob.size >= file.size) {
      return [{ name, blob: file, note: "This file could not be made smaller, so the original is returned." }];
    }
    return [{ name, blob, note: sizeNote(file.size, blob.size) }];
  },

  async deletePages({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const blob = await engine.deletePdfPages(file, engine.parsePageRanges(asString(options.ranges)));
    return [pdfOutput(`${baseName(file.name)}-trimmed.pdf`, blob)];
  },

  async cropPdf({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const blob = await engine.cropPdfPages(file, {
      top: asNumber(options.top),
      bottom: asNumber(options.bottom),
      left: asNumber(options.left),
      right: asNumber(options.right)
    });
    return [pdfOutput(`${baseName(file.name)}-cropped.pdf`, blob)];
  },

  async unlockPdf({ files }, options, context) {
    const engine = await loadEngine();
    const [file] = files;
    const blob = await engine.rebuildPdfAsImages(file, {
      scale: asNumber(options.scale, 2),
      quality: 0.88,
      password: asString(options.password) || undefined,
      onProgress: (fraction) => context.report(fraction, "Rebuilding pages")
    });
    return [{ name: `${baseName(file.name)}-unlocked.pdf`, blob, note: "Pages were re-rendered without protection; text stays searchable." }];
  },

  async rotatePdf({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const rangeText = asString(options.ranges).trim();
    const blob = await engine.rotatePdfPages(
      file,
      asNumber(options.angle, 90) as 90 | 180 | 270,
      rangeText ? engine.parsePageRanges(rangeText) : undefined
    );
    return [pdfOutput(`${baseName(file.name)}-rotated.pdf`, blob)];
  },

  async watermarkPdf({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const text = asString(options.text).trim();
    if (!text) throw new Error("Enter the watermark text.");
    const blob = await engine.addPdfTextWatermark(file, {
      text,
      fontSize: asNumber(options.fontSize, 56),
      opacity: asNumber(options.opacity, 0.25),
      rotationDegrees: asNumber(options.rotation, 35),
      layout: asString(options.layout, "center") === "tile" ? "tile" : "center"
    });
    return [pdfOutput(`${baseName(file.name)}-watermarked.pdf`, blob)];
  },

  async removeWatermarkPdf({ files }, options) {
    const engine = await loadEngine();
    const [file] = files;
    const text = asString(options.text).trim();
    if (!text && !asBoolean(options.annotations)) throw new Error("Enter the watermark text to remove.");
    const { blob, removed } = await engine.removePdfTextWatermark(file, text, asBoolean(options.annotations));
    return [
      {
        name: `${baseName(file.name)}-clean.pdf`,
        blob,
        note: removed > 0 ? `Removed ${removed} watermark element${removed === 1 ? "" : "s"}.` : "No matching watermark text was found. Image watermarks cannot be detected automatically."
      }
    ];
  },

  async wordToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return officeToPdf(files, context, documents.wordFileToPdf);
  },

  async excelToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return officeToPdf(files, context, documents.excelFileToPdf);
  },

  async pptxToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return officeToPdf(files, context, documents.pptxFileToPdf);
  },

  async rtfToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return officeToPdf(files, context, documents.rtfFileToPdf);
  },

  async htmlToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return forEachFile(files, context, async (file) => [pdfOutput(`${baseName(file.name)}.pdf`, await documents.htmlFileToPdf(file))]);
  },

  async epubToPdf({ files }, _options, context) {
    const documents = await loadDocuments();
    return forEachFile(files, context, async (file) => [pdfOutput(`${baseName(file.name)}.pdf`, await documents.epubFileToPdf(file))]);
  },

  async imagesToPdf({ files }, options, context) {
    const engine = await loadEngine();
    context.report(0.3, "Building PDF");
    const pageSize = asString(options.pageSize, "a4") === "original" ? "original" : "a4";
    return [pdfOutput("images.pdf", await engine.imagesToPdf(files, pageSize))];
  },

  async scanToPdf({ files }, options, context) {
    const engine = await loadEngine();
    const filter = asString(options.filter, "document") as "original" | "document" | "blackwhite";
    const filtered: Blob[] = [];
    for (const [index, file] of files.entries()) {
      context.report(index / files.length, "Cleaning scans");
      filtered.push(await engine.applyScanFilter(file, filter));
    }
    return [pdfOutput("scan.pdf", await engine.imagesToPdf(filtered, "a4"))];
  },

  async pdfToWord({ files }) {
    const documents = await loadDocuments();
    const [file] = files;
    return [{ name: `${baseName(file.name)}.docx`, blob: await documents.pdfToDocx(file) }];
  },

  async pdfToExcel({ files }) {
    const documents = await loadDocuments();
    const [file] = files;
    return [{ name: `${baseName(file.name)}.xlsx`, blob: await documents.pdfToXlsx(file) }];
  },

  async pdfToPptx({ files }, _options, context) {
    const documents = await loadDocuments();
    const [file] = files;
    const blob = await documents.pdfToPptx(file, (fraction) => context.report(fraction, "Rendering slides"));
    return [{ name: `${baseName(file.name)}.pptx`, blob }];
  },

  async pdfToRtf({ files }) {
    const documents = await loadDocuments();
    const [file] = files;
    return [{ name: `${baseName(file.name)}.rtf`, blob: await documents.pdfToRtf(file) }];
  },

  async pdfToHtml({ files }) {
    const documents = await loadDocuments();
    const [file] = files;
    return [{ name: `${baseName(file.name)}.html`, blob: await documents.pdfToHtml(file, baseName(file.name)) }];
  },

  async pdfToEpub({ files }, options) {
    const documents = await loadDocuments();
    const [file] = files;
    const title = asString(options.title).trim() || baseName(file.name);
    return [{ name: `${baseName(file.name)}.epub`, blob: await documents.pdfToEpub(file, title) }];
  },

  async pdfToPng({ files }, options, context) {
    const engine = await loadEngine();
    const [file] = files;
    const blobs = await engine.renderPdfToImages(file, "png", asNumber(options.dpi, 150) / 72, 1, (fraction) => context.report(fraction, "Rendering pages"));
    return blobs.map((blob, index) => ({ name: `${baseName(file.name)}-page-${index + 1}.png`, blob }));
  },

  async pdfToJpg({ files }, options, context) {
    const engine = await loadEngine();
    const [file] = files;
    const blobs = await engine.renderPdfToImages(
      file,
      "jpeg",
      asNumber(options.dpi, 150) / 72,
      asNumber(options.quality, 90) / 100,
      (fraction) => context.report(fraction, "Rendering pages")
    );
    return blobs.map((blob, index) => ({ name: `${baseName(file.name)}-page-${index + 1}.jpg`, blob }));
  },

  async imageToExcel({ files }, options, context) {
    const engine = await loadEngine();
    const documents = await loadDocuments();
    const results: { name: string; result: Awaited<ReturnType<typeof engine.recognizeImage>> }[] = [];
    for (const [index, file] of files.entries()) {
      const result = await engine.recognizeImage(file, asString(options.language, "eng"), (fraction) =>
        context.report((index + fraction) / files.length, `Reading ${file.name}`)
      );
      results.push({ name: baseName(file.name), result });
    }
    const name = files.length === 1 ? baseName(files[0].name) : "images";
    return [{ name: `${name}.xlsx`, blob: await documents.ocrResultsToXlsx(results) }];
  },

  async mergeImages({ files }, options, context) {
    const engine = await loadEngine();
    context.report(0.3, "Merging");
    const blob = await engine.mergeImages(
      files,
      asString(options.direction, "vertical") === "horizontal" ? "horizontal" : "vertical",
      asNumber(options.gap),
      asString(options.background, "#ffffff")
    );
    return [{ name: "merged.png", blob }];
  },

  async compressImages({ files }, options, context) {
    const engine = await loadEngine();
    const format = asString(options.format, "webp") === "jpeg" ? "jpeg" : "webp";
    return forEachFile(files, context, async (file) => {
      const blob = await engine.compressImage(file, format, asNumber(options.quality, 75) / 100, asNumber(options.maxDimension));
      return [{ name: `${baseName(file.name)}-compressed.${format === "jpeg" ? "jpg" : "webp"}`, blob, note: sizeNote(file.size, blob.size) }];
    });
  },

  async imageToText({ files }, options, context) {
    const engine = await loadEngine();
    return forEachFile(files, context, async (file, report) => {
      const { text } = await engine.recognizeImage(file, asString(options.language, "eng"), report);
      return [{ name: `${baseName(file.name)}.txt`, blob: new Blob([text], { type: "text/plain" }), text }];
    });
  },

  async watermarkImage({ files }, options, context) {
    const engine = await loadEngine();
    const text = asString(options.text).trim();
    if (!text) throw new Error("Enter the watermark text.");
    return forEachFile(files, context, async (file) => [
      {
        name: `${baseName(file.name)}-watermarked.png`,
        blob: await engine.addImageTextWatermark(file, { text, opacity: asNumber(options.opacity, 0.5), rotationDegrees: asNumber(options.rotation, -25) })
      }
    ]);
  },

  async enhanceImage({ files }, options, context) {
    const engine = await loadEngine();
    return forEachFile(files, context, async (file) => [
      {
        name: `${baseName(file.name)}-enhanced.png`,
        blob: await engine.enhanceImage(file, {
          contrast: asNumber(options.contrast, 1.12),
          saturation: asNumber(options.saturation, 1.1),
          brightness: asNumber(options.brightness, 1.03),
          sharpen: asBoolean(options.sharpen)
        })
      }
    ]);
  },

  async convertImage({ files }, options, context) {
    const engine = await loadEngine();
    const format = (["png", "jpeg", "webp"].includes(asString(options.format)) ? asString(options.format) : "png") as "png" | "jpeg" | "webp";
    const extension = format === "jpeg" ? "jpg" : format;
    return forEachFile(files, context, async (file) => [
      { name: `${baseName(file.name)}.${extension}`, blob: await engine.convertImageFormat(file, format, asNumber(options.quality, 90) / 100) }
    ]);
  },

  async convertToAudio({ files }, options, context) {
    const media = await loadMedia();
    return forEachFile(files, context, async (file, report) => {
      const { blob, extension } = await media.convertToAudio(file, asString(options.format, "mp3"), asNumber(options.bitrate, 192), report);
      return [{ name: `${baseName(file.name)}.${extension}`, blob }];
    });
  },

  async convertToVideo({ files }, options, context) {
    const media = await loadMedia();
    return forEachFile(files, context, async (file, report) => {
      const { blob, extension } = await media.convertToVideo(file, asString(options.format, "mp4"), asNumber(options.imageSeconds, 5), report);
      return [{ name: `${baseName(file.name)}.${extension}`, blob }];
    });
  },

  async compressVideo({ files }, options, context) {
    const [file] = files;
    const media = await loadMedia();
    if (file.size > 1.5 * 1024 * 1024 * 1024) throw new Error("This video is larger than 1.5 GB, which is more than a browser can compress. Trim it first.");
    const blob = await media.compressVideoInBrowser(file, { crf: asNumber(options.crf, 28), maxHeight: asNumber(options.maxHeight, 720) }, (fraction) => context.report(fraction, "Compressing"));
    return [{ name: `${baseName(file.name)}-compressed.mp4`, blob, note: sizeNote(file.size, blob.size) }];
  },

  async videoToGif({ files }, options, context) {
    const media = await loadMedia();
    return forEachFile(files, context, async (file, report) => [
      {
        name: `${baseName(file.name)}.gif`,
        blob: await media.videoToGif(
          file,
          { start: asNumber(options.start), duration: asNumber(options.duration, 5), fps: asNumber(options.fps, 12), width: asNumber(options.width, 480) },
          report
        )
      }
    ]);
  },

  async transcribeAudio({ files }, options, context) {
    return transcribeFile(files[0], options, context);
  },

  async transcribeVideo({ files }, options, context) {
    return transcribeFile(files[0], options, context);
  },

  async youtubeTranscript({ text }, options, context) {
    context.report(0.3, "Fetching captions");
    const query = new URLSearchParams({ url: text.trim(), lang: asString(options.language, "en") });
    const response = await fetch(`/api/youtube-transcript?${query}`, { signal: context.signal });
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      title?: string;
      text?: string;
      segments?: TranscriptSegment[];
    };
    if (!response.ok) throw new Error(payload.error ?? "The transcript could not be loaded.");
    const segments = payload.segments ?? [];
    const body = asBoolean(options.timestamps) ? toTimestampedText(segments) : payload.text ?? "";
    const name = (payload.title ?? "transcript").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "transcript";
    return [
      { name: `${name}.txt`, blob: new Blob([body], { type: "text/plain" }), text: body },
      { name: `${name}.srt`, blob: new Blob([toSrt(segments)], { type: "application/x-subrip" }) }
    ];
  },

  async vocalRemover({ files }, options, context) {
    const [file] = files;
    const media = await loadMedia();
    const io = await loadAudioIo();
    const dsp = await loadAudioDsp();
    context.report(0.1, "Reading audio");
    const channels = await io.decodeWithFallback(file, 44100, (source, rate) => media.convertToPcmWav(source, rate));
    if (channels.length < 2) throw new Error("This file is mono, so there is no stereo difference to work with. Use a stereo track.");
    context.report(0.5, "Separating");
    const result = dsp.separateVocals({ left: channels[0], right: channels[1], sampleRate: 44100 }, { keepLowEnd: asBoolean(options.keepLowEnd), cutoffHz: asNumber(options.cutoff, 150) });
    const instrumental = [result.instrumental.left, result.instrumental.right];
    const vocals = [result.vocals];
    dsp.normalizePeak(instrumental);
    dsp.normalizePeak(vocals);
    const name = baseName(file.name);
    context.report(1);
    return [
      { name: `${name}-instrumental.wav`, blob: new Blob([dsp.encodeWav(instrumental, 44100)], { type: "audio/wav" }), note: "Centered sounds removed. The result is mono." },
      { name: `${name}-vocals.wav`, blob: new Blob([dsp.encodeWav(vocals, 44100)], { type: "audio/wav" }), note: "Everything panned to the center" }
    ];
  },

  async noiseRemover({ files }, options, context) {
    const [file] = files;
    const media = await loadMedia();
    const io = await loadAudioIo();
    const dsp = await loadAudioDsp();
    const { denoiseChannels } = await import("./denoise");
    context.report(0.05, "Reading audio");
    const channels = await io.decodeWithFallback(file, 48000, (source, rate) => media.convertToPcmWav(source, rate));
    const cleaned = await denoiseChannels(channels.slice(0, 2), asNumber(options.strength, 100) / 100, (fraction) => context.report(0.1 + fraction * 0.85, "Removing noise"));
    context.report(1);
    return [{ name: `${baseName(file.name)}-clean.wav`, blob: new Blob([dsp.encodeWav(cleaned, 48000)], { type: "audio/wav" }), note: "Tuned for voice recordings" }];
  },

  async textToSpeech({ text }, options, context) {
    const ai = await loadAi();
    const dsp = await loadAudioDsp();
    if (!text.trim()) throw new Error("Enter some text.");
    const result = await ai.runAiTask<SpeechResult>(
      { task: "speech", text: text.trim(), voice: asString(options.voice, "af_heart"), speed: asNumber(options.speed, 1) },
      (fraction, label) => context.report(fraction, label),
      context.signal
    );
    return [{ name: "speech.wav", blob: new Blob([dsp.encodeWav([result.audio], result.sampleRate)], { type: "audio/wav" }) }];
  },

  async musicGenerator({ text }, options, context) {
    const { generateMusic } = await import("./music");
    const dsp = await loadAudioDsp();
    if (!text.trim()) throw new Error("Describe the music you want.");
    context.report(0.2, "Composing");
    await new Promise((resolve) => setTimeout(resolve, 30));
    const music = generateMusic(text, asNumber(options.duration, 30), asNumber(options.variation, 1));
    context.report(0.9, "Rendering");
    return [{ name: "music.wav", blob: new Blob([dsp.encodeWav([music.left, music.right], music.sampleRate)], { type: "audio/wav" }), note: music.summary }];
  },

  async translatePdf({ files }, options, context) {
    const engine = await loadEngine();
    const documents = await loadDocuments();
    const ai = await loadAi();
    const [file] = files;
    let source = asString(options.source, "auto");
    const target = asString(options.target, "en");
    context.report(0.03, "Reading PDF");
    const pages = await engine.extractPdfPageText(file);
    const paragraphsByPage = pages.map((page) => groupParagraphs(page.lines));
    const flat = paragraphsByPage.flat();
    if (flat.length === 0) throw new Error("No selectable text was found. Scanned PDFs need OCR first.");

    if (source === "auto") {
      const detected = detectLanguage(flat.join(" "));
      if (!detected) throw new Error("The language of this PDF could not be detected. Choose it in the From menu.");
      source = detected;
    }
    if (source === target) throw new Error("The PDF already looks like it is in that language. Choose a different target.");
    const plan = planTranslation(source, target);
    if (!plan) throw new Error("That language pair is not available yet.");

    context.report(0.05, `Preparing translation model (first time downloads ${plan.download})`);
    const translated = await ai.runAiTask<string[]>(
      { task: "translate", model: plan.model, texts: flat, srcCode: plan.srcCode, tgtCode: plan.tgtCode },
      (fraction, label) => context.report(0.05 + fraction * 0.9, label),
      context.signal
    );

    let cursor = 0;
    const translatedPages = paragraphsByPage.map((paragraphs) => {
      const slice = translated.slice(cursor, cursor + paragraphs.length);
      cursor += paragraphs.length;
      return slice;
    });

    const name = baseName(file.name);
    const language = findLanguage(target);
    const plain = translatedPages.map((page, index) => `--- Page ${index + 1} ---\n\n${page.join("\n\n")}`).join("\n\n");
    const outputs: ToolOutput[] = [];
    if (language?.pdfSafe) {
      const blocks = translatedPages.flatMap((page, index) => [
        ...(index > 0 ? [{ kind: "pagebreak" as const }] : []),
        ...page.map((text) => ({ kind: "paragraph" as const, text }))
      ]);
      outputs.push(pdfOutput(`${name}-${target}.pdf`, await documents.renderBlocksToPdf(blocks)));
    } else {
      const html = documents.buildHtmlDocument(
        `${name} (${language?.name ?? target})`,
        translatedPages.map((page, index) => ({ heading: `Page ${index + 1}`, paragraphs: page })),
        Boolean(language?.rtl)
      );
      outputs.push({
        name: `${name}-${target}.html`,
        blob: new Blob([html], { type: "text/html" }),
        note: "This language needs fonts that PDF cannot embed here. Open the HTML file and use Print, then Save as PDF."
      });
    }
    outputs.push({ name: `${name}-${target}.txt`, blob: new Blob([plain], { type: "text/plain" }), text: plain });
    context.report(1);
    return outputs;
  },

  async qrCode({ text }, options) {
    const engine = await loadEngine();
    if (!text.trim()) throw new Error("Enter the content for the QR code.");
    const format = asString(options.format, "png") === "svg" ? "svg" : "png";
    const blob = await engine.generateQrCode(
      {
        text: text.trim(),
        size: asNumber(options.size, 512),
        margin: asNumber(options.margin, 2),
        darkColor: asString(options.dark, "#0f172a"),
        lightColor: asString(options.light, "#ffffff"),
        correction: (["L", "M", "Q", "H"].includes(asString(options.correction)) ? asString(options.correction) : "M") as "L" | "M" | "Q" | "H"
      },
      format
    );
    return [{ name: `qr-code.${format}`, blob }];
  }
};

function transcriptOutputs(name: string, text: string | undefined, segments: TranscriptSegment[] | undefined): ToolOutput[] {
  const body = text ?? segments?.map((segment) => segment.text.trim()).join(" ") ?? "";
  if (!body) throw new Error("No speech was detected.");
  const outputs: ToolOutput[] = [{ name: `${name}.txt`, blob: new Blob([body], { type: "text/plain" }), text: body }];
  if (segments?.length) outputs.push({ name: `${name}.srt`, blob: new Blob([toSrt(segments)], { type: "application/x-subrip" }) });
  return outputs;
}

async function transcribeFile(file: File, options: OptionValues, context: ProcessorContext): Promise<ToolOutput[]> {
  const media = await loadMedia();
  const io = await loadAudioIo();
  const ai = await loadAi();
  context.report(0.02, "Reading audio");
  const audio = await io.decodeMono16k(file, (source, rate) => media.convertToPcmWav(source, rate));
  if (audio.length < 1600) throw new Error("This file has no audio to transcribe.");
  const spoken = asString(options.language, "auto");
  const language = spoken === "auto" ? undefined : findLanguage(spoken)?.name.toLowerCase();
  const result = await ai.runAiTask<TranscribeResult>(
    { task: "transcribe", model: asString(options.model, "Xenova/whisper-base"), audio, language, translate: asBoolean(options.translate) },
    (fraction, label) => context.report(0.05 + fraction * 0.93, label),
    context.signal
  );
  return transcriptOutputs(baseName(file.name), result.text, result.segments);
}

function groupParagraphs(lines: { text: string; y: number; size: number }[]): string[] {
  const paragraphs: { text: string; lastY: number; size: number }[] = [];
  for (const line of lines) {
    const last = paragraphs[paragraphs.length - 1];
    if (!last || last.lastY - line.y > Math.max(line.size, last.size) * 1.7 || Math.abs(last.size - line.size) > 1.5) {
      paragraphs.push({ text: line.text, lastY: line.y, size: line.size });
    } else {
      last.text = `${last.text} ${line.text}`;
      last.lastY = line.y;
    }
  }
  return paragraphs.map((paragraph) => paragraph.text);
}

export { processors };
export type { OptionValues };
