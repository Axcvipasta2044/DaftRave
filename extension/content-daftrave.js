(() => {
  document.documentElement.dataset.daftraveExtension = "1";
  document.documentElement.dataset.daftraveExtensionVersion = "1.1.0";
  window.postMessage({ type: "DAFTRIVE_EXTENSION_READY", version: "1.1.0" }, "*");

  const savedName = window.localStorage.getItem("daftrave-name");
  if (savedName && savedName.trim()) {
    chrome.storage.local
      .set({ displayName: savedName.trim().slice(0, 24), serverUrl: window.location.origin })
      .catch(() => undefined);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || typeof event.data.type !== "string") return;

    if (event.data.type === "DAFTRIVE_EXTENSION_PING") {
      window.postMessage({ type: "DAFTRIVE_EXTENSION_READY", version: "1.1.0" }, "*");
      return;
    }

    if (event.data.type === "DAFTRIVE_SYNC_SESSION") {
      const payload = event.data.session;
      if (!payload || typeof payload.roomId !== "string" || !/^[A-F0-9]{8}$/.test(payload.roomId)) {
        return;
      }
      chrome.storage.local
        .set({
          displayName:
            typeof payload.displayName === "string" && payload.displayName.trim()
              ? payload.displayName.trim().slice(0, 24)
              : "Invitado",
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
      return;
    }

    if (event.data.type === "DAFTRIVE_CLEAR_SESSION") {
      chrome.storage.local.remove(["activeSession"]).catch(() => undefined);
    }
  });
})();
