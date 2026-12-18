import { NextRequest, NextResponse } from "next/server";
import { isValidGifUrl, type GifResultItem } from "@/lib/media/gifs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function pickString(...candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

function parseKlipyItems(payload: unknown): GifResultItem[] {
  const root = payload as {
    data?: { data?: unknown[] } | unknown[];
    results?: unknown[];
  } | null;

  const rawList = Array.isArray(root?.data)
    ? root.data
    : Array.isArray((root?.data as { data?: unknown[] } | undefined)?.data)
      ? ((root?.data as { data?: unknown[] }).data ?? [])
      : Array.isArray(root?.results)
        ? root.results
        : [];

  const items: GifResultItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const file = (item.file ?? {}) as Record<string, unknown>;
    const mediaFormats = (item.media_formats ?? {}) as Record<string, unknown>;

    const smFile = (file.sm ?? {}) as Record<string, unknown>;
    const mdFile = (file.md ?? {}) as Record<string, unknown>;
    const hdFile = (file.hd ?? {}) as Record<string, unknown>;
    const xsFile = (file.xs ?? {}) as Record<string, unknown>;

    const previewUrl = pickString(
      (smFile.gif as { url?: unknown } | undefined)?.url,
      (xsFile.gif as { url?: unknown } | undefined)?.url,
      (smFile.webp as { url?: unknown } | undefined)?.url,
      (mediaFormats.tinygif as { url?: unknown } | undefined)?.url,
      (mediaFormats.nanogif as { url?: unknown } | undefined)?.url,
      (mediaFormats.mediumgif as { url?: unknown } | undefined)?.url,
      (mdFile.gif as { url?: unknown } | undefined)?.url,
      typeof file.gif === "string" ? file.gif : null,
      (mediaFormats.gif as { url?: unknown } | undefined)?.url,
    );

    const fullUrl = pickString(
      (mdFile.gif as { url?: unknown } | undefined)?.url,
      (smFile.gif as { url?: unknown } | undefined)?.url,
      (mediaFormats.mediumgif as { url?: unknown } | undefined)?.url,
      (mediaFormats.gif as { url?: unknown } | undefined)?.url,
      (hdFile.gif as { url?: unknown } | undefined)?.url,
      typeof file.gif === "string" ? file.gif : null,
      previewUrl,
    );

    if (!previewUrl || !fullUrl || !isValidGifUrl(previewUrl) || !isValidGifUrl(fullUrl)) {
      continue;
    }

    items.push({
      id: String(item.id ?? item.slug ?? items.length),
      title: typeof item.title === "string" && item.title.trim() ? item.title.trim() : "GIF",
      previewUrl,
      url: fullUrl,
    });
  }
  return items;
}

function parseGiphyItems(payload: unknown): GifResultItem[] {
  const root = payload as { data?: unknown[] } | null;
  if (!Array.isArray(root?.data)) return [];

  const items: GifResultItem[] = [];
  for (const entry of root.data) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const images = (item.images ?? {}) as Record<string, { url?: unknown } | undefined>;

    const previewUrl = pickString(
      images.fixed_width_small?.url,
      images.fixed_height_small?.url,
      images.fixed_width?.url,
    );
    const fullUrl = pickString(
      images.fixed_width?.url,
      images.downsized?.url,
      images.original?.url,
      previewUrl,
    );

    if (!previewUrl || !fullUrl || !isValidGifUrl(previewUrl) || !isValidGifUrl(fullUrl)) {
      continue;
    }

    items.push({
      id: String(item.id ?? items.length),
      title: typeof item.title === "string" && item.title.trim() ? item.title.trim() : "GIF",
      previewUrl,
      url: fullUrl,
    });
  }
  return items;
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const klipyKey = process.env.KLIPY_API_KEY?.trim();
  const giphyKey = process.env.GIPHY_API_KEY?.trim();

  if (!klipyKey && !giphyKey) {
    return NextResponse.json(
      { configured: false, provider: null, items: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    if (klipyKey) {
      const endpoint = query
        ? `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/search?q=${encodeURIComponent(query)}&per_page=18&content_filter=medium`
        : `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/trending?per_page=18&content_filter=medium`;

      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        return NextResponse.json(
          { configured: true, provider: "klipy", items: [], error: `KLIPY respondió HTTP ${res.status}.` },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      const data = await res.json();
      return NextResponse.json(
        { configured: true, provider: "klipy", items: parseKlipyItems(data) },
        { headers: { "Cache-Control": "public, max-age=30" } },
      );
    }

    const endpoint = query
      ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey!)}&q=${encodeURIComponent(query)}&limit=18&rating=pg-13&lang=es`
      : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey!)}&limit=18&rating=pg-13`;

    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json(
        { configured: true, provider: "giphy", items: [], error: `GIPHY respondió HTTP ${res.status}.` },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    const data = await res.json();
    return NextResponse.json(
      { configured: true, provider: "giphy", items: parseGiphyItems(data) },
      { headers: { "Cache-Control": "public, max-age=30" } },
    );
  } catch (error) {
    console.error("GIF search error:", error);
    return NextResponse.json(
      { configured: true, items: [], error: "No se pudieron cargar los GIFs. Revisa tu conexión." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    clearTimeout(timeout);
  }
}
