const DEFAULT_SERVER_URL = "https://daftrave.vercel.app";

function normalizeServerUrl(value) {
  const trimmed = typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
  if (!trimmed) return DEFAULT_SERVER_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.hostname === "localhost") {
      return parsed.origin;
    }
  } catch {
    // ignore invalid URL
  }
  return DEFAULT_SERVER_URL;
}

async function getServerUrl() {
  const stored = await chrome.storage.local.get(["serverUrl"]);
  return normalizeServerUrl(stored.serverUrl);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  // Proxy API requests to daftRave server from background to avoid page CORS restrictions.
  if (message.type === "DAFTRIVE_API_FETCH") {
    (async () => {
      try {
        const baseUrl = message.serverUrl
          ? normalizeServerUrl(message.serverUrl)
          : await getServerUrl();
        const endpoint = message.path === "/api/rooms" ? "/api/rooms" : "/api/realtime-token";
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(`${baseUrl}${endpoint}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: message.body ? JSON.stringify(message.body) : undefined,
            cache: "no-store",
            signal: controller.signal,
          });
          const data = await response.json().catch(() => null);
          sendResponse({ ok: response.ok, status: response.status, data });
        } finally {
          clearTimeout(timeout);
        }
      } catch (error) {
        sendResponse({
          ok: false,
          status: 0,
          data: {
            error:
              error && error.name === "AbortError"
                ? "La conexión con daftRave tardó demasiado."
                : "No se pudo contactar al servidor de daftRave.",
          },
        });
      }
    })();
    return true;
  }

  // Open a compact movable chat popup window for use alongside other desktop apps.
  if (message.type === "DAFTRIVE_OPEN_POPUP_CHAT") {
    (async () => {
      try {
        const baseUrl = message.serverUrl
          ? normalizeServerUrl(message.serverUrl)
          : await getServerUrl();
        const roomId = typeof message.roomId === "string" ? message.roomId.toUpperCase() : "";
        if (!/^[A-F0-9]{8}$/.test(roomId)) {
          sendResponse({ ok: false, error: "Código de sala no válido." });
          return;
        }
        const url = `${baseUrl}/room/${roomId}`;
        if (chrome.windows && typeof chrome.windows.create === "function") {
          await chrome.windows.create({
            url,
            type: "popup",
            width: 380,
            height: 620,
            focused: true,
          });
        } else {
          await chrome.tabs.create({ url });
        }
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: String(error && error.message ? error.message : error) });
      }
    })();
    return true;
  }

  // Relay video events from the Crunchyroll player iframe (static.crunchyroll.com) to the top frame.
  if (message.type === "DAFTRIVE_VIDEO_EVENT" && sender.tab && typeof sender.tab.id === "number") {
    chrome.tabs.sendMessage(sender.tab.id, message, { frameId: 0 }).catch(() => undefined);
    return;
  }

  // Relay sync commands from the top frame to all frames in the same tab (including Vilos iframe).
  if (message.type === "DAFTRIVE_VIDEO_CMD" && sender.tab && typeof sender.tab.id === "number") {
    chrome.tabs.sendMessage(sender.tab.id, message).catch(() => undefined);
    return;
  }
});
