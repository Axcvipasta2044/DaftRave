const TRUSTED_GIF_HOST_PATTERNS = [
  /^(?:[a-z0-9-]+\.)?klipy\.com$/i,
  /^(?:media\d*|i)\.giphy\.com$/i,
  /^(?:media|c)\.tenor\.com$/i,
];

export const MAX_GIF_URL_LENGTH = 500;

export function isValidGifUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_GIF_URL_LENGTH) return false;

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (TRUSTED_GIF_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
      return true;
    }
    return /\.(?:gif|webp)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export interface GifResultItem {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
}
