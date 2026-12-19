export function getTikTokVideoId(value: string): string | null {
  const trimmed = value.trim();
  if (/^\d{15,25}$/.test(trimmed)) return trimmed;

  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (!/(^|\.)tiktok\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/\/video\/(\d{15,25})(?:\/|$)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function getTikTokEmbedUrl(videoId: string): string {
  return `https://www.tiktok.com/player/v1/${encodeURIComponent(videoId)}?music_info=0&description=0`;
}
