"use client";

import type {
  ConnectionState,
  ErrorInfo,
  InboundMessage,
  PresenceMessage,
  PubSubClient,
  RealtimeChannel,
} from "@ably/pubsub-device";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cacheRoom,
  clearCachedRoom,
  createGuestId,
  createRealtimeClient,
  takeCachedRoom,
} from "@/lib/realtime/client";
import { normalizeCrunchyrollUrl } from "@/lib/crunchyroll";
import { isGuestClientId, isHostClientId, isValidRoomId } from "@/lib/room-validation";
import type {
  ChatMessage,
  ChatReply,
  ConnectionStatus,
  PlaybackSync,
  RoomSnapshot,
  RoomUser,
} from "@/types";

const HOST_DISCONNECTED_NOTICE = "El anfitrión se desconectó de la sala.";

interface QueuedChatPayload {
  id: string;
  userName: string;
  text: string;
  timestamp: number;
  replyTo?: ChatReply;
}

function isVideoId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{11}$/.test(value);
}

function isValidClientId(value: string): boolean {
  return isHostClientId(value) || isGuestClientId(value);
}

function normalizeSubAdmins(value: unknown, hostId: string): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item === hostId || !isValidClientId(item) || seen.has(item)) {
      continue;
    }
    seen.add(item);
    result.push(item);
    if (result.length >= 20) break;
  }
  return result;
}

function canManageRoom(clientId: string | undefined | null, current: RoomSnapshot): boolean {
  if (!clientId) return false;
  if (clientId === current.hostId) return true;
  return (current.subAdminIds ?? []).includes(clientId);
}

function sanitizeReply(value: unknown): ChatReply | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    !candidate.id.trim() ||
    typeof candidate.userName !== "string" ||
    !candidate.userName.trim() ||
    typeof candidate.text !== "string" ||
    !candidate.text.trim()
  ) {
    return undefined;
  }
  return {
    id: candidate.id.slice(0, 64),
    userName: candidate.userName.trim().slice(0, 24),
    text: candidate.text.trim().slice(0, 140),
  };
}

function presenceUser(
  member: PresenceMessage,
  hostId: string | null,
  subAdminIds: string[] = [],
): RoomUser {
  const data = member.data as { name?: unknown } | null;
  return {
    id: member.clientId,
    name:
      typeof data?.name === "string" && data.name.trim()
        ? data.name.trim().slice(0, 24)
        : "Invitado",
    isHost: member.clientId === hostId,
    isSubAdmin: member.clientId !== hostId && subAdminIds.includes(member.clientId),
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
    candidate.platform !== undefined &&
    candidate.platform !== "youtube" &&
    candidate.platform !== "crunchyroll"
  ) {
    return false;
  }
  if (
    candidate.crunchyrollUrl !== undefined &&
    candidate.crunchyrollUrl !== null &&
    (typeof candidate.crunchyrollUrl !== "string" || !normalizeCrunchyrollUrl(candidate.crunchyrollUrl))
  ) {
    return false;
  }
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
    .map(({ pending: _pending, replyTo, ...message }) => {
      const cleanReply = sanitizeReply(replyTo);
      return cleanReply ? { ...message, replyTo: cleanReply } : message;
    })
    .slice(-100);
}

function describeConnectionReason(reason?: ErrorInfo | null): {
  message: string;
  fatal: boolean;
} {
  if (!reason) {
    return {
      message: "Red inestable. Reintentando conexión automáticamente…",
      fatal: false,
    };
  }
  const code = reason.code ?? 0;
  if (code === 40160) {
    return {
      message:
        "La clave ABLY_API_KEY no tiene permisos suficientes (necesita publish, subscribe y presence).",
      fatal: true,
    };
  }
  if (code >= 40100 && code < 40200) {
    const suffix = reason.message ? ` — ${reason.message}` : "";
    return {
      message: `Error de autenticación con Ably (código ${code})${suffix}. Revisa ABLY_API_KEY en Vercel.`,
      fatal: true,
    };
  }
  if (code >= 40000 && code < 50000 && reason.message) {
    return {
      message: `${reason.message} (código ${code})`,
      fatal: code !== 40170,
    };
  }
  return {
    message: code
      ? `Red lenta o inestable, reintentando… (código ${code})`
      : "Red lenta o inestable, reintentando automáticamente…",
    fatal: false,
  };
}

export function useRoom(
  roomId: string,
  displayName: string | null | undefined,
  getLiveTime?: () => number | null,
) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [userId, setUserId] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [fatalError, setFatalError] = useState("");
  const [notice, setNotice] = useState("");
  const [sync, setSync] = useState<PlaybackSync | null>(null);
  const [attemptNonce, setAttemptNonce] = useState(0);

  const roomRef = useRef<RoomSnapshot | null>(null);
  const userIdRef = useRef("");
  const hostCredentialRef = useRef<string | null>(null);
  const displayNameRef = useRef(displayName ?? "Invitado");
  const getLiveTimeRef = useRef(getLiveTime);
  const lastPlaybackUpdateAtRef = useRef(Date.now());
  const clientRef = useRef<PubSubClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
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
      setNotice("Aún conectando con la sala. Intenta de nuevo en un momento.");
      return false;
    }
    try {
      await channel.publish(eventName, data);
      return true;
    } catch (cause) {
      setNotice(
        cause instanceof Error
          ? cause.message
          : "Conexión inestable: no se pudo enviar la actualización.",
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
        break;
      }
    }
  }, []);

  useEffect(() => {
    if (!isValidRoomId(roomId)) {
      setFatalError("El código de sala no es válido.");
      setNotice("");
      setRoom(null);
      setConnectionStatus("failed");
      return;
    }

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
    let client: PubSubClient | null = null;
    let channel: RealtimeChannel | null = null;
    let snapshotTimeout: ReturnType<typeof setTimeout> | null = null;
    let snapshotInterval: ReturnType<typeof setInterval> | null = null;

    const sessionUserId = cached?.userId ?? createGuestId();
    const hostCredential = cached?.hostCredential ?? null;
    userIdRef.current = sessionUserId;
    hostCredentialRef.current = hostCredential;
    presenceUsersRef.current = new Map();
    setUserId(sessionUserId);
    setFatalError("");
    setNotice("");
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
      if (snapshotInterval) clearInterval(snapshotInterval);
      snapshotTimeout = null;
      snapshotInterval = null;
    }

    function updatePresenceUsers() {
      const current = roomRef.current;
      if (!current) return;
      const subAdmins = normalizeSubAdmins(current.subAdminIds, current.hostId);
      const usersMap = new Map(presenceUsersRef.current);
      if (!usersMap.has(sessionUserId)) {
        usersMap.set(sessionUserId, {
          id: sessionUserId,
          name: activeName,
          isHost: sessionUserId === current.hostId,
          isSubAdmin: sessionUserId !== current.hostId && subAdmins.includes(sessionUserId),
        });
      }
      const users = [...usersMap.values()].map((user) => ({
        ...user,
        isHost: user.id === current.hostId,
        isSubAdmin: user.id !== current.hostId && subAdmins.includes(user.id),
      }));
      updateRoom({ ...current, subAdminIds: subAdmins, users });
    }

    function applySnapshot(snapshot: RoomSnapshot, sentAt: number) {
      const subAdmins = normalizeSubAdmins(snapshot.subAdminIds, snapshot.hostId);
      const users = presenceUsersRef.current.size
        ? [...presenceUsersRef.current.values()].map((user) => ({
            ...user,
            isHost: user.id === snapshot.hostId,
            isSubAdmin: user.id !== snapshot.hostId && subAdmins.includes(user.id),
          }))
        : snapshot.users.map((user) => ({
            ...user,
            isHost: user.id === snapshot.hostId,
            isSubAdmin: user.id !== snapshot.hostId && subAdmins.includes(user.id),
          }));
      const normalized: RoomSnapshot = {
        ...snapshot,
        platform: snapshot.platform === "crunchyroll" ? "crunchyroll" : "youtube",
        subAdminIds: subAdmins,
        crunchyrollUrl: snapshot.crunchyrollUrl
          ? normalizeCrunchyrollUrl(snapshot.crunchyrollUrl)
          : null,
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
        videoId: normalized.videoId,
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
        // Presence is best-effort on unstable networks; never block chat or playback sync.
      }
    }

    function sendStateRequest() {
      if (disposed || !channel) return;
      void channel
        .publish("room:request-state", { requesterId: sessionUserId })
        .catch(() => undefined);
    }

    async function handleMessage(message: InboundMessage) {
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
          !isValidClientId(senderId) ||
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
        setFatalError("");
        setNotice("");
        return;
      }

      if (!current) return;

      if (message.name === "host:transfer") {
        const targetUserId = typeof data.targetUserId === "string" ? data.targetUserId : "";
        if (
          message.clientId !== current.hostId ||
          !isValidClientId(targetUserId) ||
          targetUserId === current.hostId
        ) {
          return;
        }
        const targetUser =
          presenceUsersRef.current.get(targetUserId) ??
          current.users.find((user) => user.id === targetUserId);
        if (!targetUser) return;

        const nextSubAdmins = normalizeSubAdmins(current.subAdminIds, targetUserId);
        const nextUsers = current.users.map((user) => ({
          ...user,
          isHost: user.id === targetUserId,
          isSubAdmin: user.id !== targetUserId && nextSubAdmins.includes(user.id),
        }));
        for (const [id, member] of presenceUsersRef.current.entries()) {
          presenceUsersRef.current.set(id, {
            ...member,
            isHost: id === targetUserId,
            isSubAdmin: id !== targetUserId && nextSubAdmins.includes(id),
          });
        }

        updateRoom({
          ...current,
          hostId: targetUserId,
          subAdminIds: nextSubAdmins,
          users: nextUsers,
        });
        setNotice(
          targetUserId === sessionUserId
            ? "Ahora eres el Admin de la sala."
            : `${targetUser.name} ahora es el Admin.`,
        );
      } else if (message.name === "role:set-subadmin") {
        const targetUserId = typeof data.targetUserId === "string" ? data.targetUserId : "";
        const enabled = data.enabled === true;
        if (
          message.clientId !== current.hostId ||
          !isValidClientId(targetUserId) ||
          targetUserId === current.hostId
        ) {
          return;
        }
        const targetUser =
          presenceUsersRef.current.get(targetUserId) ??
          current.users.find((user) => user.id === targetUserId);
        if (!targetUser) return;

        const existing = normalizeSubAdmins(current.subAdminIds, current.hostId);
        const nextSubAdmins = enabled
          ? normalizeSubAdmins([...existing, targetUserId], current.hostId)
          : existing.filter((id) => id !== targetUserId);

        const nextUsers = current.users.map((user) => ({
          ...user,
          isSubAdmin: user.id !== current.hostId && nextSubAdmins.includes(user.id),
        }));
        for (const [id, member] of presenceUsersRef.current.entries()) {
          presenceUsersRef.current.set(id, {
            ...member,
            isSubAdmin: id !== current.hostId && nextSubAdmins.includes(id),
          });
        }

        updateRoom({
          ...current,
          subAdminIds: nextSubAdmins,
          users: nextUsers,
        });
        setNotice(
          targetUserId === sessionUserId
            ? enabled
              ? "Ahora eres Sub-admin de la sala."
              : "Ya no eres Sub-admin de la sala."
            : enabled
              ? `${targetUser.name} ahora es Sub-admin.`
              : `${targetUser.name} dejó de ser Sub-admin.`,
        );
      } else if (message.name === "crunchyroll:set-url") {
        if (!canManageRoom(message.clientId, current) || typeof data.url !== "string") return;
        const normalizedUrl = normalizeCrunchyrollUrl(data.url);
        if (!normalizedUrl) return;
        const now = Date.now();
        lastPlaybackUpdateAtRef.current = now;
        updateRoom({
          ...current,
          platform: "crunchyroll",
          crunchyrollUrl: normalizedUrl,
          currentTime: 0,
          isPlaying: false,
        });
        setSync({ type: "pause", currentTime: 0, isPlaying: false, sentAt: now });
      } else if (message.name === "playback:action") {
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
        if (!canManageRoom(message.clientId, current) || !isVideoId(data.videoId)) return;
        if (!current.playlist.includes(data.videoId)) return;
        updateRoom({
          ...current,
          playlist: current.playlist.filter((videoId) => videoId !== data.videoId),
        });
      } else if (message.name === "video:select") {
        if (
          !canManageRoom(message.clientId, current) ||
          !isVideoId(data.videoId) ||
          !current.playlist.includes(data.videoId)
        ) {
          return;
        }
        const autoplay = data.autoplay !== false;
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
          videoId: data.videoId,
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
        const replyTo = sanitizeReply(data.replyTo);
        const confirmedMessage: ChatMessage = {
          id: messageId,
          userId: sender.id,
          userName: sender.name,
          text: data.text.trim(),
          timestamp: typeof data.timestamp === "number" ? data.timestamp : Date.now(),
          ...(replyTo ? { replyTo } : {}),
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
        setNotice("Señal recuperada, reconectando…");
        client.connection.connect();
      }
    }

    function handleOffline() {
      if (disposed) return;
      setConnectionStatus("disconnected");
      setNotice("Sin conexión a internet. Reconectaremos automáticamente al volver.");
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    async function connectToRoom() {
      try {
        client = await createRealtimeClient(
          roomId,
          sessionUserId,
          hostCredential,
          (authErrorMessage, isFatal) => {
            if (disposed) return;
            if (isFatal) {
              clearSnapshotTimers();
              waitingForSnapshotRef.current = null;
              setFatalError(authErrorMessage);
              setConnectionStatus("failed");
            } else {
              setNotice(authErrorMessage);
            }
          },
        );
        if (disposed) {
          client.close();
          return;
        }
        clientRef.current = client;
        channel = client.channels.get(`daftrave:${roomId}`);
        channelRef.current = channel;

        const ensureAttachedAndSynced = () => {
          if (disposed || !channel) return;
          const attachPromise =
            channel.state === "attached"
              ? Promise.resolve()
              : channel.attach().catch(() => undefined);
          void attachPromise.then(() => {
            if (disposed) return;
            void flushOutbox();
            void syncPresence();
            if (waitingForSnapshotRef.current) {
              sendStateRequest();
            } else if (roomRef.current && roomRef.current.hostId !== sessionUserId) {
              sendStateRequest();
            }
          });
        };

        const applyConnectionState = (
          state: ConnectionState,
          reason?: ErrorInfo | null,
        ) => {
          if (disposed) return;
          if (state === "connected") {
            hasConnectedOnce = true;
            setConnectionStatus("connected");
            setNotice((prev) => (prev === HOST_DISCONNECTED_NOTICE ? prev : ""));
            ensureAttachedAndSynced();
          } else if (state === "connecting") {
            setConnectionStatus(hasConnectedOnce ? "reconnecting" : "connecting");
          } else if (state === "disconnected") {
            const info = describeConnectionReason(reason);
            if (info.fatal) {
              clearSnapshotTimers();
              waitingForSnapshotRef.current = null;
              setFatalError(info.message);
              setConnectionStatus("failed");
            } else {
              setConnectionStatus(hasConnectedOnce ? "reconnecting" : "connecting");
              setNotice(info.message);
            }
          } else if (state === "suspended") {
            const info = describeConnectionReason(reason);
            setConnectionStatus("disconnected");
            if (info.fatal) {
              clearSnapshotTimers();
              waitingForSnapshotRef.current = null;
              setFatalError(info.message);
            } else {
              setNotice(info.message);
            }
          } else if (state === "failed") {
            const info = describeConnectionReason(reason);
            clearSnapshotTimers();
            waitingForSnapshotRef.current = null;
            setConnectionStatus("failed");
            setFatalError(info.message);
          }
        };

        client.connection.on((change) => {
          applyConnectionState(change.current, change.reason);
        });

        channel.on((stateChange) => {
          if (disposed) return;
          if (stateChange.current === "attached") {
            void flushOutbox();
            void syncPresence();
            if (waitingForSnapshotRef.current) sendStateRequest();
          } else if (stateChange.current === "failed" && stateChange.reason) {
            const info = describeConnectionReason(stateChange.reason);
            if (info.fatal) setFatalError(info.message);
            else setNotice(info.message);
          }
        });

        void channel.subscribe(handleMessage).catch(() => undefined);
        void channel.presence
          .subscribe((member) => {
            const current = roomRef.current;
            if (member.action === "leave" || member.action === "absent") {
              presenceUsersRef.current.delete(member.clientId);
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                setNotice(HOST_DISCONNECTED_NOTICE);
              }
            } else {
              presenceUsersRef.current.set(
                member.clientId,
                presenceUser(member, current?.hostId ?? null),
              );
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                setNotice((previous) => (previous === HOST_DISCONNECTED_NOTICE ? "" : previous));
              }
            }
            updatePresenceUsers();
          })
          .catch(() => undefined);

        applyConnectionState(client.connection.state, client.connection.errorReason);

        if (cached && cached.snapshot.hostId === sessionUserId) {
          updatePresenceUsers();
        } else {
          waitingForSnapshotRef.current = () => {
            clearSnapshotTimers();
          };
          sendStateRequest();
          snapshotInterval = setInterval(() => {
            if (!disposed && waitingForSnapshotRef.current) {
              sendStateRequest();
            }
          }, 3500);
          snapshotTimeout = setTimeout(() => {
            if (disposed || !waitingForSnapshotRef.current) return;
            waitingForSnapshotRef.current = null;
            clearSnapshotTimers();
            clearCachedRoom(roomId);
            roomRef.current = null;
            setRoom(null);
            setFatalError(
              "No recibimos respuesta del anfitrión. Puede que la sala ya no esté activa o haya una caída de red.",
            );
          }, 25000);
        }
      } catch (cause) {
        if (!disposed) {
          setFatalError(cause instanceof Error ? cause.message : "No se pudo entrar a la sala.");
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
    };
  }, [roomId, displayName, attemptNonce, updateRoom, publish, flushOutbox]);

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
    (videoId: string, autoplay = true) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede cambiar el video.");
        return;
      }
      void publish("video:select", { videoId, autoplay });
    },
    [publish],
  );

  const removeVideo = useCallback(
    (videoId: string) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede quitar videos de la cola.");
        return;
      }
      void publish("video:remove", { videoId });
    },
    [publish],
  );

  const transferHost = useCallback(
    (targetUserId: string) => {
      const current = roomRef.current;
      if (!current || current.hostId !== userIdRef.current) {
        setNotice("Solo el Admin actual puede transferir el rol.");
        return;
      }
      if (targetUserId === userIdRef.current || !isValidClientId(targetUserId)) return;
      void publish("host:transfer", { targetUserId });
    },
    [publish],
  );

  const setSubAdmin = useCallback(
    (targetUserId: string, enabled: boolean) => {
      const current = roomRef.current;
      if (!current || current.hostId !== userIdRef.current) {
        setNotice("Solo el Admin puede nombrar o quitar Sub-admins.");
        return;
      }
      if (targetUserId === userIdRef.current || !isValidClientId(targetUserId)) return;
      void publish("role:set-subadmin", { targetUserId, enabled });
    },
    [publish],
  );

  const setCrunchyrollUrl = useCallback(
    (url: string) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede cambiar el episodio de Crunchyroll.");
        return;
      }
      const normalizedUrl = normalizeCrunchyrollUrl(url);
      if (!normalizedUrl) {
        setNotice("Pega un enlace válido de episodio de Crunchyroll.");
        return;
      }
      void publish("crunchyroll:set-url", { url: normalizedUrl });
    },
    [publish],
  );

  const playNextVideo = useCallback(() => {
    const current = roomRef.current;
    if (!current || !canManageRoom(userIdRef.current, current)) return;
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
    (text: string, replyTo?: ChatReply) => {
      const trimmed = text.trim();
      if (!trimmed || trimmed.length > 500) return;

      const cleanReply = sanitizeReply(replyTo);
      const current = roomRef.current;
      const payload: QueuedChatPayload = {
        id: crypto.randomUUID(),
        userName: displayNameRef.current,
        text: trimmed,
        timestamp: Date.now(),
        ...(cleanReply ? { replyTo: cleanReply } : {}),
      };

      if (current && userIdRef.current) {
        const optimistic: ChatMessage = {
          id: payload.id,
          userId: userIdRef.current,
          userName: payload.userName,
          text: payload.text,
          timestamp: payload.timestamp,
          ...(cleanReply ? { replyTo: cleanReply } : {}),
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
        setNotice("Conexión lenta: tu mensaje se enviará en cuanto se restablezca la señal.");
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
    if (!roomRef.current || !client || client.connection.state === "failed") {
      setFatalError("");
      setNotice("");
      setConnectionStatus("connecting");
      setAttemptNonce((count) => count + 1);
      return;
    }
    setNotice("Reconectando…");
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
    fatalError,
    notice,
    sync,
    sendAction,
    addVideo,
    selectVideo,
    removeVideo,
    setCrunchyrollUrl,
    setSubAdmin,
    transferHost,
    playNextVideo,
    moveVideo,
    sendMessage,
    requestSync,
    reconnect,
    leaveRoom,
  };
}
