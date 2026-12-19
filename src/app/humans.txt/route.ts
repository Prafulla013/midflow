export const dynamic = "force-static";

export function GET() {
  const body = ["/* TEAM */", "Creator: Prafulla Shrestha", "Project: midflow", "", "/* SITE */", "Standards: HTML5, CSS3, WCAG 2.2 AA", "Software: Next.js, React, TypeScript, Tailwind CSS, pdf-lib, pdf.js, ffmpeg.wasm, Transformers.js", ""].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
