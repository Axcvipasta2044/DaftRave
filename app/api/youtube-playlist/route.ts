import { NextRequest, NextResponse } from "next/server";

const PLAYLIST_ID_PATTERN = /^[a-zA-Z0-9_-]{10,64}$/;
const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const MAX_PLAYLIST_VIDEOS = 50;

const YT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept-Language": "es-419,es;q=0.9,en;q=0.8",
  Cookie: "CONSENT=YES+1; SOCS=CAI",
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function collectVideoIds(node: unknown, out: string[], seen: Set<string>, depth = 0): void {
  if (!node || typeof node !== "object" || depth > 24 || out.length >= MAX_PLAYLIST_VIDEOS) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoIds(item, out, seen, depth + 1);
      if (out.length >= MAX_PLAYLIST_VIDEOS) return;
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const renderer = (record.playlistVideoRenderer ?? record.playlistPanelVideoRenderer) as
    | { videoId?: unknown }
    | undefined;
  if (renderer && typeof renderer.videoId === "string" && VIDEO_ID_PATTERN.test(renderer.videoId)) {
    if (!seen.has(renderer.videoId)) {
      seen.add(renderer.videoId);
      out.push(renderer.videoId);
      if (out.length >= MAX_PLAYLIST_VIDEOS) return;
    }
    return;
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === "object") {
      collectVideoIds(value, out, seen, depth + 1);
      if (out.length >= MAX_PLAYLIST_VIDEOS) return;
    }
  }
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

async function fetchViaInnertube(
  listId: string,
  signal: AbortSignal,
): Promise<{ videoIds: string[]; title: string | null }> {
  const response = await fetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: {
      ...YT_HEADERS,
      "Content-Type": "application/json",
      Origin: "https://www.youtube.com",
      Referer: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20240726.00.00",
          hl: "es-419",
          gl: "US",
        },
      },
      browseId: listId.startsWith("VL") ? listId : `VL${listId}`,
    }),
    cache: "no-store",
    signal,
  });

  if (!response.ok) return { videoIds: [], title: null };
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) return { videoIds: [], title: null };

  const videoIds: string[] = [];
  collectVideoIds(data, videoIds, new Set<string>());

  const metadata = data.metadata as
    | { playlistMetadataRenderer?: { title?: string } }
    | undefined;
  const title =
    typeof metadata?.playlistMetadataRenderer?.title === "string"
      ? metadata.playlistMetadataRenderer.title.trim()
      : null;

  return { videoIds, title };
}

async function fetchViaHtml(
  listId: string,
  signal: AbortSignal,
): Promise<{ videoIds: string[]; title: string | null }> {
  const response = await fetch(
    `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    {
      headers: YT_HEADERS,
      cache: "no-store",
      signal,
    },
  );

  if (!response.ok) return { videoIds: [], title: null };
  const html = await response.text();
  const videoIds: string[] = [];
  const seen = new Set<string>();

  const initMatch = /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/.exec(html);
  if (initMatch) {
    try {
      const parsed = JSON.parse(initMatch[1]) as unknown;
      collectVideoIds(parsed, videoIds, seen);
    } catch {
      // fall through to regex
    }
  }

  if (videoIds.length === 0) {
    const regex = /"playlist(?:Panel)?VideoRenderer"\s*:\s*\{[\s\S]{0,600}?"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const id = match[1];
      if (VIDEO_ID_PATTERN.test(id) && !seen.has(id)) {
        seen.add(id);
        videoIds.push(id);
        if (videoIds.length >= MAX_PLAYLIST_VIDEOS) break;
      }
    }
  }

  const titleMatch = /<meta\s+property="og:title"\s+content="([^"]{1,120})"/i.exec(html);
  const title = titleMatch ? decodeHtml(titleMatch[1]) : null;
  return { videoIds, title };
}

async function fetchViaRss(
  listId: string,
  signal: AbortSignal,
): Promise<{ videoIds: string[]; title: string | null }> {
  const response = await fetch(
    `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(listId)}`,
    {
      headers: { "User-Agent": YT_HEADERS["User-Agent"] },
      cache: "no-store",
      signal,
    },
  );

  if (!response.ok) return { videoIds: [], title: null };
  const xml = await response.text();
  const videoIds: string[] = [];
  const seen = new Set<string>();
  const regex = /<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const id = match[1];
    if (VIDEO_ID_PATTERN.test(id) && !seen.has(id)) {
      seen.add(id);
      videoIds.push(id);
      if (videoIds.length >= MAX_PLAYLIST_VIDEOS) break;
    }
  }

  const titleMatch = /<feed[\s\S]*?<title>([^<]{1,120})<\/title>/i.exec(xml);
  const title = titleMatch ? decodeHtml(titleMatch[1]) : null;
  return { videoIds, title };
}

async function fetchMixViaNext(
  listId: string,
  videoId: string | null,
  signal: AbortSignal,
): Promise<{ videoIds: string[]; title: string | null }> {
  const seedVideoId =
    videoId && VIDEO_ID_PATTERN.test(videoId)
      ? videoId
      : listId.startsWith("RD") && VIDEO_ID_PATTERN.test(listId.slice(2, 13))
        ? listId.slice(2, 13)
        : null;

  const response = await fetch("https://www.youtube.com/youtubei/v1/next?prettyPrint=false", {
    method: "POST",
    headers: {
      ...YT_HEADERS,
      "Content-Type": "application/json",
      Origin: "https://www.youtube.com",
      Referer: seedVideoId
        ? `https://www.youtube.com/watch?v=${seedVideoId}&list=${encodeURIComponent(listId)}`
        : `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20240726.00.00",
          hl: "es-419",
          gl: "US",
        },
      },
      playlistId: listId,
      ...(seedVideoId ? { videoId: seedVideoId } : {}),
    }),
    cache: "no-store",
    signal,
  });

  if (!response.ok) return { videoIds: [], title: null };
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) return { videoIds: [], title: null };

  const videoIds: string[] = [];
  collectVideoIds(data, videoIds, new Set<string>());
  return { videoIds, title: "Mix de YouTube" };
}

export async function GET(request: NextRequest) {
  const listId = (request.nextUrl.searchParams.get("list") ?? "").trim();
  const videoId = request.nextUrl.searchParams.get("v")?.trim() ?? null;
  if (!PLAYLIST_ID_PATTERN.test(listId)) {
    return NextResponse.json(
      { ok: false, error: "El enlace de la playlist no es válido." },
      { status: 400 },
    );
  }

  if (/^(?:LL|WL)$/i.test(listId) || /^(?:LL|WL)/i.test(listId)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "«Me gusta» y «Ver más tarde» son listas privadas de tu cuenta. Usa una playlist pública, no listada o un Mix.",
      },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    let result: { videoIds: string[]; title: string | null } = {
      videoIds: [],
      title: null,
    };

    if (/^RD/i.test(listId)) {
      result = await fetchMixViaNext(listId, videoId, controller.signal).catch(() => ({
        videoIds: [] as string[],
        title: null as string | null,
      }));
    }

    if (result.videoIds.length === 0) {
      result = await fetchViaInnertube(listId, controller.signal).catch(() => ({
        videoIds: [] as string[],
        title: null as string | null,
      }));
    }

    if (result.videoIds.length === 0) {
      result = await fetchViaHtml(listId, controller.signal).catch(() => ({
        videoIds: [] as string[],
        title: null as string | null,
      }));
    }

    if (result.videoIds.length === 0) {
      result = await fetchViaRss(listId, controller.signal).catch(() => ({
        videoIds: [] as string[],
        title: null as string | null,
      }));
    }

    if (result.videoIds.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No encontré videos en esa playlist. Asegúrate de que esté configurada como Pública o No listada.",
        },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      playlistId: listId,
      title: result.title,
      videoIds: result.videoIds,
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
