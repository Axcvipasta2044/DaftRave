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
import { normalizeCrunchyrollUrl } from "@/lib/crunchyroll";
import { parseBilibiliVideoId } from "@/lib/bilibili";
import { normalizeFacebookVideoUrl } from "@/lib/facebook";
import {
  isValidImageDataUrl,
  MAX_AVATAR_DATA_URL_LENGTH,
  MAX_CHAT_IMAGE_DATA_URL_LENGTH,
} from "@/lib/media/compressImage";
import { isValidGifUrl } from "@/lib/media/gifs";
import {
  cacheRoom,
  clearCachedRoom,
  createGuestId,
  createRealtimeClient,
  takeCachedRoom,
} from "@/lib/realtime/client";
import { isGuestClientId, isHostClientId, isValidRoomId } from "@/lib/room-validation";
import type {
  ChatMessage,
  ChatReply,
  CompetitionEntry,
  ConnectionStatus,
  PlaybackSync,
  RoomCompetition,
  RoomSnapshot,
  RoomTikTokGame,
  RoomUser,
  TikTokGameEntry,
} from "@/types";
import { getTikTokVideoId } from "@/lib/tiktok";

const HOST_DISCONNECTED_NOTICE = "El anfitrión se desconectó de la sala.";
const MAX_SNAPSHOT_WIRE_BYTES = 48000;

interface QueuedChatPayload {
  id: string;
  userName: string;
  text: string;
  image?: string;
  gifUrl?: string;
  timestamp: number;
  replyTo?: ChatReply;
}

export interface TypingUser {
  id: string;
  name: string;
}

export interface RoomSignalEvent {
  name: string;
  clientId: string;
  data: Record<string, unknown>;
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

function isValidCompetition(value: unknown): value is RoomCompetition {
  if (!value || typeof value !== "object") return false;
  const competition = value as Record<string, unknown>;
  if (
    typeof competition.id !== "string" ||
    !competition.id ||
    competition.id.length > 64 ||
    (competition.type !== "music" && competition.type !== "video") ||
    (competition.status !== "active" && competition.status !== "finished") ||
    typeof competition.startedBy !== "string" ||
    competition.startedBy.length > 24 ||
    typeof competition.startedAt !== "number" ||
    !Number.isFinite(competition.startedAt) ||
    !Array.isArray(competition.entries)
  ) {
    return false;
  }
  if (
    competition.endedAt !== undefined &&
    (typeof competition.endedAt !== "number" || !Number.isFinite(competition.endedAt))
  ) {
    return false;
  }
  if (
    competition.winnerVideoId !== undefined &&
    competition.winnerVideoId !== null &&
    !isVideoId(competition.winnerVideoId)
  ) {
    return false;
  }
  if (
    competition.winnerUserId !== undefined &&
    competition.winnerUserId !== null &&
    (typeof competition.winnerUserId !== "string" ||
      !isValidClientId(competition.winnerUserId))
  ) {
    return false;
  }

  const seenVideos = new Set<string>();
  for (const rawEntry of competition.entries) {
    if (!rawEntry || typeof rawEntry !== "object") return false;
    const entry = rawEntry as Record<string, unknown>;
    if (
      !isVideoId(entry.videoId) ||
      seenVideos.has(entry.videoId) ||
      typeof entry.submittedById !== "string" ||
      !isValidClientId(entry.submittedById) ||
      typeof entry.submittedByName !== "string" ||
      entry.submittedByName.length > 24 ||
      !entry.votes ||
      typeof entry.votes !== "object" ||
      Array.isArray(entry.votes)
    ) {
      return false;
    }
    seenVideos.add(entry.videoId);
    for (const [voterId, score] of Object.entries(entry.votes)) {
      if (
        !isValidClientId(voterId) ||
        typeof score !== "number" ||
        !Number.isInteger(score) ||
        score < 0 ||
        score > 100
      ) {
        return false;
      }
    }
  }
  if (
    competition.winnerVideoId &&
    !seenVideos.has(competition.winnerVideoId)
  ) {
    return false;
  }
  return true;
}

function isValidTikTokGame(value: unknown): value is RoomTikTokGame {
  if (!value || typeof value !== "object") return false;
  const game = value as Record<string, unknown>;
  if (
    typeof game.id !== "string" ||
    !game.id ||
    game.id.length > 64 ||
    (game.mode !== "blind" && game.mode !== "quiz") ||
    (game.status !== "active" && game.status !== "finished") ||
    !Array.isArray(game.entries) ||
    game.entries.length > 50 ||
    (game.currentEntryId !== null && typeof game.currentEntryId !== "string")
  ) {
    return false;
  }
  const seenIds = new Set<string>();
  for (const rawEntry of game.entries) {
    if (!rawEntry || typeof rawEntry !== "object") return false;
    const entry = rawEntry as Record<string, unknown>;
    if (
      typeof entry.id !== "string" ||
      !entry.id ||
      seenIds.has(entry.id) ||
      typeof entry.videoId !== "string" ||
      !getTikTokVideoId(entry.videoId) ||
      typeof entry.submittedById !== "string" ||
      !isValidClientId(entry.submittedById) ||
      typeof entry.submittedByName !== "string" ||
      entry.submittedByName.length > 24 ||
      !["queued", "playing", "voting", "revealed"].includes(String(entry.phase)) ||
      !entry.guesses ||
      typeof entry.guesses !== "object" ||
      Array.isArray(entry.guesses)
    ) {
      return false;
    }
    seenIds.add(entry.id);
    for (const [voterId, guessedId] of Object.entries(entry.guesses)) {
      if (
        !isValidClientId(voterId) ||
        typeof guessedId !== "string" ||
        !isValidClientId(guessedId)
      ) {
        return false;
      }
    }
  }
  return game.currentEntryId === null || seenIds.has(game.currentEntryId);
}

function getCompetitionWinner(entries: CompetitionEntry[]): string | null {
  let winner: CompetitionEntry | null = null;
  let winnerScoreTotal = 0;
  let highestVoteCount = 0;

  for (const entry of entries) {
    const scores = Object.values(entry.votes);
    if (scores.length === 0) continue;
    const scoreTotal = scores.reduce((sum, score) => sum + score, 0);
    const comparison = scoreTotal * highestVoteCount - winnerScoreTotal * scores.length;
    if (
      !winner ||
      comparison > 0 ||
      (comparison === 0 && scores.length > highestVoteCount)
    ) {
      winner = entry;
      winnerScoreTotal = scoreTotal;
      highestVoteCount = scores.length;
    }
  }
  return winner?.videoId ?? null;
}

function getCompetitionWinnerUserId(entries: CompetitionEntry[]): string | null {
  const scores = new Map<string, { total: number; count: number }>();
  for (const entry of entries) {
    const userScore = scores.get(entry.submittedById) ?? { total: 0, count: 0 };
    for (const score of Object.values(entry.votes)) {
      userScore.total += score;
      userScore.count += 1;
    }
    scores.set(entry.submittedById, userScore);
  }

  return [...scores.entries()]
    .filter(([, score]) => score.count > 0)
    .sort(
      ([, a], [, b]) =>
        b.total * a.count - a.total * b.count || b.count - a.count,
    )[0]?.[0] ?? null;
}

function playbackActivityText(
  userName: string,
  type: PlaybackSync["type"],
  currentTime: number,
): string {
  if (type === "pause") return `${userName} pausó el video`;
  if (type === "play") return `${userName} reanudó el video`;
  return `${userName} movió el video a ${Math.max(0, Math.floor(currentTime))} segundos`;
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

function readStoredAvatar(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("daftrave-avatar");
    return isValidImageDataUrl(raw, MAX_AVATAR_DATA_URL_LENGTH) ? raw : null;
  } catch {
    return null;
  }
}

function presenceUser(
  member: PresenceMessage,
  hostId: string | null,
  subAdminIds: string[] = [],
): RoomUser {
  const data = member.data as { name?: unknown; avatar?: unknown } | null;
  const avatar = isValidImageDataUrl(data?.avatar, MAX_AVATAR_DATA_URL_LENGTH)
    ? data.avatar
    : null;
  return {
    id: member.clientId,
    name:
      typeof data?.name === "string" && data.name.trim()
        ? data.name.trim().slice(0, 24)
        : "Invitado",
    avatar,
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
    candidate.platform !== "crunchyroll" &&
    candidate.platform !== "bilibili" &&
    candidate.platform !== "tiktok" &&
    candidate.platform !== "facebook" &&
    candidate.platform !== "screen"
  ) {
    return false;
  }
  if (
    candidate.crunchyrollUrl !== undefined &&
    candidate.crunchyrollUrl !== null &&
    (typeof candidate.crunchyrollUrl !== "string" ||
      !normalizeCrunchyrollUrl(candidate.crunchyrollUrl))
  ) {
    return false;
  }
  if (
    candidate.bilibiliVideoId !== undefined &&
    candidate.bilibiliVideoId !== null &&
    (typeof candidate.bilibiliVideoId !== "string" ||
      !parseBilibiliVideoId(candidate.bilibiliVideoId))
  ) {
    return false;
  }
  if (
    candidate.platform === "bilibili" &&
    (typeof candidate.bilibiliVideoId !== "string" ||
      !parseBilibiliVideoId(candidate.bilibiliVideoId))
  ) {
    return false;
  }
  if (
    candidate.tiktokVideoId !== undefined &&
    candidate.tiktokVideoId !== null &&
    (typeof candidate.tiktokVideoId !== "string" ||
      getTikTokVideoId(candidate.tiktokVideoId) !== candidate.tiktokVideoId)
  ) {
    return false;
  }
  if (
    candidate.facebookUrl !== undefined &&
    candidate.facebookUrl !== null &&
    (typeof candidate.facebookUrl !== "string" ||
      !normalizeFacebookVideoUrl(candidate.facebookUrl))
  ) {
    return false;
  }
  if (
    candidate.platform === "facebook" &&
    (typeof candidate.facebookUrl !== "string" ||
      !normalizeFacebookVideoUrl(candidate.facebookUrl))
  ) {
    return false;
  }
  if (
    candidate.platform === "tiktok" &&
    candidate.tiktokVideoId !== undefined &&
    candidate.tiktokVideoId !== null &&
    (typeof candidate.tiktokVideoId !== "string" ||
      !getTikTokVideoId(candidate.tiktokVideoId))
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
  if (
    candidate.competition !== undefined &&
    candidate.competition !== null &&
    !isValidCompetition(candidate.competition)
  ) {
    return false;
  }
  if (
    candidate.tiktokGame !== undefined &&
    candidate.tiktokGame !== null &&
    !isValidTikTokGame(candidate.tiktokGame)
  ) {
    return false;
  }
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
    .map(({ pending: _pending, replyTo, image, gifUrl, userAvatar, kind, ...message }) => {
      const cleanReply = sanitizeReply(replyTo);
      const cleanImage = isValidImageDataUrl(image, MAX_CHAT_IMAGE_DATA_URL_LENGTH)
        ? image
        : undefined;
      const cleanGifUrl = isValidGifUrl(gifUrl) ? gifUrl.trim() : undefined;
      const cleanAvatar = isValidImageDataUrl(userAvatar, MAX_AVATAR_DATA_URL_LENGTH)
        ? userAvatar
        : undefined;
      return {
        ...message,
        ...(kind === "system" ? { kind: "system" as const } : {}),
        ...(cleanAvatar ? { userAvatar: cleanAvatar } : {}),
        ...(cleanImage ? { image: cleanImage } : {}),
        ...(cleanGifUrl ? { gifUrl: cleanGifUrl } : {}),
        ...(cleanReply ? { replyTo: cleanReply } : {}),
      };
    })
    .slice(-100);
}

function buildWireSnapshot(current: RoomSnapshot, accurateTime: number): RoomSnapshot {
  const cleanMessages = sanitizeMessages(current.messages);
  const cleanUsers = current.users.map(({ avatar, ...user }) => ({
    ...user,
    ...(isValidImageDataUrl(avatar, MAX_AVATAR_DATA_URL_LENGTH) ? { avatar } : {}),
  }));

  const snapshot: RoomSnapshot = {
    ...current,
    currentTime: accurateTime,
    users: cleanUsers,
    messages: cleanMessages,
  };

  // Ensure the Ably room:state payload always stays safely below Ably's 64 KB limit.
  if (JSON.stringify(snapshot).length > MAX_SNAPSHOT_WIRE_BYTES) {
    const trimmedMessages = cleanMessages.map((msg) => ({ ...msg }));
    for (let i = 0; i < trimmedMessages.length; i += 1) {
      if (trimmedMessages[i].image) {
        trimmedMessages[i] = {
          ...trimmedMessages[i],
          image: undefined,
          text: trimmedMessages[i].text || "[Foto]",
        };
        if (JSON.stringify({ ...snapshot, messages: trimmedMessages }).length <= MAX_SNAPSHOT_WIRE_BYTES) {
          break;
        }
      }
    }
    snapshot.messages = trimmedMessages;
  }

  if (JSON.stringify(snapshot).length > MAX_SNAPSHOT_WIRE_BYTES) {
    snapshot.messages = snapshot.messages.map(({ userAvatar: _a, ...msg }) => msg);
  }

  return snapshot;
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
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [attemptNonce, setAttemptNonce] = useState(0);

  const roomRef = useRef<RoomSnapshot | null>(null);
  const userIdRef = useRef("");
  const hostCredentialRef = useRef<string | null>(null);
  const displayNameRef = useRef(displayName ?? "Invitado");
  const avatarRef = useRef<string | null>(null);
  const getLiveTimeRef = useRef(getLiveTime);
  const lastPlaybackUpdateAtRef = useRef(Date.now());
  const clientRef = useRef<PubSubClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const presenceUsersRef = useRef(new Map<string, RoomUser>());
  const waitingForSnapshotRef = useRef<(() => void) | null>(null);
  const outboxRef = useRef<QueuedChatPayload[]>([]);
  const typingTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const lastTypingSentAtRef = useRef(0);
  const stopTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSystemEventAtRef = useRef(new Map<string, number>());
  const screenSignalHandlerRef = useRef<((event: RoomSignalEvent) => void) | null>(null);

  getLiveTimeRef.current = getLiveTime;
  if (displayName) displayNameRef.current = displayName;

  const updateRoom = useCallback((next: RoomSnapshot) => {
    roomRef.current = next;
    setRoom(next);
    cacheRoom(next, userIdRef.current, hostCredentialRef.current);
  }, []);

  const appendSystemMessage = useCallback(
    (text: string, dedupeKey?: string) => {
      const current = roomRef.current;
      if (!current) return;
      const now = Date.now();
      if (dedupeKey) {
        const lastAt = lastSystemEventAtRef.current.get(dedupeKey) ?? 0;
        if (now - lastAt < 3500) return;
        lastSystemEventAtRef.current.set(dedupeKey, now);
      }
      const sysMessage: ChatMessage = {
        id: `sys-${now}-${Math.random().toString(36).slice(2, 7)}`,
        userId: "system",
        userName: "Sistema",
        text,
        kind: "system",
        timestamp: now,
      };
      updateRoom({
        ...current,
        messages: [...current.messages, sysMessage].slice(-100),
      });
    },
    [updateRoom],
  );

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
    avatarRef.current = readStoredAvatar();

    let disposed = false;
    let hasConnectedOnce = false;
    let presenceInitialized = false;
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
    setTypingUsers([]);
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

    function clearTypingUser(targetId: string) {
      const existingTimer = typingTimersRef.current.get(targetId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimersRef.current.delete(targetId);
      }
      setTypingUsers((prev) => prev.filter((item) => item.id !== targetId));
    }

    function markUserTyping(targetId: string, targetName: string) {
      const existingTimer = typingTimersRef.current.get(targetId);
      if (existingTimer) clearTimeout(existingTimer);

      setTypingUsers((prev) => {
        const exists = prev.some((item) => item.id === targetId);
        if (exists) {
          return prev.map((item) => (item.id === targetId ? { id: targetId, name: targetName } : item));
        }
        return [...prev, { id: targetId, name: targetName }];
      });

      const timer = setTimeout(() => {
        typingTimersRef.current.delete(targetId);
        setTypingUsers((prev) => prev.filter((item) => item.id !== targetId));
      }, 4000);
      typingTimersRef.current.set(targetId, timer);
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
          avatar: avatarRef.current,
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
        platform:
          snapshot.platform === "crunchyroll"
            ? "crunchyroll"
            : snapshot.platform === "bilibili"
              ? "bilibili"
              : snapshot.platform === "tiktok"
                ? "tiktok"
                : snapshot.platform === "facebook"
                  ? "facebook"
                  : snapshot.platform === "screen"
                    ? "screen"
                    : "youtube",
        subAdminIds: subAdmins,
        crunchyrollUrl: snapshot.crunchyrollUrl
          ? normalizeCrunchyrollUrl(snapshot.crunchyrollUrl)
          : null,
        bilibiliVideoId: snapshot.bilibiliVideoId ?? null,
        tiktokVideoId: snapshot.tiktokVideoId ?? null,
        facebookUrl: snapshot.facebookUrl
          ? normalizeFacebookVideoUrl(snapshot.facebookUrl)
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
        const presencePayload: Record<string, string> = { name: activeName };
        if (avatarRef.current) presencePayload.avatar = avatarRef.current;
        await channel.presence.enter(presencePayload);
        if (disposed) return;
        const members = await channel.presence.get();
        if (disposed) return;
        const hostId = roomRef.current?.hostId ?? cached?.snapshot.hostId ?? null;
        const subAdmins = roomRef.current?.subAdminIds ?? [];
        presenceUsersRef.current = new Map(
          members.map((member) => [member.clientId, presenceUser(member, hostId, subAdmins)]),
        );
        presenceInitialized = true;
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
          snapshot: buildWireSnapshot(current, accurateTime),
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

      if (message.name.startsWith("screen:")) {
        const senderId = message.clientId ?? "";
        if (message.name === "screen:start" || message.name === "screen:stop") {
          const actorName =
            presenceUsersRef.current.get(senderId)?.name ||
            current.users.find((user) => user.id === senderId)?.name ||
            (typeof data.userName === "string" && data.userName.trim()
              ? data.userName.trim().slice(0, 24)
              : "Alguien");
          appendSystemMessage(
            message.name === "screen:start"
              ? `${actorName} empezó a compartir pantalla`
              : `${actorName} dejó de compartir pantalla`,
            `${message.name}:${senderId}`,
          );
        }
        screenSignalHandlerRef.current?.({
          name: message.name,
          clientId: senderId,
          data,
        });
        return;
      }

      if (message.name === "competition:start") {
        if (
          message.clientId !== current.hostId ||
          current.platform === "crunchyroll" ||
          (data.type !== "music" && data.type !== "video") ||
          typeof data.id !== "string" ||
          !data.id.trim()
        ) {
          return;
        }
        const hostName =
          presenceUsersRef.current.get(current.hostId)?.name ||
          current.users.find((user) => user.id === current.hostId)?.name ||
          "El Admin";
        const competition: RoomCompetition = {
          id: data.id.slice(0, 64),
          type: data.type,
          status: "active",
          startedBy: hostName,
          startedAt: Date.now(),
          entries: [],
        };
        updateRoom({ ...current, competition });
        appendSystemMessage(
          `${hostName} inició una competencia de ${competition.type === "music" ? "música" : "videos"}`,
          `competition-start:${competition.id}`,
        );
      } else if (message.name === "competition:vote") {
        const competition = current.competition;
        const voterId = message.clientId ?? "";
        if (
          !competition ||
          competition.status !== "active" ||
          data.competitionId !== competition.id ||
          typeof data.videoId !== "string" ||
          typeof data.scoreTenths !== "number" ||
          !Number.isInteger(data.scoreTenths) ||
          data.scoreTenths < 0 ||
          data.scoreTenths > 100 ||
          !isValidClientId(voterId) ||
          !current.users.some((user) => user.id === voterId)
        ) {
          return;
        }
        const entryIndex = competition.entries.findIndex((entry) => entry.videoId === data.videoId);
        if (entryIndex < 0) return;
        if (competition.entries[entryIndex].votes[voterId] !== undefined) return;
        const scoreTenths = data.scoreTenths;
        const entries = competition.entries.map((entry, index) =>
          index === entryIndex
            ? { ...entry, votes: { ...entry.votes, [voterId]: scoreTenths } }
            : entry,
        );
        updateRoom({ ...current, competition: { ...competition, entries } });
      } else if (message.name === "competition:end") {
        const competition = current.competition;
        if (
          message.clientId !== current.hostId ||
          !competition ||
          competition.status !== "active" ||
          data.competitionId !== competition.id
        ) {
          return;
        }
        const winnerVideoId = getCompetitionWinner(competition.entries);
        const winnerUserId = getCompetitionWinnerUserId(competition.entries);
        const winner = competition.entries.find(
          (entry) => entry.submittedById === winnerUserId,
        );
        updateRoom({
          ...current,
          competition: {
            ...competition,
            status: "finished",
            endedAt: Date.now(),
            winnerVideoId,
            winnerUserId,
          },
        });
        appendSystemMessage(
          winner && winnerUserId
            ? `Terminó la competencia: ganó ${winner.submittedByName} por promedio de sus videos`
            : "Terminó la competencia sin calificaciones; no hubo ganador.",
          `competition-end:${competition.id}`,
        );
      } else if (message.name === "tiktok-game:start") {
        if (
          message.clientId !== current.hostId ||
          (data.mode !== "blind" && data.mode !== "quiz") ||
          typeof data.id !== "string" ||
          !data.id.trim() ||
          current.tiktokGame?.status === "active"
        ) {
          return;
        }
        const game: RoomTikTokGame = {
          id: data.id.slice(0, 64),
          mode: data.mode,
          status: "active",
          entries: [],
          currentEntryId: null,
        };
        updateRoom({ ...current, tiktokGame: game });
        appendSystemMessage(
          data.mode === "blind"
            ? "Inició el juego ciego de TikTok. La autoría se revelará al final."
            : "Inició el reto TikTok. Adivinen quién compartió cada video.",
          `tiktok-game-start:${game.id}`,
        );
      } else if (message.name === "tiktok-game:submit") {
        const game = current.tiktokGame;
        const senderId = message.clientId ?? "";
        const videoId =
          typeof data.videoId === "string" ? getTikTokVideoId(data.videoId) : null;
        if (
          !game ||
          game.status !== "active" ||
          !videoId ||
          typeof data.id !== "string" ||
          !data.id.trim() ||
          data.id.length > 64 ||
          !isValidClientId(senderId) ||
          !current.users.some((user) => user.id === senderId) ||
          game.entries.length >= 50 ||
          game.entries.some(
            (entry) => entry.videoId === videoId || entry.id === data.id,
          ) ||
          (game.mode === "quiz" &&
            game.entries.some((entry) => entry.submittedById === senderId))
        ) {
          return;
        }
        const submitter =
          presenceUsersRef.current.get(senderId) ??
          current.users.find((user) => user.id === senderId);
        const entry: TikTokGameEntry = {
          id: data.id,
          videoId,
          submittedById: senderId,
          submittedByName: submitter?.name ?? "Jugador",
          phase: "queued",
          guesses: {},
        };
        updateRoom({
          ...current,
          tiktokGame: { ...game, entries: [...game.entries, entry] },
        });
        appendSystemMessage(
          "Se agregó un TikTok misterioso al juego.",
          `tiktok-submit:${game.id}:${entry.id}`,
        );
      } else if (message.name === "tiktok-game:play") {
        const game = current.tiktokGame;
        const entry = game?.entries.find((item) => item.id === data.entryId);
        if (
          !canManageRoom(message.clientId, current) ||
          !game ||
          game.status !== "active" ||
          !entry ||
          entry.phase === "voting" ||
          entry.phase === "revealed"
        ) {
          return;
        }
        const entries = game.entries.map((item) => ({
          ...item,
          phase: item.id === entry.id ? "playing" as const : item.phase,
        }));
        updateRoom({
          ...current,
          tiktokGame: { ...game, entries, currentEntryId: entry.id },
        });
      } else if (message.name === "tiktok-game:ended") {
        const game = current.tiktokGame;
        const entry = game?.entries.find((item) => item.id === data.entryId);
        if (
          !canManageRoom(message.clientId, current) ||
          !game ||
          game.status !== "active" ||
          !entry ||
          entry.phase !== "playing"
        ) return;
        const hasEligibleVoters = current.users.some((user) => user.id !== entry.submittedById);
        updateRoom({
          ...current,
          tiktokGame: {
            ...game,
            entries: game.entries.map((item) =>
              item.id === entry.id
                ? {
                    ...item,
                    phase:
                      game.mode === "quiz" && !hasEligibleVoters
                        ? "revealed"
                        : "voting",
                  }
                : item,
            ),
          },
        });
        appendSystemMessage(
          "Terminó el TikTok. Vota en la encuesta del chat: ¿quién lo compartió?",
          `tiktok-poll:${game.id}:${entry.id}`,
        );
      } else if (message.name === "tiktok-game:vote") {
        const game = current.tiktokGame;
        const voterId = message.clientId ?? "";
        const entry = game?.entries.find((item) => item.id === data.entryId);
        const guessedId = typeof data.guessedId === "string" ? data.guessedId : "";
        if (
          !game ||
          game.status !== "active" ||
          !entry ||
          entry.phase !== "voting" ||
          voterId !== current.hostId ||
          entry.submittedById === voterId ||
          !isValidClientId(voterId) ||
          !current.users.some((user) => user.id === voterId) ||
          !current.users.some((user) => user.id === guessedId)
        ) {
          return;
        }
        const guesses = { ...entry.guesses, [voterId]: guessedId };
        const revealAfterAdminVote = game.mode === "quiz";
        updateRoom({
          ...current,
          tiktokGame: {
            ...game,
            entries: game.entries.map((item) =>
              item.id === entry.id
                ? {
                    ...item,
                    guesses,
                    phase: revealAfterAdminVote ? "revealed" : item.phase,
                  }
                : item,
            ),
          },
        });
      } else if (message.name === "tiktok-game:close-poll") {
        const game = current.tiktokGame;
        const entry = game?.entries.find((item) => item.id === data.entryId);
        if (
          message.clientId !== current.hostId ||
          !game ||
          game.status !== "active" ||
          !entry ||
          entry.phase !== "voting"
        ) {
          return;
        }
        updateRoom({
          ...current,
          tiktokGame: {
            ...game,
            entries: game.entries.map((item) =>
              item.id === entry.id ? { ...item, phase: "revealed" } : item,
            ),
          },
        });
      } else if (message.name === "tiktok-game:end") {
        const game = current.tiktokGame;
        if (
          message.clientId !== current.hostId ||
          !game ||
          game.status !== "active" ||
          data.gameId !== game.id
        ) {
          return;
        }
        updateRoom({
          ...current,
          tiktokGame: {
            ...game,
            status: "finished",
            entries: game.entries.map((entry) => ({ ...entry, phase: "revealed" })),
          },
        });
        appendSystemMessage(
          "Terminó el juego de TikTok. Ya se revelaron las autorías.",
          `tiktok-game-end:${game.id}`,
        );
      } else if (message.name === "chat:typing") {
        const senderId = message.clientId ?? "";
        if (!senderId || senderId === sessionUserId) return;
        const isTyping = data.isTyping === true;
        if (!isTyping) {
          clearTypingUser(senderId);
          return;
        }
        const knownUser =
          presenceUsersRef.current.get(senderId) ??
          current.users.find((user) => user.id === senderId);
        const senderName =
          knownUser?.name ||
          (typeof data.userName === "string" && data.userName.trim()
            ? data.userName.trim().slice(0, 24)
            : "Alguien");
        markUserTyping(senderId, senderName);
        return;
      }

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
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(
          `${actorName} hizo a ${targetUser.name} Admin de la sala`,
          `host-transfer:${message.clientId}:${targetUserId}:${Date.now()}`,
        );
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
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(
          `${actorName} ${enabled ? "nombró Sub-admin a" : "quitó el rol de Sub-admin a"} ${targetUser.name}`,
          `subadmin:${message.clientId}:${targetUserId}:${enabled ? "on" : "off"}`,
        );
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
          bilibiliVideoId: null,
          currentTime: 0,
          isPlaying: false,
        });
        setSync({ type: "pause", currentTime: 0, isPlaying: false, sentAt: now });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(`${actorName} cambió el episodio de Crunchyroll`);
      } else if (message.name === "bilibili:set-video") {
        if (!canManageRoom(message.clientId, current) || typeof data.videoId !== "string") return;
        const parsedVideo = parseBilibiliVideoId(data.videoId);
        if (!parsedVideo) return;
        updateRoom({
          ...current,
          platform: "bilibili",
          videoId: null,
          bilibiliVideoId: `${parsedVideo.kind}:${parsedVideo.value}`,
          crunchyrollUrl: null,
          currentTime: 0,
          isPlaying: false,
        });
        setSync({ type: "pause", currentTime: 0, isPlaying: false, sentAt: Date.now() });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(`${actorName} cambió el video de Bilibili`);
      } else if (message.name === "tiktok:set-video") {
        if (!canManageRoom(message.clientId, current) || typeof data.videoId !== "string") return;
        const videoId = getTikTokVideoId(data.videoId);
        if (!videoId) return;
        updateRoom({
          ...current,
          platform: "tiktok",
          videoId: null,
          tiktokVideoId: videoId,
          crunchyrollUrl: null,
          bilibiliVideoId: null,
          facebookUrl: null,
          currentTime: 0,
          isPlaying: false,
        });
        setSync({ type: "pause", currentTime: 0, isPlaying: false, sentAt: Date.now() });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(`${actorName} cambió el video de TikTok`);
      } else if (message.name === "facebook:set-video") {
        if (!canManageRoom(message.clientId, current) || typeof data.url !== "string") return;
        const normalizedUrl = normalizeFacebookVideoUrl(data.url);
        if (!normalizedUrl) return;
        updateRoom({
          ...current,
          platform: "facebook",
          videoId: null,
          facebookUrl: normalizedUrl,
          crunchyrollUrl: null,
          bilibiliVideoId: null,
          tiktokVideoId: null,
          currentTime: 0,
          isPlaying: false,
        });
        setSync({ type: "pause", currentTime: 0, isPlaying: false, sentAt: Date.now() });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(`${actorName} cambió el video de Facebook`);
      } else if (message.name === "playback:action") {
        if (
          !canManageRoom(message.clientId, current) ||
          !["play", "pause", "seek"].includes(String(data.type))
        ) return;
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
          const actorName =
            (typeof data.userName === "string" && data.userName.trim()
              ? data.userName.trim().slice(0, 24)
              : "") ||
            presenceUsersRef.current.get(message.clientId ?? "")?.name ||
            current.users.find((user) => user.id === message.clientId)?.name ||
            "Alguien";
          const actionId =
            typeof data.actionId === "string" && data.actionId.trim()
              ? data.actionId.trim().slice(0, 64)
              : `${message.clientId}:${type}:${sentAt}`;
          appendSystemMessage(
            playbackActivityText(actorName, type, data.currentTime),
            `playback:${actionId}`,
          );
        }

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
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          (typeof data.userName === "string" && data.userName.trim()
            ? data.userName.trim().slice(0, 24)
            : "Alguien");
        const competition = current.competition;
        const competitionEntry =
          competition?.status === "active" &&
          isValidClientId(message.clientId ?? "") &&
          !competition.entries.some((entry) => entry.videoId === data.videoId)
            ? {
                videoId: data.videoId,
                submittedById: message.clientId ?? "",
                submittedByName: actorName,
                votes: {},
              }
            : null;
        updateRoom({
          ...current,
          playlist: [...current.playlist, data.videoId],
          ...(competitionEntry && competition
            ? {
                competition: {
                  ...competition,
                  entries: [...competition.entries, competitionEntry],
                },
              }
            : {}),
        });
        appendSystemMessage(
          competitionEntry
            ? `${actorName} inscribió un video a la competencia: ${data.videoId}`
            : `${actorName} añadió un video a la cola: ${data.videoId}`,
          `video-add:${message.clientId}:${data.videoId}`,
        );
      } else if (message.name === "video:move") {
        if (!isVideoId(data.videoId) || !["up", "down"].includes(String(data.direction))) return;
        const index = current.playlist.indexOf(data.videoId);
        const nextIndex = index + (data.direction === "up" ? -1 : 1);
        if (index < 0 || nextIndex < 0 || nextIndex >= current.playlist.length) return;
        const playlist = [...current.playlist];
        [playlist[index], playlist[nextIndex]] = [playlist[nextIndex], playlist[index]];
        updateRoom({ ...current, playlist });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(
          `${actorName} movió un video ${data.direction === "up" ? "arriba" : "abajo"} en la cola`,
          `video-move:${message.clientId}:${data.videoId}:${data.direction}`,
        );
      } else if (message.name === "video:remove") {
        if (!canManageRoom(message.clientId, current) || !isVideoId(data.videoId)) return;
        if (!current.playlist.includes(data.videoId)) return;
        updateRoom({
          ...current,
          playlist: current.playlist.filter((videoId) => videoId !== data.videoId),
        });
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(
          `${actorName} quitó un video de la cola: ${data.videoId}`,
          `video-remove:${message.clientId}:${data.videoId}`,
        );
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
        const actorName =
          presenceUsersRef.current.get(message.clientId ?? "")?.name ||
          current.users.find((user) => user.id === message.clientId)?.name ||
          "Alguien";
        appendSystemMessage(
          `${actorName} puso a reproducir el video ${data.videoId}`,
          `video-select:${message.clientId}:${data.videoId}`,
        );
      } else if (message.name === "chat:send") {
        const cleanText = typeof data.text === "string" ? data.text.trim() : "";
        const cleanImage = isValidImageDataUrl(data.image, MAX_CHAT_IMAGE_DATA_URL_LENGTH)
          ? data.image
          : undefined;
        const cleanGifUrl = isValidGifUrl(data.gifUrl) ? data.gifUrl.trim() : undefined;
        if ((!cleanText && !cleanImage && !cleanGifUrl) || cleanText.length > 500) return;

        const senderId = message.clientId ?? "";
        if (senderId) clearTypingUser(senderId);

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
                avatar: null,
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
          ...(sender.avatar ? { userAvatar: sender.avatar } : {}),
          text: cleanText,
          ...(cleanImage ? { image: cleanImage } : {}),
          ...(cleanGifUrl ? { gifUrl: cleanGifUrl } : {}),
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
            const existing = presenceUsersRef.current.get(member.clientId);
            const fallbackUser = current?.users.find((u) => u.id === member.clientId);
            const memberInfo = presenceUser(
              member,
              current?.hostId ?? null,
              current?.subAdminIds ?? [],
            );

            if (member.action === "leave" || member.action === "absent") {
              const leavingName = existing?.name || fallbackUser?.name || memberInfo.name;
              presenceUsersRef.current.delete(member.clientId);
              clearTypingUser(member.clientId);
              screenSignalHandlerRef.current?.({
                name: "screen:peer-left",
                clientId: member.clientId,
                data: {},
              });
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                const orderedNextHost =
                  current.users.find(
                    (user) => user.id !== member.clientId && presenceUsersRef.current.has(user.id),
                  ) ?? [...presenceUsersRef.current.values()][0];

                if (orderedNextHost) {
                  const nextHostId = orderedNextHost.id;
                  const nextSubAdmins = normalizeSubAdmins(current.subAdminIds, nextHostId);
                  for (const [id, present] of presenceUsersRef.current.entries()) {
                    presenceUsersRef.current.set(id, {
                      ...present,
                      isHost: id === nextHostId,
                      isSubAdmin: id !== nextHostId && nextSubAdmins.includes(id),
                    });
                  }
                  const nextUsers = current.users
                    .filter((user) => user.id !== member.clientId)
                    .map((user) => ({
                      ...user,
                      isHost: user.id === nextHostId,
                      isSubAdmin: user.id !== nextHostId && nextSubAdmins.includes(user.id),
                    }));
                  updateRoom({
                    ...current,
                    hostId: nextHostId,
                    subAdminIds: nextSubAdmins,
                    users: nextUsers,
                  });
                  setNotice(
                    nextHostId === sessionUserId
                      ? "Ahora eres Admin porque el Admin salió de la sala."
                      : `${orderedNextHost.name} ahora es Admin porque ${leavingName} salió de la sala.`,
                  );
                  if (presenceInitialized) {
                    appendSystemMessage(
                      `${orderedNextHost.name} ahora es Admin porque ${leavingName} salió de la sala`,
                      `auto-host:${member.clientId}:${nextHostId}`,
                    );
                  }
                } else {
                  setNotice(HOST_DISCONNECTED_NOTICE);
                }
              }
              updatePresenceUsers();
              if (member.clientId !== sessionUserId && presenceInitialized) {
                appendSystemMessage(`${leavingName} salió de la sala`, `leave:${member.clientId}`);
              }
            } else {
              const isNewArrival =
                member.action === "enter" &&
                !existing &&
                member.clientId !== sessionUserId &&
                presenceInitialized;
              presenceUsersRef.current.set(member.clientId, memberInfo);
              if (member.clientId === current?.hostId && sessionUserId !== current.hostId) {
                setNotice((previous) => (previous === HOST_DISCONNECTED_NOTICE ? "" : previous));
              }
              updatePresenceUsers();
              if (isNewArrival) {
                appendSystemMessage(`${memberInfo.name} entró a la sala`, `enter:${member.clientId}`);
              }
            }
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
      for (const timer of typingTimersRef.current.values()) clearTimeout(timer);
      typingTimersRef.current.clear();
      if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current);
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
  }, [roomId, displayName, attemptNonce, updateRoom, appendSystemMessage, publish, flushOutbox]);

  const sendAction = useCallback(
    async (type: PlaybackSync["type"], currentTime: number) => {
      const current = roomRef.current;
      const actorId = userIdRef.current;
      const actorName =
        presenceUsersRef.current.get(actorId)?.name ||
        current?.users.find((user) => user.id === actorId)?.name ||
        displayNameRef.current ||
        "Alguien";
      const actionId = crypto.randomUUID();
      const sentAt = Date.now();
      const published = await publish("playback:action", {
        type,
        currentTime,
        sentAt,
        actionId,
        userName: actorName,
      });
      if (published) {
        appendSystemMessage(
          playbackActivityText(actorName, type, currentTime),
          `playback:${actionId}`,
        );
      }
    },
    [publish, appendSystemMessage],
  );

  const startTikTokGame = useCallback(
    (mode: RoomTikTokGame["mode"]) => {
      const current = roomRef.current;
      if (!current || current.hostId !== userIdRef.current) {
        setNotice("Solo el Admin puede iniciar el juego de TikTok.");
        return;
      }
      if (current.tiktokGame?.status === "active") {
        setNotice("Ya hay un juego de TikTok activo.");
        return;
      }
      void publish("tiktok-game:start", { id: crypto.randomUUID(), mode });
    },
    [publish],
  );

  const submitTikTokVideo = useCallback(
    (value: string) => {
      const videoId = getTikTokVideoId(value);
      if (!videoId) {
        setNotice("Pega un enlace válido de un video de TikTok.");
        return;
      }
      const game = roomRef.current?.tiktokGame;
      if (!game || game.status !== "active") return;
      if (game.entries.some((entry) => entry.videoId === videoId)) {
        setNotice("Ese TikTok ya fue agregado al juego.");
        return;
      }
      void publish("tiktok-game:submit", { id: crypto.randomUUID(), videoId });
    },
    [publish],
  );

  const playTikTokEntry = useCallback(
    (entryId: string) => {
      void publish("tiktok-game:play", { entryId });
    },
    [publish],
  );

  const finishTikTokVideo = useCallback(
    (entryId: string) => {
      void publish("tiktok-game:ended", { entryId });
    },
    [publish],
  );

  const voteTikTokAuthor = useCallback(
    (entryId: string, guessedId: string) => {
      void publish("tiktok-game:vote", { entryId, guessedId });
    },
    [publish],
  );

  const closeTikTokPoll = useCallback(
    (entryId: string) => {
      void publish("tiktok-game:close-poll", { entryId });
    },
    [publish],
  );

  const endTikTokGame = useCallback(() => {
    const game = roomRef.current?.tiktokGame;
    if (game?.status === "active") {
      void publish("tiktok-game:end", { gameId: game.id });
    }
  }, [publish]);

  const startCompetition = useCallback(
    (type: "music" | "video") => {
      const current = roomRef.current;
      if (!current || current.hostId !== userIdRef.current) {
        setNotice("Solo el Admin puede iniciar una competencia.");
        return;
      }
      if (current.platform !== "youtube") {
        setNotice("Las competencias están disponibles solo en salas de YouTube.");
        return;
      }
      if (current.competition?.status === "active") {
        setNotice("Ya hay una competencia activa.");
        return;
      }
      void publish("competition:start", { id: crypto.randomUUID(), type });
    },
    [publish],
  );

  const voteCompetition = useCallback(
    (videoId: string, scoreTenths: number) => {
      const competition = roomRef.current?.competition;
      if (
        !competition ||
        competition.status !== "active" ||
        !Number.isInteger(scoreTenths) ||
        scoreTenths < 0 ||
        scoreTenths > 100
      ) {
        return;
      }
      void publish("competition:vote", {
        competitionId: competition.id,
        videoId,
        scoreTenths,
      });
    },
    [publish],
  );

  const endCompetition = useCallback(() => {
    const current = roomRef.current;
    if (!current || current.hostId !== userIdRef.current) {
      setNotice("Solo el Admin puede terminar la competencia.");
      return;
    }
    if (current.competition?.status !== "active") return;
    void publish("competition:end", { competitionId: current.competition.id });
  }, [publish]);

  const addVideo = useCallback(
    (videoId: string) => {
      if (isVideoId(videoId)) {
        void publish("video:add", { videoId, userName: displayNameRef.current });
      }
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

  const setBilibiliVideo = useCallback(
    (videoId: string) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede cambiar el video de Bilibili.");
        return;
      }
      const parsedVideo = parseBilibiliVideoId(videoId);
      if (!parsedVideo) {
        setNotice("Pega un enlace válido de un video de Bilibili.");
        return;
      }
      void publish("bilibili:set-video", {
        videoId: `${parsedVideo.kind}:${parsedVideo.value}`,
      });
    },
    [publish],
  );

  const setTikTokVideo = useCallback(
    (value: string) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede cambiar el video de TikTok.");
        return;
      }
      const videoId = getTikTokVideoId(value);
      if (!videoId) {
        setNotice("Pega un enlace válido de un video de TikTok.");
        return;
      }
      void publish("tiktok:set-video", { videoId });
    },
    [publish],
  );

  const setFacebookUrl = useCallback(
    (value: string) => {
      const current = roomRef.current;
      if (!current || !canManageRoom(userIdRef.current, current)) {
        setNotice("Solo el Admin o un Sub-admin puede cambiar el video de Facebook.");
        return;
      }
      const normalizedUrl = normalizeFacebookVideoUrl(value);
      if (!normalizedUrl) {
        setNotice("Pega un enlace válido de un video o reel público de Facebook.");
        return;
      }
      void publish("facebook:set-video", { url: normalizedUrl });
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

  const notifyTyping = useCallback((isTyping: boolean) => {
    const channel = channelRef.current;
    if (!channel || clientRef.current?.connection.state !== "connected") return;

    if (stopTypingTimerRef.current) {
      clearTimeout(stopTypingTimerRef.current);
      stopTypingTimerRef.current = null;
    }

    if (!isTyping) {
      lastTypingSentAtRef.current = 0;
      void channel
        .publish("chat:typing", { userName: displayNameRef.current, isTyping: false })
        .catch(() => undefined);
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentAtRef.current >= 2000) {
      lastTypingSentAtRef.current = now;
      void channel
        .publish("chat:typing", { userName: displayNameRef.current, isTyping: true })
        .catch(() => undefined);
    }

    stopTypingTimerRef.current = setTimeout(() => {
      stopTypingTimerRef.current = null;
      lastTypingSentAtRef.current = 0;
      void channelRef.current
        ?.publish("chat:typing", { userName: displayNameRef.current, isTyping: false })
        .catch(() => undefined);
    }, 3000);
  }, []);

  const sendMessage = useCallback(
    (text: string, replyTo?: ChatReply, image?: string | null, gifUrl?: string | null) => {
      const trimmed = text.trim();
      const validImage = isValidImageDataUrl(image, MAX_CHAT_IMAGE_DATA_URL_LENGTH)
        ? image
        : undefined;
      const validGifUrl = isValidGifUrl(gifUrl) ? gifUrl.trim() : undefined;
      if ((!trimmed && !validImage && !validGifUrl) || trimmed.length > 500) return;

      notifyTyping(false);

      const cleanReply = sanitizeReply(replyTo);
      const current = roomRef.current;
      const payload: QueuedChatPayload = {
        id: crypto.randomUUID(),
        userName: displayNameRef.current,
        text: trimmed,
        ...(validImage ? { image: validImage } : {}),
        ...(validGifUrl ? { gifUrl: validGifUrl } : {}),
        timestamp: Date.now(),
        ...(cleanReply ? { replyTo: cleanReply } : {}),
      };

      if (current && userIdRef.current) {
        const optimistic: ChatMessage = {
          id: payload.id,
          userId: userIdRef.current,
          userName: payload.userName,
          ...(avatarRef.current ? { userAvatar: avatarRef.current } : {}),
          text: payload.text,
          ...(validImage ? { image: validImage } : {}),
          ...(validGifUrl ? { gifUrl: validGifUrl } : {}),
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
    [notifyTyping, updateRoom],
  );

  const updateAvatar = useCallback(
    (nextAvatar: string | null) => {
      const validAvatar = isValidImageDataUrl(nextAvatar, MAX_AVATAR_DATA_URL_LENGTH)
        ? nextAvatar
        : null;
      avatarRef.current = validAvatar;
      try {
        if (validAvatar) window.localStorage.setItem("daftrave-avatar", validAvatar);
        else window.localStorage.removeItem("daftrave-avatar");
      } catch {
        // ignore storage errors
      }

      const current = roomRef.current;
      if (current && userIdRef.current) {
        const existingSelf = presenceUsersRef.current.get(userIdRef.current);
        if (existingSelf) {
          presenceUsersRef.current.set(userIdRef.current, { ...existingSelf, avatar: validAvatar });
        }
        updateRoom({
          ...current,
          users: current.users.map((u) =>
            u.id === userIdRef.current ? { ...u, avatar: validAvatar } : u,
          ),
        });
      }

      const channel = channelRef.current;
      if (channel && clientRef.current?.connection.state === "connected") {
        const presencePayload: Record<string, string> = { name: displayNameRef.current };
        if (validAvatar) presencePayload.avatar = validAvatar;
        void channel.presence.update(presencePayload).catch(() => undefined);
      }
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

  const setScreenSignalHandler = useCallback(
    (handler: ((event: RoomSignalEvent) => void) | null) => {
      screenSignalHandlerRef.current = handler;
    },
    [],
  );

  const publishSignal = useCallback(
    (eventName: string, data: Record<string, unknown>) => {
      if (!eventName.startsWith("screen:")) return Promise.resolve(false);
      return publish(eventName, data);
    },
    [publish],
  );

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
    typingUsers,
    sendAction,
    startTikTokGame,
    submitTikTokVideo,
    playTikTokEntry,
    finishTikTokVideo,
    voteTikTokAuthor,
    closeTikTokPoll,
    endTikTokGame,
    startCompetition,
    voteCompetition,
    endCompetition,
    addVideo,
    selectVideo,
    removeVideo,
    setCrunchyrollUrl,
    setBilibiliVideo,
    setTikTokVideo,
    setFacebookUrl,
    setSubAdmin,
    transferHost,
    playNextVideo,
    moveVideo,
    sendMessage,
    notifyTyping,
    updateAvatar,
    requestSync,
    reconnect,
    leaveRoom,
    publishSignal,
    setScreenSignalHandler,
  };
}
