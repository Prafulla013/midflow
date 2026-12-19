"use client";

import { useEffect, useRef } from "react";
import { easeInOutSine } from "@/lib/motion";
import { SIGNATURE_PATH, SIGNATURE_VIEWBOX } from "@/lib/signature-path";

const DURATION_MS = 4200;

export default function Autograph({ className }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const path = pathRef.current;
    const dot = dotRef.current;
    if (!wrap || !path || !dot) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined" || typeof path.getTotalLength !== "function") return;

    const length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    path.style.strokeDashoffset = `${length}`;
    dot.style.opacity = "0";
    let frame = 0;
    let played = false;

    const play = () => {
      played = true;
      const begin = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - begin) / DURATION_MS);
        const travelled = length * easeInOutSine(progress);
        path.style.strokeDashoffset = `${length - travelled}`;
        const point = path.getPointAtLength(travelled);
        dot.setAttribute("cx", `${point.x}`);
        dot.setAttribute("cy", `${point.y}`);
        dot.style.opacity = progress < 1 ? "1" : "0";
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !played) play();
      },
      { threshold: 0.6 }
    );
    observer.observe(wrap);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={wrapRef} aria-hidden="true" className={className}>
      <svg viewBox={SIGNATURE_VIEWBOX} className="block h-auto w-full overflow-visible">
        <path ref={pathRef} d={SIGNATURE_PATH} fill="none" stroke="#17150F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle ref={dotRef} r="3.2" cx="0" cy="0" fill="#FF5B1F" style={{ opacity: 0 }} />
      </svg>
    </div>
  );
}
