import type { TranscriptSegment } from "./types";

function clock(seconds: number, separator: "," | "."): string {
  const totalMilliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMilliseconds / 3600000);
  const minutes = Math.floor((totalMilliseconds % 3600000) / 60000);
  const secs = Math.floor((totalMilliseconds % 60000) / 1000);
  const milliseconds = totalMilliseconds % 1000;
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}${separator}${pad(milliseconds, 3)}`;
}

export function toSrt(segments: TranscriptSegment[]): string {
  return segments
    .map((segment, index) => `${index + 1}\n${clock(segment.start, ",")} --> ${clock(segment.end, ",")}\n${segment.text.trim()}\n`)
    .join("\n");
}

export function toTimestampedText(segments: TranscriptSegment[]): string {
  return segments.map((segment) => `[${clock(segment.start, ".").slice(0, 8)}] ${segment.text.trim()}`).join("\n");
}
