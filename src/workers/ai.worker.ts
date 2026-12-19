import { env, pipeline, type ProgressInfo } from "@huggingface/transformers";
import type { AiMessage, AiRequest, SpeechRequest, TranscribeRequest, TranscribeResult, TranslateRequest } from "../lib/ai-messages";

env.allowLocalModels = false;

type Callable = (input: unknown, options?: Record<string, unknown>) => Promise<unknown>;
type PipelineFactory = (task: string, model: string, options: Record<string, unknown>) => Promise<Callable>;

const createPipeline = pipeline as unknown as PipelineFactory;
const loaded = new Map<string, Promise<Callable>>();

function send(message: AiMessage, transfer: Transferable[] = []): void {
  (self as unknown as { postMessage: (message: AiMessage, transfer: Transferable[]) => void }).postMessage(message, transfer);
}

function progressReporter(id: number, label: string) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (info: ProgressInfo) => {
    if (info.status === "progress") files.set(info.file, { loaded: info.loaded, total: info.total });
    if (info.status === "done") {
      const entry = files.get(info.file);
      if (entry) files.set(info.file, { loaded: entry.total, total: entry.total });
    }
    let sumLoaded = 0;
    let sumTotal = 0;
    files.forEach((entry) => {
      sumLoaded += entry.loaded;
      sumTotal += entry.total;
    });
    if (sumTotal > 0) send({ id, type: "progress", fraction: sumLoaded / sumTotal, label });
  };
}

function load(task: string, model: string, id: number, label: string): Promise<Callable> {
  const key = `${task}:${model}`;
  const existing = loaded.get(key);
  if (existing) return existing;
  const created = createPipeline(task, model, { progress_callback: progressReporter(id, label) }).catch((error) => {
    loaded.delete(key);
    throw error;
  });
  loaded.set(key, created);
  return created;
}

function splitSentences(text: string): string[] {
  const pieces = text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?。！？])\s+/)
    .filter(Boolean);
  const bounded: string[] = [];
  for (const piece of pieces) {
    if (piece.length <= 420) {
      bounded.push(piece);
      continue;
    }
    let rest = piece;
    while (rest.length > 420) {
      const cut = Math.max(rest.lastIndexOf(", ", 420), rest.lastIndexOf("; ", 420), rest.lastIndexOf(" ", 420));
      const at = cut > 120 ? cut + 1 : 420;
      bounded.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) bounded.push(rest);
  }
  return bounded;
}

async function translate(id: number, request: TranslateRequest): Promise<string[]> {
  const translator = await load("translation", request.model, id, "Downloading translation model (first time only)");
  const options: Record<string, unknown> = { max_new_tokens: 512 };
  if (request.srcCode && request.tgtCode) {
    options.src_lang = request.srcCode;
    options.tgt_lang = request.tgtCode;
  }
  const owners: number[] = [];
  const sentences: string[] = [];
  request.texts.forEach((text, index) => {
    const parts = splitSentences(text);
    (parts.length ? parts : [""]).forEach((part) => {
      owners.push(index);
      sentences.push(part);
    });
  });
  const translated: string[] = new Array(sentences.length).fill("");
  const batchSize = 6;
  for (let start = 0; start < sentences.length; start += batchSize) {
    const batch = sentences.slice(start, start + batchSize);
    const indices = batch.map((_, offset) => start + offset).filter((index) => sentences[index].trim());
    if (indices.length > 0) {
      const output = (await translator(
        indices.map((index) => sentences[index]),
        options
      )) as { translation_text: string }[];
      indices.forEach((index, offset) => {
        translated[index] = output[offset]?.translation_text ?? "";
      });
    }
    send({ id, type: "progress", fraction: Math.min(1, (start + batch.length) / sentences.length), label: "Translating" });
  }
  const results = request.texts.map(() => [] as string[]);
  translated.forEach((sentence, index) => results[owners[index]].push(sentence));
  return results.map((parts) => parts.join(" ").trim());
}

async function transcribe(id: number, request: TranscribeRequest): Promise<TranscribeResult> {
  const recognizer = await load("automatic-speech-recognition", request.model, id, "Downloading speech model (first time only)");
  const windowSeconds = 300;
  const windowSamples = windowSeconds * 16000;
  const segments: TranscribeResult["segments"] = [];
  const texts: string[] = [];
  for (let start = 0; start < request.audio.length; start += windowSamples) {
    const slice = request.audio.subarray(start, Math.min(request.audio.length, start + windowSamples));
    const offset = start / 16000;
    const output = (await recognizer(slice, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task: request.translate ? "translate" : "transcribe",
      ...(request.language ? { language: request.language } : {})
    })) as { text: string; chunks?: { text: string; timestamp: [number, number | null] }[] };
    texts.push(output.text.trim());
    for (const chunk of output.chunks ?? []) {
      const begin = offset + (chunk.timestamp[0] ?? 0);
      const finish = offset + (chunk.timestamp[1] ?? Math.min(windowSeconds, slice.length / 16000));
      if (chunk.text.trim()) segments.push({ start: begin, end: Math.max(begin, finish), text: chunk.text.trim() });
    }
    send({ id, type: "progress", fraction: Math.min(1, (start + slice.length) / request.audio.length), label: "Transcribing" });
  }
  return { text: texts.join(" ").replace(/\s+/g, " ").trim(), segments };
}

function sentenceChunks(text: string): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const sentence of splitSentences(text)) {
    if (current && (current + " " + sentence).length > 260) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

let kokoro: Promise<{ generate: (text: string, options: { voice: string; speed: number }) => Promise<{ audio: Float32Array; sampling_rate: number }> }> | null = null;

async function speak(id: number, request: SpeechRequest): Promise<{ audio: Float32Array; sampleRate: number }> {
  if (!kokoro) {
    const reporter = progressReporter(id, "Downloading voice model (first time only)");
    kokoro = import("kokoro-js")
      .then(({ KokoroTTS }) => KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "wasm", progress_callback: reporter }))
      .then((model) => model as unknown as NonNullable<typeof kokoro> extends Promise<infer T> ? T : never)
      .catch((error) => {
        kokoro = null;
        throw error;
      });
  }
  const model = await kokoro;
  const pieces: Float32Array[] = [];
  let sampleRate = 24000;
  const chunks = sentenceChunks(request.text);
  for (const [index, chunk] of chunks.entries()) {
    const result = await model.generate(chunk, { voice: request.voice, speed: request.speed });
    pieces.push(result.audio);
    sampleRate = result.sampling_rate;
    pieces.push(new Float32Array(Math.floor(sampleRate * 0.14)));
    send({ id, type: "progress", fraction: (index + 1) / chunks.length, label: "Speaking" });
  }
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const audio = new Float32Array(total);
  let cursor = 0;
  for (const piece of pieces) {
    audio.set(piece, cursor);
    cursor += piece.length;
  }
  return { audio, sampleRate };
}

self.addEventListener("message", async (event: MessageEvent<AiRequest & { id: number }>) => {
  const { id, ...request } = event.data;
  try {
    if (request.task === "translate") {
      send({ id, type: "result", payload: await translate(id, request) });
    } else if (request.task === "transcribe") {
      send({ id, type: "result", payload: await transcribe(id, request) });
    } else {
      const result = await speak(id, request);
      send({ id, type: "result", payload: result }, [result.audio.buffer]);
    }
  } catch (error) {
    send({ id, type: "error", message: error instanceof Error ? error.message : "The model could not run." });
  }
});
