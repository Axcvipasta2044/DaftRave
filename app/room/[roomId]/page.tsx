"use client";

import Link from "next/link";
import { AlertCircle, ArrowRight, Loader2, MonitorOff, MonitorUp, Radio, RefreshCw, X } from "lucide-react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChatPanel } from "@/components/Chat/ChatPanel";
import { CompetitionPanel } from "@/components/Competition/CompetitionPanel";
import { TikTokGamePanel } from "@/components/TikTok/TikTokGamePanel";
import { Playlist } from "@/components/Playlist/Playlist";
import { BilibiliPanel } from "@/components/Player/BilibiliPanel";
import { CrunchyrollPanel } from "@/components/Player/CrunchyrollPanel";
import { FacebookPanel } from "@/components/Player/FacebookPanel";
import { ScreenSharePanel } from "@/components/Player/ScreenSharePanel";
import { TikTokPlayer } from "@/components/Player/TikTokPlayer";
import { YouTubePlayer } from "@/components/Player/YouTubePlayer";
import { RoomHeader } from "@/components/RoomHeader";
import { UserList } from "@/components/UserList/UserList";
import { useMobileKeyboard } from "@/hooks/useMobileKeyboard";
import { useNativeVideo } from "@/hooks/useNativeVideo";
import { useRoom } from "@/hooks/useRoom";
import { useScreenShare } from "@/hooks/useScreenShare";
import { takeCachedRoom } from "@/lib/realtime/client";
import { isValidRoomId } from "@/lib/room-validation";

export default function RoomPage() {
  const params = useParams<{ roomId: string }>();
  const router = useRouter();
  const roomId = (params.roomId ?? "").toUpperCase();
  const validRoomId = isValidRoomId(roomId);

  const [hydrated, setHydrated] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState("");
  const [chatFocused, setChatFocused] = useState(false);
  const [mobileChatMode, setMobileChatMode] = useState(false);
  const [backExitHint, setBackExitHint] = useState(false);
  const [nativeToast, setNativeToast] = useState("");
  const nativeToastTimerRef = useRef<number | null>(null);
  const pendingNativePickRef = useRef<
    | { platform: "youtube"; videoId: string }
    | { platform: "facebook"; url: string }
    | { platform: "tiktok"; videoId: string }
    | null
  >(null);
  const liveTimeRef = useRef<(() => number | null) | null>(null);
  const chatFocusedRef = useRef(false);
  const mobileChatModeRef = useRef(false);
  const keyboardOpenRef = useRef(false);
  const exitArmedRef = useRef(false);
  const exitingRef = useRef(false);
  const backTimerRef = useRef<number | null>(null);
  const leaveRef = useRef<() => void>(() => undefined);

  const handleKeyboardDismissed = useCallback(() => {
    setChatFocused(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const { keyboardOpen, viewportHeight, viewportOffsetTop } = useMobileKeyboard(
    chatFocused,
    handleKeyboardDismissed,
  );

  useEffect(() => {
    const cached = validRoomId ? takeCachedRoom(roomId) : undefined;
    const storedName = window.localStorage.getItem("daftrave-name")?.trim() ?? "";
    const cachedName =
      cached?.snapshot.users.find((user) => user.id === cached.userId)?.name?.trim() ?? "";
    const resolved = storedName || cachedName;

    if (resolved) {
      setDisplayName(resolved.slice(0, 24));
      setNameInput(resolved.slice(0, 24));
    } else if (cached?.hostCredential) {
      setDisplayName("Anfitrión");
    }
    setHydrated(true);
  }, [roomId, validRoomId]);

  const getLiveTime = useCallback(() => liveTimeRef.current?.() ?? null, []);

  const {
    room,
    userId,
    connectionStatus,
    fatalError,
    notice,
    sync,
    typingUsers,
    sendAction,
    startCompetition,
    voteCompetition,
    endCompetition,
    startTikTokGame,
    submitTikTokVideo,
    playTikTokEntry,
    finishTikTokVideo,
    voteTikTokAuthor,
    closeTikTokPoll,
    endTikTokGame,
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
  } = useRoom(roomId, hydrated ? displayName : undefined, getLiveTime);

  const screenShare = useScreenShare({
    userId,
    userName: displayName || "Invitado",
    connected: connectionStatus === "connected",
    publishSignal,
    setScreenSignalHandler,
  });

  const showNativeToast = useCallback((message: string) => {
    setNativeToast(message);
    if (nativeToastTimerRef.current !== null) {
      window.clearTimeout(nativeToastTimerRef.current);
    }
    nativeToastTimerRef.current = window.setTimeout(() => {
      setNativeToast("");
      nativeToastTimerRef.current = null;
    }, 3200);
  }, []);

  const applyNativePick = useCallback(
    (
      pick:
        | { platform: "youtube"; videoId: string }
        | { platform: "facebook"; url: string }
        | { platform: "tiktok"; videoId: string },
    ) => {
      if (pick.platform === "youtube") {
        if (!room?.videoId && (room?.hostId === userId || (room?.subAdminIds ?? []).includes(userId))) {
          selectVideo(pick.videoId, true);
          showNativeToast("Video de YouTube puesto en la sala");
        } else {
          addVideo(pick.videoId);
          showNativeToast("Video añadido a la playlist");
        }
      } else if (pick.platform === "tiktok") {
        setTikTokVideo(pick.videoId);
        showNativeToast("TikTok puesto en la sala");
      } else {
        setFacebookUrl(pick.url);
        showNativeToast("Video de Facebook puesto en la sala");
      }
    },
    [addVideo, room?.hostId, room?.subAdminIds, room?.videoId, selectVideo, setFacebookUrl, setTikTokVideo, showNativeToast, userId],
  );

  const handlePickNativeYouTube = useCallback(
    (videoId: string) => {
      if (connectionStatus !== "connected" || !room) {
        pendingNativePickRef.current = { platform: "youtube", videoId };
        showNativeToast("Añadiendo video a la playlist…");
        return;
      }
      applyNativePick({ platform: "youtube", videoId });
    },
    [applyNativePick, connectionStatus, room, showNativeToast],
  );

  const handlePickNativeFacebook = useCallback(
    (url: string) => {
      if (connectionStatus !== "connected" || !room) {
        pendingNativePickRef.current = { platform: "facebook", url };
        showNativeToast("Enviando video de Facebook a la sala…");
        return;
      }
      applyNativePick({ platform: "facebook", url });
    },
    [applyNativePick, connectionStatus, room, showNativeToast],
  );

  const handlePickNativeTikTok = useCallback(
    (videoId: string) => {
      if (connectionStatus !== "connected" || !room) {
        pendingNativePickRef.current = { platform: "tiktok", videoId };
        showNativeToast("Enviando TikTok a la sala…");
        return;
      }
      applyNativePick({ platform: "tiktok", videoId });
    },
    [applyNativePick, connectionStatus, room, showNativeToast],
  );

  useEffect(() => {
    if (connectionStatus !== "connected" || !room || !pendingNativePickRef.current) return;
    const pending = pendingNativePickRef.current;
    pendingNativePickRef.current = null;
    applyNativePick(pending);
  }, [applyNativePick, connectionStatus, room]);

  const nativeVideo = useNativeVideo({
    sync,
    canControl: Boolean(
      room && (room.hostId === userId || (room.subAdminIds ?? []).includes(userId)),
    ),
    onAction: sendAction,
    onPickYouTube: handlePickNativeYouTube,
    onPickFacebook: handlePickNativeFacebook,
    onPickTikTok: handlePickNativeTikTok,
  });

  // Reset native synced player when switching to a different video/room platform.
  const prevMediaKeyRef = useRef<string | null>(null);
  const currentMediaKey = room
    ? `${room.platform}:${room.videoId ?? ""}:${room.facebookUrl ?? ""}`
    : null;
  useEffect(() => {
    if (!currentMediaKey) return;
    if (
      prevMediaKeyRef.current !== null &&
      prevMediaKeyRef.current !== currentMediaKey &&
      nativeVideo.playerActive
    ) {
      nativeVideo.closeSyncedPlayer();
    }
    prevMediaKeyRef.current = currentMediaKey;
  }, [currentMediaKey, nativeVideo]);

  // Sync screen-share room session with the daftRave browser extension immediately upon entering
  // the room (or starting a screen share in any room) using the exact same identity.
  useEffect(() => {
    if (typeof window === "undefined" || !room?.roomId) return;
    const shouldSyncFloatingChat = room.platform === "screen" || screenShare.isSharing;
    if (!shouldSyncFloatingChat) return;

    const sendSession = () => {
      const cached = takeCachedRoom(room.roomId);
      const resolvedUserId = cached?.userId || userId || null;
      const resolvedName = displayName || "Invitado";

      document.documentElement.dataset.daftraveRoomId = room.roomId;
      document.documentElement.dataset.daftravePlatform = "screen";
      if (resolvedUserId) {
        document.documentElement.dataset.daftraveUserId = resolvedUserId;
      }

      window.postMessage(
        {
          type: "DAFTRIVE_SYNC_SESSION",
          session: {
            roomId: room.roomId,
            userId: resolvedUserId,
            hostCredential: cached?.hostCredential || null,
            displayName: resolvedName,
            platform: "screen",
          },
        },
        "*",
      );
    };

    const handleExtensionReady = (event: MessageEvent) => {
      if (event.source === window && event.data?.type === "DAFTRIVE_EXTENSION_READY") {
        sendSession();
      }
    };

    window.addEventListener("message", handleExtensionReady);
    sendSession();
    window.postMessage({ type: "DAFTRIVE_EXTENSION_PING" }, "*");

    return () => {
      window.removeEventListener("message", handleExtensionReady);
    };
  }, [room?.platform, room?.roomId, screenShare.isSharing, userId, displayName]);

  function submitGuestName(event: FormEvent) {
    event.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNameError("Escribe tu nombre para que tus amigos sepan quién eres.");
      return;
    }
    if (trimmed.length > 24) {
      setNameError("Tu nombre debe tener 24 caracteres o menos.");
      return;
    }
    window.localStorage.setItem("daftrave-name", trimmed);
    setNameError("");
    setDisplayName(trimmed);
  }

  function leave() {
    exitingRef.current = true;
    setBackExitHint(false);
    if (backTimerRef.current !== null) {
      window.clearTimeout(backTimerRef.current);
      backTimerRef.current = null;
    }
    window.postMessage({ type: "DAFTRIVE_CLEAR_SESSION" }, "*");
    screenShare.stopSharing(true);
    leaveRoom();
    router.push("/");
  }

  const handleChatFocusChange = useCallback((focused: boolean) => {
    setChatFocused(focused);
    if (focused && typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileChatMode(true);
    }
  }, []);

  const exitMobileChatMode = useCallback(() => {
    setMobileChatMode(false);
    handleKeyboardDismissed();
  }, [handleKeyboardDismissed]);

  chatFocusedRef.current = chatFocused;
  mobileChatModeRef.current = mobileChatMode;
  keyboardOpenRef.current = keyboardOpen;
  leaveRef.current = leave;

  // Mobile/Android Back guard (YT Live style):
  // 1st Back while keyboard is open: dismiss ONLY the keyboard, staying in pinned Video + Chat mode.
  // Next Back while in pinned Video + Chat mode: exit chat mode back to full room view (still in room).
  // Next Back outside chat mode: toast confirmation; pressing Back again within 2.5s leaves the room.
  useEffect(() => {
    if (!validRoomId || !room?.roomId || typeof window === "undefined") return;

    const guardState = { daftraveRoomGuard: room.roomId };
    if (window.history.state?.daftraveRoomGuard !== room.roomId) {
      window.history.pushState(guardState, "", window.location.href);
    }

    const handlePopState = () => {
      if (exitingRef.current) return;

      if (keyboardOpenRef.current || chatFocusedRef.current) {
        exitArmedRef.current = false;
        setBackExitHint(false);
        handleKeyboardDismissed();
        window.history.pushState(guardState, "", window.location.href);
        return;
      }

      if (mobileChatModeRef.current) {
        exitArmedRef.current = false;
        setBackExitHint(false);
        setMobileChatMode(false);
        window.history.pushState(guardState, "", window.location.href);
        return;
      }

      if (exitArmedRef.current) {
        if (backTimerRef.current !== null) {
          window.clearTimeout(backTimerRef.current);
          backTimerRef.current = null;
        }
        exitArmedRef.current = false;
        setBackExitHint(false);
        leaveRef.current();
        return;
      }

      exitArmedRef.current = true;
      setBackExitHint(true);
      window.history.pushState(guardState, "", window.location.href);

      if (backTimerRef.current !== null) {
        window.clearTimeout(backTimerRef.current);
      }
      backTimerRef.current = window.setTimeout(() => {
        exitArmedRef.current = false;
        setBackExitHint(false);
        backTimerRef.current = null;
      }, 2500);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (backTimerRef.current !== null) {
        window.clearTimeout(backTimerRef.current);
        backTimerRef.current = null;
      }
    };
  }, [validRoomId, room?.roomId, handleKeyboardDismissed]);

  if (!validRoomId) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
        <div className="panel w-full max-w-md p-6 text-center sm:p-7">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-rose-400/10 text-rose-300">
            <AlertCircle size={20} />
          </span>
          <h1 className="mt-4 text-lg font-semibold">Código de sala no válido</h1>
          <p className="mt-2 text-sm text-muted">
            Revisa el enlace o pide a tu amigo que te comparta de nuevo la invitación.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-lg bg-blue px-4 py-2.5 text-sm font-medium hover:bg-blue-bright"
          >
            Volver al inicio
          </Link>
        </div>
      </main>
    );
  }

  if (hydrated && !displayName && !room) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
        <div className="panel w-full max-w-md p-6 sm:p-7">
          <div className="flex items-center gap-2.5 text-base font-bold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue/15 text-blue-bright">
              <Radio size={17} />
            </span>
            daft<span className="-ml-2 text-blue-bright">Rave</span>
          </div>
          <h1 className="mt-5 text-lg font-semibold">Únete a la sala {roomId}</h1>
          <p className="mt-1 text-sm text-muted">Elige un nombre para aparecer en el chat y en la sala.</p>
          <form onSubmit={submitGuestName} className="mt-5">
            <label htmlFor="guest-name" className="block text-xs font-medium text-[#cbd6e5]">
              Tu nombre
            </label>
            <input
              id="guest-name"
              autoFocus
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              maxLength={24}
              placeholder="¿Cómo te llamas?"
              className="mt-2 h-11 w-full rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
            />
            {nameError && (
              <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-xs text-rose-200">
                {nameError}
              </p>
            )}
            <button
              type="submit"
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue text-sm font-semibold text-white transition hover:bg-blue-bright"
            >
              Entrar a la sala <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </main>
    );
  }

  if (!room) {
    const isFatal = Boolean(fatalError);
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4 text-white">
        <div className="panel w-full max-w-md p-6 text-center sm:p-7">
          <span
            className={`mx-auto grid h-11 w-11 place-items-center rounded-full ${
              isFatal ? "bg-rose-400/10 text-rose-300" : "bg-blue/15 text-blue-bright"
            }`}
          >
            {isFatal ? <AlertCircle size={20} /> : <Loader2 size={20} className="animate-spin" />}
          </span>
          <h1 className="mt-4 text-lg font-semibold">
            {isFatal ? "No se pudo entrar" : "Conectando con la sala…"}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {fatalError || notice || "Esperando respuesta de la sala. Esto puede tardar unos segundos si la red está lenta."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {(isFatal || notice) && (
              <button
                type="button"
                onClick={reconnect}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-bright"
              >
                <RefreshCw size={14} /> Reintentar
              </button>
            )}
            {isFatal && (
              <Link
                href="/"
                className="inline-flex rounded-lg border border-[#31435b] px-4 py-2.5 text-sm font-medium text-[#e1e9f4] transition hover:border-blue/70 hover:bg-blue/5"
              >
                Volver al inicio
              </Link>
            )}
          </div>
        </div>
      </main>
    );
  }

  const isAdmin = room.hostId === userId;
  const isSubAdmin = !isAdmin && (room.subAdminIds ?? []).includes(userId);
  const canManage = isAdmin || isSubAdmin;
  const isCrunchyroll = room.platform === "crunchyroll";
  const isBilibili = room.platform === "bilibili";
  const isTikTok = room.platform === "tiktok";
  const isFacebook = room.platform === "facebook";
  const isScreenRoom = room.platform === "screen";
  const activeTikTokPoll = room.tiktokGame?.entries.find(
    (entry) => entry.id === room.tiktokGame?.currentEntryId,
  );
  const activeCompetitionPoll =
    room.platform === "youtube" &&
    room.competition?.status === "active" &&
    room.videoId
      ? room.competition.entries.find(
          (entry) =>
            entry.videoId === room.videoId &&
            entry.votes[userId] === undefined,
        )
      : undefined;
  const bannerMessage = fatalError || notice;
  const splitActive = keyboardOpen || mobileChatMode;
  const keyboardSplitStyle =
    keyboardOpen && viewportHeight > 0
      ? { top: `${viewportOffsetTop}px`, height: `${viewportHeight}px` }
      : undefined;

  return (
    <main className="room-page min-h-[100dvh] w-full overflow-x-clip bg-ink pb-[env(safe-area-inset-bottom)] text-white">
      <RoomHeader
        roomName={room.name}
        roomId={room.roomId}
        connectionStatus={connectionStatus}
        onReconnect={reconnect}
        onLeave={leave}
      />
      <div className="room-content mx-auto grid max-w-[1600px] grid-cols-1 gap-2 sm:gap-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div
          style={keyboardSplitStyle}
          className={
            splitActive
              ? `mobile-watch-layout fixed inset-x-0 z-40 flex flex-col gap-1 bg-ink p-1 lg:static lg:contents ${
                  keyboardOpen ? "" : "inset-y-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
                }`
              : "mobile-watch-layout flex flex-col lg:contents"
          }
        >
          <div
            className={`mobile-player-area min-w-0 lg:col-start-1 lg:row-start-1 ${
              splitActive ? "shrink-0 space-y-1 lg:space-y-3" : "space-y-2 lg:space-y-3"
            }`}
          >
            {mobileChatMode && !keyboardOpen && (
              <div className="flex items-center justify-between px-1.5 py-0.5 lg:hidden">
                <div className="min-w-0">
                  <span className="truncate text-xs font-semibold text-white">{room.name}</span>
                  <span className="ml-2 text-[11px] text-muted">{room.users.length} en sala</span>
                </div>
                <button
                  type="button"
                  onClick={exitMobileChatMode}
                  aria-label="Ver lista y opciones de la sala"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#263448] bg-[#0b1018] px-2.5 py-1 text-[11px] font-medium text-[#cbd6e5] transition hover:text-white"
                >
                  <X size={12} /> Ver sala
                </button>
              </div>
            )}
            {!splitActive && (
              <div className="flex items-center justify-between px-1 sm:hidden">
                <div className="min-w-0">
                  <h1 className="truncate text-sm font-semibold">{room.name}</h1>
                  <p className="mt-0.5 text-xs text-muted">Sala {room.roomId}</p>
                </div>
                <span className="shrink-0 text-xs text-muted">{room.users.length} conectados</span>
              </div>
            )}
            {bannerMessage && (
              <div
                role="alert"
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-xs ${
                  fatalError
                    ? "border-rose-400/25 bg-rose-400/10 text-rose-200"
                    : "border-amber-400/25 bg-amber-400/10 text-amber-100"
                }`}
              >
                <span className="truncate">{bannerMessage}</span>
                {connectionStatus !== "connected" && (
                  <button
                    type="button"
                    onClick={reconnect}
                    className="shrink-0 rounded border border-current/30 px-2 py-0.5 text-[11px] font-medium hover:bg-white/5"
                  >
                    Reintentar
                  </button>
                )}
              </div>
            )}
            {!splitActive && (
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-medium text-[#cbd6e5]">
                  {isCrunchyroll
                    ? "Sincronización Crunchyroll"
                    : isBilibili
                      ? "Bilibili"
                      : isTikTok
                        ? "TikTok"
                        : isFacebook
                          ? "Facebook"
                          : isScreenRoom
                            ? "Pantalla compartida"
                            : "Ahora en reproducción"}
                </h2>
                <div className="flex items-center gap-2 sm:gap-3">
                  {nativeVideo.supported && (
                    <button
                      type="button"
                      onClick={() =>
                        nativeVideo.openVideoPicker(
                          isFacebook ? "facebook" : isTikTok ? "tiktok" : "youtube",
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                    >
                      Explorar {isFacebook ? "FB" : isTikTok ? "TikTok" : "YT"}
                    </button>
                  )}
                  {screenShare.isSupported && (
                    <button
                      type="button"
                      onClick={() => {
                        if (screenShare.isSharing) screenShare.stopSharing(true);
                        else void screenShare.startSharing();
                      }}
                      disabled={
                        connectionStatus !== "connected" ||
                        (Boolean(screenShare.activeSharer) && !screenShare.isSharing)
                      }
                      title={
                        screenShare.activeSharer && !screenShare.isSharing
                          ? `${screenShare.activeSharer.name} ya está compartiendo pantalla`
                          : "Compartir pantalla con la sala"
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        screenShare.isSharing
                          ? "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                          : "border-[#263448] bg-[#0b1018] text-[#dce4ef] hover:border-blue/70 hover:text-white"
                      }`}
                    >
                      {screenShare.isSharing ? (
                        <>
                          <MonitorOff size={13} /> Dejar de compartir
                        </>
                      ) : (
                        <>
                          <MonitorUp size={13} className="text-blue-bright" />
                          <span className="hidden sm:inline">Compartir pantalla</span>
                          <span className="sm:hidden">Pantalla</span>
                        </>
                      )}
                    </button>
                  )}
                  {room.platform === "youtube" && (
                    <a href="#playlist" className="text-xs text-blue-bright hover:text-white">
                      Cola ({room.playlist.length})
                    </a>
                  )}
                  {isTikTok && (
                    <a
                      href="#tiktok-game"
                      className="rounded-full border border-blue/40 bg-blue/10 px-3 py-1.5 text-xs font-semibold text-blue-bright transition hover:border-blue/70 hover:bg-blue/20"
                    >
                      TikTok · Juegos
                    </a>
                  )}
                </div>
              </div>
            )}
            {screenShare.error && !screenShare.activeSharer && (
              <p
                role="alert"
                className="rounded-lg border border-rose-400/25 bg-rose-400/10 px-3 py-1.5 text-xs text-rose-200"
              >
                {screenShare.error}
              </p>
            )}
            {screenShare.activeSharer && (
              <ScreenSharePanel
                sharer={screenShare.activeSharer}
                isSelf={screenShare.isSharing}
                stream={screenShare.stream}
                status={screenShare.status}
                viewerCount={screenShare.viewerCount}
                error={screenShare.error}
                compact={keyboardOpen}
                onStop={() => screenShare.stopSharing(true)}
                onRetry={screenShare.retryViewing}
              />
            )}
            {isScreenRoom ? (
              !screenShare.activeSharer && (
                <div className="panel flex aspect-video flex-col items-center justify-center gap-3 p-6 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300">
                    <MonitorUp size={26} />
                  </span>
                  <h3 className="text-base font-semibold text-white">
                    Sala lista para compartir pantalla
                  </h3>
                  <p className="max-w-sm text-xs leading-5 text-muted">
                    {screenShare.isSupported
                      ? "Pulsa el botón para transmitir tu pantalla, pestaña o ventana (con audio opcional) a todos en la sala."
                      : "Tu navegador no permite iniciar la transmisión de pantalla desde la web, pero sí puedes ver cuando alguien más comparta desde PC."}
                  </p>
                  {screenShare.isSupported && (
                    <button
                      type="button"
                      disabled={connectionStatus !== "connected"}
                      onClick={() => void screenShare.startSharing()}
                      className="mt-1 inline-flex h-11 items-center gap-2 rounded-lg bg-cyan-600 px-5 text-sm font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
                    >
                      <MonitorUp size={17} /> Compartir mi pantalla
                    </button>
                  )}
                </div>
              )
            ) : isCrunchyroll ? (
              <CrunchyrollPanel
                roomId={room.roomId}
                crunchyrollUrl={room.crunchyrollUrl ?? null}
                canManage={canManage}
                compact={keyboardOpen}
                initialTime={room.currentTime}
                initialPlaying={room.isPlaying}
                sync={sync}
                onAction={sendAction}
                onChangeUrl={setCrunchyrollUrl}
                onRequestSync={!isAdmin ? requestSync : undefined}
                liveTimeRef={liveTimeRef}
              />
            ) : isBilibili ? (
              <BilibiliPanel
                videoId={room.bilibiliVideoId ?? null}
                canManage={canManage}
                compact={keyboardOpen}
                onChangeVideo={setBilibiliVideo}
              />
            ) : isTikTok ? (
              <TikTokPlayer
                videoId={room.tiktokVideoId ?? null}
                canManage={canManage}
                onChangeVideo={setTikTokVideo}
                onOpenFeed={
                  nativeVideo.supported ? () => nativeVideo.openVideoPicker("tiktok") : undefined
                }
              />
            ) : isFacebook ? (
              <FacebookPanel
                videoUrl={room.facebookUrl ?? null}
                canManage={canManage}
                compact={keyboardOpen}
                onChangeVideo={setFacebookUrl}
                onOpenNativePlayer={
                  nativeVideo.supported
                    ? (url) =>
                        nativeVideo.openSyncedPlayer(
                          "facebook",
                          url,
                          room.currentTime || 0,
                          room.isPlaying,
                        )
                    : undefined
                }
              />
            ) : (
              <YouTubePlayer
                videoId={room.videoId}
                sync={sync}
                compact={keyboardOpen}
                hasNextVideo={room.playlist.length > 0}
                canControl={canManage}
                onAction={sendAction}
                onOpenNativePlayer={
                  nativeVideo.supported
                    ? (videoId) =>
                        nativeVideo.openSyncedPlayer(
                          "youtube",
                          `https://m.youtube.com/watch?v=${videoId}`,
                          room.currentTime || 0,
                          room.isPlaying,
                        )
                    : undefined
                }
                onEnded={canManage ? playNextVideo : undefined}
                onNextVideo={canManage ? playNextVideo : undefined}
                onRequestSync={!isAdmin ? requestSync : undefined}
                liveTimeRef={liveTimeRef}
              />
            )}
          </div>

          <div
            className={`mobile-chat-area min-w-0 lg:sticky lg:top-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-[calc(100vh-112px)] ${
              splitActive ? "min-h-0 flex-1" : ""
            }`}
          >
            <ChatPanel
              messages={room.messages}
              users={room.users}
              currentUserId={userId}
              connectionStatus={connectionStatus}
              typingUsers={typingUsers}
              compact={splitActive}
              onInputFocusChange={handleChatFocusChange}
              onTypingChange={notifyTyping}
              tiktokPoll={
                isTikTok && room.tiktokGame && activeTikTokPoll
                  ? {
                      game: room.tiktokGame,
                      entry: activeTikTokPoll,
                      isAdmin,
                      onVote: voteTikTokAuthor,
                    }
                  : undefined
              }
              competitionPoll={
                activeCompetitionPoll
                  ? {
                      entry: activeCompetitionPoll,
                      canVote: connectionStatus === "connected",
                      onVote: voteCompetition,
                    }
                  : undefined
              }
              onSend={sendMessage}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
          {room.platform === "youtube" && (
            <>
              <CompetitionPanel
                competition={room.competition}
                currentUserId={userId}
                isAdmin={isAdmin}
                canVote={connectionStatus === "connected"}
                onStart={startCompetition}
                onVote={voteCompetition}
                onEnd={endCompetition}
              />
              <Playlist
                videos={room.playlist}
                currentVideoId={room.videoId}
                canManage={canManage}
                onAdd={addVideo}
                onSelect={selectVideo}
                onMove={moveVideo}
                onRemove={removeVideo}
              />
            </>
          )}
          {isTikTok && (
            <TikTokGamePanel
              game={room.tiktokGame}
              users={room.users}
              currentUserId={userId}
              isAdmin={isAdmin}
              canManage={canManage}
              onStart={startTikTokGame}
              onSubmit={submitTikTokVideo}
              onPlay={playTikTokEntry}
              onVideoEnded={finishTikTokVideo}
              onClosePoll={closeTikTokPoll}
              onEnd={endTikTokGame}
            />
          )}
          <UserList
            users={room.users}
            currentUserId={userId}
            isAdmin={isAdmin}
            onTransferAdmin={transferHost}
            onToggleSubAdmin={setSubAdmin}
            onUpdateAvatar={updateAvatar}
          />
        </div>
      </div>
      {nativeToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-50 flex justify-center px-4"
        >
          <span className="rounded-full border border-emerald-400/35 bg-[#0b1018]/95 px-4 py-2 text-xs font-medium text-emerald-200 shadow-lg">
            {nativeToast}
          </span>
        </div>
      )}
      {backExitHint && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-4"
        >
          <span className="rounded-full border border-[#263448] bg-[#0b1018]/95 px-4 py-2 text-xs font-medium text-white shadow-lg">
            Presiona atrás otra vez para salir de la sala
          </span>
        </div>
      )}
    </main>
  );
}
