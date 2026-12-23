(() => {
  const ROOM_ID_RE = /^[A-F0-9]{8}$/;

  function getSavedName() {
    const saved = window.localStorage.getItem("daftrave-name");
    return saved && saved.trim() ? saved.trim().slice(0, 24) : "Invitado";
  }

  function getRoomFromPage() {
    const dsRoom = document.documentElement.dataset.daftraveRoomId;
    if (dsRoom && ROOM_ID_RE.test(dsRoom)) {
      return {
        roomId: dsRoom,
        userId: document.documentElement.dataset.daftraveUserId || null,
        platform: document.documentElement.dataset.daftravePlatform || "screen",
      };
    }
    const match = /\/room\/([A-Fa-f0-9]{8})(?:[/?#]|$)/.exec(window.location.pathname);
    if (match) {
      return {
        roomId: match[1].toUpperCase(),
        userId: null,
        platform: "screen",
      };
    }
    return null;
  }

  function saveSession(payload) {
    if (!payload || typeof payload.roomId !== "string" || !ROOM_ID_RE.test(payload.roomId)) {
      return;
    }
    chrome.storage.local
      .set({
        displayName:
          typeof payload.displayName === "string" && payload.displayName.trim()
            ? payload.displayName.trim().slice(0, 24)
            : getSavedName(),
        serverUrl: window.location.origin,
        overlayCollapsed: false,
        activeSession: {
          roomId: payload.roomId,
          userId: typeof payload.userId === "string" ? payload.userId : null,
          hostCredential:
            typeof payload.hostCredential === "string" ? payload.hostCredential : null,
          platform: payload.platform || "screen",
          floatingEnabled: true,
        },
      })
      .catch(() => undefined);
  }

  document.documentElement.dataset.daftraveExtension = "1";
  document.documentElement.dataset.daftraveExtensionVersion = "1.1.2";

  const savedName = window.localStorage.getItem("daftrave-name");
  if (savedName && savedName.trim()) {
    chrome.storage.local
      .set({ displayName: savedName.trim().slice(0, 24), serverUrl: window.location.origin })
      .catch(() => undefined);
  }

  const initialPageRoom = getRoomFromPage();
  if (initialPageRoom && document.documentElement.dataset.daftravePlatform === "screen") {
    saveSession(initialPageRoom);
  }

  window.postMessage({ type: "DAFTRIVE_EXTENSION_READY", version: "1.1.2" }, "*");

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || typeof event.data.type !== "string") return;

    if (event.data.type === "DAFTRIVE_EXTENSION_PING") {
      window.postMessage({ type: "DAFTRIVE_EXTENSION_READY", version: "1.1.2" }, "*");
      return;
    }

    if (event.data.type === "DAFTRIVE_SYNC_SESSION") {
      saveSession(event.data.session);
      return;
    }

    if (event.data.type === "DAFTRIVE_CLEAR_SESSION") {
      delete document.documentElement.dataset.daftraveRoomId;
      delete document.documentElement.dataset.daftraveUserId;
      delete document.documentElement.dataset.daftravePlatform;
      chrome.storage.local.remove(["activeSession"]).catch(() => undefined);
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "DAFTRIVE_POPUP_STATUS") {
      const pageRoom = getRoomFromPage();
      if (pageRoom) {
        saveSession(pageRoom);
        sendResponse({ roomId: pageRoom.roomId, platform: pageRoom.platform });
      } else {
        sendResponse({ roomId: null });
      }
      return;
    }

    if (message.type === "DAFTRIVE_POPUP_LEAVE") {
      chrome.storage.local.remove(["activeSession"]).catch(() => undefined);
      sendResponse({ ok: true });
    }
  });
})();
