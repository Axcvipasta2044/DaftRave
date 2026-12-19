const BILIBILI_HOSTS = new Set(["bilibili.com", "www.bilibili.com", "m.bilibili.com"]);
const BILIBILI_BVID_PATTERN = /^BV[a-zA-Z0-9]{10}$/;
const BILIBILI_AID_PATTERN = /^av\d{1,15}$/i;

export type BilibiliVideoId =
  | { kind: "bvid"; value: string }
  | { kind: "aid"; value: string };

export function extractBilibiliVideoId(value: string): BilibiliVideoId | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !BILIBILI_HOSTS.has(url.hostname.toLowerCase())) {
      return null;
    }

    const path = /^\/video\/(BV[a-zA-Z0-9]{10}|av\d{1,15})(?:\/|$)/i.exec(url.pathname);
    if (!path) return null;
    const rawId = path[1];
    if (BILIBILI_BVID_PATTERN.test(rawId)) return { kind: "bvid", value: rawId };
    if (BILIBILI_AID_PATTERN.test(rawId)) return { kind: "aid", value: rawId };
    return null;
  } catch {
    return null;
  }
}

export function parseBilibiliVideoId(value: string): BilibiliVideoId | null {
  const separator = value.indexOf(":");
  if (separator < 0) return null;
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);
  if (kind === "bvid" && BILIBILI_BVID_PATTERN.test(id)) return { kind, value: id };
  if (kind === "aid" && BILIBILI_AID_PATTERN.test(id)) return { kind, value: id };
  return null;
}

export function serializeBilibiliVideoId(video: BilibiliVideoId): string {
  return `${video.kind}:${video.value}`;
}

export function buildBilibiliEmbedUrl(video: BilibiliVideoId): string {
  const params = new URLSearchParams({ autoplay: "0", danmaku: "0" });
  params.set(video.kind, video.value);
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

export function buildBilibiliVideoUrl(video: BilibiliVideoId): string {
  return `https://www.bilibili.com/video/${video.value}/`;
}
