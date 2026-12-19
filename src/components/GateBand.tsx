"use client";

import { useEffect, useRef } from "react";

interface Lane {
  y: number;
  tokens: { from: string; to: string; duration: number; delay: number; start: number }[];
}

const lanes: Lane[] = [
  { y: 40, tokens: [{ from: "report.pdf", to: "report.docx", duration: 15, delay: -3, start: 18 }, { from: "photo.png", to: "photo.webp", duration: 15, delay: -10.5, start: 72 }] },
  { y: 102, tokens: [{ from: "scan.jpg", to: "scan.pdf", duration: 12, delay: -7, start: 30 }, { from: "talk.mp4", to: "talk.srt", duration: 12, delay: -1, start: 82 }] },
  { y: 164, tokens: [{ from: "notes.rtf", to: "notes.pdf", duration: 17, delay: -12, start: 8 }, { from: "song.mp3", to: "song.wav", duration: 17, delay: -4, start: 62 }] },
  { y: 226, tokens: [{ from: "deck.pptx", to: "deck.pdf", duration: 13, delay: -2, start: 42 }, { from: "book.epub", to: "book.pdf", duration: 13, delay: -8.5, start: 90 }] }
];

export default function GateBand() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      node.dataset.paused = entry.isIntersecting ? "false" : "true";
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="gate-band">
      {lanes.map((lane) => (
        <div key={lane.y} className="gate-lane" style={{ top: lane.y }}>
          {lane.tokens.map((token) => (
            <span
              key={token.from}
              className="gate-token"
              data-after={token.start > 50 ? "true" : "false"}
              style={{ ["--dur" as string]: `${token.duration}s`, ["--delay" as string]: `${token.delay}s`, ["--static" as string]: `${token.start}%` }}
            >
              <span className="gate-in">{token.from}</span>
              <span className="gate-out">{token.to}</span>
            </span>
          ))}
        </div>
      ))}
      <div className="gate-core">
        <span className="gate-label">mid</span>
      </div>
    </div>
  );
}
