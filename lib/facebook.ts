const FACEBOOK_HOSTS = new Set([
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "web.facebook.com",
  "fb.watch",
  "www.fb.watch",
]);

export function normalizeFacebookVideoUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    if (url.protocol !== "https:") return null;

    const host = url.hostname.toLowerCase();
    if (!FACEBOOK_HOSTS.has(host)) return null;

    url.hash = "";

    if (host === "fb.watch" || host === "www.fb.watch") {
      if (!/^\/[a-zA-Z0-9_-]{3,}(?:\/|$)/.test(url.pathname)) return null;
      url.hostname = "fb.watch";
      return url.toString();
    }

    url.hostname = "www.facebook.com";
    const path = url.pathname;

    // /watch/?v=123456 or /watch?v=123456
    if (/^\/watch\/?$/i.test(path)) {
      const videoId = url.searchParams.get("v");
      if (!videoId || !/^\d{5,30}$/.test(videoId)) return null;
      return `https://www.facebook.com/watch/?v=${encodeURIComponent(videoId)}`;
    }

    // /reel/<id>
    if (/^\/reel\/[a-zA-Z0-9_-]{5,}(?:\/|$)/i.test(path)) {
      const cleanPath = path.replace(/\/+$/, "");
      return `https://www.facebook.com${cleanPath}/`;
    }

    // /share/v/<id> or /share/r/<id> or /share/<id>
    if (/^\/share\/(?:[vr]\/)?[a-zA-Z0-9_-]{4,}(?:\/|$)/i.test(path)) {
      const cleanPath = path.replace(/\/+$/, "");
      return `https://www.facebook.com${cleanPath}/`;
    }

    // /<page>/videos/<id> or /videos/<id>
    if (/^\/(?:[^/]+\/)*videos\/(?:[^/]+\/)?\d{5,30}(?:\/|$)/i.test(path)) {
      const cleanPath = path.replace(/\/+$/, "");
      return `https://www.facebook.com${cleanPath}/`;
    }

    // /video.php?v=123456
    if (/^\/video\.php$/i.test(path)) {
      const videoId = url.searchParams.get("v");
      if (!videoId || !/^\d{5,30}$/.test(videoId)) return null;
      return `https://www.facebook.com/watch/?v=${encodeURIComponent(videoId)}`;
    }

    return null;
  } catch {
    return null;
  }
}

export function buildFacebookEmbedUrl(videoUrl: string): string {
  const params = new URLSearchParams({
    href: videoUrl,
    show_text: "false",
    width: "560",
    allowfullscreen: "true",
    autoplay: "false",
    t: "0",
  });
  return `https://www.facebook.com/plugins/video.php?${params.toString()}`;
}
