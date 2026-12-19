"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

export interface SignatureImage {
  bytes: Uint8Array;
  previewUrl: string;
  ratio: number;
}

interface SignaturePadProps {
  onReady: (signature: SignatureImage) => void;
}

const WIDTH = 520;
const HEIGHT = 180;

async function cropToInk(source: HTMLCanvasElement, bounds: { minX: number; minY: number; maxX: number; maxY: number }): Promise<SignatureImage | null> {
  const padding = 8;
  const x = Math.max(0, bounds.minX - padding);
  const y = Math.max(0, bounds.minY - padding);
  const width = Math.min(source.width - x, bounds.maxX - bounds.minX + padding * 2);
  const height = Math.min(source.height - y, bounds.maxY - bounds.minY + padding * 2);
  if (width < 4 || height < 4) return null;
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  output.getContext("2d")?.drawImage(source, x, y, width, height, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, "image/png"));
  if (!blob) return null;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), previewUrl: output.toDataURL("image/png"), ratio: height / width };
}

export default function SignaturePad({ onReady }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const boundsRef = useRef({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [typed, setTyped] = useState("");
  const [empty, setEmpty] = useState(true);

  const clear = () => {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, WIDTH, HEIGHT);
    boundsRef.current = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    setEmpty(true);
  };

  useEffect(() => {
    clear();
  }, [mode]);

  useEffect(() => {
    if (mode !== "type") return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    if (!typed.trim()) {
      setEmpty(true);
      return;
    }
    context.fillStyle = "#0f172a";
    context.font = "italic 64px 'Segoe Script','Brush Script MT','Snell Roundhand',cursive";
    context.textBaseline = "middle";
    const metrics = context.measureText(typed);
    context.fillText(typed, 16, HEIGHT / 2);
    boundsRef.current = { minX: 16, minY: HEIGHT / 2 - 48, maxX: Math.min(WIDTH, 16 + metrics.width), maxY: HEIGHT / 2 + 48 };
    setEmpty(false);
  }, [typed, mode]);

  const pointFor = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * WIDTH, y: ((event.clientY - rect.top) / rect.height) * HEIGHT };
  };

  const startStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "draw") return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const { x, y } = pointFor(event);
    context.strokeStyle = "#0f172a";
    context.lineWidth = 2.6;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(x, y);
  };

  const continueStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const { x, y } = pointFor(event);
    context.lineTo(x, y);
    context.stroke();
    const bounds = boundsRef.current;
    bounds.minX = Math.min(bounds.minX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.maxY = Math.max(bounds.maxY, y);
    setEmpty(false);
  };

  const confirm = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const signature = await cropToInk(canvas, boundsRef.current);
    if (signature) onReady(signature);
  };

  return (
    <div className="space-y-3 rounded-md border border-ink-200 bg-white p-4">
      <div role="tablist" aria-label="Signature method" className="flex gap-2">
        {(["draw", "type"] as const).map((entry) => (
          <button key={entry} type="button" role="tab" aria-selected={mode === entry} onClick={() => setMode(entry)} className={clsx("rounded-lg px-3 py-1.5 text-sm font-medium", mode === entry ? "bg-signal-500 text-ink-900" : "bg-paper-200 text-ink-800 hover:bg-paper-200")}>
            {entry === "draw" ? "Draw" : "Type"}
          </button>
        ))}
      </div>
      {mode === "type" ? (
        <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Type your name" aria-label="Typed signature" className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm" />
      ) : null}
      <canvas
        ref={canvasRef}
        width={WIDTH}
        height={HEIGHT}
        aria-label="Signature canvas"
        onPointerDown={startStroke}
        onPointerMove={continueStroke}
        onPointerUp={() => {
          drawingRef.current = false;
        }}
        className="h-auto w-full max-w-[520px] touch-none rounded-lg border border-dashed border-signal-500 bg-paper-50"
      />
      <div className="flex gap-2">
        <button type="button" onClick={confirm} disabled={empty} className="rounded-lg bg-signal-500 px-4 py-2 text-sm font-medium text-ink-900 hover:bg-ink-300 disabled:opacity-50">
          Use this signature
        </button>
        <button type="button" onClick={() => (mode === "type" ? setTyped("") : clear())} className="rounded-lg border border-ink-200 px-4 py-2 text-sm font-medium text-ink-800 hover:bg-paper-200">
          Clear
        </button>
      </div>
    </div>
  );
}
