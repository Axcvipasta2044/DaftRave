(() => {
  const SYNC_DRIFT_TOLERANCE = 2.5;
  let trackedVideo = null;
  let suppressUntil = 0;
  let lastReportedTime = 0;

  function emitVideoEvent(payload) {
    try {
      chrome.runtime.sendMessage({ type: "DAFTRIVE_VIDEO_EVENT", ...payload }).catch(() => undefined);
    } catch {
      // Ignore if extension context invalidated.
    }
  }

  function attachVideo(video) {
    if (!video || video === trackedVideo) return;
    trackedVideo = video;

    const onPlay = () => {
      if (Date.now() < suppressUntil) return;
      emitVideoEvent({ action: "play", currentTime: video.currentTime || 0, isPlaying: true });
    };

    const onPause = () => {
      if (Date.now() < suppressUntil || video.seeking || video.ended) return;
      emitVideoEvent({ action: "pause", currentTime: video.currentTime || 0, isPlaying: false });
    };

    const onSeeked = () => {
      if (Date.now() < suppressUntil) return;
      emitVideoEvent({
        action: "seek",
        currentTime: video.currentTime || 0,
        isPlaying: !video.paused,
      });
    };

    const onTimeUpdate = () => {
      const now = Date.now();
      if (now - lastReportedTime < 1500) return;
      lastReportedTime = now;
      emitVideoEvent({
        action: "heartbeat",
        currentTime: video.currentTime || 0,
        isPlaying: !video.paused,
      });
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("timeupdate", onTimeUpdate);

    emitVideoEvent({
      action: "ready",
      currentTime: video.currentTime || 0,
      isPlaying: !video.paused,
    });
  }

  function scanForVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    const active = videos.find((v) => v.readyState > 0 || v.src || v.currentSrc) || videos[0];
    if (active) attachVideo(active);
  }

  const observer = new MutationObserver(() => scanForVideo());
  observer.observe(document.documentElement || document, { childList: true, subtree: true });
  setInterval(scanForVideo, 2000);
  scanForVideo();

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "DAFTRIVE_VIDEO_CMD") return;
    scanForVideo();
    const video = trackedVideo;
    if (!video) return;

    if (message.cmd === "getState") {
      emitVideoEvent({
        action: "heartbeat",
        currentTime: video.currentTime || 0,
        isPlaying: !video.paused,
      });
      return;
    }

    suppressUntil = Date.now() + 1300;
    const latency = message.isPlaying
      ? Math.min(30, Math.max(0, (Date.now() - (message.sentAt || Date.now())) / 1000))
      : 0;
    const targetTime = Math.max(0, (Number(message.currentTime) || 0) + latency);
    const actualTime = video.currentTime || 0;

    if (message.cmd === "seek" || Math.abs(actualTime - targetTime) > SYNC_DRIFT_TOLERANCE) {
      try {
        video.currentTime = targetTime;
      } catch {
        // Ignore seek before metadata loaded.
      }
    }

    if (message.isPlaying) {
      const playResult = video.play();
      if (playResult && typeof playResult.catch === "function") {
        playResult.catch(() => {
          emitVideoEvent({ action: "autoplay-blocked" });
        });
      }
    } else {
      video.pause();
    }
  });
})();
