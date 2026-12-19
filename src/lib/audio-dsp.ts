export interface StereoAudio {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const channelCount = channels.length;
  const length = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = length * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let frame = 0; frame < length; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

export function peakOf(channels: Float32Array[]): number {
  let peak = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const value = Math.abs(channel[index]);
      if (value > peak) peak = value;
    }
  }
  return peak;
}

export function normalizePeak(channels: Float32Array[], target = 0.94): void {
  const peak = peakOf(channels);
  if (peak < 1e-6) return;
  const gain = target / peak;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) channel[index] *= gain;
  }
}

export function highpass(input: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
  const omega = (2 * Math.PI * cutoffHz) / sampleRate;
  const cosine = Math.cos(omega);
  const alpha = Math.sin(omega) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 + cosine) / 2 / a0;
  const b1 = -(1 + cosine) / a0;
  const b2 = b0;
  const a1 = (-2 * cosine) / a0;
  const a2 = (1 - alpha) / a0;
  const output = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < input.length; index += 1) {
    const x0 = input[index];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    output[index] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return output;
}

function reversed(input: Float32Array): Float32Array {
  const output = new Float32Array(input.length);
  for (let index = 0; index < input.length; index += 1) output[index] = input[input.length - 1 - index];
  return output;
}

export function zeroPhaseHighpass(input: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
  const forward = highpass(input, sampleRate, cutoffHz);
  return reversed(highpass(reversed(forward), sampleRate, cutoffHz));
}

export function separateVocals(
  audio: StereoAudio,
  options: { keepLowEnd: boolean; cutoffHz: number }
): { instrumental: StereoAudio; vocals: Float32Array } {
  const length = audio.left.length;
  const mid = new Float32Array(length);
  const side = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    mid[index] = (audio.left[index] + audio.right[index]) / 2;
    side[index] = (audio.left[index] - audio.right[index]) / 2;
  }
  const centerAbove = zeroPhaseHighpass(mid, audio.sampleRate, options.cutoffHz);
  const instrumental = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const lowEnd = options.keepLowEnd ? mid[index] - centerAbove[index] : 0;
    instrumental[index] = side[index] + lowEnd;
  }
  return {
    instrumental: { left: instrumental, right: instrumental.slice(), sampleRate: audio.sampleRate },
    vocals: options.keepLowEnd ? centerAbove : mid
  };
}

export function mixDryWet(dry: Float32Array, wet: Float32Array, wetAmount: number): Float32Array {
  const output = new Float32Array(dry.length);
  for (let index = 0; index < dry.length; index += 1) output[index] = dry[index] * (1 - wetAmount) + wet[index] * wetAmount;
  return output;
}

export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const length = channels[0].length;
  const mono = new Float32Array(length);
  for (const channel of channels) {
    for (let index = 0; index < length; index += 1) mono[index] += channel[index] / channels.length;
  }
  return mono;
}
