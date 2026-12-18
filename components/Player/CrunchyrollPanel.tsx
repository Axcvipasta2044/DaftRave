"use client";

import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Pause,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Timer,
  Tv,
} from "lucide-react";
import { FormEvent, type MutableRefObject, useEffect, useRef, useState } from "react";
import {
  buildCrunchyrollRoomLink,
  formatCrunchyrollLabel,
  normalizeCrunchyrollUrl,
} from "@/lib/crunchyroll";
import type { PlaybackSync } from "@/types";

interface CrunchyrollPanelProps {
  roomId: string;
  crunchyrollUrl: string | null;
  canManage: boolean;
  compact?: boolean;
  initialTime: number;
  initialPlaying: boolean;
  sync: PlaybackSync | null;
  onAction: (type: PlaybackSync["type"], currentTime: number) => void;
  onChangeUrl: (url: string) => void;
  onRequestSync?: () => void;
  liveTimeRef?: MutableRefObject<(() => number | null) | null>;
}

export function CrunchyrollPanel({
  roomId,
  crunchyrollUrl,
  canManage,
  compact = false,
  initialTime,
  initialPlaying,
  sync,
  onAction,
  onChangeUrl,
  onRequestSync,
  liveTimeRef,
}: CrunchyrollPanelProps) {
  const [extensionInstalled, setExtensionInstalled] = useState(false);
  const [playing, setPlaying] = useState(initialPlaying);
  const [displayTime, setDisplayTime] = useState(initialTime);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [urlFeedback, setUrlFeedback] = useState("");

  const baseTimeRef = useRef(initialTime);
  const anchorAtRef = useRef(Date.now());
  const playingRef = useRef(initialPlaying);

  function computeLiveSeconds(): number {
    if (!playingRef.current) return baseTimeRef.current;
    return baseTimeRef.current + Math.max(0, (Date.now() - anchorAtRef.current) / 1000);
  }

  useEffect(() => {
    if (!liveTimeRef) return;
    liveTimeRef.current = () => computeLiveSeconds();
    return () => {
      liveTimeRef.current = null;
    };
  }, [liveTimeRef]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (document.documentElement.dataset.daftraveExtension === "1") {
      setExtensionInstalled(true);
    }
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data?.type === "DAFTRIVE_EXTENSION_READY") {
        setExtensionInstalled(true);
      }
    };
    window.addEventListener("message", handleMessage);
    window.postMessage({ type: "DAFTRIVE_EXTENSION_PING" }, "*");
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  useEffect(() => {
    if (!sync) return;
    const latency = sync.isPlaying ? Math.min(30, Math.max(0, (Date.now() - sync.sentAt) / 1000)) : 0;
    baseTimeRef.current = Math.max(0, sync.currentTime + latency);
    anchorAtRef.current = Date.now();
    playingRef.current = sync.isPlaying;
    setPlaying(sync.isPlaying);
    setDisplayTime(baseTimeRef.current);
  }, [sync]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDisplayTime(computeLiveSeconds());
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      perform("play", computeLiveSeconds());
      return;
    }
    const timer = window.setTimeout(() => setCountdown((prev) => (prev !== null ? prev - 1 : null)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  function perform(type: PlaybackSync["type"], targetTime?: number) {
    const nextTime = Math.max(0, targetTime ?? computeLiveSeconds());
    baseTimeRef.current = nextTime;
    anchorAtRef.current = Date.now();
    if (type === "play") {
      playingRef.current = true;
      setPlaying(true);
    } else if (type === "pause") {
      playingRef.current = false;
      setPlaying(false);
    }
    setDisplayTime(nextTime);
    onAction(type, nextTime);
  }

  function submitUrl(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeCrunchyrollUrl(urlInput);
    if (!normalized) {
      setUrlFeedback("Pega un enlace válido de episodio de Crunchyroll (crunchyroll.com/es/watch/...).");
      return;
    }
    onChangeUrl(normalized);
    setUrlInput("");
    setUrlFeedback("");
  }

  function formatTime(seconds: number) {
    const total = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  }

  const openHref = crunchyrollUrl ? buildCrunchyrollRoomLink(crunchyrollUrl, roomId) : null;
  const episodeLabel = crunchyrollUrl ? formatCrunchyrollLabel(crunchyrollUrl) : "Sin episodio seleccionado";

  return (
    <div className="panel overflow-hidden">
      <div
        className={`relative bg-gradient-to-br from-[#16100c] via-[#0b1018] to-[#080d14] ${
          compact ? "hidden p-5 sm:p-6 lg:block" : "p-5 sm:p-6"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F47521]/35 bg-[#F47521]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ff9a57]">
              <Tv size={13} /> Sala de Crunchyroll
            </span>
            <h3 className="mt-3 truncate text-lg font-semibold text-white sm:text-xl">
              {episodeLabel}
            </h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              Cada participante reproduce el video con su propia cuenta en crunchyroll.com.
            </p>
          </div>
          {extensionInstalled ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 size={14} /> Extensión activa
            </span>
          ) : (
            <Link
              href="/extension"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F47521]/40 bg-[#F47521]/10 px-3 py-1.5 text-xs font-medium text-[#ff9a57] transition hover:bg-[#F47521]/20"
            >
              <Puzzle size={14} /> Instalar extensión gratis
            </Link>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {openHref && (
            <a
              href={openHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#F47521] px-4 text-sm font-semibold text-white transition hover:bg-[#ff8a3d]"
            >
              Abrir episodio en Crunchyroll <ExternalLink size={15} />
            </a>
          )}
          <button
            type="button"
            onClick={() => setCountdown(3)}
            disabled={countdown !== null}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#263448] bg-[#0b1018] px-3.5 text-xs font-medium text-[#dce4ef] transition hover:border-[#F47521]/60 hover:text-white disabled:opacity-50"
          >
            <Timer size={15} className="text-[#F47521]" />
            {countdown !== null ? `Play en ${countdown}…` : "Cuenta regresiva 3-2-1"}
          </button>
        </div>

        {!extensionInstalled && (
          <p className="mt-4 rounded-lg border border-[#1c2838] bg-[#080d14]/80 px-3 py-2 text-[11px] leading-5 text-[#a2afc2]">
            <strong className="text-[#dce4ef]">¿En PC o Firefox Android?</strong> Con la{" "}
            <Link href="/extension" className="text-[#ff9a57] underline underline-offset-2">
              extensión gratuita de daftRave
            </Link>
            , al abrir Crunchyroll se sincronizan play, pausa, tiempo y chat automáticamente encima del anime. Si ves en TV o app, usa el cronómetro sincronizado de abajo.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-[#1c2838] px-3 py-3 sm:gap-3 sm:px-4">
        <button
          type="button"
          onClick={() => perform("seek", Math.max(0, computeLiveSeconds() - 10))}
          aria-label="Retroceder 10 segundos"
          className="text-muted transition hover:text-white"
        >
          <RotateCcw size={17} />
        </button>
        <button
          type="button"
          onClick={() => perform(playing ? "pause" : "play")}
          aria-label={playing ? "Pausar cronómetro" : "Iniciar cronómetro"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F47521] text-white transition hover:bg-[#ff8a3d]"
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" className="ml-0.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => perform("seek", computeLiveSeconds() + 10)}
          aria-label="Avanzar 10 segundos"
          className="text-muted transition hover:text-white"
        >
          <RotateCw size={17} />
        </button>
        <span className="ml-1 text-xs font-medium tabular-nums text-[#dce4ef]">
          {formatTime(displayTime)}
        </span>
        <span className="text-[11px] text-muted">
          {playing ? "En reproducción" : "En pausa"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => perform("seek", 0)}
            className="rounded-md border border-[#263448] px-2 py-1 text-[11px] text-muted transition hover:border-blue/60 hover:text-white"
          >
            0:00
          </button>
          {onRequestSync && (
            <button
              type="button"
              onClick={onRequestSync}
              className="flex items-center gap-1 rounded-md border border-[#263448] px-2 py-1 text-[11px] text-[#cbd6e5] transition hover:border-[#F47521]/70 hover:text-white"
            >
              <RefreshCw size={12} /> Sincronizar
            </button>
          )}
        </div>
      </div>

      {canManage && (
        <form
          onSubmit={submitUrl}
          className={`border-t border-[#1c2838] bg-[#080d14]/70 p-3 sm:p-4 ${
            compact ? "hidden lg:block" : "block"
          }`}
        >
          <label htmlFor="next-crunchyroll-url" className="block text-[11px] font-medium text-[#cbd6e5]">
            Cambiar episodio de Crunchyroll (Admin / Sub-admin)
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="next-crunchyroll-url"
              type="url"
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              placeholder="Pega el enlace del siguiente episodio…"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-[#F47521]/70 sm:text-sm"
            />
            <button
              type="submit"
              className="h-10 shrink-0 rounded-lg bg-[#F47521]/20 px-3 text-xs font-semibold text-[#ff9a57] transition hover:bg-[#F47521]/30"
            >
              Cambiar
            </button>
          </div>
          {urlFeedback && (
            <p role="alert" className="mt-2 text-xs text-rose-300">
              {urlFeedback}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
