import { NextResponse } from "next/server";
import { failure, rejectCrossOriginGet } from "@/lib/api-guard";

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
}

interface PlayerResponse {
  videoDetails?: { title?: string };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
}

function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname === "youtu.be") return url.pathname.slice(1, 12) || null;
    if (url.hostname.endsWith("youtube.com")) {
      const watched = url.searchParams.get("v");
      if (watched) return watched;
      const match = /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/.exec(url.pathname);
      return match ? match[1] : null;
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchPlayerFromInnerTube(videoId: string): Promise<PlayerResponse | null> {
  try {
    const response = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)" },
      body: JSON.stringify({
        context: { client: { clientName: "ANDROID", clientVersion: "20.10.38", androidSdkVersion: 34, hl: "en", gl: "US" } },
        videoId
      })
    });
    return response.ok ? ((await response.json()) as PlayerResponse) : null;
  } catch {
    return null;
  }
}

async function fetchPlayerFromWatchPage(videoId: string): Promise<PlayerResponse | null> {
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "CONSENT=YES+1"
      }
    });
    if (!response.ok) return null;
    const html = await response.text();
    const match = /ytInitialPlayerResponse\s*=\s*({[\s\S]+?})\s*;\s*(?:var\s|<\/script>)/.exec(html);
    return match ? (JSON.parse(match[1]) as PlayerResponse) : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const blocked = rejectCrossOriginGet(request);
  if (blocked) return blocked;
  const { searchParams } = new URL(request.url);
  const videoId = extractVideoId(searchParams.get("url") ?? "");
  const language = (searchParams.get("lang") ?? "en").toLowerCase();
  if (!videoId) return failure("Enter a valid YouTube link.");

  const player = (await fetchPlayerFromInnerTube(videoId)) ?? (await fetchPlayerFromWatchPage(videoId));
  let tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  let details = player?.videoDetails;
  if (!tracks?.length) {
    const fallback = await fetchPlayerFromWatchPage(videoId);
    tracks = fallback?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    details = details ?? fallback?.videoDetails;
  }
  if (!tracks?.length) {
    return failure("This video has no captions available. Download it and use Transcribe video instead.", 404);
  }

  const track =
    tracks.find((entry) => entry.languageCode.toLowerCase() === language && entry.kind !== "asr") ??
    tracks.find((entry) => entry.languageCode.toLowerCase().startsWith(language)) ??
    tracks[0];

  const captionUrl = new URL(track.baseUrl);
  captionUrl.searchParams.set("fmt", "json3");
  const captionResponse = await fetch(captionUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
  const raw = captionResponse.ok ? await captionResponse.text() : "";
  if (!raw) return failure("The captions could not be downloaded.", 502);

  const payload = JSON.parse(raw) as { events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8: string }[] }[] };
  const segments = (payload.events ?? [])
    .filter((event) => event.segs?.length)
    .map((event) => {
      const start = (event.tStartMs ?? 0) / 1000;
      return {
        start,
        end: start + (event.dDurationMs ?? 0) / 1000,
        text: (event.segs ?? []).map((segment) => segment.utf8).join("").replace(/\s+/g, " ").trim()
      };
    })
    .filter((segment) => segment.text.length > 0);

  return NextResponse.json({
    videoId,
    title: details?.title ?? videoId,
    language: track.languageCode,
    availableLanguages: tracks.map((entry) => entry.languageCode),
    segments,
    text: segments.map((segment) => segment.text).join(" ")
  });
}
