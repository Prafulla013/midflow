import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = process.cwd();

const assets = [
  ["node_modules/pdfjs-dist/build/pdf.worker.min.js", "public/pdf.worker.min.js"],
  ["node_modules/pdfjs-dist/standard_fonts", "public/pdfjs/standard_fonts"],
  ["node_modules/pdfjs-dist/cmaps", "public/pdfjs/cmaps"],
  ["node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js", "public/ffmpeg/core/ffmpeg-core.js"],
  ["node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm", "public/ffmpeg/core/ffmpeg-core.wasm"],
  ["node_modules/@ffmpeg/ffmpeg/dist/esm", "public/ffmpeg/worker"]
];

for (const [source, target] of assets) {
  const from = resolve(root, source);
  const to = resolve(root, target);
  if (!existsSync(from)) continue;
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}
