"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { FlowPlan } from "@/lib/flow-model";
import { lerp, smoothstep, stepSpring, visibleTarget } from "@/lib/motion";
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion";

const WIDTH = 640;
const HEIGHT = 168;
const LANE = 84;
const GATE = 320;
const START = 64;
const END = 576;
const ROW = 30;

interface FlowStageProps {
  plan: FlowPlan;
  progress: number;
  running: boolean;
  label: string;
  done?: boolean;
  idPrefix?: string;
}

interface TokenSpec {
  key: string;
  before: string;
  after: string;
  y: number;
  opacity: number;
  shrink: number;
}

function tokenWidth(text: string): number {
  return Math.min(214, Math.max(76, 28 + text.length * 7.4));
}

function buildTokens(plan: FlowPlan, p: number): TokenSpec[] {
  const spread = ROW * 1.35;
  if (plan.kind === "merge") {
    const count = plan.inputs.length;
    const converge = smoothstep(0.04, 0.46, p);
    return plan.inputs.map((name, index) => ({
      key: `in-${index}`,
      before: name,
      after: index === 0 ? plan.outputs[0] : name,
      y: LANE + (index - (count - 1) / 2) * spread * (1 - converge),
      opacity: index === 0 ? 1 : 1 - smoothstep(0.4, 0.5, p),
      shrink: 1
    }));
  }
  if (plan.kind === "split") {
    const count = plan.outputs.length;
    const fan = smoothstep(0.52, 0.86, p);
    return plan.outputs.map((name, index) => ({
      key: `out-${index}`,
      before: plan.inputs[0],
      after: name,
      y: LANE + (index - (count - 1) / 2) * spread * fan,
      opacity: index === 0 ? 1 : smoothstep(0.5, 0.58, p),
      shrink: 1
    }));
  }
  return [
    {
      key: "main",
      before: plan.inputs[0],
      after: plan.outputs[0],
      y: LANE,
      opacity: 1,
      shrink: plan.kind === "shrink" ? 1 - 0.4 * smoothstep(0.5, 0.72, p) : 1
    }
  ];
}

export default function FlowStage({ plan, progress, running, label, done = false, idPrefix = "flow" }: FlowStageProps) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(progress);
  const spring = useRef({ position: progress, velocity: 0 });
  const latest = useRef({ progress, running });
  const startedAt = useRef(0);
  latest.current = { progress, running };

  useEffect(() => {
    if (reduced) {
      setShown(progress);
      return;
    }
    if (running && startedAt.current === 0) startedAt.current = performance.now();
    if (!running) startedAt.current = 0;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { progress: reported, running: active } = latest.current;
      const elapsed = startedAt.current ? (now - startedAt.current) / 1000 : 0;
      const target = visibleTarget(reported, elapsed, active);
      spring.current = stepSpring(spring.current, target, seconds);
      setShown(spring.current.position);
      const settled = !active && Math.abs(spring.current.position - target) < 0.0008 && Math.abs(spring.current.velocity) < 0.002;
      if (!settled) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, reduced, progress]);

  const p = reduced || !running ? (done ? 1 : reduced ? progress : shown) : shown;
  const x = lerp(START, END, p);
  const tokens = buildTokens(plan, p);
  const percent = Math.round((done ? 1 : progress) * 100);
  const leftClip = `${idPrefix}-left`;
  const rightClip = `${idPrefix}-right`;

  return (
    <div
      role="progressbar"
      aria-label={label || "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="rounded-lg border border-ink-900 bg-paper-50 p-4 sm:p-5"
    >
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className="block h-auto w-full">
        <defs>
          <clipPath id={leftClip}>
            <rect x="0" y="0" width={GATE} height={HEIGHT} />
          </clipPath>
          <clipPath id={rightClip}>
            <rect x={GATE} y="0" width={WIDTH - GATE} height={HEIGHT} />
          </clipPath>
        </defs>

        <line x1={START - 36} x2={END + 28} y1={LANE} y2={LANE} stroke="#BDB8A9" strokeWidth="1.5" strokeDasharray="4 7" />
        <line x1={START - 36} x2={x} y1={LANE} y2={LANE} stroke="#17150F" strokeWidth="2" strokeLinecap="round" />

        <circle cx={START - 36} cy={LANE} r="5" fill="#17150F" />
        <rect x={END + 28} y={LANE - 9} width="18" height="18" rx="3" fill={done ? "#FF5B1F" : "none"} stroke="#17150F" strokeWidth="2" />
        {done ? <path d={`M${END + 33} ${LANE} l4 4 l8 -8`} stroke="#17150F" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" className="draw-check" /> : null}

        <rect x={GATE - 10} y="18" width="20" height={HEIGHT - 36} fill="#FFE3D6" className={clsx(running && "gate-glow")} />
        <line x1={GATE - 10} x2={GATE - 10} y1="18" y2={HEIGHT - 18} stroke="#17150F" strokeWidth="2" />
        <line x1={GATE + 10} x2={GATE + 10} y1="18" y2={HEIGHT - 18} stroke="#17150F" strokeWidth="2" />
        <path d={`M${GATE - 7} 18 L${GATE + 7} 18 L${GATE} 30 Z`} fill="#17150F" />
        <path d={`M${GATE - 7} ${HEIGHT - 18} L${GATE + 7} ${HEIGHT - 18} L${GATE} ${HEIGHT - 30} Z`} fill="#17150F" />

        {tokens.map((token) => {
          const widthBefore = tokenWidth(token.before.length > token.after.length ? token.before : token.after);
          const widthAfter = widthBefore * token.shrink;
          return (
            <g key={token.key} opacity={token.opacity}>
              <g clipPath={`url(#${leftClip})`}>
                <rect x={x - widthBefore / 2} y={token.y - ROW / 2} width={widthBefore} height={ROW} rx="6" fill="#FFFFFF" stroke="#17150F" strokeWidth="1.6" />
                <text x={x} y={token.y + 4} textAnchor="middle" fontSize="12" fill="#17150F" className="font-mono">
                  {token.before}
                </text>
              </g>
              <g clipPath={`url(#${rightClip})`}>
                <rect x={x - widthAfter / 2} y={token.y - ROW / 2} width={widthAfter} height={ROW} rx="6" fill="#FFE3D6" stroke="#E4480F" strokeWidth="1.6" />
                <text x={x} y={token.y + 4} textAnchor="middle" fontSize="12" fill="#17150F" className="font-mono">
                  {token.after}
                </text>
              </g>
            </g>
          );
        })}

        <text x={START - 36} y={HEIGHT - 4} fontSize="10" fill="#5B5749" className="font-mono" textAnchor="start">
          YOUR FILE
        </text>
        <text x={GATE} y={HEIGHT - 4} fontSize="10" fill="#5B5749" className="font-mono" textAnchor="middle">
          MID
        </text>
        <text x={END + 46} y={HEIGHT - 4} fontSize="10" fill="#5B5749" className="font-mono" textAnchor="end">
          RESULT
        </text>
      </svg>
      <div className="mt-3 flex items-center justify-between gap-4 text-sm">
        <p role="status" aria-live="polite" className="font-bold text-ink-900">
          {done ? "Finished" : label || "Working"}
        </p>
        <p className="font-mono text-xs text-ink-700">{percent}%</p>
      </div>
    </div>
  );
}
