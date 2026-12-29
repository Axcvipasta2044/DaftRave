"use client";

import {
  Loader2,
  Maximize,
  MonitorOff,
  Pause,
  Play,
  RefreshCw,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ScreenSharer, ScreenShareStatus } from "@/hooks/useScreenShare";

interface ScreenSharePanelProps {
  sharer: ScreenSharer;
  isSelf: boolean;
  stream: MediaStream | null;
  status: ScreenShareStatus;
  viewerCount: number;
  error: string;
  compact?: boolean;
  onStop: () => void;
  onRetry: () => void;
}

export function ScreenSharePanel({
  sharer,
  isSelf,
  stream,
  status,
  viewerCount,
  error,
  compact = false,
  onStop,
  onRetry,
}: ScreenSharePanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(isSelf);
  const [paused, setPaused] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    setMuted(isSelf);
  }, [isSelf]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (!stream) return;

    video.muted = isSelf || muted;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise
        .then(() => setAutoplayBlocked(false))
        .catch(() => {
          if (!isSelf) setAutoplayBlocked(true);
        });
    }
  }, [stream, isSelf, muted]);

  function toggleMute() {
    if (isSelf) return;
    const video = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
      if (!nextMuted) {
        void video.play().then(() => setAutoplayBlocked(false)).catch(() => undefined);
      }
    }
  }

  function togglePause() {
    if (isSelf) return;
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      setPaused(false);
      void video.play().then(() => setAutoplayBlocked(false)).catch(() => undefined);
    } else {
      video.pause();
      setPaused(true);
    }
  }

  function requestFullscreen() {
    const video = videoRef.current;
    if (!video?.requestFullscreen) return;
    void video.requestFullscreen().catch(() => undefined);
  }

  return (
    <div className="panel overflow-hidden border-blue/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1c2838] bg-[#080d14] px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 pulse-dot" />
            En vivo
          </span>
          <span className="truncate text-xs font-medium text-white">
            {isSelf
              ? "Estás compartiendo tu pantalla"
              : `${sharer.name} está compartiendo pantalla`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isSelf && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted">
              <Users size={12} /> {viewerCount}
            </span>
          )}
          {isSelf ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
            >
              <MonitorOff size={13} /> Dejar de compartir
            </button>
          ) : (
            <button
              type="button"
              onClick={onRetry}
              title="Reconectar transmisión"
              className="inline-flex items-center gap-1 rounded-lg border border-[#263448] px-2 py-1 text-[11px] text-[#cbd6e5] transition hover:border-blue/70 hover:text-white"
            >
              <RefreshCw size={12} /> Reconectar
            </button>
          )}
        </div>
      </div>

      <div
        className={`relative bg-[#030508] ${
          compact ? "h-[min(32vh,170px)] w-full lg:h-auto lg:aspect-video" : "aspect-video"
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isSelf || muted}
          className={`h-full w-full object-contain ${stream ? "block" : "hidden"}`}
        />

        {!stream && (
          <div className="absolute inset-0 grid place-items-center px-4 text-center">
            {status === "error" || error ? (
              <div className="max-w-sm">
                <p className="text-sm font-medium text-rose-200">
                  {error || "No se pudo conectar a la pantalla compartida."}
                </p>
                {!isSelf && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-bright"
                  >
                    <RefreshCw size={13} /> Reintentar
                  </button>
                )}
              </div>
            ) : isSelf && status === "live" ? (
              <div className="flex max-w-sm flex-col items-center gap-2 text-xs text-[#cbd6e5]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  <span className="h-2 w-2 rounded-full bg-rose-400 pulse-dot" />
                  Transmitiendo en vivo
                </span>
                <p className="text-sm font-medium text-white">
                  Tu pantalla se está compartiendo con la sala
                </p>
                <p className="text-[11px] text-muted">
                  Puedes salir de la app para mostrar otras apps o juegos. ({viewerCount}{" "}
                  {viewerCount === 1 ? "espectador" : "espectadores"})
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-xs text-muted">
                <Loader2 size={20} className="animate-spin text-blue-bright" />
                <span>Conectando con la pantalla de {sharer.name}…</span>
              </div>
            )}
          </div>
        )}

        {autoplayBlocked && stream && !isSelf && (
          <button
            type="button"
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              video.muted = false;
              setMuted(false);
              void video.play().then(() => setAutoplayBlocked(false)).catch(() => undefined);
            }}
            className="absolute inset-0 z-10 grid place-items-center bg-black/55 text-xs font-semibold text-white backdrop-blur-[1px]"
          >
            <span className="rounded-full bg-blue px-4 py-2 shadow-lg hover:bg-blue-bright">
              Tocar para ver y escuchar
            </span>
          </button>
        )}
      </div>

      {stream && (
        <div
          className={`items-center justify-between gap-2 border-t border-[#1c2838] px-3 py-2 text-[11px] text-muted sm:px-4 ${
            compact ? "hidden lg:flex" : "flex"
          }`}
        >
          <span>
            {isSelf
              ? "Vista previa sin eco (tu audio se envía a la sala si elegiste compartirlo)."
              : "Transmisión directa P2P en tiempo real."}
          </span>
          <div className="flex items-center gap-2.5">
            {!isSelf && (
              <>
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={paused ? "Reanudar video" : "Pausar video"}
                  title={paused ? "Reanudar" : "Pausar"}
                  className="text-muted transition hover:text-white"
                >
                  {paused ? <Play size={16} /> : <Pause size={16} />}
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Activar sonido" : "Silenciar"}
                  className="text-muted transition hover:text-white"
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={requestFullscreen}
              aria-label="Pantalla completa"
              className="text-muted transition hover:text-white"
            >
              <Maximize size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
