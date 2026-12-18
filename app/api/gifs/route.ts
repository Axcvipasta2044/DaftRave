import { NextRequest, NextResponse } from "next/server";
import { searchBuiltinGifs } from "@/lib/media/gifCatalog";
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

function collectMediaUrls(node: unknown, out: string[] = []): string[] {
  if (!node) return out;
  if (typeof node === "string") {
    if (isValidGifUrl(node)) out.push(node.trim());
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectMediaUrls(item, out);
    return out;
  }
  if (typeof node === "object") {
    for (const value of Object.values(node as Record<string, unknown>)) {
      collectMediaUrls(value, out);
    }
  }
  return out;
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

    const xsFile = (file.xs ?? {}) as Record<string, unknown>;
    const smFile = (file.sm ?? {}) as Record<string, unknown>;
    const mdFile = (file.md ?? {}) as Record<string, unknown>;
    const hdFile = (file.hd ?? {}) as Record<string, unknown>;

    // Prefer animated WebP and small variants first: 4-8x smaller and much faster on slow connections.
    let previewUrl = pickString(
      (xsFile.webp as { url?: unknown } | undefined)?.url,
      (smFile.webp as { url?: unknown } | undefined)?.url,
      (mediaFormats.nanowebp as { url?: unknown } | undefined)?.url,
      (mediaFormats.tinywebp as { url?: unknown } | undefined)?.url,
      typeof file.preview === "string" ? file.preview : null,
      typeof file.webp === "string" ? file.webp : null,
      (xsFile.gif as { url?: unknown } | undefined)?.url,
      (smFile.gif as { url?: unknown } | undefined)?.url,
      (mediaFormats.nanogif as { url?: unknown } | undefined)?.url,
      (mediaFormats.tinygif as { url?: unknown } | undefined)?.url,
      typeof file.gif === "string" ? file.gif : null,
      (mdFile.gif as { url?: unknown } | undefined)?.url,
      (mediaFormats.gif as { url?: unknown } | undefined)?.url,
    );

    let fullUrl = pickString(
      (smFile.webp as { url?: unknown } | undefined)?.url,
      (mdFile.webp as { url?: unknown } | undefined)?.url,
      typeof file.webp === "string" ? file.webp : null,
      (mediaFormats.tinywebp as { url?: unknown } | undefined)?.url,
      (mediaFormats.webp as { url?: unknown } | undefined)?.url,
      (smFile.gif as { url?: unknown } | undefined)?.url,
      (mdFile.gif as { url?: unknown } | undefined)?.url,
      (mediaFormats.tinygif as { url?: unknown } | undefined)?.url,
      (mediaFormats.mediumgif as { url?: unknown } | undefined)?.url,
      typeof file.gif === "string" ? file.gif : null,
      (hdFile.webp as { url?: unknown } | undefined)?.url,
      (hdFile.gif as { url?: unknown } | undefined)?.url,
      (mediaFormats.gif as { url?: unknown } | undefined)?.url,
      previewUrl,
    );

    if (!previewUrl || !fullUrl) {
      const discovered = collectMediaUrls([file, mediaFormats]);
      const preferred =
        discovered.find((u) => /\.webp(?:\?|$)/i.test(u)) ??
        discovered.find((u) => /\.gif(?:\?|$)/i.test(u)) ??
        discovered[0];
      if (!previewUrl && preferred) previewUrl = preferred;
      if (!fullUrl && preferred) fullUrl = preferred;
    }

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
    const images = (item.images ?? {}) as Record<
      string,
      { url?: unknown; webp?: unknown } | undefined
    >;

    const previewUrl = pickString(
      images.fixed_width_small?.webp,
      images.fixed_height_small?.webp,
      images.fixed_width_small?.url,
      images.fixed_width?.webp,
      images.fixed_width?.url,
    );
    const fullUrl = pickString(
      images.fixed_width?.webp,
      images.fixed_width_small?.webp,
      images.fixed_width?.url,
      images.downsized?.url,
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
      { configured: true, provider: "builtin", items: searchBuiltinGifs(query) },
      { headers: { "Cache-Control": "public, max-age=120" } },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let apiWarning: string | undefined;

  try {
    if (klipyKey) {
      const endpoint = query
        ? `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/search?q=${encodeURIComponent(query)}&per_page=15&page=1&customer_id=daftrave&locale=es&content_filter=medium`
        : `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/trending?per_page=15&page=1&customer_id=daftrave&locale=es&content_filter=medium`;

      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        const items = parseKlipyItems(data);
        if (items.length > 0 || query) {
          return NextResponse.json(
            { configured: true, provider: "klipy", items },
            { headers: { "Cache-Control": "public, max-age=60" } },
          );
        }
        apiWarning = "KLIPY no devolvió resultados válidos.";
      } else {
        apiWarning = `KLIPY respondió HTTP ${res.status}.`;
      }
    } else if (giphyKey) {
      const endpoint = query
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(query)}&limit=15&rating=pg-13&lang=es`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=15&rating=pg-13`;

      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        const items = parseGiphyItems(data);
        if (items.length > 0 || query) {
          return NextResponse.json(
            { configured: true, provider: "giphy", items },
            { headers: { "Cache-Control": "public, max-age=60" } },
          );
        }
        apiWarning = "GIPHY no devolvió resultados válidos.";
      } else {
        apiWarning = `GIPHY respondió HTTP ${res.status}.`;
      }
    }
  } catch (error) {
    console.error("GIF search error, falling back to builtin catalog:", error);
    apiWarning = "Error de red al consultar la API de GIFs.";
  } finally {
    clearTimeout(timeout);
  }

  return NextResponse.json(
    {
      configured: true,
      provider: "builtin",
      items: searchBuiltinGifs(query),
      ...(apiWarning ? { warning: apiWarning } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
