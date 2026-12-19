import type { AiMessage, AiRequest } from "./ai-messages";

let worker: Worker | null = null;
let counter = 0;

function getWorker(): Worker {
  if (!worker) worker = new Worker(new URL("../workers/ai.worker.ts", import.meta.url), { type: "module" });
  return worker;
}

export function runAiTask<T>(
  request: AiRequest,
  onProgress: (fraction: number, label: string) => void,
  signal: AbortSignal
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Cancelled", "AbortError"));
      return;
    }
    const active = getWorker();
    counter += 1;
    const id = counter;
    const cleanup = () => {
      active.removeEventListener("message", onMessage);
      active.removeEventListener("error", onFailure);
      signal.removeEventListener("abort", onAbort);
    };
    const onMessage = (event: MessageEvent<AiMessage>) => {
      const message = event.data;
      if (message.id !== id) return;
      if (message.type === "progress") {
        onProgress(message.fraction, message.label);
        return;
      }
      cleanup();
      if (message.type === "error") reject(new Error(message.message));
      else resolve(message.payload as T);
    };
    const onFailure = (event: ErrorEvent) => {
      cleanup();
      worker?.terminate();
      worker = null;
      reject(new Error(event.message || "The in-browser model could not start."));
    };
    const onAbort = () => {
      cleanup();
      active.terminate();
      worker = null;
      reject(new DOMException("Cancelled", "AbortError"));
    };
    active.addEventListener("message", onMessage);
    active.addEventListener("error", onFailure);
    signal.addEventListener("abort", onAbort, { once: true });
    const transfer = request.task === "transcribe" ? [request.audio.buffer] : [];
    active.postMessage({ ...request, id }, transfer);
  });
}
