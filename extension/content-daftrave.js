(() => {
  document.documentElement.dataset.daftraveExtension = "1";
  window.postMessage({ type: "DAFTRIVE_EXTENSION_READY" }, "*");

  const savedName = window.localStorage.getItem("daftrave-name");
  if (savedName && savedName.trim()) {
    chrome.storage.local.set({ displayName: savedName.trim().slice(0, 24) }).catch(() => undefined);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.data && event.data.type === "DAFTRIVE_EXTENSION_PING") {
      window.postMessage({ type: "DAFTRIVE_EXTENSION_READY" }, "*");
    }
  });
})();
