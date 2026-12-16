"use client";

import type * as Ably from "ably";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cacheRoom,
  clearCachedRoom,
  createGuestId,
  createRealtimeClient,
  takeCachedRoom,
} from "@/lib/realtime/client";
import { isHostClientId, isValidRoomId } from "@/lib/room-validation";
import type {
  ChatMessage,
  ConnectionStatus,
  PlaybackSync,
  RoomSnapshot,
  RoomUser,
} from "@/types";

const HOST_DISCONNECTED_ERROR = "El anfitrión se desconectó de la sala.";

interface QueuedChatPayload {
  id: string;
  userName: string;
  text: string;
  timestamp: number;
}

function isVideoId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{11}$/.test(value);
}

function presenceUser(member: Ably.PresenceMessage, hostId: string | null): RoomUser {
  const data = member.data as { name?: unknown } | null;
  return {
    id: member.clientId,
    name:
      typeof data?.name === "string" && data.name.trim()
        ? data.name.trim().slice(0, 24)
        : "Invitado",
    isHost: member.clientId === hostId,
  };
}

function isValidSnapshot(
  value: unknown,
  expectedRoomId: string,
  expectedHostId: string,
): value is RoomSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.roomId !== expectedRoomId || candidate.hostId !== expectedHostId) return false;
  if (typeof candidate.name !== "string" || !candidate.name.trim()) return false;
  if (candidate.videoId !== null && !isVideoId(candidate.videoId)) return false;
  if (
    typeof candidate.currentTime !== "number" ||
    !Number.isFinite(candidate.currentTime) ||
    candidate.currentTime < 0
  ) {
    return false;
  }
  if (typeof candidate.isPlaying !== "boolean") return false;
  if (!Array.isArray(candidate.playlist) || !candidate.playlist.every(isVideoId)) return false;
  if (!Array.isArray(candidate.messages)) return false;
  return true;
}

function sanitizeMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages
    .filter(
      (message): message is ChatMessage =>
        Boolean(message) &&
        typeof message.id === "string" &&
        typeof message.userId === "string" &&
        typeof message.userName === "string" &&
        typeof message.text === "string" &&
        typeof message.timestamp === "number",
    )
    .map(({ pending: _pending, ...message }) => message)
    .slice(-100);
}

function describeConnectionReason(reason?: Ably.ErrorInfo | null): string {
  if (!reason) return "Conexión lenta o inestable. Reintentando…";
  const code = reason.code ?? 0;
  if (code === 40160) {
    return "La clave de Ably no tiene permisos suficientes (necesita publish, subscribe y presence).";
  }
  if (code >= 40100 && code < 40200) {
    return "Error de autenticación con Ably. Revisa que ABLY_API_KEY sea correcta y sin espacios.";
  }
  if (code >= 40000 && code < 50000 && reason.message) {
    return reason.message;
  }
  return "Conexión lenta o inestable. Reintentando automáticamente…";
}

export function useRoom(
  roomId: string,
  displayName: string | null | undefined,
  getLiveTime?: () => number | null,
) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [userId, setUserId] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState("");
  const [sync, setSync] = useState<PlaybackSync | null>(null);

  const roomRef = useRef<RoomSnapshot | null>(null);
  const userIdRef = useRef("");
  const hostCredentialRef = useRef<string | null>(null);
  const displayNameRef = useRef(displayName ?? "Invitado");
  const getLiveTimeRef = useRef(getLiveTime);
  const lastPlaybackUpdateAtRef = useRef(Date.now());
  const clientRef = useRef<Ably.RealtimeClient | null>(null);
  const channelRef = useRef<Ably.RealtimeChannel | null>(null);
  const presenceUsersRef = useRef(new Map<string, RoomUser>());
  const waitingForSnapshotRef = useRef<(() => void) | null>(null);
  const outboxRef = useRef<QueuedChatPayload[]>([]);

  getLiveTimeRef.current = getLiveTime;
  if (displayName) displayNameRef.current = displayName;

  const updateRoom = useCallback((next: RoomSnapshot) => {
    roomRef.current = next;
    setRoom(next);
    cacheRoom(next, userIdRef.current, hostCredentialRef.current);
  }, []);

  const publish = useCallback(async (eventName: string, data: Record<string, unknown>) => {
    const channel = channelRef.current;
    if (!channel) {
      setError("Aún conectando con la sala. Intenta de nuevo en un momento.");
      return false;
    }
    try {
      await channel.publish(eventName, data);
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo enviar la actualización. Revisa tu conexión.",
      );
      return false;
    }
  }, []);

  const flushOutbox = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel || outboxRef.current.length === 0) return;

    const pendingItems = [...outboxRef.current];
    for (const item of pendingItems) {
      try {
        await channel.publish("chat:send", item);
        outboxRef.current = outboxRef.current.filter((entry) => entry.id !== item.id);
      } catch {
        // Keep remaining items queued until next reconnect.
        break;
      }
    }
  }, []);

  useEffect(() => {
    if (!isValidRoomId(roomId)) {
      setError("El código de sala no es válido.");
      setRoom(null);
      setConnectionStatus("failed");
      return;
    }

    // Wait for page hydration (undefined) or guest name prompt (null) before opening a connection.
    if (displayName === undefined || displayName === null) {
      return;
    }

    const cached = takeCachedRoom(roomId);
    const activeName = (
      displayName.trim() ||
      cached?.snapshot.users.find((user) => user.id === cached.userId)?.name ||
      "Invitado"
    ).slice(0, 24);
    displayNameRef.current = activeName;

    let disposed = false;
    let hasConnectedOnce = false;
    let client: Ably.RealtimeClient | null = null;
    let channel: Ably.RealtimeChannel | null = null;
    let snapshotTimeout: ReturnType<typeof setTimeout> | null = null;
    const retryTimeouts: Array<ReturnType<typeof setTimeout>> = [];

    const sessionUserId = cached?.userId ?? createGuestId();
    const hostCredential = cached?.hostCredential ?? null;
    userIdRef.current = sessionUserId;
    hostCredentialRef.current = hostCredential;
    presenceUsersRef.current = new Map();
    setUserId(sessionUserId);
    setError("");
    setConnectionStatus("connecting");

    if (cached) {
      roomRef.current = cached.snapshot;
      lastPlaybackUpdateAtRef.current = Date.now();
      setRoom(cached.snapshot);
    } else {
      roomRef.current = null;
      setRoom(null);
    }

    function clearSnapshotTimers() {
      if (snapshotTimeout) clearTimeout(snapshotTimeout);
      snapshotTimeout = null;
      while (retryTimeouts.length > 0) {
        const timer = retryTimeouts.pop();
        if (timer) clearTimeout(timer);
      }
    }

    function updatePresenceUsers() {
      const current = roomRef.current;
      if (!current) return;
      const usersMap = new Map(presenceUsersRef.current);
      if (!usersMap.has(sessionUserId)) {
        usersMap.set(sessionUserId, {
          id: sessionUserId,
          name: activeName,
          isHost: sessionUserId === current.hostId,
        });
      }
      const users = [...usersMap.values()].map((user) => ({
        ...user,
        isHost: user.id === current.hostId,
      }));
      updateRoom({ ...current, users });
    }

    function applySnapshot(snapshot: RoomSnapshot, sentAt: number) {
      const users = presenceUsersRef.current.size
        ? [...presenceUsersRef.current.values()].map((user) => ({
            ...user,
            isHost: user.id === snapshot.hostId,
          }))
        : snapshot.users;
      const normalized: RoomSnapshot = {
        ...snapshot,
        name: snapshot.name.slice(0, 48),
        messages: sanitizeMessages(snapshot.messages),
        users,
      };
      lastPlaybackUpdateAtRef.current = sentAt;
      updateRoom(normalized);
      setSync({
        type: normalized.isPlaying ? "play" : "pause",
        currentTime: normalized.currentTime,
        isPlaying: normalized.isPlaying,
        sentAt,
      });
    }

    function computeHostCurrentTime(current: RoomSnapshot): number {
      const liveTime = getLiveTimeRef.current?.();
      if (typeof liveTime === "number" && Number.isFinite(liveTime) && liveTime >= 0) {
        return liveTime;
      }
      if (!current.isPlaying) return current.currentTime;
      return (
        current.currentTime + Math.max(0, (Date.now() - lastPlaybackUpdateAtRef.current) / 1000)
      );
    }

    async function syncPresence() {
      if (!channel || disposed) return;
      try {
        await channel.presence.enter({ name: activeName });
        if (disposed) return;
        const members = await channel.presence.get();
        if (disposed) return;
        presenceUsersRef.current = new Map(
          members.map((member) => [
            member.clientId,
            presenceUser(member, roomRef.current?.hostId ?? cached?.snapshot.hostId ?? null),
          ]),
        );
        updatePresenceUsers();
      } catch {
        // Presence is best-effort on slow connections or restricted keys; do not block chat/sync.
      }
    }

    async function handleMessage(message: Ably.InboundMessage) {
      const data = message.data as Record<string, unknown> | null;
      const current = roomRef.current;
      if (!data || !message.name) return;

      if (message.name === "room:request-state") {
        if (current?.hostId !== sessionUserId || typeof data.requesterId !== "string") return;
        const accurateTime = computeHostCurrentTime(current);
        const now = Date.now();
        await publish("room:state", {
          targetId: data.requesterId,
          sentAt: now,
          snapshot: {
            ...current,
            messages: sanitizeMessages(current.messages),
            currentTime: accurateTime,
          },
        });
        return;
      }

      if (message.name === "room:state") {
        const senderId = message.clientId ?? "";
        if (
          data.targetId !== sessionUserId ||
          !isHostClientId(senderId) ||
          !isValidSnapshot(data.snapshot, roomId, senderId)
        ) {
          return;
        }
        if (current && current.hostId !== senderId) return;

        const sentAt =
          typeof data.sentAt === "number" && Number.isFinite(data.sentAt)
            ? data.sentAt
            : Date.now();
        applySnapshot(data.snapshot, sentAt);
        waitingForSnapshotRef.current?.();
        waitingForSnapshotRef.current = null;
        clearSnapshotTimers();
        setError("");
        return;
      }

      if (!current) return;

      if (message.name === "playback:action") {
        if (!["play", "pause", "seek"].includes(String(data.type))) return;
        if (
          typeof data.currentTime !== "number" ||
          !Number.isFinite(data.currentTime) ||
          data.currentTime < 0
        ) {
          return;
        }
        const type = data.type as PlaybackSync["type"];
        const isPlaying = type === "play" ? true : type === "pause" ? false : current.isPlaying;
        const sentAt =
          typeof data.sentAt === "number" && Number.isFinite(data.sentAt)
            ? data.sentAt
            : Date.now();
        lastPlaybackUpdateAtRef.current = sentAt;
        updateRoom({ ...current, currentTime: data.currentTime, isPlaying });

        if (message.clientId !== sessionUserId) {
          setSync({ type, currentTime: data.currentTime, isPlaying, sentAt });
        }
      } else if (message.name === "video:add") {
        if (
          !isVideoId(data.videoId) ||
          current.videoId === data.videoId ||
          current.playlist.includes(data.videoId)
        ) {
          return;
        }
        updateRoom({ ...current, playlist: [...current.playlist, data.videoId] });
      } else if (message.name === "video:move") {
        if (!isVideoId(data.videoId) || !["up", "down"].includes(String(data.direction))) return;
        const index = current.playlist.indexOf(data.videoId);
        const nextIndex = index + (data.direction === "up" ? -1 : 1);
        if (index < 0 || nextIndex < 0 || nextIndex >= current.playlist.length) return;
        const playlist = [...current.playlist];
        [playlist[index], playlist[nextIndex]] = [playlist[nextIndex], playlist[index]];
        updateRoom({ ...current, playlist });
      } else if (message.name === "video:remove") {
        if (message.clientId !== current.hostId || !isVideoId(data.videoId)) return;
        if (!current.playlist.includes(data.videoId)) return;
        updateRoom({
          ...current,
          playlist: current.playlist.filter((videoId) => videoId !== data.videoId),
        });
      } else if (message.name === "video:select") {
        if (
          message.clientId !== current.hostId ||
          !isVideoId(data.videoId) ||
          !current.playlist.includes(data.videoId)
        ) {
          return;
        }
        const autoplay = data.autoplay === true;
        const now = Date.now();
        lastPlaybackUpdateAtRef.current = now;
        updateRoom({
          ...current,
          playlist: current.playlist.filter((videoId) => videoId !== data.videoId),
          videoId: data.videoId,
          currentTime: 0,
          isPlaying: autoplay,
        });
        setSync({
          type: autoplay ? "play" : "pause",
          currentTime: 0,
          isPlaying: autoplay,
          sentAt: now,
        });
      } else if (message.name === "chat:send") {
        if (typeof data.text !== "string" || !data.text.trim() || data.text.length > 500) return;
        const senderId = message.clientId ?? "";
        const sender =
          presenceUsersRef.current.get(senderId) ??
          current.users.find((user) => user.id === senderId) ??
          (senderId
            ? {
                id: senderId,
                name:
                  typeof data.userName === "string" && data.userName.trim()
                    ? data.userName.trim().slice(0, 24)
                    : "Invitado",
                isHost: senderId === current.hostId,
              }
            : null);
        if (!sender) return;

        const messageId = typeof data.id === "string" && data.id ? data.id : crypto.randomUUID();
        const confirmedMessage: ChatMessage = {
          id: messageId,
          userId: sender.id,
          userName: sender.name,
          text: data.text.trim(),
          timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
          pending: false,
        };

        outboxRef.current = outboxRef.current.filter((item) => item.id !== messageId);

        const existingIndex = current.messages.findIndex((existing) => existing.id === messageId);
        if (existingIndex >= 0) {
          const nextMessages = [...current.messages];
          nextMessages[existingIndex] = confirmedMessage;
          updateRoom({ ...current, messages: nextMessages });
        } else {
          updateRoom({
            ...current,
            messages: [...current.messages, confirmedMessage].slice(-100),
          });
        }
      }
    }

    function handleOnline() {
      if (disposed || !client) return;
      if (client.connection.state !== "connected") {
        setConnectionStatus(hasConnectedOnce ? "reconnecting" : "connecting");
        client.connection.connect();
      }
    }

    function handleOffline() {
      if (disposed) return;
      setConnectionStatus("disconnected");
      setError("Sin conexión a internet. Reconectaremos automáticamente al volver.");
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    async function connectToRoom() {
      try {
        client = await createRealtimeClient(
          roomId,
          sessionUserId,
          hostCredential,
          (authErrorMessage) => {
            if (!disposed) setError(authErrorMessage);
          },
        );
        if (disposed) {
          client.close();
          return;
        }
        clientRef.current = client;
        channel = client.channels.get(`daftrave:${roomId}`);
        channelRef.current = channel;

        const applyConnectionState = (
          state: Ably.ConnectionState,
          reason?: Ably.ErrorInfo | null,
        ) => {
          if (disposed) return;
          if (state === "connected") {
            const wasReconnect = hasConnectedOnce;
            hasConnectedOnce = true;
            setConnectionStatus("connected");
            setError((prev) => (prev === HOST_DISCONNECTED_ERROR ? prev : ""));
            void flushOutbox();
            if (wasReconnect) {
              void syncPresence();
              if (roomRef.current && roomRef.current.hostId !== sessionUserId) {
                void channel
                  ?.publish("room:request-state", { requesterId: sessionUserId })
                  .catch(() => undefined);
              }
            }
          } else if (state === "connecting") {
            setConnectionStatus(hasConnectedOnce ? "reconnecting" : "connecting");
          } else if (state === "disconnected") {
            setConnectionStatus(hasConnectedOnce ? "reconnecting" : "disconnected");
            if (reason) setError(describeConnectionReason(reason));
          } else if (state === "suspended") {
            setConnectionStatus("disconnected");
            setError(describeConnectionReason(reason));
          } else if (state === "failed") {
            setConnectionStatus("failed");
            setError(describeConnectionReason(reason));
          }
        };

        client.connection.on((change) => {
          applyConnectionState(change.current, change.reason);
        });
        applyConnectionState(client.connection.state, client.connection.errorReason);

        await channel.subscribe(handleMessage);
        if (disposed) return;

        // Subscribe to presence updates without blocking messages/chat.
        void channel.presence
          .subscribe((member) => {
            const current = roomRef.current;
            if (member.action === "leave" || member.action === "absent") {
              presenceUsersRef.current.delete(member.clientId);
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                setError(HOST_DISCONNECTED_ERROR);
              }
            } else {
              presenceUsersRef.current.set(
                member.clientId,
                presenceUser(member, current?.hostId ?? null),
              );
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                setError((previous) => (previous === HOST_DISCONNECTED_ERROR ? "" : previous));
              }
            }
            updatePresenceUsers();
          })
          .then(() => syncPresence())
          .catch(() => undefined);

        if (client.connection.state === "connected") {
          hasConnectedOnce = true;
          setConnectionStatus("connected");
          void flushOutbox();
        }

        if (cached?.hostCredential && cached.snapshot.hostId === sessionUserId) {
          updatePresenceUsers();
        } else {
          await new Promise<void>((resolve, reject) => {
            waitingForSnapshotRef.current = resolve;

            const requestState = () => {
              if (!disposed && waitingForSnapshotRef.current) {
                void channel
                  ?.publish("room:request-state", { requesterId: sessionUserId })
                  .catch(() => undefined);
              }
            };

            // Retry multiple times for users on slow/high-latency networks.
            for (const delay of [3000, 7000, 12000]) {
              retryTimeouts.push(setTimeout(requestState, delay));
            }

            snapshotTimeout = setTimeout(() => {
              waitingForSnapshotRef.current = null;
              clearSnapshotTimers();
              clearCachedRoom(roomId);
              roomRef.current = null;
              setRoom(null);
              reject(
                new Error(
                  "No encontramos esa sala activa o la conexión tardó demasiado. Revisa el código o pide al anfitrión que verifique su conexión.",
                ),
              );
            }, 18000);

            void channel
              ?.publish("room:request-state", { requesterId: sessionUserId })
              .catch(reject);
          });
        }
      } catch (cause) {
        if (!disposed) {
          setError(cause instanceof Error ? cause.message : "No se pudo entrar a la sala.");
          setConnectionStatus("failed");
        }
      }
    }

    void connectToRoom();
    return () => {
      disposed = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearSnapshotTimers();
      waitingForSnapshotRef.current = null;
      if (channel) {
        channel.presence.leave().catch(() => undefined);
        channel.presence.unsubscribe();
        channel.unsubscribe();
      }
      if (client) client.close();
      if (clientRef.current === client) clientRef.current = null;
      if (channelRef.current === channel) channelRef.current = null;
      setConnectionStatus("disconnected");
    };
  }, [roomId, displayName, updateRoom, publish, flushOutbox]);

  const sendAction = useCallback(
    (type: PlaybackSync["type"], currentTime: number) => {
      void publish("playback:action", { type, currentTime, sentAt: Date.now() });
    },
    [publish],
  );

  const addVideo = useCallback(
    (videoId: string) => {
      if (isVideoId(videoId)) void publish("video:add", { videoId });
    },
    [publish],
  );

  const selectVideo = useCallback(
    (videoId: string, autoplay = false) => {
      if (roomRef.current?.hostId !== userIdRef.current) {
        setError("Solo el anfitrión puede cambiar el video.");
        return;
      }
      void publish("video:select", { videoId, autoplay });
    },
    [publish],
  );

  const removeVideo = useCallback(
    (videoId: string) => {
      if (roomRef.current?.hostId !== userIdRef.current) {
        setError("Solo el anfitrión puede quitar videos de la cola.");
        return;
      }
      void publish("video:remove", { videoId });
    },
    [publish],
  );

  const playNextVideo = useCallback(() => {
    const current = roomRef.current;
    if (!current || current.hostId !== userIdRef.current) return;
    const nextVideoId = current.playlist[0];
    if (!nextVideoId) return;
    void publish("video:select", { videoId: nextVideoId, autoplay: true });
  }, [publish]);

  const moveVideo = useCallback(
    (videoId: string, direction: "up" | "down") => {
      void publish("video:move", { videoId, direction });
    },
    [publish],
  );

  const sendMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || trimmed.length > 500) return;

      const current = roomRef.current;
      const payload: QueuedChatPayload = {
        id: crypto.randomUUID(),
        userName: displayNameRef.current,
        text: trimmed,
        timestamp: Date.now(),
      };

      // Optimistically render immediately so slow networks feel responsive.
      if (current && userIdRef.current) {
        const optimistic: ChatMessage = {
          id: payload.id,
          userId: userIdRef.current,
          userName: payload.userName,
          text: payload.text,
          timestamp: payload.timestamp,
          pending: true,
        };
        updateRoom({
          ...current,
          messages: [...current.messages, optimistic].slice(-100),
        });
      }

      const channel = channelRef.current;
      const isLive = clientRef.current?.connection.state === "connected" && Boolean(channel);
      if (!isLive || !channel) {
        outboxRef.current.push(payload);
        return;
      }

      void channel.publish("chat:send", payload).catch(() => {
        outboxRef.current.push(payload);
        setError("Conexión lenta: tu mensaje se enviará en cuanto se restablezca la señal.");
      });
    },
    [updateRoom],
  );

  const requestSync = useCallback(() => {
    const current = roomRef.current;
    if (!current || current.hostId === userIdRef.current) return;
    void publish("room:request-state", { requesterId: userIdRef.current });
  }, [publish]);

  const reconnect = useCallback(() => {
    const client = clientRef.current;
    if (!client) return;
    setError("");
    setConnectionStatus("reconnecting");
    client.connection.connect();
  }, []);

  const leaveRoom = useCallback(() => {
    outboxRef.current = [];
    clearCachedRoom(roomId);
  }, [roomId]);

  return {
    room,
    userId,
    connected: connectionStatus === "connected",
    connectionStatus,
    error,
    sync,
    sendAction,
    addVideo,
    selectVideo,
    removeVideo,
    playNextVideo,
    moveVideo,
    sendMessage,
    requestSync,
    reconnect,
    leaveRoom,
  };
}
