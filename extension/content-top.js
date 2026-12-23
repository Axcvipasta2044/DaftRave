(() => {
  const ROOM_ID_RE = /^[A-F0-9]{8}$/;
  const CLIENT_ID_RE = /^(?:host\.[a-f0-9]{32}\.[A-Za-z0-9_-]{43}|guest\.[a-f0-9-]{36})$/;
  const DEFAULT_SERVER_URL = "https://daftrave.vercel.app";
  const IS_CRUNCHYROLL_HOST = /^https:\/\/(?:www\.)?crunchyroll\.com\//.test(window.location.href);

  const state = {
    roomId: "",
    userId: "",
    hostCredential: null,
    platform: IS_CRUNCHYROLL_HOST ? "crunchyroll" : "screen",
    displayName: "Invitado",
    serverUrl: DEFAULT_SERVER_URL,
    connectionStatus: "disconnected",
    notice: "",
    room: null,
    client: null,
    channel: null,
    presenceUsers: new Map(),
    liveTime: 0,
    livePlaying: false,
    lastSyncAt: Date.now(),
    replyingTo: null,
    emojiOpen: false,
    confirmHostId: null,
    collapsed: false,
    unreadCount: 0,
    pos: null,
    mounted: false,
    waitingForSnapshot: false,
    snapshotInterval: null,
    snapshotTimeout: null,
    pendingEpisodeUrl: null,
    outbox: [],
  };

  let hostEl = null;
  let shadowRoot = null;
  let els = {};
  let dragMoved = false;

  function applyHostPosition() {
    if (!hostEl) return;
    if (state.pos && typeof state.pos.left === "number" && typeof state.pos.top === "number") {
      const w = hostEl.offsetWidth || (state.collapsed ? 170 : 330);
      const h = hostEl.offsetHeight || (state.collapsed ? 40 : 500);
      const maxLeft = Math.max(8, window.innerWidth - Math.min(w, window.innerWidth - 16) - 8);
      const maxTop = Math.max(8, window.innerHeight - Math.min(h, window.innerHeight - 16) - 8);
      const left = Math.min(Math.max(8, state.pos.left), maxLeft);
      const top = Math.min(Math.max(8, state.pos.top), maxTop);
      hostEl.style.left = `${left}px`;
      hostEl.style.top = `${top}px`;
      hostEl.style.right = "auto";
      hostEl.style.bottom = "auto";
    } else {
      hostEl.style.left = "auto";
      hostEl.style.top = "14px";
      hostEl.style.right = "14px";
      hostEl.style.bottom = "auto";
    }
  }

  function makeDraggable(handleEl, onClick) {
    if (!handleEl || !hostEl) return;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    handleEl.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      if (event.target && event.target.closest && event.target.closest(".no-drag")) return;
      dragging = true;
      dragMoved = false;
      const rect = hostEl.getBoundingClientRect();
      startX = event.clientX;
      startY = event.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      handleEl.setPointerCapture?.(event.pointerId);
    });

    handleEl.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
      if (!dragMoved) return;
      state.pos = { left: origLeft + dx, top: origTop + dy };
      applyHostPosition();
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      if (dragMoved && state.pos) {
        chrome.storage.local.set({ overlayPos: state.pos }).catch(() => undefined);
      } else if (onClick && !dragMoved) {
        onClick();
      }
    };
    handleEl.addEventListener("pointerup", endDrag);
    handleEl.addEventListener("pointercancel", endDrag);
  }

  window.addEventListener("resize", applyHostPosition);

  function normalizeUrl(input) {
    try {
      const url = new URL(input);
      if (url.hostname === "crunchyroll.com" || url.hostname === "www.crunchyroll.com") {
        url.protocol = "https:";
        url.hostname = "www.crunchyroll.com";
        url.hash = "";
        return url.toString();
      }
    } catch {
      // ignore
    }
    return null;
  }

  function apiFetch(path, body) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: "DAFTRIVE_API_FETCH", serverUrl: state.serverUrl, path, body },
        (response) => {
          if (chrome.runtime.lastError || !response) {
            resolve({ ok: false, status: 0, data: { error: "Error de comunicación con la extensión." } });
            return;
          }
          resolve(response);
        },
      );
    });
  }

  function sendVideoCmd(cmd, currentTime, isPlaying, sentAt) {
    chrome.runtime
      .sendMessage({
        type: "DAFTRIVE_VIDEO_CMD",
        cmd,
        currentTime,
        isPlaying,
        sentAt: sentAt || Date.now(),
      })
      .catch(() => undefined);
  }

  function sanitizeReply(reply) {
    if (!reply || typeof reply !== "object") return undefined;
    if (typeof reply.id !== "string" || typeof reply.userName !== "string" || typeof reply.text !== "string") {
      return undefined;
    }
    const text = reply.text.trim();
    const userName = reply.userName.trim();
    if (!reply.id.trim() || !userName || !text) return undefined;
    return { id: reply.id.slice(0, 64), userName: userName.slice(0, 24), text: text.slice(0, 140) };
  }

  function clearSnapshotTimers() {
    if (state.snapshotInterval) clearInterval(state.snapshotInterval);
    if (state.snapshotTimeout) clearTimeout(state.snapshotTimeout);
    state.snapshotInterval = null;
    state.snapshotTimeout = null;
  }

  function isHost() {
    return Boolean(state.room && state.room.hostId === state.userId);
  }

  function normalizeSubAdmins(list, hostId) {
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((id) => typeof id === "string" && id !== hostId && CLIENT_ID_RE.test(id)))].slice(0, 20);
  }

  function canManage(clientId) {
    if (!state.room || !clientId) return false;
    if (clientId === state.room.hostId) return true;
    return normalizeSubAdmins(state.room.subAdminIds, state.room.hostId).includes(clientId);
  }

  function publish(eventName, data) {
    if (!state.channel) return Promise.resolve(false);
    return state.channel
      .publish(eventName, data)
      .then(() => true)
      .catch(() => false);
  }

  async function flushOutbox() {
    if (!state.channel || state.outbox.length === 0) return;
    const copy = [...state.outbox];
    for (const item of copy) {
      const ok = await publish("chat:send", item);
      if (!ok) break;
      state.outbox = state.outbox.filter((entry) => entry.id !== item.id);
    }
  }

  function updatePresenceUsers() {
    if (!state.room) return;
    const subAdmins = normalizeSubAdmins(state.room.subAdminIds, state.room.hostId);
    state.room.subAdminIds = subAdmins;
    const map = new Map(state.presenceUsers);
    if (!map.has(state.userId)) {
      map.set(state.userId, {
        id: state.userId,
        name: state.displayName,
        isHost: state.userId === state.room.hostId,
        isSubAdmin: state.userId !== state.room.hostId && subAdmins.includes(state.userId),
      });
    }
    state.room.users = Array.from(map.values()).map((u) => ({
      ...u,
      isHost: u.id === state.room.hostId,
      isSubAdmin: u.id !== state.room.hostId && subAdmins.includes(u.id),
    }));
    renderUI();
  }

  async function syncPresence() {
    if (!state.channel) return;
    try {
      await state.channel.presence.enter({ name: state.displayName });
      const members = await state.channel.presence.get();
      state.presenceUsers = new Map(
        members.map((m) => [
          m.clientId,
          {
            id: m.clientId,
            name: m.data && typeof m.data.name === "string" && m.data.name.trim()
              ? m.data.name.trim().slice(0, 24)
              : "Invitado",
            isHost: state.room ? m.clientId === state.room.hostId : false,
          },
        ]),
      );
      updatePresenceUsers();
    } catch {
      // Presence is best-effort.
    }
  }

  function computeAccurateTime() {
    if (Number.isFinite(state.liveTime) && state.liveTime >= 0) {
      return state.liveTime;
    }
    if (!state.room) return 0;
    if (!state.room.isPlaying) return state.room.currentTime || 0;
    return (state.room.currentTime || 0) + Math.max(0, (Date.now() - state.lastSyncAt) / 1000);
  }

  function handleInboundMessage(message) {
    const data = message && message.data;
    if (!data || !message.name) return;
    const current = state.room;

    if (message.name === "room:request-state") {
      if (!current || current.hostId !== state.userId || typeof data.requesterId !== "string") return;
      const now = Date.now();
      void publish("room:state", {
        targetId: data.requesterId,
        sentAt: now,
        snapshot: {
          ...current,
          platform: state.platform,
          crunchyrollUrl: current.crunchyrollUrl || normalizeUrl(window.location.href),
          currentTime: computeAccurateTime(),
          isPlaying: state.livePlaying,
          messages: current.messages.map(({ pending: _p, ...m }) => m).slice(-100),
        },
      });
      return;
    }

    if (message.name === "room:state") {
      const senderId = message.clientId || "";
      if (
        data.targetId !== state.userId ||
        !CLIENT_ID_RE.test(senderId) ||
        !data.snapshot ||
        data.snapshot.roomId !== state.roomId ||
        data.snapshot.hostId !== senderId
      ) {
        return;
      }
      if (current && current.hostId !== senderId) return;

      const sentAt = typeof data.sentAt === "number" ? data.sentAt : Date.now();
      state.waitingForSnapshot = false;
      clearSnapshotTimers();
      state.lastSyncAt = sentAt;
      const subAdmins = normalizeSubAdmins(data.snapshot.subAdminIds, data.snapshot.hostId);
      state.room = {
        ...data.snapshot,
        platform: data.snapshot.platform || "crunchyroll",
        subAdminIds: subAdmins,
        messages: Array.isArray(data.snapshot.messages) ? data.snapshot.messages.slice(-100) : [],
        users: state.presenceUsers.size
          ? Array.from(state.presenceUsers.values()).map((u) => ({
              ...u,
              isHost: u.id === data.snapshot.hostId,
              isSubAdmin: u.id !== data.snapshot.hostId && subAdmins.includes(u.id),
            }))
          : Array.isArray(data.snapshot.users)
            ? data.snapshot.users.map((u) => ({
                ...u,
                isHost: u.id === data.snapshot.hostId,
                isSubAdmin: u.id !== data.snapshot.hostId && subAdmins.includes(u.id),
              }))
            : [],
      };
      state.notice = "";
      checkEpisodeMismatch(state.room.crunchyrollUrl);
      sendVideoCmd(
        state.room.isPlaying ? "play" : "pause",
        state.room.currentTime || 0,
        Boolean(state.room.isPlaying),
        sentAt,
      );
      renderUI();
      return;
    }

    if (!current) return;

    if (message.name === "playback:action") {
      if (!["play", "pause", "seek"].includes(String(data.type))) return;
      if (typeof data.currentTime !== "number" || !Number.isFinite(data.currentTime) || data.currentTime < 0) {
        return;
      }
      const sentAt = typeof data.sentAt === "number" ? data.sentAt : Date.now();
      const isPlaying =
        data.type === "play" ? true : data.type === "pause" ? false : Boolean(current.isPlaying);
      current.currentTime = data.currentTime;
      current.isPlaying = isPlaying;
      state.lastSyncAt = sentAt;

      if (message.clientId !== state.userId) {
        state.liveTime = data.currentTime;
        state.livePlaying = isPlaying;
        sendVideoCmd(data.type, data.currentTime, isPlaying, sentAt);
      }
      renderUI();
    } else if (message.name === "crunchyroll:set-url") {
      if (!canManage(message.clientId) || typeof data.url !== "string") return;
      const normalized = normalizeUrl(data.url);
      if (!normalized) return;
      current.crunchyrollUrl = normalized;
      current.currentTime = 0;
      current.isPlaying = false;
      checkEpisodeMismatch(normalized);
      renderUI();
    } else if (message.name === "role:set-subadmin") {
      const targetUserId = typeof data.targetUserId === "string" ? data.targetUserId : "";
      const enabled = data.enabled === true;
      if (message.clientId !== current.hostId || !CLIENT_ID_RE.test(targetUserId) || targetUserId === current.hostId) {
        return;
      }
      const target =
        state.presenceUsers.get(targetUserId) || current.users.find((u) => u.id === targetUserId);
      if (!target) return;
      const existing = normalizeSubAdmins(current.subAdminIds, current.hostId);
      const nextSubAdmins = enabled
        ? normalizeSubAdmins([...existing, targetUserId], current.hostId)
        : existing.filter((id) => id !== targetUserId);
      current.subAdminIds = nextSubAdmins;
      current.users = current.users.map((u) => ({
        ...u,
        isSubAdmin: u.id !== current.hostId && nextSubAdmins.includes(u.id),
      }));
      state.notice =
        targetUserId === state.userId
          ? enabled
            ? "Ahora eres Sub-admin."
            : "Ya no eres Sub-admin."
          : enabled
            ? `${target.name} ahora es Sub-admin.`
            : `${target.name} dejó de ser Sub-admin.`;
      renderUI();
    } else if (message.name === "host:transfer") {
      const targetUserId = typeof data.targetUserId === "string" ? data.targetUserId : "";
      if (message.clientId !== current.hostId || !CLIENT_ID_RE.test(targetUserId) || targetUserId === current.hostId) {
        return;
      }
      const target =
        state.presenceUsers.get(targetUserId) || current.users.find((u) => u.id === targetUserId);
      if (!target) return;
      const nextSubAdmins = normalizeSubAdmins(current.subAdminIds, targetUserId);
      current.hostId = targetUserId;
      current.subAdminIds = nextSubAdmins;
      current.users = current.users.map((u) => ({
        ...u,
        isHost: u.id === targetUserId,
        isSubAdmin: u.id !== targetUserId && nextSubAdmins.includes(u.id),
      }));
      state.notice =
        targetUserId === state.userId
          ? "Ahora eres el Admin de la sala."
          : `${target.name} ahora es el Admin.`;
      renderUI();
    } else if (message.name === "chat:send") {
      if (typeof data.text !== "string" || !data.text.trim() || data.text.length > 500) return;
      const senderId = message.clientId || "";
      const sender =
        state.presenceUsers.get(senderId) ||
        current.users.find((u) => u.id === senderId) ||
        (senderId
          ? {
              id: senderId,
              name: typeof data.userName === "string" && data.userName.trim()
                ? data.userName.trim().slice(0, 24)
                : "Invitado",
              isHost: senderId === current.hostId,
            }
          : null);
      if (!sender) return;

      const msgId = typeof data.id === "string" && data.id ? data.id : crypto.randomUUID();
      const replyTo = sanitizeReply(data.replyTo);
      const confirmed = {
        id: msgId,
        userId: sender.id,
        userName: sender.name,
        text: data.text.trim(),
        timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
        ...(replyTo ? { replyTo } : {}),
        pending: false,
      };
      state.outbox = state.outbox.filter((item) => item.id !== msgId);

      const idx = current.messages.findIndex((m) => m.id === msgId);
      if (idx >= 0) {
        current.messages[idx] = confirmed;
      } else {
        current.messages = [...current.messages, confirmed].slice(-100);
        if (state.collapsed && confirmed.userId !== state.userId) {
          state.unreadCount += 1;
        }
      }
      renderUI();
    }
  }

  function checkEpisodeMismatch(targetUrl) {
    const currentNormalized = normalizeUrl(window.location.href);
    const normalizedTarget = targetUrl ? normalizeUrl(targetUrl) : null;
    if (normalizedTarget && currentNormalized && normalizedTarget !== currentNormalized) {
      state.pendingEpisodeUrl = `${normalizedTarget}#daftrave=${state.roomId}`;
    } else {
      state.pendingEpisodeUrl = null;
    }
  }

  function disconnectRoom(clearStorage = true) {
    clearSnapshotTimers();
    state.waitingForSnapshot = false;
    state.outbox = [];
    if (state.channel) {
      try {
        state.channel.presence.leave().catch(() => undefined);
        state.channel.presence.unsubscribe();
        state.channel.unsubscribe();
      } catch {
        // ignore
      }
    }
    if (state.client) {
      try {
        state.client.close();
      } catch {
        // ignore
      }
    }
    state.client = null;
    state.channel = null;
    state.room = null;
    state.roomId = "";
    state.connectionStatus = "disconnected";
    state.notice = "";
    state.replyingTo = null;
    state.pendingEpisodeUrl = null;
    if (clearStorage) {
      chrome.storage.local.remove(["activeSession"]).catch(() => undefined);
    }
    renderUI();
  }

  async function connectRoom({ roomId, displayName, serverUrl, hostId, hostCredential, platform }) {
    disconnectRoom(false);
    if (!ROOM_ID_RE.test(roomId)) return;

    state.roomId = roomId;
    state.platform = platform || (IS_CRUNCHYROLL_HOST ? "crunchyroll" : "screen");
    state.displayName = (displayName || "Invitado").trim().slice(0, 24) || "Invitado";
    state.serverUrl = (serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
    state.userId = hostId || `guest.${crypto.randomUUID()}`;
    state.hostCredential = hostCredential || null;
    state.connectionStatus = "connecting";
    state.notice = "";
    state.collapsed = false;
    state.unreadCount = 0;
    const savedUi = await chrome.storage.local.get(["overlayPos", "overlayCollapsed"]).catch(() => ({}));
    if (savedUi && savedUi.overlayPos) state.pos = savedUi.overlayPos;
    if (savedUi && savedUi.overlayCollapsed === true) state.collapsed = true;
    ensureMounted();

    if (hostId && hostCredential) {
      state.room = {
        roomId,
        name: `Sala de ${state.displayName}`,
        platform: state.platform,
        hostId,
        subAdminIds: [],
        users: [{ id: hostId, name: state.displayName, isHost: true, isSubAdmin: false }],
        messages: [],
        playlist: [],
        videoId: null,
        crunchyrollUrl: normalizeUrl(window.location.href),
        currentTime: state.liveTime || 0,
        isPlaying: state.livePlaying,
      };
    }

    await chrome.storage.local
      .set({
        displayName: state.displayName,
        serverUrl: state.serverUrl,
        activeSession: {
          roomId: state.roomId,
          userId: state.userId,
          hostCredential: state.hostCredential,
          platform: state.platform,
          floatingEnabled: true,
        },
      })
      .catch(() => undefined);

    if (!window.AblyPubSub || typeof window.AblyPubSub.createClient !== "function") {
      state.connectionStatus = "failed";
      state.notice = "No se pudo iniciar Ably v3 en la extensión.";
      renderUI();
      return;
    }

    const authParams = {
      roomId: state.roomId,
      clientId: state.userId,
    };
    if (state.hostCredential) authParams.hostCredential = state.hostCredential;

    const client = window.AblyPubSub.createClient({
      clientId: state.userId,
      echoMessages: true,
      queueMessages: true,
      disableConnectivityCheck: true,
      disconnectedRetryTimeout: 3000,
      suspendedRetryTimeout: 10000,
      realtimeRequestTimeout: 25000,
      httpRequestTimeout: 25000,
      authCallback: (_tokenParams, callback) => {
        void apiFetch("/api/realtime-token", authParams).then((res) => {
          if (!res.ok || !res.data || res.data.error) {
            const msg = (res.data && res.data.error) || "Error de autenticación con daftRave.";
            state.notice = msg;
            renderUI();
            callback(msg, null);
            return;
          }
          callback(null, res.data);
        });
      },
    });

    state.client = client;
    const channel = client.channels.get(`daftrave:${roomId}`);
    state.channel = channel;

    const applyConnState = (connState, reason) => {
      if (connState === "connected") {
        state.connectionStatus = "connected";
        state.notice = "";
        void channel
          .attach()
          .catch(() => undefined)
          .then(() => {
            void flushOutbox();
            void syncPresence();
            if (state.waitingForSnapshot) {
              void publish("room:request-state", { requesterId: state.userId });
            }
          });
      } else if (connState === "connecting") {
        state.connectionStatus = "connecting";
      } else if (connState === "disconnected" || connState === "suspended") {
        state.connectionStatus = "reconnecting";
        state.notice = reason && reason.code ? `Red inestable (${reason.code})…` : "Reconectando…";
      } else if (connState === "failed") {
        state.connectionStatus = "failed";
        state.notice =
          reason && reason.message ? reason.message : "No se pudo conectar al servicio realtime.";
      }
      renderUI();
    };

    client.connection.on((change) => applyConnState(change.current, change.reason));
    void channel.subscribe(handleInboundMessage).catch(() => undefined);
    void channel.presence
      .subscribe((member) => {
        if (member.action === "leave" || member.action === "absent") {
          state.presenceUsers.delete(member.clientId);
        } else {
          state.presenceUsers.set(member.clientId, {
            id: member.clientId,
            name:
              member.data && typeof member.data.name === "string" && member.data.name.trim()
                ? member.data.name.trim().slice(0, 24)
                : "Invitado",
            isHost: state.room ? member.clientId === state.room.hostId : false,
          });
        }
        updatePresenceUsers();
      })
      .catch(() => undefined);

    applyConnState(client.connection.state, client.connection.errorReason);

    if (!state.room) {
      state.waitingForSnapshot = true;
      void publish("room:request-state", { requesterId: state.userId });
      state.snapshotInterval = setInterval(() => {
        if (state.waitingForSnapshot) {
          void publish("room:request-state", { requesterId: state.userId });
        }
      }, 3500);
      state.snapshotTimeout = setTimeout(() => {
        if (!state.waitingForSnapshot) return;
        state.waitingForSnapshot = false;
        clearSnapshotTimers();
        state.notice = "No respondió el anfitrión. Verifica el código o reintenta.";
        renderUI();
      }, 25000);
    }

    sendVideoCmd("getState", 0, false, Date.now());
    renderUI();
  }

  function sendChatMessage(text) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 500 || !state.room) return;
    const payload = {
      id: crypto.randomUUID(),
      userName: state.displayName,
      text: trimmed,
      timestamp: Date.now(),
      ...(state.replyingTo ? { replyTo: state.replyingTo } : {}),
    };
    state.room.messages = [
      ...state.room.messages,
      { ...payload, userId: state.userId, pending: true },
    ].slice(-100);
    state.replyingTo = null;
    renderUI();

    if (state.connectionStatus === "connected" && state.channel) {
      void publish("chat:send", payload).then((ok) => {
        if (!ok) state.outbox.push(payload);
      });
    } else {
      state.outbox.push(payload);
    }
  }

  function ensureMounted() {
    if (state.mounted) return;
    state.mounted = true;

    hostEl = document.createElement("div");
    hostEl.id = "daftrave-crunchyroll-root";
    hostEl.style.position = "fixed";
    hostEl.style.top = "14px";
    hostEl.style.right = "14px";
    hostEl.style.zIndex = "2147483647";
    hostEl.style.fontFamily = "Arial, Helvetica, sans-serif";
    document.documentElement.appendChild(hostEl);
    applyHostPosition();

    shadowRoot = hostEl.attachShadow({ mode: "open" });
    shadowRoot.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
        .pill {
          display: inline-flex; align-items: center; gap: 8px;
          background: #0b1018; color: #f5f8ff; border: 1px solid #263448;
          border-radius: 999px; padding: 8px 14px; font-size: 12px; font-weight: 700;
          cursor: grab; user-select: none; touch-action: none;
          box-shadow: 0 10px 30px rgba(0,0,0,.45);
        }
        .pill:active { cursor: grabbing; }
        .pill:hover { border-color: #299dff; }
        .unread-badge {
          background: #ef4444; color: #fff; font-size: 10px; font-weight: 700;
          border-radius: 999px; padding: 1px 6px; min-width: 18px; text-align: center;
        }
        .dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }
        .dot-on { background: #34d399; }
        .dot-wait { background: #fbbf24; }
        .dot-off { background: #fb7185; }
        .panel {
          width: 330px; max-width: calc(100vw - 24px);
          height: min(640px, calc(100vh - 28px));
          display: flex; flex-direction: column;
          background: rgba(11, 16, 24, 0.96); color: #f5f8ff;
          border: 1px solid #1c2838; border-radius: 14px;
          box-shadow: 0 20px 50px rgba(0,0,0,.6); overflow: hidden;
        }
        .head {
          display: flex; align-items: center; gap: 6px;
          padding: 10px 10px; border-bottom: 1px solid #1c2838; background: #080d14;
          cursor: grab; user-select: none; touch-action: none;
        }
        .head:active { cursor: grabbing; }
        .brand { font-size: 14px; font-weight: 700; }
        .brand span { color: #299dff; }
        .code {
          font-size: 11px; color: #ff9a57; background: rgba(244,117,33,.14);
          border: 1px solid rgba(244,117,33,.35); border-radius: 6px; padding: 2px 6px;
        }
        .head-actions { margin-left: auto; display: flex; align-items: center; gap: 4px; }
        .btn-icon {
          background: transparent; color: #9cb1ca; border: 1px solid #263448;
          border-radius: 7px; padding: 4px 7px; font-size: 11px; cursor: pointer;
        }
        .btn-icon:hover { color: #fff; border-color: #299dff; }
        .banner {
          padding: 8px 12px; font-size: 11px; background: rgba(244,117,33,.12);
          color: #ffd0b0; border-bottom: 1px solid #1c2838;
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
        }
        .banner a {
          color: #fff; background: #f47521; text-decoration: none;
          padding: 4px 8px; border-radius: 6px; font-weight: 600; white-space: nowrap;
        }
        .users {
          padding: 8px 12px; border-bottom: 1px solid #1c2838;
          display: flex; flex-wrap: wrap; gap: 6px; max-height: 92px; overflow-y: auto;
        }
        .user-chip {
          display: inline-flex; align-items: center; gap: 5px;
          background: #0a0f16; border: 1px solid #263448; border-radius: 999px;
          padding: 3px 8px; font-size: 11px; color: #dce4ef;
        }
        .crown { color: #fcd34d; }
        .host-btn {
          background: rgba(252,211,77,.14); color: #fde68a; border: 1px solid rgba(252,211,77,.35);
          border-radius: 999px; padding: 1px 6px; font-size: 10px; cursor: pointer;
        }
        .chat-list {
          flex: 1; min-height: 0; overflow-y: auto; padding: 10px 12px;
          display: flex; flex-direction: column; gap: 10px;
        }
        .empty { margin: auto; text-align: center; color: #8290a5; font-size: 12px; }
        .msg { display: flex; flex-direction: column; max-width: 92%; }
        .msg.own { align-self: flex-end; align-items: flex-end; }
        .msg-meta { font-size: 10px; color: #8290a5; margin-bottom: 3px; }
        .bubble {
          background: #151e2a; color: #dce4ef; border-radius: 11px; padding: 7px 10px;
          font-size: 13px; line-height: 1.35; cursor: pointer; word-break: break-word;
        }
        .msg.own .bubble { background: rgba(22,119,255,.24); color: #e7f2ff; }
        .quote {
          border-left: 2px solid #299dff; background: rgba(0,0,0,.25);
          border-radius: 5px; padding: 3px 6px; margin-bottom: 5px; font-size: 11px; color: #a9b8cc;
        }
        .quote strong { display: block; color: #299dff; font-size: 10px; }
        .reply-bar {
          display: flex; align-items: center; gap: 6px; padding: 6px 10px;
          border-top: 1px solid #1c2838; background: #080d14; font-size: 11px;
        }
        .reply-bar-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #a9b8cc; }
        .form {
          display: flex; gap: 6px; padding: 8px 10px;
          border-top: 1px solid #1c2838; background: #080d14;
        }
        .emoji-grid {
          display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px;
          padding: 8px; border-top: 1px solid #1c2838; background: #090e16;
          max-height: 150px; overflow-y: auto;
        }
        .emoji-btn {
          background: transparent; border: none; border-radius: 6px;
          height: 30px; font-size: 16px; cursor: pointer;
        }
        .emoji-btn:hover { background: rgba(255,255,255,.1); }
        .emoji-toggle {
          height: 34px; width: 34px; border-radius: 8px; border: 1px solid #263448;
          background: #05070b; color: #cbd6e5; font-size: 15px; cursor: pointer;
        }
        .emoji-toggle:hover { border-color: #299dff; }
        .input {
          flex: 1; min-width: 0; height: 34px; border-radius: 8px;
          border: 1px solid #263448; background: #05070b; color: #fff;
          padding: 0 10px; font-size: 13px; outline: none;
        }
        .input:focus { border-color: #299dff; }
        .send {
          height: 34px; padding: 0 12px; border-radius: 8px; border: none;
          background: #1677ff; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer;
        }
        .send:hover { background: #299dff; }
      </style>
      <div id="mount"></div>
    `;
    els.mount = shadowRoot.getElementById("mount");
    renderUI();
  }

  function renderUI() {
    if (!els.mount) return;
    if (!state.roomId) {
      els.mount.innerHTML = "";
      return;
    }

    const dotClass =
      state.connectionStatus === "connected"
        ? "dot-on"
        : state.connectionStatus === "failed" || state.connectionStatus === "disconnected"
          ? "dot-off"
          : "dot-wait";

    if (state.collapsed) {
      els.mount.innerHTML = "";
      const pill = document.createElement("div");
      pill.className = "pill";
      pill.setAttribute("role", "button");
      pill.setAttribute("tabindex", "0");
      pill.title = "Clic para abrir chat · Arrastra para mover";
      const dot = document.createElement("span");
      dot.className = `dot ${dotClass}`;
      const label = document.createElement("span");
      label.textContent = `daftRave · ${state.roomId}`;
      pill.append(dot, label);
      if (state.unreadCount > 0) {
        const badge = document.createElement("span");
        badge.className = "unread-badge";
        badge.textContent = state.unreadCount > 99 ? "99+" : String(state.unreadCount);
        pill.appendChild(badge);
      }
      makeDraggable(pill, () => {
        state.collapsed = false;
        state.unreadCount = 0;
        chrome.storage.local.set({ overlayCollapsed: false }).catch(() => undefined);
        renderUI();
      });
      els.mount.appendChild(pill);
      applyHostPosition();
      return;
    }

    const prevList = shadowRoot.getElementById("dr-chat-list");
    const prevScrollBottom = prevList
      ? prevList.scrollHeight - prevList.scrollTop - prevList.clientHeight < 60
      : true;
    const prevInput = shadowRoot.getElementById("dr-chat-input");
    const prevDraft = prevInput ? prevInput.value : "";
    const hadFocus = shadowRoot.activeElement === prevInput;

    els.mount.innerHTML = "";
    const chatOnly = !IS_CRUNCHYROLL_HOST || state.platform === "screen";
    const panel = document.createElement("div");
    panel.className = "panel";
    if (chatOnly) {
      panel.style.width = "300px";
      panel.style.height = "min(440px, calc(100vh - 28px))";
    }

    // Header
    const head = document.createElement("div");
    head.className = "head";
    const dot = document.createElement("span");
    dot.className = `dot ${dotClass}`;
    const brand = document.createElement("span");
    brand.className = "brand";
    brand.textContent = "daft";
    const brandSpan = document.createElement("span");
    brandSpan.textContent = "Rave";
    brand.appendChild(brandSpan);

    const code = document.createElement("span");
    code.className = "code";
    code.textContent = state.roomId;

    const actions = document.createElement("div");
    actions.className = "head-actions";

    const copyBtn = document.createElement("button");
    copyBtn.className = "btn-icon no-drag";
    copyBtn.textContent = "Invitar";
    copyBtn.onclick = () => {
      navigator.clipboard
        .writeText(`${state.serverUrl}/room/${state.roomId}`)
        .then(() => {
          copyBtn.textContent = "Copiado";
          setTimeout(() => (copyBtn.textContent = "Invitar"), 1500);
        })
        .catch(() => undefined);
    };

    const popoutBtn = document.createElement("button");
    popoutBtn.className = "btn-icon no-drag";
    popoutBtn.textContent = "↗";
    popoutBtn.title = "Abrir en ventana flotante (para usar sobre otras apps)";
    popoutBtn.onclick = () => {
      chrome.runtime
        .sendMessage({
          type: "DAFTRIVE_OPEN_POPUP_CHAT",
          roomId: state.roomId,
          serverUrl: state.serverUrl,
        })
        .catch(() => undefined);
    };

    const syncBtn = document.createElement("button");
    syncBtn.className = "btn-icon no-drag";
    syncBtn.textContent = "Sync";
    syncBtn.title = "Sincronizar con el anfitrión";
    syncBtn.onclick = () => {
      if (isHost()) {
        void publish("playback:action", {
          type: state.livePlaying ? "play" : "pause",
          currentTime: computeAccurateTime(),
          sentAt: Date.now(),
        });
      } else {
        void publish("room:request-state", { requesterId: state.userId });
      }
    };

    const minBtn = document.createElement("button");
    minBtn.className = "btn-icon no-drag";
    minBtn.textContent = "—";
    minBtn.title = "Minimizar chat";
    minBtn.onclick = () => {
      state.collapsed = true;
      chrome.storage.local.set({ overlayCollapsed: true }).catch(() => undefined);
      renderUI();
    };

    const leaveBtn = document.createElement("button");
    leaveBtn.className = "btn-icon no-drag";
    leaveBtn.textContent = "✕";
    leaveBtn.title = "Cerrar chat";
    leaveBtn.onclick = () => disconnectRoom();

    if (chatOnly) {
      actions.append(popoutBtn, minBtn, leaveBtn);
    } else {
      actions.append(copyBtn, syncBtn, minBtn, leaveBtn);
    }
    head.append(dot, brand, code, actions);
    makeDraggable(head);
    panel.appendChild(head);

    if (state.notice) {
      const noticeBar = document.createElement("div");
      noticeBar.className = "banner";
      noticeBar.textContent = state.notice;
      panel.appendChild(noticeBar);
    }

    if (!chatOnly && state.pendingEpisodeUrl) {
      const epBar = document.createElement("div");
      epBar.className = "banner";
      const epText = document.createElement("span");
      epText.textContent = "El anfitrión está en otro episodio.";
      const epLink = document.createElement("a");
      epLink.href = state.pendingEpisodeUrl;
      epLink.textContent = "Ir al episodio";
      epBar.append(epText, epLink);
      panel.appendChild(epBar);
    }

    // Users list + transfer host (only in Crunchyroll watch party mode)
    if (!chatOnly && state.room && state.room.users.length > 0) {
      const usersDiv = document.createElement("div");
      usersDiv.className = "users";
      const amHost = isHost();
      for (const user of state.room.users) {
        const chip = document.createElement("span");
        chip.className = "user-chip";
        const nameSpan = document.createElement("span");
        nameSpan.textContent = user.id === state.userId ? `${user.name} (Tú)` : user.name;
        chip.appendChild(nameSpan);
        if (user.isHost) {
          const crown = document.createElement("span");
          crown.className = "crown";
          crown.textContent = "★ Admin";
          chip.appendChild(crown);
        } else if (user.isSubAdmin) {
          const sub = document.createElement("span");
          sub.style.color = "#299dff";
          sub.style.fontWeight = "700";
          sub.textContent = "Sub";
          chip.appendChild(sub);
        }
        if (amHost && !user.isHost && user.id !== state.userId) {
          const subBtn = document.createElement("button");
          subBtn.className = "host-btn";
          subBtn.style.color = "#93c5fd";
          subBtn.style.borderColor = "rgba(41,157,255,.4)";
          subBtn.style.background = "rgba(22,119,255,.15)";
          subBtn.textContent = user.isSubAdmin ? "− Sub" : "+ Sub";
          subBtn.onclick = () => {
            void publish("role:set-subadmin", {
              targetUserId: user.id,
              enabled: !user.isSubAdmin,
            });
          };
          chip.appendChild(subBtn);

          const promote = document.createElement("button");
          promote.className = "host-btn";
          promote.textContent = state.confirmHostId === user.id ? "¿Confirmar?" : "Admin";
          promote.onclick = () => {
            if (state.confirmHostId === user.id) {
              state.confirmHostId = null;
              void publish("host:transfer", { targetUserId: user.id });
            } else {
              state.confirmHostId = user.id;
              renderUI();
              setTimeout(() => {
                if (state.confirmHostId === user.id) {
                  state.confirmHostId = null;
                  renderUI();
                }
              }, 4000);
            }
          };
          chip.appendChild(promote);
        }
        usersDiv.appendChild(chip);
      }
      panel.appendChild(usersDiv);
    }

    // Chat messages
    const list = document.createElement("div");
    list.id = "dr-chat-list";
    list.className = "chat-list";
    const messages = state.room ? state.room.messages : [];
    if (messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = state.room
        ? "Sin mensajes aún. Toca un mensaje para responder."
        : "Conectando con la sala…";
      list.appendChild(empty);
    } else {
      for (const msg of messages) {
        const own = msg.userId === state.userId;
        const wrap = document.createElement("div");
        wrap.className = `msg ${own ? "own" : ""}`;
        const meta = document.createElement("div");
        meta.className = "msg-meta";
        const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        meta.textContent = own
          ? `${timeStr} · ${msg.pending ? "Enviando…" : "Tú"}`
          : `${msg.userName} · ${timeStr}`;

        const bubble = document.createElement("div");
        bubble.className = "bubble";
        bubble.title = "Toca para responder";
        bubble.onclick = () => {
          state.replyingTo = {
            id: msg.id,
            userName: own ? "Tú" : msg.userName,
            text: msg.text.slice(0, 140),
          };
          renderUI();
          const inputEl = shadowRoot.getElementById("dr-chat-input");
          if (inputEl) inputEl.focus();
        };

        if (msg.replyTo) {
          const quote = document.createElement("div");
          quote.className = "quote";
          const qAuthor = document.createElement("strong");
          qAuthor.textContent = msg.replyTo.userName;
          const qText = document.createElement("span");
          qText.textContent = msg.replyTo.text;
          quote.append(qAuthor, qText);
          bubble.appendChild(quote);
        }

        const textNode = document.createElement("span");
        textNode.textContent = msg.text;
        bubble.appendChild(textNode);

        wrap.append(meta, bubble);
        list.appendChild(wrap);
      }
    }
    panel.appendChild(list);

    if (state.replyingTo) {
      const replyBar = document.createElement("div");
      replyBar.className = "reply-bar";
      const replyText = document.createElement("span");
      replyText.className = "reply-bar-text";
      replyText.textContent = `Respondiendo a ${state.replyingTo.userName}: ${state.replyingTo.text}`;
      const cancelBtn = document.createElement("button");
      cancelBtn.className = "btn-icon";
      cancelBtn.textContent = "✕";
      cancelBtn.onclick = () => {
        state.replyingTo = null;
        renderUI();
      };
      replyBar.append(replyText, cancelBtn);
      panel.appendChild(replyBar);
    }

    if (state.emojiOpen) {
      const emojis = [
        "😂","🤣","😭","😍","😎","🤩","😮","😱",
        "🤯","🥺","😈","💀","👀","🥳","🔥","❤️",
        "💯","✨","🎉","👏","👍","🫶","🍿","👑",
      ];
      const grid = document.createElement("div");
      grid.className = "emoji-grid";
      for (const emoji of emojis) {
        const eb = document.createElement("button");
        eb.type = "button";
        eb.className = "emoji-btn";
        eb.textContent = emoji;
        eb.onclick = () => {
          const inputEl = shadowRoot.getElementById("dr-chat-input");
          if (inputEl) {
            inputEl.value = (inputEl.value + emoji).slice(0, 500);
            inputEl.focus();
          }
        };
        grid.appendChild(eb);
      }
      panel.appendChild(grid);
    }

    // Input form
    const form = document.createElement("form");
    form.className = "form";

    const emojiBtn = document.createElement("button");
    emojiBtn.type = "button";
    emojiBtn.className = "emoji-toggle";
    emojiBtn.textContent = "😀";
    emojiBtn.title = "Insertar emoji";
    emojiBtn.onclick = () => {
      state.emojiOpen = !state.emojiOpen;
      renderUI();
    };

    const input = document.createElement("input");
    input.id = "dr-chat-input";
    input.className = "input";
    input.maxLength = 500;
    input.placeholder = state.replyingTo
      ? `Responder a ${state.replyingTo.userName}…`
      : "Escribe un mensaje…";
    input.value = prevDraft;

    const sendBtn = document.createElement("button");
    sendBtn.type = "submit";
    sendBtn.className = "send";
    sendBtn.textContent = "Enviar";

    form.onsubmit = (event) => {
      event.preventDefault();
      if (!input.value.trim()) return;
      state.emojiOpen = false;
      sendChatMessage(input.value);
      input.value = "";
    };
    form.append(emojiBtn, input, sendBtn);
    panel.appendChild(form);
    els.mount.appendChild(panel);

    if (prevScrollBottom) {
      list.scrollTop = list.scrollHeight;
    }
    if (hadFocus) input.focus();
  }

  // Receive video events from content-video.js (via background.js) and commands from popup.js.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "DAFTRIVE_VIDEO_EVENT") {
      if (typeof message.currentTime === "number") state.liveTime = message.currentTime;
      if (typeof message.isPlaying === "boolean") state.livePlaying = message.isPlaying;

      if (message.action === "autoplay-blocked") {
        state.notice = "Haz clic en el reproductor de Crunchyroll para iniciar el video.";
        renderUI();
        return;
      }

      if (
        state.room &&
        (message.action === "play" || message.action === "pause" || message.action === "seek")
      ) {
        void publish("playback:action", {
          type: message.action,
          currentTime: message.currentTime || 0,
          sentAt: Date.now(),
        });
      }
      return;
    }

    if (message.type === "DAFTRIVE_POPUP_STATUS") {
      sendResponse({
        roomId: state.roomId,
        connectionStatus: state.connectionStatus,
        isHost: isHost(),
        collapsed: state.collapsed,
      });
      return;
    }

    if (message.type === "DAFTRIVE_POPUP_CONNECT") {
      void connectRoom(message).then(() => sendResponse({ ok: true }));
      return true;
    }

    if (message.type === "DAFTRIVE_POPUP_TOGGLE") {
      if (state.roomId) {
        state.collapsed = !state.collapsed;
        if (!state.collapsed) state.unreadCount = 0;
        chrome.storage.local.set({ overlayCollapsed: state.collapsed }).catch(() => undefined);
        renderUI();
      } else {
        chrome.storage.local.set({ overlayCollapsed: false }).catch(() => undefined);
        void checkAutoJoin();
      }
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "DAFTRIVE_POPUP_LEAVE") {
      disconnectRoom();
      sendResponse({ ok: true });
      return;
    }
  });

  // Auto-join from #daftrave=ROOMCODE on Crunchyroll OR resume floating chat on any tab during screen share.
  async function checkAutoJoin() {
    const match = /daftrave=([A-Fa-f0-9]{8})/.exec(window.location.hash);
    const stored = await chrome.storage.local.get([
      "displayName",
      "serverUrl",
      "activeSession",
      "overlayPos",
    ]);
    if (stored.overlayPos) state.pos = stored.overlayPos;

    if (match) {
      const roomId = match[1].toUpperCase();
      const existingHost =
        stored.activeSession && stored.activeSession.roomId === roomId
          ? stored.activeSession
          : null;
      await connectRoom({
        roomId,
        displayName: stored.displayName || "Invitado",
        serverUrl: stored.serverUrl || DEFAULT_SERVER_URL,
        hostId: existingHost ? existingHost.userId : null,
        hostCredential: existingHost ? existingHost.hostCredential : null,
      });
      return;
    }

    if (
      stored.activeSession &&
      stored.activeSession.floatingEnabled &&
      ROOM_ID_RE.test(stored.activeSession.roomId)
    ) {
      await connectRoom({
        roomId: stored.activeSession.roomId,
        displayName: stored.displayName || "Invitado",
        serverUrl: stored.serverUrl || DEFAULT_SERVER_URL,
        hostId: stored.activeSession.userId || null,
        hostCredential: stored.activeSession.hostCredential || null,
        platform: stored.activeSession.platform || "screen",
      });
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.overlayPos && changes.overlayPos.newValue) {
      state.pos = changes.overlayPos.newValue;
      applyHostPosition();
    }
    if (changes.activeSession) {
      const next = changes.activeSession.newValue;
      if (!next && state.roomId) {
        disconnectRoom(false);
      } else if (next && next.floatingEnabled && next.roomId && next.roomId !== state.roomId) {
        void checkAutoJoin();
      }
    }
    if (changes.overlayCollapsed && typeof changes.overlayCollapsed.newValue === "boolean" && state.roomId) {
      state.collapsed = changes.overlayCollapsed.newValue;
      if (!state.collapsed) state.unreadCount = 0;
      renderUI();
    }
  });

  void checkAutoJoin();
})();
