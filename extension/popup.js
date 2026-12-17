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
const leaveBtn = document.getElementById("leave-room");

let currentTab = null;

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
  return Boolean(tab && typeof tab.url === "string" && /^https:\/\/(?:www\.)?crunchyroll\.com\//.test(tab.url));
}

async function init() {
  const stored = await chrome.storage.local.get(["displayName", "serverUrl"]);
  if (stored.displayName) nameInput.value = stored.displayName;
  serverInput.value = stored.serverUrl || DEFAULT_SERVER_URL;

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;

  if (!isCrunchyrollTab(currentTab)) {
    createBtn.disabled = true;
    joinBtn.disabled = true;
    tabHint.textContent = "Abre primero un episodio en crunchyroll.com con tu cuenta y vuelve a abrir esta extensión.";
    return;
  }

  tabHint.textContent = "Listo para sincronizar este episodio de Crunchyroll con tus amigos.";

  chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_STATUS" }, (status) => {
    if (chrome.runtime.lastError || !status || !status.roomId) return;
    activeCode.textContent = status.roomId;
    activeBox.classList.remove("hidden");
    setupBox.classList.add("hidden");
  });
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
  if (!isCrunchyrollTab(currentTab)) {
    showError("Abre primero una pestaña de crunchyroll.com.");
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

      chrome.tabs.sendMessage(
        currentTab.id,
        {
          type: "DAFTRIVE_POPUP_CONNECT",
          roomId: res.data.roomId,
          displayName,
          serverUrl,
          hostId: res.data.hostId,
          hostCredential: res.data.hostCredential,
        },
        () => {
          window.close();
        },
      );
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
  if (!isCrunchyrollTab(currentTab)) {
    showError("Abre primero un episodio en crunchyroll.com.");
    return;
  }

  const serverUrl = getServerUrl();
  await chrome.storage.local.set({ displayName, serverUrl });
  chrome.tabs.sendMessage(
    currentTab.id,
    { type: "DAFTRIVE_POPUP_CONNECT", roomId, displayName, serverUrl },
    () => window.close(),
  );
});

toggleBtn.addEventListener("click", () => {
  if (!currentTab) return;
  chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_TOGGLE" }, () => window.close());
});

leaveBtn.addEventListener("click", () => {
  if (!currentTab) return;
  chrome.tabs.sendMessage(currentTab.id, { type: "DAFTRIVE_POPUP_LEAVE" }, () => window.close());
});

void init();
