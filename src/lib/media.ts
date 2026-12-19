import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { extensionOf } from "./format";

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function getFfmpeg(): Promise<FFmpeg> {
  if (instance) return instance;
  if (!loading) {
    loading = (async () => {
      const { FFmpeg: FFmpegClass } = await import("@ffmpeg/ffmpeg");
      const ffmpeg = new FFmpegClass();
      await ffmpeg.load({
        coreURL: "/ffmpeg/core/ffmpeg-core.js",
        wasmURL: "/ffmpeg/core/ffmpeg-core.wasm",
        classWorkerURL: "/ffmpeg/worker/worker.js"
      });
      instance = ffmpeg;
      return ffmpeg;
    })().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

interface FfmpegInput {
  name: string;
  data: Uint8Array;
}

function runFfmpeg(
  inputs: FfmpegInput[],
  buildArguments: (inputNames: string[]) => string[],
  outputName: string,
  onProgress?: (fraction: number) => void
): Promise<Uint8Array> {
  const task = queue.then(async () => {
    const ffmpeg = await getFfmpeg();
    const logTail: string[] = [];
    const logListener = ({ message }: { message: string }) => {
      logTail.push(message);
      if (logTail.length > 8) logTail.shift();
    };
    const progressListener = ({ progress }: { progress: number }) => {
      if (Number.isFinite(progress)) onProgress?.(Math.min(1, Math.max(0, progress)));
    };
    ffmpeg.on("log", logListener);
    ffmpeg.on("progress", progressListener);
    try {
      for (const input of inputs) await ffmpeg.writeFile(input.name, input.data);
      const exitCode = await ffmpeg.exec(buildArguments(inputs.map((input) => input.name)));
      if (exitCode !== 0) throw new Error(`Conversion failed. ${logTail.slice(-2).join(" ").trim()}`.trim());
      const output = await ffmpeg.readFile(outputName);
      if (typeof output === "string") throw new Error("Conversion produced no output.");
      return new Uint8Array(output);
    } finally {
      ffmpeg.off("log", logListener);
      ffmpeg.off("progress", progressListener);
      for (const input of inputs) await ffmpeg.deleteFile(input.name).catch(() => undefined);
      await ffmpeg.deleteFile(outputName).catch(() => undefined);
    }
  });
  queue = task.catch(() => undefined);
  return task;
}

async function loadInput(file: File, label = "input"): Promise<FfmpegInput> {
  const extension = extensionOf(file.name) || "bin";
  return { name: `${label}.${extension}`, data: new Uint8Array(await file.arrayBuffer()) };
}

const audioCodecs: Record<string, { extension: string; codec: string[]; lossy: boolean; mime: string }> = {
  mp3: { extension: "mp3", codec: ["-c:a", "libmp3lame"], lossy: true, mime: "audio/mpeg" },
  wav: { extension: "wav", codec: ["-c:a", "pcm_s16le"], lossy: false, mime: "audio/wav" },
  aac: { extension: "m4a", codec: ["-c:a", "aac"], lossy: true, mime: "audio/mp4" },
  ogg: { extension: "ogg", codec: ["-c:a", "libvorbis"], lossy: true, mime: "audio/ogg" },
  flac: { extension: "flac", codec: ["-c:a", "flac"], lossy: false, mime: "audio/flac" }
};

export async function convertToAudio(
  file: File,
  format: string,
  bitrateKbps: number,
  onProgress?: (fraction: number) => void
): Promise<{ blob: Blob; extension: string }> {
  const target = audioCodecs[format] ?? audioCodecs.mp3;
  const outputName = `output.${target.extension}`;
  const bytes = await runFfmpeg(
    [await loadInput(file)],
    ([input]) => ["-i", input, "-vn", ...target.codec, ...(target.lossy ? ["-b:a", `${bitrateKbps}k`] : []), outputName],
    outputName,
    onProgress
  );
  return { blob: new Blob([bytes], { type: target.mime }), extension: target.extension };
}

export async function convertToPcmWav(file: File, sampleRate: number, onProgress?: (fraction: number) => void): Promise<Blob> {
  const bytes = await runFfmpeg(
    [await loadInput(file)],
    ([input]) => ["-i", input, "-vn", "-ac", "2", "-ar", String(sampleRate), "-c:a", "pcm_s16le", "decoded.wav"],
    "decoded.wav",
    onProgress
  );
  return new Blob([bytes], { type: "audio/wav" });
}

export async function extractAudioForTranscription(file: File, onProgress?: (fraction: number) => void): Promise<Blob> {
  const bytes = await runFfmpeg(
    [await loadInput(file)],
    ([input]) => ["-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", "speech.mp3"],
    "speech.mp3",
    onProgress
  );
  return new Blob([bytes], { type: "audio/mpeg" });
}

export async function convertToVideo(
  file: File,
  format: string,
  imageSeconds: number,
  onProgress?: (fraction: number) => void
): Promise<{ blob: Blob; extension: string }> {
  const webm = format === "webm";
  const extension = webm ? "webm" : format === "mov" ? "mov" : "mp4";
  const outputName = `output.${extension}`;
  const videoOnly = webm ? ["-c:v", "libvpx", "-b:v", "1500k"] : ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p"];
  const audioOnly = webm ? ["-c:a", "libvorbis"] : ["-c:a", "aac", "-b:a", "192k"];
  const kind = file.type.split("/")[0];
  const buildArguments = ([input]: string[]): string[] => {
    if (kind === "image") {
      return ["-loop", "1", "-i", input, "-t", String(imageSeconds), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-r", "24", ...videoOnly, outputName];
    }
    if (kind === "audio") {
      return ["-f", "lavfi", "-i", "color=c=0x0f172a:s=1280x720:r=24", "-i", input, "-shortest", ...videoOnly, ...audioOnly, outputName];
    }
    return ["-i", input, ...videoOnly, ...audioOnly, outputName];
  };
  const bytes = await runFfmpeg([await loadInput(file)], buildArguments, outputName, onProgress);
  return { blob: new Blob([bytes], { type: webm ? "video/webm" : extension === "mov" ? "video/quicktime" : "video/mp4" }), extension };
}

export async function compressVideoInBrowser(
  file: File,
  options: { crf: number; maxHeight: number },
  onProgress?: (fraction: number) => void
): Promise<Blob> {
  const bytes = await runFfmpeg(
    [await loadInput(file)],
    ([input]) => [
      "-i",
      input,
      "-vf",
      `scale=-2:min(ih\\,${options.maxHeight})`,
      "-c:v",
      "libx264",
      "-crf",
      String(options.crf),
      "-preset",
      "veryfast",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      "output.mp4"
    ],
    "output.mp4",
    onProgress
  );
  return new Blob([bytes], { type: "video/mp4" });
}

export async function videoToGif(
  file: File,
  options: { start: number; duration: number; fps: number; width: number },
  onProgress?: (fraction: number) => void
): Promise<Blob> {
  const filter = `fps=${options.fps},scale=${options.width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`;
  const bytes = await runFfmpeg(
    [await loadInput(file)],
    ([input]) => ["-ss", String(options.start), "-t", String(options.duration), "-i", input, "-vf", filter, "-loop", "0", "output.gif"],
    "output.gif",
    onProgress
  );
  return new Blob([bytes], { type: "image/gif" });
}
