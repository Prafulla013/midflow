"use client";

import { Highlighter, ImagePlus, MousePointerClick, PenLine, Plus, Square, Trash2, Type, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import clsx from "clsx";
import { openPdfForReading, stampPdfAnnotations } from "@/lib/client-engine";
import { baseName } from "@/lib/format";
import { collectUsedCharacters } from "@/lib/pdf-fonts";
import { applyTextEdits, type TextEditRequest } from "@/lib/pdf-text-edit";
import type { PageProjector, PdfAnnotation, StandardFontKey, ToolOutput } from "@/lib/types";
import SignaturePad, { type SignatureImage } from "./SignaturePad";

type EditorTool = "edit" | "text" | "whiteout" | "highlight" | "image" | "signature";

interface PdfEditorProps {
  file: File;
  mode: "edit" | "sign";
  onExport: (outputs: ToolOutput[]) => void;
}

interface Point {
  x: number;
  y: number;
}

interface BoxPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PageTextBox {
  key: string;
  page: number;
  text: string;
  box: BoxPx;
  fontSizePx: number;
  cssFamily: string;
  baseFont: string;
  userSpace: { x: number; y: number; width: number; height: number };
}

interface TextEdit {
  box: PageTextBox;
  newText: string;
  background: string;
  color: string;
}

const toolLabels: Record<EditorTool, { label: string; icon: typeof Type }> = {
  edit: { label: "Edit text", icon: MousePointerClick },
  text: { label: "Add text", icon: Plus },
  whiteout: { label: "Whiteout", icon: Square },
  highlight: { label: "Highlight", icon: Highlighter },
  image: { label: "Image", icon: ImagePlus },
  signature: { label: "Signature", icon: PenLine }
};

const fontFamilies = [
  { value: "Helvetica", label: "Helvetica" },
  { value: "TimesRoman", label: "Times" },
  { value: "Courier", label: "Courier" }
] as const;

function standardKey(family: string, bold: boolean, italic: boolean): StandardFontKey {
  const style = bold && italic ? "BoldItalic" : bold ? "Bold" : italic ? "Italic" : "";
  if (family === "TimesRoman") return `TimesRoman${style}` as StandardFontKey;
  const oblique = style === "Italic" ? "Oblique" : style === "BoldItalic" ? "BoldOblique" : style;
  return `${family}${oblique}` as StandardFontKey;
}

function describe(annotation: PdfAnnotation): string {
  if (annotation.kind === "text") return `Text “${annotation.text.slice(0, 24)}”`;
  if (annotation.kind === "image") return "Image";
  return annotation.color === "#ffffff" ? "Whiteout" : "Highlight";
}

function sampleColors(canvas: HTMLCanvasElement, box: BoxPx): { background: string; color: string } {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.max(1, Math.min(Math.ceil(box.width), canvas.width - x, 600));
  const height = Math.max(1, Math.min(Math.ceil(box.height), canvas.height - y));
  if (!context || width < 1 || height < 1) return { background: "#ffffff", color: "#000000" };
  const { data } = context.getImageData(x, y, width, height);
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let index = 0; index < data.length; index += 4) {
    const key = ((data[index] >> 3) << 10) | ((data[index + 1] >> 3) << 5) | (data[index + 2] >> 3);
    const bucket = buckets.get(key);
    if (bucket) bucket.count += 1;
    else buckets.set(key, { count: 1, r: data[index], g: data[index + 1], b: data[index + 2] });
  }
  const background = [...buckets.values()].sort((a, b) => b.count - a.count)[0];
  let farthest = { distance: -1, r: 0, g: 0, b: 0 };
  for (let index = 0; index < data.length; index += 4) {
    const distance = Math.abs(data[index] - background.r) + Math.abs(data[index + 1] - background.g) + Math.abs(data[index + 2] - background.b);
    if (distance > farthest.distance) farthest = { distance, r: data[index], g: data[index + 1], b: data[index + 2] };
  }
  const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  return { background: hex(background.r, background.g, background.b), color: farthest.distance < 60 ? "#000000" : hex(farthest.r, farthest.g, farthest.b) };
}

const buttonBase = "inline-flex min-h-[44px] items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors";

export default function PdfEditor({ file, mode, onExport }: PdfEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const documentRef = useRef<PDFDocumentProxy | null>(null);
  const scaleRef = useRef(1.4);
  const dragStartRef = useRef<Point | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pageCount, setPageCount] = useState(1);
  const [pageNumber, setPageNumber] = useState(1);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [pageEditable, setPageEditable] = useState(true);
  const [tool, setTool] = useState<EditorTool>(mode === "sign" ? "signature" : "edit");
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [textBoxes, setTextBoxes] = useState<PageTextBox[]>([]);
  const [textEdits, setTextEdits] = useState<Record<string, TextEdit>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [textSize, setTextSize] = useState(14);
  const [textColor, setTextColor] = useState("#111827");
  const [fontFamily, setFontFamily] = useState<string>("Helvetica");
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [draft, setDraft] = useState<Point | null>(null);
  const [draftText, setDraftText] = useState("");
  const [dragBox, setDragBox] = useState<BoxPx | null>(null);
  const [imageAsset, setImageAsset] = useState<(SignatureImage & { mime: "image/png" | "image/jpeg" }) | null>(null);
  const [signature, setSignature] = useState<SignatureImage | null>(null);
  const [placementWidth, setPlacementWidth] = useState(180);
  const [exporting, setExporting] = useState(false);

  const availableTools: EditorTool[] = mode === "sign" ? ["signature", "text"] : ["edit", "text", "whiteout", "highlight", "image"];

  useEffect(() => {
    let cancelled = false;
    openPdfForReading(file)
      .then((loaded) => {
        if (cancelled) {
          void loaded.destroy();
          return;
        }
        documentRef.current = loaded;
        setPageCount(loaded.numPages);
        setReady(true);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "This PDF could not be opened."));
    return () => {
      cancelled = true;
      void documentRef.current?.destroy();
      documentRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    const pdf = documentRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!ready || !pdf || !canvas || !container) return;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    let cancelled = false;
    setTextBoxes([]);
    (async () => {
      const page = await pdf.getPage(pageNumber);
      const unscaled = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.max(0.5, (container.clientWidth - 2) / unscaled.width));
      scaleRef.current = scale;
      const viewport = page.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      setCanvasSize({ width: canvas.width, height: canvas.height });
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || cancelled) return;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      task = page.render({ canvasContext: context, viewport });
      await task.promise.catch(() => undefined);
      if (cancelled) return;

      const editable = page.rotate % 360 === 0;
      setPageEditable(editable);
      const content = await page.getTextContent();
      if (cancelled) return;
      const boxes: PageTextBox[] = [];
      content.items.forEach((item, index) => {
        if (!("str" in item)) return;
        const entry = item as TextItem;
        if (!entry.str.trim()) return;
        const [a, b, c, d, e, f] = entry.transform;
        if (Math.abs(b) > 0.01 * Math.abs(a) || Math.abs(c) > 0.01 * Math.abs(d)) return;
        let loadedName = "";
        let baseFont = "";
        let fallback = "sans-serif";
        try {
          const fontObject = page.commonObjs.get(entry.fontName) as { loadedName?: string; name?: string; fallbackName?: string } | null;
          loadedName = fontObject?.loadedName ?? "";
          baseFont = fontObject?.name ?? "";
          fallback = fontObject?.fallbackName ?? fallback;
        } catch {
          loadedName = "";
        }
        const [left, baselineY] = viewport.convertToViewportPoint(e, f);
        const sizePx = Math.hypot(a, b) * scale;
        boxes.push({
          key: `${pageNumber}:${index}`,
          page: pageNumber,
          text: entry.str,
          box: { x: left, y: baselineY - sizePx * 0.86, width: Math.max(entry.width * scale, 6), height: sizePx * 1.18 },
          fontSizePx: sizePx,
          cssFamily: loadedName ? `"${loadedName}", ${fallback}` : fallback,
          baseFont,
          userSpace: { x: e, y: f, width: entry.width, height: Math.hypot(a, b) }
        });
      });
      setTextBoxes(boxes);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [ready, pageNumber]);

  const addAnnotation = useCallback((annotation: PdfAnnotation) => setAnnotations((current) => [...current, annotation]), []);

  const localPoint = (event: React.PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const commitDraftText = () => {
    if (draft && draftText.trim()) {
      addAnnotation({
        id: crypto.randomUUID(),
        kind: "text",
        page: pageNumber,
        x: draft.x,
        y: draft.y,
        text: draftText,
        size: textSize,
        color: textColor,
        fontKey: standardKey(fontFamily, bold, italic)
      });
    }
    setDraft(null);
    setDraftText("");
  };

  const startEditing = (box: PageTextBox) => {
    commitDraftText();
    setEditingKey(box.key);
    setEditingValue(textEdits[box.key]?.newText ?? box.text);
  };

  const finishEditing = () => {
    if (!editingKey) return;
    const box = textBoxes.find((entry) => entry.key === editingKey);
    const canvas = canvasRef.current;
    if (box && canvas) {
      if (editingValue === box.text) {
        setTextEdits((current) => {
          const { [box.key]: _removed, ...rest } = current;
          return rest;
        });
      } else {
        const existing = textEdits[box.key];
        const colors = existing ? { background: existing.background, color: existing.color } : sampleColors(canvas, box.box);
        setTextEdits((current) => ({ ...current, [box.key]: { box, newText: editingValue, ...colors } }));
      }
    }
    setEditingKey(null);
    setEditingValue("");
  };

  const placeImage = (point: Point, asset: SignatureImage & { mime: "image/png" | "image/jpeg" }) => {
    const width = placementWidth;
    const height = width * asset.ratio;
    addAnnotation({
      id: crypto.randomUUID(),
      kind: "image",
      page: pageNumber,
      x: Math.max(0, point.x - width / 2),
      y: Math.max(0, point.y - height / 2),
      width,
      height,
      bytes: asset.bytes,
      mime: asset.mime,
      previewUrl: asset.previewUrl
    });
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (tool === "edit") return;
    const point = localPoint(event);
    if (tool === "text") {
      commitDraftText();
      setDraft(point);
      return;
    }
    if (tool === "whiteout" || tool === "highlight") {
      event.currentTarget.setPointerCapture(event.pointerId);
      dragStartRef.current = point;
      setDragBox({ x: point.x, y: point.y, width: 0, height: 0 });
      return;
    }
    if (tool === "image" && imageAsset) placeImage(point, imageAsset);
    if (tool === "signature" && signature) placeImage(point, { ...signature, mime: "image/png" });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const point = localPoint(event);
    setDragBox({ x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y) });
  };

  const onPointerUp = () => {
    const box = dragBox;
    dragStartRef.current = null;
    setDragBox(null);
    if (!box || box.width < 4 || box.height < 4) return;
    addAnnotation({
      id: crypto.randomUUID(),
      kind: "rect",
      page: pageNumber,
      ...box,
      color: tool === "whiteout" ? "#ffffff" : "#facc15",
      opacity: tool === "whiteout" ? 1 : 0.4
    });
  };

  const chooseImage = async (selected: File | undefined) => {
    if (!selected) return;
    const mime = selected.type === "image/png" ? "image/png" : selected.type === "image/jpeg" ? "image/jpeg" : null;
    if (!mime) {
      setError("Only PNG and JPG images can be placed on a PDF.");
      return;
    }
    setError("");
    const bytes = new Uint8Array(await selected.arrayBuffer());
    const previewUrl = URL.createObjectURL(selected);
    const bitmap = await createImageBitmap(selected);
    setImageAsset({ bytes, previewUrl, ratio: bitmap.height / bitmap.width, mime });
    bitmap.close();
  };

  const changedEdits = Object.values(textEdits).filter((edit) => edit.newText !== edit.box.text);
  const hasChanges = changedEdits.length > 0 || annotations.length > 0;

  const exportPdf = async () => {
    const pdf = documentRef.current;
    if (!pdf) return;
    finishEditing();
    setExporting(true);
    setError("");
    try {
      let working: Blob = file;
      const notes: string[] = [];
      if (changedEdits.length > 0) {
        const requests: TextEditRequest[] = changedEdits.map((edit) => ({
          page: edit.box.page,
          x: edit.box.userSpace.x,
          y: edit.box.userSpace.y,
          width: edit.box.userSpace.width,
          height: edit.box.userSpace.height,
          originalText: edit.box.text,
          newText: edit.newText,
          baseFont: edit.box.baseFont,
          background: edit.background,
          color: edit.color
        }));
        const used = await collectUsedCharacters(pdf);
        const result = await applyTextEdits(working, requests, used);
        working = result.blob;
        notes.push(`${result.report.rewritten} text edit${result.report.rewritten === 1 ? "" : "s"} written into the original fonts`);
        if (result.report.covered > 0) notes.push(`${result.report.covered} placed over the old text because it could not be rewritten`);
        if (result.report.substituted.length > 0) notes.push(`substitute font used for: ${result.report.substituted.join(" ")}`);
      }
      if (annotations.length > 0) {
        const projectors = new Map<number, PageProjector>();
        for (const number of new Set(annotations.map((annotation) => annotation.page))) {
          const page = await pdf.getPage(number);
          const viewport = page.getViewport({ scale: scaleRef.current });
          projectors.set(number, {
            scale: scaleRef.current,
            project: (x, y) => {
              const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
              return [pdfX, pdfY];
            }
          });
        }
        working = await stampPdfAnnotations(working, annotations, projectors);
      }
      onExport([{ name: `${baseName(file.name)}-${mode === "sign" ? "signed" : "edited"}.pdf`, blob: working, note: notes.join(" · ") || undefined }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The PDF could not be saved.");
    } finally {
      setExporting(false);
    }
  };

  const pageAnnotations = annotations.filter((annotation) => annotation.page === pageNumber);
  const pageEdits = changedEdits.filter((edit) => edit.box.page === pageNumber);
  const cursor = tool === "text" ? "cursor-text" : tool === "edit" ? "cursor-default" : "cursor-crosshair";
  const toolNeedsAsset = (tool === "image" && !imageAsset) || (tool === "signature" && !signature);
  const measure = (text: string, box: PageTextBox): number => {
    const canvas = document.createElement("canvas").getContext("2d");
    if (!canvas) return box.box.width;
    canvas.font = `${box.fontSizePx}px ${box.cssFamily}`;
    return canvas.measureText(text).width;
  };

  const hint =
    tool === "edit"
      ? pageEditable
        ? "Click any text on the page to change it. Edits are written into the PDF using the same font."
        : "This page is rotated, so its text cannot be edited directly. Use Add text instead."
      : tool === "text"
        ? "Click where the new text should go, type, then press Enter."
        : tool === "whiteout" || tool === "highlight"
          ? "Drag on the page to draw a box."
          : toolNeedsAsset
            ? tool === "signature"
              ? "Create a signature above, then click the page to place it."
              : "Choose an image, then click the page to place it."
            : "Click the page to place it.";

  return (
    <section aria-label={mode === "sign" ? "PDF signer" : "PDF editor"} className="space-y-4">
      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="sticky top-20 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-ink-200 bg-white p-3 shadow-none backdrop-blur">
        <div role="toolbar" aria-label="Tools" className="flex flex-wrap gap-2">
          {availableTools.map((entry) => {
            const Icon = toolLabels[entry].icon;
            return (
              <button
                key={entry}
                type="button"
                aria-pressed={tool === entry}
                onClick={() => {
                  commitDraftText();
                  finishEditing();
                  setTool(entry);
                }}
                className={clsx(buttonBase, tool === entry ? "bg-signal-500 text-ink-900 shadow-none" : "border border-ink-200 bg-paper-200 text-ink-800 hover:border-signal-700 hover:text-signal-700")}
              >
                <Icon aria-hidden className="h-4 w-4" />
                {toolLabels[entry].label}
              </button>
            );
          })}
        </div>
        {tool === "text" ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-800">
            <label className="flex items-center gap-2">
              Font
              <select value={fontFamily} onChange={(event) => setFontFamily(event.target.value)} className="rounded-lg border border-ink-200 bg-paper-50 px-2 py-1 text-ink-900">
                {fontFamilies.map((family) => (
                  <option key={family.value} value={family.value}>
                    {family.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={bold} onChange={(event) => setBold(event.target.checked)} className="accent-signal-700" />
              Bold
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={italic} onChange={(event) => setItalic(event.target.checked)} className="accent-signal-700" />
              Italic
            </label>
            <label className="flex items-center gap-2">
              Size
              <input type="number" min={6} max={96} value={textSize} onChange={(event) => setTextSize(Number(event.target.value) || 12)} className="w-16 rounded-lg border border-ink-200 bg-paper-50 px-2 py-1 text-ink-900" />
            </label>
            <label className="flex items-center gap-2">
              Color
              <input type="color" value={textColor} onChange={(event) => setTextColor(event.target.value)} className="h-8 w-10 rounded border border-ink-200 bg-paper-50" />
            </label>
          </div>
        ) : null}
        {tool === "image" ? (
          <div className="flex items-center gap-3 text-sm">
            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg" className="sr-only" aria-label="Choose image" onChange={(event) => void chooseImage(event.target.files?.[0])} />
            <button type="button" onClick={() => imageInputRef.current?.click()} className={clsx(buttonBase, "border border-ink-200 bg-paper-200 text-ink-900 hover:border-signal-700")}>
              {imageAsset ? "Change image" : "Choose image"}
            </button>
          </div>
        ) : null}
        {tool === "image" || tool === "signature" ? (
          <label className="flex items-center gap-2 text-sm text-ink-800">
            Width
            <input type="range" min={40} max={420} value={placementWidth} onChange={(event) => setPlacementWidth(Number(event.target.value))} className="accent-signal-700" />
          </label>
        ) : null}
      </div>

      {tool === "signature" ? <SignaturePad onReady={setSignature} /> : null}
      <p className="text-sm text-ink-700">{hint}</p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-ink-800">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => {
              commitDraftText();
              finishEditing();
              setPageNumber((current) => current - 1);
            }}
            className={clsx(buttonBase, "border border-ink-200 bg-paper-200 hover:border-signal-700 disabled:opacity-40")}
          >
            Previous
          </button>
          <span>
            Page {pageNumber} of {pageCount}
          </span>
          <button
            type="button"
            disabled={pageNumber >= pageCount}
            onClick={() => {
              commitDraftText();
              finishEditing();
              setPageNumber((current) => current + 1);
            }}
            className={clsx(buttonBase, "border border-ink-200 bg-paper-200 hover:border-signal-700 disabled:opacity-40")}
          >
            Next
          </button>
        </div>
        <button type="button" onClick={exportPdf} disabled={exporting || !hasChanges} className={clsx(buttonBase, "bg-signal-500 px-5 text-ink-900 shadow-none disabled:opacity-50")}>
          {exporting ? "Saving…" : mode === "sign" ? "Save signed PDF" : "Save edited PDF"}
        </button>
      </div>

      <div ref={containerRef} className="w-full overflow-auto rounded-md border border-ink-200 bg-paper-200 p-0">
        <div className="relative mx-auto" style={{ width: canvasSize.width, height: canvasSize.height }}>
          <canvas ref={canvasRef} className="block bg-white" />
          <div className={clsx("absolute inset-0 touch-none", cursor)} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
            {tool === "edit" && pageEditable
              ? textBoxes.map((entry) => {
                  const edit = textEdits[entry.key];
                  const isEditing = editingKey === entry.key;
                  const shownText = edit ? edit.newText : entry.text;
                  const coverWidth = Math.max(entry.box.width, edit ? measure(shownText, entry) : 0) + 4;
                  if (isEditing) {
                    return (
                      <input
                        key={entry.key}
                        autoFocus
                        aria-label="Edit text"
                        value={editingValue}
                        onChange={(event) => setEditingValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") finishEditing();
                          if (event.key === "Escape") {
                            setEditingKey(null);
                            setEditingValue("");
                          }
                        }}
                        onBlur={finishEditing}
                        spellCheck={false}
                        className="absolute z-10 rounded-sm border border-signal-700 bg-white px-0 text-black outline-none ring-2 ring-signal-500/40"
                        style={{
                          left: entry.box.x - 2,
                          top: entry.box.y,
                          height: entry.box.height,
                          width: Math.max(coverWidth, measure(editingValue, entry) + 16),
                          fontFamily: entry.cssFamily,
                          fontSize: entry.fontSizePx,
                          lineHeight: `${entry.box.height}px`
                        }}
                      />
                    );
                  }
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => startEditing(entry)}
                      title="Click to edit"
                      className={clsx("absolute overflow-hidden whitespace-pre rounded-sm text-left outline-none transition-colors", edit ? "ring-1 ring-signal-500/70" : "hover:bg-ink-200/70 hover:ring-1 hover:ring-signal-500/80 focus-visible:ring-2 focus-visible:ring-signal-600")}
                      style={{
                        left: entry.box.x - 2,
                        top: entry.box.y,
                        width: coverWidth,
                        height: entry.box.height,
                        background: edit ? edit.background : "transparent",
                        color: edit ? edit.color : "transparent",
                        fontFamily: entry.cssFamily,
                        fontSize: entry.fontSizePx,
                        lineHeight: `${entry.box.height}px`,
                        paddingLeft: 2
                      }}
                    >
                      {edit ? shownText : ""}
                    </button>
                  );
                })
              : null}
            {tool !== "edit"
              ? Object.values(textEdits)
                  .filter((edit) => edit.box.page === pageNumber)
                  .map((edit) => (
                    <div
                      key={edit.box.key}
                      className="pointer-events-none absolute overflow-hidden whitespace-pre"
                      style={{
                        left: edit.box.box.x - 2,
                        top: edit.box.box.y,
                        width: Math.max(edit.box.box.width, measure(edit.newText, edit.box)) + 4,
                        height: edit.box.box.height,
                        background: edit.background,
                        color: edit.color,
                        fontFamily: edit.box.cssFamily,
                        fontSize: edit.box.fontSizePx,
                        lineHeight: `${edit.box.box.height}px`,
                        paddingLeft: 2
                      }}
                    >
                      {edit.newText}
                    </div>
                  ))
              : null}
            {pageAnnotations.map((annotation) =>
              annotation.kind === "text" ? (
                <div
                  key={annotation.id}
                  className="pointer-events-none absolute whitespace-pre"
                  style={{
                    left: annotation.x,
                    top: annotation.y,
                    fontSize: annotation.size * scaleRef.current,
                    lineHeight: 1.2,
                    color: annotation.color,
                    fontFamily: annotation.fontKey.startsWith("Times") ? "'Times New Roman', Times, serif" : annotation.fontKey.startsWith("Courier") ? "'Courier New', Courier, monospace" : "Helvetica, Arial, sans-serif",
                    fontWeight: annotation.fontKey.includes("Bold") ? 700 : 400,
                    fontStyle: /Italic|Oblique/.test(annotation.fontKey) ? "italic" : "normal"
                  }}
                >
                  {annotation.text}
                </div>
              ) : annotation.kind === "rect" ? (
                <div key={annotation.id} className="pointer-events-none absolute" style={{ left: annotation.x, top: annotation.y, width: annotation.width, height: annotation.height, background: annotation.color, opacity: annotation.opacity }} />
              ) : (
                <img key={annotation.id} src={annotation.previewUrl} alt="" className="pointer-events-none absolute" style={{ left: annotation.x, top: annotation.y, width: annotation.width, height: annotation.height }} />
              )
            )}
            {dragBox ? <div className="pointer-events-none absolute border border-signal-700 bg-ink-200/70" style={{ left: dragBox.x, top: dragBox.y, width: dragBox.width, height: dragBox.height }} /> : null}
            {draft ? (
              <textarea
                autoFocus
                aria-label="Annotation text"
                value={draftText}
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => setDraftText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    commitDraftText();
                  }
                  if (event.key === "Escape") {
                    setDraft(null);
                    setDraftText("");
                  }
                }}
                onBlur={commitDraftText}
                rows={1}
                className="absolute min-w-[120px] resize-none rounded border border-signal-700 bg-white px-1 text-black outline-none"
                style={{ left: draft.x, top: draft.y, fontSize: textSize * scaleRef.current, lineHeight: 1.2, color: textColor }}
              />
            ) : null}
          </div>
        </div>
      </div>

      {pageEdits.length > 0 || pageAnnotations.length > 0 ? (
        <ul className="divide-y divide-ink-200 rounded-md border border-ink-200 bg-white/80" aria-label="Changes on this page">
          {pageEdits.map((edit) => (
            <li key={edit.box.key} className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-ink-800">
              <span className="min-w-0 truncate">
                <span className="text-ink-600 line-through">{edit.box.text}</span> <span className="text-signal-700">→ {edit.newText || "(deleted)"}</span>
              </span>
              <button
                type="button"
                aria-label="Revert text change"
                onClick={() =>
                  setTextEdits((current) => {
                    const { [edit.box.key]: _removed, ...rest } = current;
                    return rest;
                  })
                }
                className="rounded p-1 text-ink-600 hover:bg-paper-200 hover:text-signal-700"
              >
                <Undo2 aria-hidden className="h-4 w-4" />
              </button>
            </li>
          ))}
          {pageAnnotations.map((annotation) => (
            <li key={annotation.id} className="flex items-center justify-between px-4 py-2 text-sm text-ink-800">
              <span>{describe(annotation)}</span>
              <button type="button" aria-label={`Remove ${describe(annotation)}`} onClick={() => setAnnotations((current) => current.filter((entry) => entry.id !== annotation.id))} className="rounded p-1 text-ink-600 hover:bg-paper-200 hover:text-red-700">
                <Trash2 aria-hidden className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
