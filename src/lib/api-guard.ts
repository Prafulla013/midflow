import { NextResponse } from "next/server";

export function rejectCrossOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    if (new URL(origin).host !== host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export function notConfigured(message: string): NextResponse {
  return NextResponse.json({ error: message, code: "not_configured" }, { status: 501 });
}

export function failure(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function rejectCrossOriginGet(request: Request): NextResponse | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}
