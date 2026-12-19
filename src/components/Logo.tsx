import clsx from "clsx";
import { LOGO_VIEWBOX, MARK_VIEWBOX, logoShapes } from "@/lib/logo";

interface LogoProps {
  variant?: "full" | "mark";
  className?: string;
  animate?: boolean;
  idPrefix?: string;
}

export default function Logo({ variant = "full", className, animate = true, idPrefix = "logo" }: LogoProps) {
  const clipId = `${idPrefix}-ribbon`;
  const full = variant === "full";
  return (
    <svg
      role="img"
      aria-label="midflow"
      viewBox={full ? LOGO_VIEWBOX : MARK_VIEWBOX}
      className={clsx("logo", animate && "logo-animated", className)}
      fill="none"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={logoShapes.ribbonTop} />
          <path d={logoShapes.ribbonBottom} />
          <path d={logoShapes.tick} />
        </clipPath>
      </defs>
      <g className="logo-arc">
        <path d={logoShapes.arc} fill="#17150F" fillRule="evenodd" />
      </g>
      <g className="logo-vee">
        <path d={logoShapes.vee} fill="#17150F" fillRule="evenodd" />
      </g>
      <g className="logo-ribbon">
        <path d={logoShapes.ribbonTop} fill="#FF5B1F" fillRule="evenodd" />
        <path d={logoShapes.ribbonBottom} fill="#FF5B1F" fillRule="evenodd" />
        <path d={logoShapes.tick} fill="#FF5B1F" fillRule="evenodd" />
        <g clipPath={`url(#${clipId})`}>
          <g className="logo-sheen-wrap">
            <rect x="400" y="290" width="58" height="190" fill="#FFD2BD" opacity="0.85" transform="skewX(-18)" />
          </g>
        </g>
      </g>
      {full ? (
        <g className="logo-word">
          <path d={logoShapes.word} fill="#17150F" fillRule="evenodd" />
        </g>
      ) : null}
    </svg>
  );
}
