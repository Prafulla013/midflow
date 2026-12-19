export interface MusicStyle {
  id: string;
  label: string;
  keywords: string[];
  bpm: [number, number];
  scale: number[];
  progressions: number[][];
  root: number;
  swing: number;
  drums: "lofi" | "four" | "soft" | "none" | "jazz";
  pad: number;
  keys: number;
  bass: number;
  lead: number;
  texture: number;
  reverb: number;
}

export interface GeneratedMusic {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  summary: string;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

export const musicStyles: MusicStyle[] = [
  { id: "lofi", label: "Lo-fi", keywords: ["lofi", "lo-fi", "chill", "study", "relax", "calm", "cozy", "rain", "coffee", "sleep"], bpm: [70, 84], scale: DORIAN, progressions: [[1, 4, 6, 5], [2, 5, 1, 6], [1, 6, 4, 5]], root: 57, swing: 0.16, drums: "lofi", pad: 0.5, keys: 0.9, bass: 0.7, lead: 0.4, texture: 0.5, reverb: 0.25 },
  { id: "ambient", label: "Ambient", keywords: ["ambient", "space", "dream", "ethereal", "meditation", "float", "calm", "drone", "peaceful", "night"], bpm: [52, 64], scale: LYDIAN, progressions: [[1, 5, 6, 4], [1, 4, 1, 5]], root: 55, swing: 0, drums: "none", pad: 1, keys: 0.35, bass: 0.35, lead: 0.3, texture: 0.15, reverb: 0.7 },
  { id: "cinematic", label: "Cinematic", keywords: ["epic", "cinematic", "dramatic", "film", "trailer", "heroic", "orchestral", "adventure", "powerful"], bpm: [84, 100], scale: MINOR, progressions: [[1, 6, 3, 7], [1, 7, 6, 7], [6, 7, 1, 1]], root: 52, swing: 0, drums: "soft", pad: 0.9, keys: 0.5, bass: 0.8, lead: 0.7, texture: 0, reverb: 0.5 },
  { id: "upbeat", label: "Upbeat", keywords: ["happy", "upbeat", "energetic", "pop", "dance", "summer", "fun", "bright", "party", "positive", "workout"], bpm: [112, 126], scale: MAJOR, progressions: [[1, 5, 6, 4], [1, 4, 5, 4], [6, 4, 1, 5]], root: 60, swing: 0, drums: "four", pad: 0.35, keys: 0.7, bass: 0.9, lead: 0.8, texture: 0, reverb: 0.2 },
  { id: "jazz", label: "Jazz", keywords: ["jazz", "swing", "cafe", "smooth", "lounge", "bossa", "restaurant", "elegant"], bpm: [92, 108], scale: DORIAN, progressions: [[2, 5, 1, 1], [1, 6, 2, 5], [3, 6, 2, 5]], root: 55, swing: 0.3, drums: "jazz", pad: 0.15, keys: 1, bass: 0.8, lead: 0.55, texture: 0.05, reverb: 0.3 },
  { id: "dark", label: "Dark", keywords: ["dark", "tense", "horror", "mystery", "mysterious", "suspense", "thriller", "ominous", "creepy", "noir"], bpm: [60, 76], scale: PHRYGIAN, progressions: [[1, 2, 1, 7], [1, 1, 6, 2]], root: 50, swing: 0, drums: "soft", pad: 0.85, keys: 0.35, bass: 0.9, lead: 0.4, texture: 0.1, reverb: 0.55 }
];

export function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickStyle(prompt: string): MusicStyle {
  const words = prompt.toLowerCase();
  let best: { style: MusicStyle; score: number } | null = null;
  for (const style of musicStyles) {
    const score = style.keywords.reduce((total, keyword) => total + (words.includes(keyword) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { style, score };
  }
  return best?.style ?? musicStyles[hashString(words) % musicStyles.length];
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function midiToHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function degreeToMidi(style: MusicStyle, degree: number, octave: number): number {
  const index = degree - 1;
  const wrapped = ((index % 7) + 7) % 7;
  const octaveShift = Math.floor(index / 7);
  return style.root + style.scale[wrapped] + 12 * (octave + octaveShift);
}

function chordTones(style: MusicStyle, degree: number, octave: number, extended: boolean): number[] {
  const tones = [degreeToMidi(style, degree, octave), degreeToMidi(style, degree + 2, octave), degreeToMidi(style, degree + 4, octave)];
  if (extended) tones.push(degreeToMidi(style, degree + 6, octave));
  return tones;
}

interface Voice {
  start: number;
  length: number;
  hz: number;
  gain: number;
  pan: number;
}

function renderVoices(
  voices: Voice[],
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  shape: (phase: number, time: number, hz: number) => number,
  envelope: (time: number, length: number) => number
): void {
  for (const voice of voices) {
    const begin = Math.floor(voice.start * sampleRate);
    const count = Math.floor(voice.length * sampleRate);
    const panLeft = Math.cos(((voice.pan + 1) * Math.PI) / 4);
    const panRight = Math.sin(((voice.pan + 1) * Math.PI) / 4);
    for (let sample = 0; sample < count; sample += 1) {
      const target = begin + sample;
      if (target >= left.length) break;
      const time = sample / sampleRate;
      const phase = 2 * Math.PI * voice.hz * time;
      const value = shape(phase, time, voice.hz) * envelope(time, voice.length) * voice.gain;
      left[target] += value * panLeft;
      right[target] += value * panRight;
    }
  }
}

function addReverb(left: Float32Array, right: Float32Array, sampleRate: number, amount: number): void {
  if (amount <= 0) return;
  const combDelays = [0.0297, 0.0371, 0.0411, 0.0437].map((seconds) => Math.floor(seconds * sampleRate));
  const process = (source: Float32Array, offset: number): Float32Array => {
    const output = new Float32Array(source.length);
    for (const delay of combDelays) {
      const length = delay + offset;
      const buffer = new Float32Array(length);
      let position = 0;
      for (let index = 0; index < source.length; index += 1) {
        const delayed = buffer[position];
        buffer[position] = source[index] + delayed * 0.78;
        position = (position + 1) % length;
        output[index] += delayed * 0.25;
      }
    }
    return output;
  };
  const wetLeft = process(left, 0);
  const wetRight = process(right, 31);
  for (let index = 0; index < left.length; index += 1) {
    left[index] += wetLeft[index] * amount;
    right[index] += wetRight[index] * amount;
  }
}

export function generateMusic(prompt: string, seconds: number, variation = 1, sampleRate = 44100): GeneratedMusic {
  const style = pickStyle(prompt);
  const random = seededRandom(hashString(`${prompt.trim().toLowerCase()}#${variation}`));
  const bpm = Math.round(style.bpm[0] + random() * (style.bpm[1] - style.bpm[0]));
  const beat = 60 / bpm;
  const bar = beat * 4;
  const rootShift = Math.floor(random() * 5) - 2;
  const tuned: MusicStyle = { ...style, root: style.root + rootShift };
  const progression = tuned.progressions[Math.floor(random() * tuned.progressions.length)];
  const total = Math.floor(seconds * sampleRate);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const bars = Math.ceil(seconds / bar);

  const pads: Voice[] = [];
  const keys: Voice[] = [];
  const basses: Voice[] = [];
  const leads: Voice[] = [];

  const motif: { step: number; degree: number; length: number }[] = [];
  let degree = 5 + Math.floor(random() * 3);
  for (let step = 0; step < 8; step += 1) {
    if (random() < 0.28) continue;
    degree = Math.max(3, Math.min(11, degree + Math.floor(random() * 5) - 2));
    motif.push({ step, degree, length: random() < 0.35 ? 2 : 1 });
  }

  for (let index = 0; index < bars; index += 1) {
    const chordDegree = progression[index % progression.length];
    const start = index * bar;
    const tones = chordTones(tuned, chordDegree, 0, tuned.id === "jazz" || tuned.id === "lofi");
    if (tuned.pad > 0) {
      tones.forEach((note, toneIndex) => pads.push({ start, length: bar * 1.05, hz: midiToHz(note + 12), gain: 0.07 * tuned.pad, pan: toneIndex % 2 ? 0.4 : -0.4 }));
    }
    if (tuned.keys > 0) {
      const pattern = tuned.id === "upbeat" ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] : tuned.id === "jazz" ? [0, 1.33, 2, 3.33] : [0, 1.5, 2.5];
      pattern.forEach((offset, patternIndex) => {
        const swung = offset + (offset % 1 !== 0 ? tuned.swing * 0.5 : 0);
        const chosen = tones[(patternIndex + index) % tones.length];
        keys.push({ start: start + swung * beat, length: beat * 1.8, hz: midiToHz(chosen + 12), gain: 0.11 * tuned.keys, pan: (random() - 0.5) * 0.6 });
      });
    }
    if (tuned.bass > 0) {
      const rootNote = degreeToMidi(tuned, chordDegree, -1);
      const bassPattern = tuned.id === "upbeat" ? [0, 1, 2, 3] : tuned.id === "ambient" ? [0] : [0, 2.5];
      bassPattern.forEach((offset) => basses.push({ start: start + offset * beat, length: beat * (tuned.id === "ambient" ? 4 : 1.4), hz: midiToHz(rootNote), gain: 0.2 * tuned.bass, pan: 0 }));
    }
    if (tuned.lead > 0 && index >= 1 && (index % 2 === 0 || tuned.id === "upbeat")) {
      motif.forEach((note) => {
        const variationShift = index % 4 === 2 && random() < 0.5 ? 1 : 0;
        const swung = note.step * 0.5 + (note.step % 2 === 1 ? tuned.swing * 0.25 : 0);
        leads.push({ start: start + swung * beat, length: beat * 0.5 * note.length * 1.5, hz: midiToHz(degreeToMidi(tuned, note.degree + variationShift, 0)), gain: 0.1 * tuned.lead, pan: 0.2 });
      });
    }
  }

  renderVoices(pads, left, right, sampleRate, (phase) => Math.sin(phase) * 0.6 + Math.sin(phase * 2.003) * 0.25 + Math.sin(phase * 0.998) * 0.4, (time, length) => Math.min(1, time / (bar * 0.35)) * Math.max(0, 1 - Math.max(0, time - (length - bar * 0.4)) / (bar * 0.4)));
  renderVoices(keys, left, right, sampleRate, (phase) => Math.sin(phase) + 0.45 * Math.sin(phase * 2) + 0.12 * Math.sin(phase * 3.01), (time) => Math.min(1, time / 0.006) * Math.exp(-time * 3.2));
  renderVoices(basses, left, right, sampleRate, (phase) => Math.sin(phase) + 0.25 * Math.sin(phase * 2), (time, length) => Math.min(1, time / 0.01) * Math.exp(-time * (tuned.id === "ambient" ? 0.5 : 2.4)) * (time < length ? 1 : 0));
  renderVoices(leads, left, right, sampleRate, (phase, time) => Math.sin(phase + 0.15 * Math.sin(2 * Math.PI * 5.2 * time)) + 0.2 * Math.sin(phase * 2), (time) => Math.min(1, time / 0.02) * Math.exp(-time * 3.8));

  if (tuned.drums !== "none") {
    const drumRandom = seededRandom(hashString(prompt) + variation);
    for (let index = 0; index < bars; index += 1) {
      for (let step = 0; step < 16; step += 1) {
        const stepTime = index * bar + step * (beat / 4) + (step % 2 === 1 ? tuned.swing * (beat / 4) : 0);
        const begin = Math.floor(stepTime * sampleRate);
        if (begin >= total) continue;
        const isKick = tuned.drums === "four" ? step % 4 === 0 : tuned.drums === "jazz" ? step === 0 || step === 10 : step === 0 || step === 7 || step === 10;
        const isSnare = tuned.drums === "jazz" ? false : step === 4 || step === 12;
        const isHat = tuned.drums === "four" ? step % 2 === 0 : tuned.drums === "soft" ? step % 4 === 0 : step % 2 === 0 && drumRandom() < 0.85;
        const isRide = tuned.drums === "jazz" && (step === 0 || step === 6 || step === 8 || step === 14);
        const place = (length: number, gain: number, sound: (time: number) => number) => {
          const count = Math.floor(length * sampleRate);
          for (let sample = 0; sample < count && begin + sample < total; sample += 1) {
            const value = sound(sample / sampleRate) * gain;
            left[begin + sample] += value;
            right[begin + sample] += value;
          }
        };
        if (isKick) place(0.28, 0.32, (time) => Math.sin(2 * Math.PI * (48 + 90 * Math.exp(-time * 38)) * time) * Math.exp(-time * 13));
        if (isSnare) place(0.2, 0.16, (time) => (drumRandom() * 2 - 1) * Math.exp(-time * 24) + 0.4 * Math.sin(2 * Math.PI * 190 * time) * Math.exp(-time * 30));
        if (isHat) place(0.06, tuned.drums === "lofi" ? 0.05 : 0.07, (time) => (drumRandom() * 2 - 1) * Math.exp(-time * 85));
        if (isRide) place(0.35, 0.06, (time) => (drumRandom() * 2 - 1) * Math.exp(-time * 14) * 0.7);
      }
    }
  }

  if (tuned.texture > 0) {
    const noiseRandom = seededRandom(hashString(prompt) + 99);
    for (let index = 0; index < total; index += 1) {
      const crackle = noiseRandom() < 0.0006 ? (noiseRandom() * 2 - 1) * 0.35 : 0;
      const hiss = (noiseRandom() * 2 - 1) * 0.004;
      left[index] += (crackle + hiss) * tuned.texture;
      right[index] += (crackle * 0.8 + hiss) * tuned.texture;
    }
  }

  addReverb(left, right, sampleRate, tuned.reverb);

  const fade = Math.min(Math.floor(sampleRate * 1.5), Math.floor(total / 4));
  for (let index = 0; index < fade; index += 1) {
    const fadeIn = Math.min(1, index / Math.floor(sampleRate * 0.15));
    const fadeOut = index / fade;
    left[index] *= fadeIn;
    right[index] *= fadeIn;
    left[total - 1 - index] *= fadeOut;
    right[total - 1 - index] *= fadeOut;
  }

  let peak = 0;
  for (let index = 0; index < total; index += 1) peak = Math.max(peak, Math.abs(left[index]), Math.abs(right[index]));
  const gain = peak > 0 ? 0.88 / peak : 1;
  for (let index = 0; index < total; index += 1) {
    left[index] = Math.tanh(left[index] * gain * 1.1) * 0.95;
    right[index] = Math.tanh(right[index] * gain * 1.1) * 0.95;
  }

  const keyName = NOTE_NAMES[((tuned.root % 12) + 12) % 12];
  const mode = tuned.scale === MAJOR ? "major" : tuned.scale === LYDIAN ? "Lydian" : tuned.scale === DORIAN ? "Dorian" : tuned.scale === PHRYGIAN ? "Phrygian" : "minor";
  return { left, right, sampleRate, summary: `${style.label} style, ${bpm} BPM, ${keyName} ${mode}` };
}
