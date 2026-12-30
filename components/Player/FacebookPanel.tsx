"use client";

import { ExternalLink, Globe } from "lucide-react";
import { FormEvent, useState } from "react";
import { buildFacebookEmbedUrl, normalizeFacebookVideoUrl } from "@/lib/facebook";

interface FacebookPanelProps {
  videoUrl: string | null;
  canManage: boolean;
  compact?: boolean;
  onChangeVideo: (url: string) => void;
  onOpenNativePlayer?: (url: string) => void;
}

export function FacebookPanel({
  videoUrl,
  canManage,
  compact = false,
  onChangeVideo,
  onOpenNativePlayer,
}: FacebookPanelProps) {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const normalizedUrl = videoUrl ? normalizeFacebookVideoUrl(videoUrl) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextUrl = normalizeFacebookVideoUrl(link);
    if (!nextUrl) {
      setError("Pega un enlace válido de un video o reel público de Facebook.");
      return;
    }
    onChangeVideo(nextUrl);
    setLink("");
    setError("");
  }

  return (
    <section className="panel overflow-hidden">
      <div className={`border-b border-[#1c2838] p-4 sm:p-5 ${compact ? "hidden lg:block" : ""}`}>
        <div className="flex items-center gap-2">
          <Globe size={17} className="text-[#4599ff]" />
          <h2 className="text-sm font-semibold">Facebook</h2>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">
          Funciona con videos y reels públicos de Facebook. Si un video es privado o requiere sesión,
          puedes abrirlo directamente con el botón de abajo.
        </p>
        {canManage && (
          <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://www.facebook.com/watch/?v=... o /reel/..."
              aria-label="Enlace del video de Facebook"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-[#1877F2]/70 sm:text-xs"
            />
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-[#1877F2] px-4 text-xs font-semibold text-white transition hover:bg-[#3187f6]"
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
            {normalizedUrl ? "Video de Facebook" : "No hay video seleccionado"}
          </span>
          {normalizedUrl && (
            <a
              href={normalizedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#1877F2]/40 px-3 text-xs font-semibold text-[#7ab5ff]"
            >
              Abrir en Facebook <ExternalLink size={13} />
            </a>
          )}
        </div>
      ) : normalizedUrl ? (
        <div data-native-video-slot className="relative aspect-video bg-black">
          <iframe
            key={normalizedUrl}
            src={buildFacebookEmbedUrl(normalizedUrl)}
            title="Reproductor de Facebook"
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="grid aspect-video place-items-center bg-[#080d14] px-4 text-center text-xs text-muted">
          Esperando que el Admin comparta un video o reel de Facebook.
        </div>
      )}
      {normalizedUrl && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:px-4">
          <span className="min-w-0 truncate text-[10px] text-muted">Video de Facebook</span>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenNativePlayer && (
              <button
                type="button"
                onClick={() => onOpenNativePlayer(normalizedUrl)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white transition hover:bg-cyan-500"
              >
                Reproducir nativo (sin bloqueo)
              </button>
            )}
            <a
              href={normalizedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#1877F2]/40 px-3 text-xs font-medium text-[#7ab5ff] transition hover:bg-[#1877F2]/10"
            >
              Abrir en Facebook <ExternalLink size={13} />
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
