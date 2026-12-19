import { toMono } from "./audio-dsp";

export async function decodeAudio(file: Blob, sampleRate: number): Promise<Float32Array[]> {
  const buffer = await file.arrayBuffer();
  const context = new AudioContext({ sampleRate });
  try {
    const decoded = await context.decodeAudioData(buffer);
    return Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index).slice());
  } finally {
    await context.close();
  }
}

export async function decodeWithFallback(
  file: File,
  sampleRate: number,
  convert: (file: File, sampleRate: number) => Promise<Blob>
): Promise<Float32Array[]> {
  try {
    return await decodeAudio(file, sampleRate);
  } catch {
    return decodeAudio(await convert(file, sampleRate), sampleRate);
  }
}

export async function decodeMono16k(file: File, convert: (file: File, sampleRate: number) => Promise<Blob>): Promise<Float32Array> {
  return toMono(await decodeWithFallback(file, 16000, convert));
}
