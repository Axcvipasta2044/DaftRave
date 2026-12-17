const CRUNCHYROLL_HOSTS = new Set([
  "crunchyroll.com",
  "www.crunchyroll.com",
  "beta.crunchyroll.com",
]);

export function normalizeCrunchyrollUrl(input: string): string | null {
  const trimmed = input.trim().replace(/^<|>$/g, "");
  if (!trimmed) return null;

  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!CRUNCHYROLL_HOSTS.has(url.hostname.toLowerCase())) return null;

    // Require an episode (/watch/...) or series (/series/...) path on Crunchyroll.
    if (!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(watch|series)\/[^/]+/i.test(url.pathname)) {
      return null;
    }

    url.protocol = "https:";
    url.hostname = "www.crunchyroll.com";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function formatCrunchyrollLabel(urlString: string): string {
  try {
    const url = new URL(urlString);
    const segments = url.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] ?? "";
    if (!last || /^[A-Z0-9]{8,}$/i.test(last)) {
      return "Episodio de Crunchyroll";
    }
    return decodeURIComponent(last)
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase())
      .slice(0, 72);
  } catch {
    return "Episodio de Crunchyroll";
  }
}

export function buildCrunchyrollRoomLink(crunchyrollUrl: string, roomId: string): string {
  try {
    const url = new URL(crunchyrollUrl);
    url.hash = `daftrave=${roomId.toUpperCase()}`;
    return url.toString();
  } catch {
    return crunchyrollUrl;
  }
}
