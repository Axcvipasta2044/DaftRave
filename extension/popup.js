const DEFAULT_SERVER_URL = "https://daftrave.vercel.app";
const ROOM_ID_RE = /^[A-F0-9]{8}$/;

const nameInput = document.getElementById("display-name");
const codeInput = document.getElementById("room-code");
const serverInput = document.getElementById("server-url");
const createBtn = document.getElementById("create-btn");
const joinBtn = document.getElementById("join-btn");
const errorBox = document.getElementById("error-box");
const tabHint = document.getElementById("tab-hint");
const activeBox = document.getElementById("active-box");
const setupBox = document.getElementById("setup-box");
const activeCode = document.getElementById("active-code");
const toggleBtn = document.getElementById("toggle-overlay");
const popoutBtn = document.getElementById("popout-btn");
const popoutSetupBtn = document.getElementById("popout-setup-btn");
const leaveBtn = document.getElementById("leave-room");

let currentTab = null;
let activeRoomId = "";

function showError(message) {
  if (!message) {
    errorBox.classList.add("hidden");
    errorBox.textContent = "";
    return;
  }
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
}

function getServerUrl() {
  const val = (serverInput.value || "").trim().replace(/\/+$/, "");
  return val || DEFAULT_SERVER_URL;
}

function isCrunchyrollTab(tab) {
  return Boolean(
    tab && typeof tab.url === "string" && /^https:\/\/(?:www\.)?crunchyroll\.com\//.test(tab.url),
  );
}

function isRegularWebTab(tab) {
  return Boolean(tab && typeof tab.url === "string" && /^https?:\/\//.test(tab.url));
}

function showActive(roomId) {
  activeRoomId = roomId;
  activeCode.textContent = roomId;
  activeBox.classList.remove("hidden");
  setupBox.classList.add("hidden");
}

async function init() {
  const stored = await chrome.storage.local.get(["displayName", "serverUrl", "activeSession"]);
  if (stored.displayName) nameInput.value = stored.displayName;
  serverInput.value = stored.serverUrl || DEFAULT_SERVER_URL;

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;

  if (isCrunchyrollTab(currentTab)) {
    tabHint.textContent = "Listo para sincronizar este episodio de Crunchyroll con chat flotante movible.";
  } else if (isRegularWebTab(currentTab)) {
    createBtn.textContent = "Crear sala con chat flotante";
    tabHint.textContent =
      "Puedes abrir el chat flotante movible sobre esta pestaña o en una ventana aparte para otras apps.";
  } else {
    createBtn.disabled = true;
    joinBtn.disabled = true;
    popoutSetupBtn.classList.remove("hidden");
    tabHint.textContent =
      "Esta pestaña es interna del navegador. Usa 'Abrir ventana flotante' para llevar el chat sobre cualquier app.";
  }

  if (stored.activeSession && ROOM_ID_RE.test(stored.activeSession.roomId)) {
    showActive(stored.activeSession.roomId);
    return;
  }

  if (currentTab && isRegularWebTab(currentTab)) {
    const urlMatch = /\/room\/([A-Fa-f0-9]{8})(?:[/?#]|$)/.exec(currentTab.url || "");
    if (urlMatch) {
      const detectedRoomId = urlMatch[1].toUpperCase();
      void chrome.storage.local.set({
        overlayCollapsed: false,
        activeSession: {
          roomId: detectedRoomId,
          userId: null,
          hostCredential: null,
          platform: "screen",
          floatingEnabled: true,
        },
      });
      showActive(detectedRoomId);
    }

    chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_STATUS" }, (status) => {
      if (chrome.runtime.lastError || !status || !status.roomId) return;
      showActive(status.roomId);
    });
  }
}

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8);
});

createBtn.addEventListener("click", async () => {
  showError("");
  const displayName = nameInput.value.trim();
  if (!displayName) {
    showError("Escribe tu nombre primero.");
    return;
  }

  createBtn.disabled = true;
  createBtn.textContent = "Creando sala…";
  const serverUrl = getServerUrl();
  await chrome.storage.local.set({ displayName, serverUrl });

  chrome.runtime.sendMessage(
    { type: "DAFTRIVE_API_FETCH", serverUrl, path: "/api/rooms" },
    (res) => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.data || !res.data.roomId) {
        createBtn.disabled = false;
        createBtn.textContent = "Crear sala en esta pestaña";
        showError((res && res.data && res.data.error) || "No se pudo crear la sala.");
        return;
      }

      const session = {
        roomId: res.data.roomId,
        userId: res.data.hostId,
        hostCredential: res.data.hostCredential,
        platform: isCrunchyrollTab(currentTab) ? "crunchyroll" : "screen",
        floatingEnabled: true,
      };
      void chrome.storage.local.set({ activeSession: session, overlayCollapsed: false });

      if (currentTab && isRegularWebTab(currentTab)) {
        chrome.tabs.sendMessage(
          currentTab.id,
          {
            type: "DAFTRIVE_POPUP_CONNECT",
            roomId: session.roomId,
            displayName,
            serverUrl,
            hostId: session.userId,
            hostCredential: session.hostCredential,
          },
          () => window.close(),
        );
      } else {
        window.close();
      }
    },
  );
});

joinBtn.addEventListener("click", async () => {
  showError("");
  const displayName = nameInput.value.trim();
  const roomId = codeInput.value.trim().toUpperCase();
  if (!displayName) {
    showError("Escribe tu nombre primero.");
    return;
  }
  if (!ROOM_ID_RE.test(roomId)) {
    showError("El código debe tener 8 caracteres.");
    return;
  }

  const serverUrl = getServerUrl();
  await chrome.storage.local.set({
    displayName,
    serverUrl,
    overlayCollapsed: false,
    activeSession: {
      roomId,
      userId: null,
      hostCredential: null,
      platform: isCrunchyrollTab(currentTab) ? "crunchyroll" : "screen",
      floatingEnabled: true,
    },
  });

  if (currentTab && isRegularWebTab(currentTab)) {
    chrome.tabs.sendMessage(
      currentTab.id,
      { type: "DAFTRIVE_POPUP_CONNECT", roomId, displayName, serverUrl },
      () => window.close(),
    );
  } else {
    window.close();
  }
});

popoutSetupBtn.addEventListener("click", () => {
  const roomId = codeInput.value.trim().toUpperCase();
  if (!ROOM_ID_RE.test(roomId)) {
    showError("Escribe primero un código de sala de 8 caracteres.");
    return;
  }
  chrome.runtime.sendMessage(
    { type: "DAFTRIVE_OPEN_POPUP_CHAT", roomId, serverUrl: getServerUrl() },
    () => window.close(),
  );
});

popoutBtn.addEventListener("click", () => {
  if (!activeRoomId) return;
  chrome.runtime.sendMessage(
    { type: "DAFTRIVE_OPEN_POPUP_CHAT", roomId: activeRoomId, serverUrl: getServerUrl() },
    () => window.close(),
  );
});

toggleBtn.addEventListener("click", () => {
  if (!currentTab || !isRegularWebTab(currentTab)) {
    void chrome.storage.local.get(["overlayCollapsed"]).then((s) => {
      void chrome.storage.local.set({ overlayCollapsed: !s.overlayCollapsed });
      window.close();
    });
    return;
  }
  chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_TOGGLE" }, () => window.close());
});

leaveBtn.addEventListener("click", () => {
  void chrome.storage.local.remove(["activeSession"]);
  if (currentTab && isRegularWebTab(currentTab)) {
    chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_LEAVE" }, () => window.close());
  } else {
    window.close();
  }
});

void init();
