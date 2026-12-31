"use client";

import {
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import { loadYouTubeApi, type YouTubePlayer as YouTubePlayerApi } from "@/lib/youtube";
import type { PlaybackSync } from "@/types";

const SYNC_DRIFT_TOLERANCE_SECONDS = 2.5;

interface YouTubePlayerProps {
  videoId: string | null;
  sync: PlaybackSync | null;
  compact?: boolean;
  hasNextVideo?: boolean;
  canControl?: boolean;
  onAction: (type: PlaybackSync["type"], currentTime: number) => void;
  onEnded?: () => void;
  onNextVideo?: () => void;
  onRequestSync?: () => void;
  onOpenNativePlayer?: (videoId: string) => void;
  liveTimeRef?: MutableRefObject<(() => number | null) | null>;
}

export function YouTubePlayer({
  videoId,
  sync,
  compact = false,
  hasNextVideo = false,
  canControl = false,
  onAction,
  onEnded,
  onNextVideo,
  onRequestSync,
  onOpenNativePlayer,
  liveTimeRef,
}: YouTubePlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const videoViewportRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayerApi | null>(null);
  const videoIdRef = useRef(videoId);
  const loadedVideoIdRef = useRef<string | null>(null);
  const endedHandledForRef = useRef<string | null>(null);
  const autoOpenedNativeForRef = useRef<string | null>(null);
  const onOpenNativePlayerRef = useRef(onOpenNativePlayer);
  onOpenNativePlayerRef.current = onOpenNativePlayer;
  const justLoadedAtRef = useRef(0);
  const syncRef = useRef(sync);
  const onActionRef = useRef(onAction);
  const onEndedRef = useRef(onEnded);
  const canControlRef = useRef(canControl);
  const suppressUntilRef = useRef(0);
  const lastEmittedStateRef = useRef<"play" | "pause" | null>(null);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [playerError, setPlayerError] = useState<number | null>(null);
  const [apiError, setApiError] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");

  videoIdRef.current = videoId;
  syncRef.current = sync;
  onActionRef.current = onAction;
  onEndedRef.current = onEnded;
  canControlRef.current = canControl;

  const applySync = useCallback((state: PlaybackSync | null) => {
    const player = playerRef.current;
    if (!player || !state) return;
    suppressUntilRef.current = Date.now() + 1200;
    lastEmittedStateRef.current = state.isPlaying ? "play" : "pause";

    const latencySeconds = state.isPlaying
      ? Math.min(30, Math.max(0, (Date.now() - state.sentAt) / 1000))
      : 0;
    const targetTime = Math.max(0, state.currentTime + latencySeconds);
    const actualTime = player.getCurrentTime() || 0;

    if (
      state.type === "seek" ||
      Math.abs(actualTime - targetTime) > SYNC_DRIFT_TOLERANCE_SECONDS
    ) {
      player.seekTo(targetTime, true);
      setCurrentTime(targetTime);
    }
    if (state.isPlaying) {
      player.playVideo();
    } else {
      player.pauseVideo();
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    void loadYouTubeApi()
      .then(() => {
        if (disposed || !mountRef.current || !window.YT) return;
        const initialVideoId = videoIdRef.current;
        loadedVideoIdRef.current = initialVideoId;
        suppressUntilRef.current = Date.now() + 1400;

        playerRef.current = new window.YT.Player(mountRef.current, {
          width: "100%",
          height: "100%",
          videoId: initialVideoId ?? undefined,
          playerVars: {
            autoplay: 0,
            controls: 1,
            disablekb: canControlRef.current ? 0 : 1,
            fs: 1,
            modestbranding: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady: (event) => {
              if (disposed) return;
              const iframe = event.target.getIframe();
              iframe.allowFullscreen = true;
              iframe.setAttribute(
                "allow",
                "autoplay; encrypted-media; picture-in-picture; fullscreen",
              );
              setReady(true);
              setMuted(event.target.isMuted());
              if (liveTimeRef) {
                liveTimeRef.current = () => {
                  const player = playerRef.current;
                  if (!player) return null;
                  const time = player.getCurrentTime();
                  return Number.isFinite(time) ? time : null;
                };
              }
              applySync(syncRef.current);
            },
            onStateChange: (event) => {
              if (disposed || !window.YT) return;
              const isNowPlaying = event.data === window.YT.PlayerState.PLAYING;
              setPlaying(isNowPlaying);

              if (event.data === window.YT.PlayerState.ENDED) {
                lastEmittedStateRef.current = "pause";
                const finishedId = loadedVideoIdRef.current;
                if (finishedId && endedHandledForRef.current !== finishedId) {
                  endedHandledForRef.current = finishedId;
                  onEndedRef.current?.();
                }
                return;
              }

              // If a newly switched video cues while room expects autoplay, kick off playback cleanly.
              if (event.data === 5 && syncRef.current?.isPlaying) {
                suppressUntilRef.current = Date.now() + 1000;
                playerRef.current?.playVideo();
                return;
              }

              if (!canControlRef.current) return;
              if (Date.now() < suppressUntilRef.current) return;
              const player = playerRef.current;
              if (!player) return;

              if (isNowPlaying && lastEmittedStateRef.current !== "play") {
                lastEmittedStateRef.current = "play";
                onActionRef.current("play", player.getCurrentTime() || 0);
              } else if (
                event.data === window.YT.PlayerState.PAUSED &&
                lastEmittedStateRef.current !== "pause"
              ) {
                lastEmittedStateRef.current = "pause";
                onActionRef.current("pause", player.getCurrentTime() || 0);
              }
            },
            onError: (event) => {
              setPlayerError(event.data);
              const blockedId = loadedVideoIdRef.current ?? videoIdRef.current;
              const isRestricted = event.data === 101 || event.data === 150 || event.data === 100;
              if (
                isRestricted &&
                blockedId &&
                onOpenNativePlayerRef.current &&
                autoOpenedNativeForRef.current !== blockedId
              ) {
                autoOpenedNativeForRef.current = blockedId;
                onOpenNativePlayerRef.current(blockedId);
              }
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) setApiError(true);
      });

    return () => {
      disposed = true;
      if (liveTimeRef) liveTimeRef.current = null;
      playerRef.current?.destroy();
      playerRef.current = null;
      loadedVideoIdRef.current = null;
      endedHandledForRef.current = null;
      setReady(false);
    };
  }, [applySync, liveTimeRef, canControl]);

  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !videoId || videoId === loadedVideoIdRef.current) return;

    loadedVideoIdRef.current = videoId;
    endedHandledForRef.current = null;
    autoOpenedNativeForRef.current = null;
    justLoadedAtRef.current = Date.now();
    setPlayerError(null);
    setCurrentTime(0);
    setDuration(0);
    suppressUntilRef.current = Date.now() + 2000;

    const shouldPlay = syncRef.current ? syncRef.current.isPlaying : true;
    if (shouldPlay) {
      lastEmittedStateRef.current = "play";
      setPlaying(true);
      player.loadVideoById(videoId, 0);
    } else {
      lastEmittedStateRef.current = "pause";
      setPlaying(false);
      player.cueVideoById(videoId, 0);
    }
  }, [ready, videoId]);

  useEffect(() => {
    if (!ready || !sync) return;
    // Skip redundant seekTo(0) right after loadVideoById already started loading this exact video.
    if (
      sync.videoId &&
      sync.videoId === loadedVideoIdRef.current &&
      Date.now() - justLoadedAtRef.current < 1500
    ) {
      return;
    }
    applySync(sync);
  }, [ready, sync, applySync]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      setCurrentTime(player.getCurrentTime() || 0);
      setDuration(player.getDuration() || 0);
      setMuted(player.isMuted());
      if (window.YT) setPlaying(player.getPlayerState() === window.YT.PlayerState.PLAYING);
    }, 500);
    return () => window.clearInterval(timer);
  }, [ready]);

  function perform(type: PlaybackSync["type"], time?: number) {
    const player = playerRef.current;
    if (!player || !videoId) return;
    const now = player.getCurrentTime() || 0;
    const nextTime = time ?? now;
    suppressUntilRef.current = Date.now() + 1000;

    if (type === "play") {
      lastEmittedStateRef.current = "play";
      player.playVideo();
    } else if (type === "pause") {
      lastEmittedStateRef.current = "pause";
      player.pauseVideo();
    } else {
      player.seekTo(nextTime, true);
      setCurrentTime(nextTime);
    }
    onAction(type, nextTime);
  }

  function toggleMute() {
    const player = playerRef.current;
    if (!player) return;
    if (player.isMuted()) {
      player.unMute();
      setMuted(false);
    } else {
      player.mute();
      setMuted(true);
    }
  }

  function requestFullscreen() {
    const target = videoViewportRef.current;
    if (!target) return;

    setFullscreenError("");
    const webkitTarget = target as HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    const request = target.requestFullscreen
      ? target.requestFullscreen.bind(target)
      : webkitTarget.webkitRequestFullscreen?.bind(webkitTarget);
    if (!request) {
      setFullscreenError("Tu navegador no permite pantalla completa. Usa el botón del reproductor de YouTube.");
      return;
    }

    void Promise.resolve(request()).catch((error: unknown) => {
      console.error("Could not enter fullscreen:", error);
      setFullscreenError("No se pudo activar pantalla completa. Prueba el botón de YouTube.");
    });
  }

  useEffect(() => {
    function syncFullscreenState() {
      setFullscreenActive(document.fullscreenElement === videoViewportRef.current);
    }
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  function formatTime(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  }

  const displayedTime = scrubTime ?? currentTime;

  return (
    <div className="panel overflow-hidden">
      <div
        ref={videoViewportRef}
        data-youtube-viewport
        className={`relative bg-[#030508] ${
          compact ? "h-[min(34vh,176px)] w-full lg:h-auto lg:aspect-video" : "aspect-video"
        }`}
      >
        <div ref={mountRef} className="youtube-player-frame absolute inset-0" />
        {!videoId && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-[#030508]">
            <div className="text-center">
              <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-[#263448] bg-[#0b1018] text-blue-bright">
                <Play size={23} fill="currentColor" />
              </span>
              <p className="text-sm font-medium text-[#dce4ef]">Tu sala está lista</p>
              <p className="mt-1 text-xs text-muted">Añade un enlace de YouTube para empezar</p>
            </div>
          </div>
        )}
        {videoId && !ready && !apiError && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-[#030508] text-xs text-muted">
            Cargando reproductor…
          </div>
        )}
        {apiError && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-[#080b10] px-5 text-center">
            <div className="max-w-sm">
              <p className="text-sm font-semibold text-white">No se pudo cargar el reproductor de YouTube</p>
              <p className="mt-2 text-xs leading-5 text-muted">
                Revisa tu conexión o desactiva bloqueadores de scripts para youtube.com y recarga la página.
              </p>
            </div>
          </div>
        )}
        {videoId && playerError !== null && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-[#080b10] px-5 text-center">
            <div className="max-w-sm">
              <p className="text-sm font-semibold text-white">YouTube no permite reproducir este video aquí</p>
              <p className="mt-2 text-xs leading-5 text-muted">
                Puede estar bloqueado para reproducción insertada o no estar disponible. Prueba otro video o ábrelo directamente en YouTube.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {onOpenNativePlayer && (
                  <button
                    type="button"
                    onClick={() => onOpenNativePlayer(videoId)}
                    className="inline-flex rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
                  >
                    Reproducir nativo (sin bloqueo)
                  </button>
                )}
                <a
                  href={`https://www.youtube.com/watch?v=${videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex rounded-lg bg-blue px-3 py-2 text-xs font-medium text-white hover:bg-blue-bright"
                >
                  Abrir en YouTube
                </a>
                {onNextVideo && hasNextVideo && (
                  <button
                    type="button"
                    onClick={onNextVideo}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#31435b] px-3 py-2 text-xs font-medium text-[#dce4ef] hover:border-blue/70 hover:text-white"
                  >
                    <SkipForward size={13} /> Pasar al siguiente
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <div
        className={`items-center gap-2.5 border-t border-[#1c2838] px-3 py-3 sm:gap-3 sm:px-4 ${
          compact ? "hidden lg:flex" : "flex"
        }`}
      >
        {canControl && <button
          type="button"
          onClick={() => perform("seek", Math.max(0, currentTime - 10))}
          disabled={!videoId || !ready}
          aria-label="Retroceder 10 segundos"
          className="text-muted transition hover:text-white disabled:opacity-30"
        >
          <RotateCcw size={17} />
        </button>}
        {canControl && <button
          type="button"
          onClick={() => perform(playing ? "pause" : "play")}
          disabled={!videoId || !ready}
          aria-label={playing ? "Pausar" : "Reproducir"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blue text-white transition hover:bg-blue-bright disabled:opacity-40"
        >
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
        </button>}
        {canControl && <button
          type="button"
          onClick={() => perform("seek", Math.min(duration || currentTime + 10, currentTime + 10))}
          disabled={!videoId || !ready}
          aria-label="Avanzar 10 segundos"
          className="text-muted transition hover:text-white disabled:opacity-30"
        >
          <RotateCw size={17} />
        </button>}
        {onNextVideo && hasNextVideo && (
          <button
            type="button"
            onClick={onNextVideo}
            disabled={!ready}
            title="Siguiente video de la cola"
            aria-label="Siguiente video de la cola"
            className="text-muted transition hover:text-blue-bright disabled:opacity-30"
          >
            <SkipForward size={17} />
          </button>
        )}
        <span className="ml-1 min-w-[74px] text-[11px] tabular-nums text-muted">
          {formatTime(displayedTime)} / {formatTime(duration)}
        </span>
        {canControl && <input
          type="range"
          min={0}
          max={duration > 0 ? Math.floor(duration) : 0}
          step={1}
          value={Math.min(Math.floor(displayedTime), duration > 0 ? Math.floor(duration) : 0)}
          disabled={!videoId || !ready || duration <= 0}
          aria-label="Progreso del video"
          onChange={(event) => setScrubTime(Number(event.target.value))}
          onMouseUp={(event) => {
            const target = Number(event.currentTarget.value);
            setScrubTime(null);
            perform("seek", target);
          }}
          onTouchEnd={(event) => {
            const target = Number(event.currentTarget.value);
            setScrubTime(null);
            perform("seek", target);
          }}
          onKeyUp={(event) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
              const target = Number(event.currentTarget.value);
              setScrubTime(null);
              perform("seek", target);
            }
          }}
          className="hidden h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#202b39] accent-blue disabled:cursor-default disabled:opacity-40 sm:block"
        />}
        {!canControl && (
          <span className="ml-auto hidden text-[10px] text-muted sm:inline">
            Solo Admin o Sub-admin controla el video
          </span>
        )}
        <div className="ml-auto flex items-center gap-2.5 sm:ml-0">
          {onRequestSync && (
            <button
              type="button"
              onClick={onRequestSync}
              disabled={!videoId || !ready}
              title="Sincronizar con el anfitrión"
              aria-label="Sincronizar con el anfitrión"
              className="flex items-center gap-1 rounded-md border border-[#263448] px-2 py-1 text-[11px] text-[#cbd6e5] transition hover:border-blue/70 hover:text-white disabled:opacity-30"
            >
              <RefreshCw size={12} />
              <span className="hidden md:inline">Sincronizar</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleMute}
            disabled={!videoId || !ready}
            aria-label={muted ? "Activar sonido" : "Silenciar"}
            className="text-muted transition hover:text-white disabled:opacity-30"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (fullscreenActive) {
                void document.exitFullscreen().catch((error: unknown) => {
                  console.error("Could not exit fullscreen:", error);
                });
              } else {
                requestFullscreen();
              }
            }}
            disabled={!videoId || !ready}
            aria-label={fullscreenActive ? "Salir de pantalla completa" : "Pantalla completa"}
            className="text-muted transition hover:text-white disabled:opacity-30"
          >
            {fullscreenActive ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
        {fullscreenError && (
          <p role="status" className="border-t border-[#1c2838] px-3 py-1.5 text-[10px] text-amber-200 sm:px-4">
            {fullscreenError}
          </p>
        )}
      </div>
    </div>
  );
}
