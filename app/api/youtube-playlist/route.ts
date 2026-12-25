import { NextRequest, NextResponse } from "next/server";

const PLAYLIST_ID_PATTERN = /^[a-zA-Z0-9_-]{10,64}$/;
const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const MAX_PLAYLIST_VIDEOS = 50;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractVideoIdsFromHtml(html: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();

  // Match playlistVideoRenderer entries first for accurate order and no sidebar noise.
  const rendererRegex = /"playlistVideoRenderer"\s*:\s*\{[^}]*?"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/g;
  let match: RegExpExecArray | null;
  while ((match = rendererRegex.exec(html)) !== null) {
    const id = match[1];
    if (VIDEO_ID_PATTERN.test(id) && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
      if (ids.length >= MAX_PLAYLIST_VIDEOS) return ids;
    }
  }

  // Fallback for watch?v=...&list=... or alternate YouTube payload shapes.
  if (ids.length === 0) {
    const fallbackRegex = /"playlistPanelVideoRenderer"\s*:\s*\{[^}]*?"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/g;
    while ((match = fallbackRegex.exec(html)) !== null) {
      const id = match[1];
      if (VIDEO_ID_PATTERN.test(id) && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
        if (ids.length >= MAX_PLAYLIST_VIDEOS) return ids;
      }
    }
  }

  return ids;
}

function extractTitleFromHtml(html: string): string | null {
  const match = /<meta\s+property="og:title"\s+content="([^"]{1,120})"/i.exec(html);
  if (!match) return null;
  return match[1]
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export async function GET(request: NextRequest) {
  const listId = (request.nextUrl.searchParams.get("list") ?? "").trim();
  if (!PLAYLIST_ID_PATTERN.test(listId)) {
    return NextResponse.json(
      { ok: false, error: "El enlace de la playlist no es válido." },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept-Language": "es-419,es;q=0.9,en;q=0.8",
        },
        cache: "no-store",
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      return NextResponse.json(
        { ok: false, error: "No se pudo leer esa playlist de YouTube." },
        { status: 502 },
      );
    }

    const html = await response.text();
    const videoIds = extractVideoIdsFromHtml(html);

    if (videoIds.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "No encontré videos en esa playlist. Verifica que sea pública o no listada.",
        },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      playlistId: listId,
      title: extractTitleFromHtml(html),
      videoIds,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        error: aborted
          ? "La playlist tardó demasiado en cargar. Intenta de nuevo."
          : "No se pudo conectar con YouTube para leer la playlist.",
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
