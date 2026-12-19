"use client";

import { Download, FileArchive, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { downloadBlob, zipBlobs } from "@/lib/client-engine";
import { formatBytes } from "@/lib/format";
import type { ToolOutput } from "@/lib/types";

interface ResultsPanelProps {
  outputs: ToolOutput[];
  onReset: () => void;
}

function Preview({ output, url }: { output: ToolOutput; url: string | null }) {
  const type = output.blob?.type ?? "";
  if (output.text !== undefined) {
    return <textarea readOnly aria-label={`Text from ${output.name}`} value={output.text} rows={8} className="field mt-4 font-mono text-xs" />;
  }
  if (!url) return null;
  if (type.startsWith("image/")) return <img src={url} alt={`Preview of ${output.name}`} className="mt-4 max-h-80 rounded-md border border-ink-200 object-contain" />;
  if (type.startsWith("audio/")) return <audio controls src={url} className="mt-4 w-full" />;
  if (type.startsWith("video/")) return <video controls src={url} className="mt-4 max-h-80 w-full rounded-md" />;
  return null;
}

export default function ResultsPanel({ outputs, onReset }: ResultsPanelProps) {
  const [zipping, setZipping] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const urls = useMemo(() => outputs.map((output) => (output.blob ? URL.createObjectURL(output.blob) : null)), [outputs]);

  useEffect(() => () => urls.forEach((url) => url && URL.revokeObjectURL(url)), [urls]);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const downloadable = outputs.filter((output) => output.blob);

  const downloadAll = async () => {
    setZipping(true);
    try {
      downloadBlob(await zipBlobs(downloadable.map((output) => ({ name: output.name, blob: output.blob as Blob }))), "results.zip");
    } finally {
      setZipping(false);
    }
  };

  return (
    <section aria-label="Results" className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label flex items-center gap-2 text-moss-700">
            <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 overflow-visible" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12.5l5 5L20 6.5" className="draw-check" />
            </svg>{" "}
            Finished
          </p>
          <h2 ref={headingRef} tabIndex={-1} className="display mt-2 text-4xl text-ink-900 outline-none">
            {outputs.length === 1 ? "Your file is ready." : `${outputs.length} files are ready.`}
          </h2>
        </div>
        <div className="flex flex-wrap gap-3">
          {downloadable.length > 1 ? (
            <button type="button" onClick={downloadAll} disabled={zipping} className="btn-primary">
              <FileArchive aria-hidden className="h-4 w-4" />
              {zipping ? "Zipping…" : "Download all (ZIP)"}
            </button>
          ) : null}
          <button type="button" onClick={onReset} className="btn-secondary">
            <RotateCcw aria-hidden className="h-4 w-4" />
            Start over
          </button>
        </div>
      </header>
      <ul className="border-t border-ink-900">
        {outputs.map((output, index) => (
          <li key={`${output.name}-${index}`} className="drop-in border-b border-ink-200 py-5" style={{ ["--i" as string]: index }}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-ink-900">{output.name}</p>
                <p className="mt-0.5 text-sm text-ink-700">
                  <span className="font-mono text-xs">{output.blob ? formatBytes(output.blob.size) : "Hosted file"}</span>
                  {output.note ? ` · ${output.note}` : ""}
                </p>
              </div>
              {output.blob ? (
                <button type="button" onClick={() => downloadBlob(output.blob as Blob, output.name)} className="btn-primary !min-h-[44px] !px-5 !py-2 !text-sm">
                  <Download aria-hidden className="h-4 w-4" />
                  Download
                </button>
              ) : output.url ? (
                <a href={output.url} target="_blank" rel="noopener noreferrer" className="btn-primary !min-h-[44px] !px-5 !py-2 !text-sm">
                  <Download aria-hidden className="h-4 w-4" />
                  Open file
                </a>
              ) : null}
            </div>
            <Preview output={output} url={urls[index]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
