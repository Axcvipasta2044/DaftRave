"use client";

import { Clapperboard, ExternalLink } from "lucide-react";
import { FormEvent, useState } from "react";
import {
  buildBilibiliEmbedUrl,
  buildBilibiliVideoUrl,
  extractBilibiliVideoId,
  parseBilibiliVideoId,
  serializeBilibiliVideoId,
} from "@/lib/bilibili";

interface BilibiliPanelProps {
  videoId: string | null;
  canManage: boolean;
  compact?: boolean;
  onChangeVideo: (videoId: string) => void;
}

export function BilibiliPanel({
  videoId,
  canManage,
  compact = false,
  onChangeVideo,
}: BilibiliPanelProps) {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const parsedVideo = videoId ? parseBilibiliVideoId(videoId) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextVideo = extractBilibiliVideoId(link);
    if (!nextVideo) {
      setError("Pega un enlace válido de un video de Bilibili (BV o av).");
      return;
    }
    onChangeVideo(serializeBilibiliVideoId(nextVideo));
    setLink("");
    setError("");
  }

  return (
    <section className="panel overflow-hidden">
      <div className={`border-b border-[#1c2838] p-4 sm:p-5 ${compact ? "hidden lg:block" : ""}`}>
        <div className="flex items-center gap-2">
          <Clapperboard size={17} className="text-emerald-300" />
          <h2 className="text-sm font-semibold">Bilibili</h2>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">
          El video usa el reproductor oficial de Bilibili. La reproducción y la pausa pueden no
          sincronizarse automáticamente entre participantes.
        </p>
        {canManage && (
          <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://www.bilibili.com/video/BV..."
              aria-label="Enlace del video de Bilibili"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-emerald-400/70 sm:text-xs"
            />
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              Cambiar video
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}
      </div>
      {compact ? (
        <div className="flex items-center justify-between gap-2 p-3 lg:hidden">
          <span className="truncate text-xs font-medium text-[#dce4ef]">
            {parsedVideo ? "Video de Bilibili" : "No hay video seleccionado"}
          </span>
          {parsedVideo && (
            <a
              href={buildBilibiliVideoUrl(parsedVideo)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 text-xs font-semibold text-emerald-200"
            >
              Abrir en Bilibili <ExternalLink size={13} />
            </a>
          )}
        </div>
      ) : parsedVideo ? (
        <div className="relative aspect-video bg-black">
          <iframe
            key={videoId}
            src={buildBilibiliEmbedUrl(parsedVideo)}
            title="Reproductor de Bilibili"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="grid aspect-video place-items-center bg-[#080d14] px-4 text-center text-xs text-muted">
          Esperando que el Admin comparta un video de Bilibili.
        </div>
      )}
      {parsedVideo && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:px-4">
          <span className="min-w-0 truncate text-[10px] text-muted">Video de Bilibili</span>
          <a
            href={buildBilibiliVideoUrl(parsedVideo)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 text-xs font-medium text-emerald-200 transition hover:bg-emerald-400/10"
          >
            Abrir en Bilibili <ExternalLink size={13} />
          </a>
        </div>
      )}
    </section>
  );
}
