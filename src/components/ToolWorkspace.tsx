"use client";

import { Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { planFlow, type FlowPlan } from "@/lib/flow-model";
import { defaultOptionValues } from "@/lib/tools";
import { formatBytes } from "@/lib/format";
import type { OptionValue, OptionValues, ToolDefinition, ToolOutput } from "@/lib/types";
import Dropzone from "./Dropzone";
import FlowStage from "./FlowStage";
import OptionsForm from "./OptionsForm";
import PdfEditor from "./PdfEditor";
import ResultsPanel from "./ResultsPanel";

type Phase = "idle" | "running" | "done";

interface PdfFacts {
  pages?: number;
  encrypted?: boolean;
}

const stepLabels = ["Add file", "Options", "Download"];

function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Progress" className="flex flex-wrap gap-x-8 gap-y-2 border-b border-ink-200 pb-4">
      {stepLabels.map((label, index) => {
        const number = index + 1;
        return (
          <li key={label} aria-current={number === current ? "step" : undefined} className={number === current ? "text-ink-900" : "text-ink-600"}>
            <span className="label">{String(number).padStart(2, "0")}</span>{" "}
            <span className={number === current ? "border-b-2 border-signal-500 pb-0.5 text-sm font-bold" : "text-sm"}>{label}</span>
            <span className="sr-only">{number < current ? " (completed)" : number === current ? " (current step)" : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function ToolWorkspace({ tool }: { tool: ToolDefinition }) {
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [values, setValues] = useState<OptionValues>(() => defaultOptionValues(tool.options));
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState({ fraction: 0, label: "" });
  const [outputs, setOutputs] = useState<ToolOutput[]>([]);
  const [error, setError] = useState("");
  const [facts, setFacts] = useState<PdfFacts | null>(null);
  const [plan, setPlan] = useState<FlowPlan | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isEditor = tool.input === "pdf-editor" || tool.input === "pdf-signer";
  const needsFiles = tool.input === "files" || isEditor;
  const minFiles = tool.minFiles ?? 1;

  useEffect(() => {
    setFacts(null);
    if (!tool.showMetadata || files.length !== 1) return;
    let cancelled = false;
    import("@/lib/client-engine")
      .then((engine) => engine.getPdfPageCount(files[0]))
      .then((pages) => !cancelled && setFacts({ pages }))
      .catch((reason: unknown) => !cancelled && setFacts({ encrypted: reason instanceof Error && /protected/.test(reason.message) }));
    return () => {
      cancelled = true;
    };
  }, [files, tool.showMetadata]);

  const reset = useCallback(() => {
    setFiles([]);
    setText("");
    setOutputs([]);
    setError("");
    setPhase("idle");
    setPlan(null);
    setProgress({ fraction: 0, label: "" });
  }, []);

  const changeFiles = (next: File[]) => {
    setFiles(next);
    setError("");
  };

  const changeOption = (name: string, value: OptionValue) => setValues((current) => ({ ...current, [name]: value }));

  const run = async () => {
    if (!tool.processor) return;
    if (needsFiles && files.length < minFiles) {
      setError(minFiles > 1 ? `Add at least ${minFiles} files.` : "Add a file first.");
      return;
    }
    if (tool.input === "text" && !text.trim()) {
      setError("Enter some text first.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setPlan(planFlow(tool.processor, values, files.map((file) => file.name), text));
    setPhase("running");
    setError("");
    setProgress({ fraction: 0, label: "Starting" });
    try {
      const { processors } = await import("@/lib/processors");
      const results = await processors[tool.processor](
        { files, text },
        values,
        {
          signal: controller.signal,
          report: (fraction, label) => setProgress((current) => ({ fraction: Math.min(1, Math.max(0, fraction)), label: label ?? current.label }))
        }
      );
      setOutputs(results);
      setPhase("done");
    } catch (reason) {
      setPhase("idle");
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError(reason instanceof Error ? reason.message : "Something went wrong.");
    } finally {
      abortRef.current = null;
    }
  };

  const running = phase === "running";
  const step: 1 | 2 | 3 = phase === "done" ? 3 : files.length > 0 || text.trim().length > 0 ? 2 : 1;
  const frame = "card space-y-8 p-5 sm:p-8";

  if (phase === "done") {
    return (
      <section aria-label="Workspace" className={frame}>
        <Steps current={3} />
        {plan ? <FlowStage plan={plan} progress={1} running={false} done label="Finished" idPrefix="flow-done" /> : null}
        <ResultsPanel outputs={outputs} onReset={reset} />
      </section>
    );
  }

  if (isEditor && files.length === 1 && outputs.length === 0) {
    return (
      <section aria-label="Workspace" className={frame}>
        <Steps current={2} />
        <PdfEditor
          file={files[0]}
          mode={tool.input === "pdf-signer" ? "sign" : "edit"}
          onExport={(results) => {
            setOutputs(results);
            setPhase("done");
          }}
        />
        <button type="button" onClick={reset} className="btn-secondary">
          Choose a different file
        </button>
      </section>
    );
  }

  return (
    <section aria-label="Workspace" className={frame}>
      <Steps current={step} />

      {needsFiles ? (
        <Dropzone accept={tool.accept} multiple={tool.multiple} sortable={tool.sortable} capture={tool.capture} files={files} disabled={running} onFilesChange={changeFiles} />
      ) : null}

      {tool.input === "text" ? (
        <div>
          <label htmlFor="tool-text" className="mb-2 block text-base font-semibold text-ink-900">
            {tool.textLabel}
          </label>
          <textarea id="tool-text" rows={tool.textRows ?? 4} value={text} disabled={running} placeholder={tool.textPlaceholder} onChange={(event) => setText(event.target.value)} className="field !rounded-md !p-4 !text-base" />
        </div>
      ) : null}

      {facts && tool.showMetadata ? (
        <p className="rounded-md bg-moss-100 px-5 py-3 text-sm font-bold text-moss-700">
          {facts.encrypted
            ? "This PDF is password-protected. Unlock it first."
            : facts.pages
              ? `${facts.pages} page${facts.pages === 1 ? "" : "s"} · ${formatBytes(files[0].size)}`
              : formatBytes(files[0].size)}
        </p>
      ) : null}

      {!isEditor ? <OptionsForm fields={tool.options} values={values} disabled={running} onChange={changeOption} /> : null}

      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}

      {running && plan ? (
        <div className="space-y-4">
          <FlowStage plan={plan} progress={progress.fraction} running label={progress.label || "Working"} idPrefix="flow-run" />
          <button type="button" onClick={() => abortRef.current?.abort()} className="btn-secondary">
            <Square aria-hidden className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      ) : isEditor ? null : (
        <button type="button" onClick={run} className="btn-primary w-full sm:w-auto">
          {tool.actionLabel}
        </button>
      )}
    </section>
  );
}
