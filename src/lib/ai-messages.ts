export interface TranslateRequest {
  task: "translate";
  model: string;
  texts: string[];
  srcCode?: string;
  tgtCode?: string;
}

export interface TranscribeRequest {
  task: "transcribe";
  model: string;
  audio: Float32Array;
  language?: string;
  translate: boolean;
}

export interface SpeechRequest {
  task: "speech";
  text: string;
  voice: string;
  speed: number;
}

export type AiRequest = TranslateRequest | TranscribeRequest | SpeechRequest;

export interface TranscriptChunk {
  start: number;
  end: number;
  text: string;
}

export interface TranscribeResult {
  text: string;
  segments: TranscriptChunk[];
}

export interface SpeechResult {
  audio: Float32Array;
  sampleRate: number;
}

export type AiMessage =
  | { id: number; type: "progress"; fraction: number; label: string }
  | { id: number; type: "result"; payload: unknown }
  | { id: number; type: "error"; message: string };
