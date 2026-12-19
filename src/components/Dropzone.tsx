"use client";

import { ArrowDown, ArrowUp, FileText, Upload, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { formatBytes, matchesAccept } from "@/lib/format";

interface DropzoneProps {
  accept?: string;
  multiple?: boolean;
  sortable?: boolean;
  capture?: boolean;
  files: File[];
  disabled?: boolean;
  onFilesChange: (files: File[]) => void;
}

function describeAccepted(accept?: string): string {
  if (!accept) return "";
  const extensions = new Set<string>();
  accept.split(",").forEach((rule) => {
    const value = rule.trim().toLowerCase();
    if (value.startsWith(".")) extensions.add(value.slice(1).toUpperCase());
  });
  const groups: string[] = [];
  if (/video\//.test(accept)) groups.push("video");
  if (/audio\//.test(accept)) groups.push("audio");
  if (extensions.size === 0 && /image\//.test(accept)) groups.push("images");
  if (extensions.size > 0 && groups.length === 0) return [...extensions].slice(0, 6).join(", ");
  return groups.join(" or ");
}

export default function Dropzone({ accept, multiple, sortable, capture, files, disabled, onFilesChange }: DropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState(false);
  const formats = useMemo(() => describeAccepted(accept), [accept]);

  const receive = (incoming: FileList | File[]) => {
    const candidates = [...incoming];
    const accepted = accept ? candidates.filter((file) => matchesAccept(file, accept)) : candidates;
    setRejected(accepted.length < candidates.length);
    if (accepted.length === 0) return;
    onFilesChange(multiple ? [...files, ...accepted] : [accepted[0]]);
  };

  const move = (index: number, direction: -1 | 1) => {
    const next = [...files];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setRejected(false);
    onFilesChange(next);
  };

  const hasFiles = files.length > 0;

  return (
    <section aria-label="File upload" className="space-y-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled) receive(event.dataTransfer.files);
        }}
        className={clsx(
          "flex flex-col items-center gap-5 rounded-lg border-2 border-dashed px-6 text-center transition-colors",
          hasFiles ? "py-8" : "py-14",
          dragging ? "border-signal-600 bg-signal-50" : "border-ink-600 bg-paper-50",
          disabled && "opacity-60"
        )}
      >
        <Upload aria-hidden className={clsx("h-9 w-9 text-ink-900", dragging ? "hop" : "float")} strokeWidth={1.75} />
        <div>
          <p className="display text-3xl text-ink-900">{multiple ? "Drop files here" : "Drop a file here"}</p>
          <p className="mt-2 text-sm text-ink-700">
            or pick {multiple ? "them" : "it"} from your {capture ? "camera or " : ""}device{formats ? <span className="text-ink-600">. Accepts {formats}.</span> : null}
          </p>
        </div>
        <label htmlFor={inputId} className={clsx("btn-primary cursor-pointer", disabled && "pointer-events-none opacity-60")}>
          {hasFiles && multiple ? "Add more files" : multiple ? "Choose files" : hasFiles ? "Choose a different file" : "Choose file"}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          capture={capture ? "environment" : undefined}
          disabled={disabled}
          onChange={(event) => {
            if (event.target.files) receive(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {rejected ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          Some files were skipped because that type is not supported here.
        </p>
      ) : null}

      {hasFiles ? (
        <ul className="border-t border-ink-900" aria-label="Selected files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="drop-in flex items-center gap-3 border-b border-ink-200 py-3" style={{ ["--i" as string]: 0 }}>
              <FileText aria-hidden className="h-5 w-5 shrink-0 text-ink-600" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink-900">{file.name}</span>
                <span className="block font-mono text-xs text-ink-600">{formatBytes(file.size)}</span>
              </span>
              {sortable && files.length > 1 ? (
                <span className="flex shrink-0">
                  <button type="button" aria-label={`Move ${file.name} up`} disabled={index === 0 || disabled} onClick={() => move(index, -1)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-700 hover:bg-paper-200 disabled:opacity-30">
                    <ArrowUp aria-hidden className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label={`Move ${file.name} down`} disabled={index === files.length - 1 || disabled} onClick={() => move(index, 1)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-700 hover:bg-paper-200 disabled:opacity-30">
                    <ArrowDown aria-hidden className="h-4 w-4" />
                  </button>
                </span>
              ) : null}
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => {
                  setRejected(false);
                  onFilesChange(files.filter((_, position) => position !== index));
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-700 hover:bg-red-50 hover:text-red-700"
              >
                <X aria-hidden className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
