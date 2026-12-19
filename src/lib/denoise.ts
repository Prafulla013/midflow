import { mixDryWet } from "./audio-dsp";

export async function denoiseChannels(
  channels: Float32Array[],
  strength: number,
  onProgress: (fraction: number) => void
): Promise<Float32Array[]> {
  const { Rnnoise } = await import("@shiguredo/rnnoise-wasm");
  const rnnoise = await Rnnoise.load();
  const frameSize = rnnoise.frameSize;
  const results: Float32Array[] = [];
  for (const [channelIndex, channel] of channels.entries()) {
    const state = rnnoise.createDenoiseState();
    const cleaned = new Float32Array(channel.length);
    const frame = new Float32Array(frameSize);
    for (let start = 0; start < channel.length; start += frameSize) {
      const available = Math.min(frameSize, channel.length - start);
      frame.fill(0);
      for (let index = 0; index < available; index += 1) frame[index] = channel[start + index] * 32768;
      state.processFrame(frame);
      for (let index = 0; index < available; index += 1) cleaned[start + index] = frame[index] / 32768;
      if ((start / frameSize) % 4000 === 0) {
        onProgress((channelIndex + start / channel.length) / channels.length);
        await new Promise((resolve) => setTimeout(resolve));
      }
    }
    state.destroy();
    results.push(mixDryWet(channel, cleaned, strength));
  }
  onProgress(1);
  return results;
}
