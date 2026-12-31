"use client";

import { FormEvent, useState } from "react";
import { ExternalLink, Music2, Plus } from "lucide-react";
import { getTikTokEmbedUrl, getTikTokVideoId } from "@/lib/tiktok";

interface TikTokPlayerProps {
  videoId: string | null;
  canManage: boolean;
  onChangeVideo: (videoId: string) => void;
  onOpenFeed?: () => void;
}

export function TikTokPlayer({ videoId, canManage, onChangeVideo, onOpenFeed }: TikTokPlayerProps) {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!getTikTokVideoId(link)) {
      setError("Pega un enlace válido de un video de TikTok.");
      return;
    }
    onChangeVideo(link);
    setLink("");
    setError("");
  }

  return (
    <section className="panel p-3 sm:p-4">
      <div className="mb-3 flex items-center gap-2">
        <Music2 size={16} className="text-pink-300" />
        <h2 className="text-sm font-semibold">TikTok compartido</h2>
        {onOpenFeed && (
          <button
            type="button"
            onClick={onOpenFeed}
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-pink-400/40 bg-pink-500/15 px-3 py-1 text-[11px] font-semibold text-pink-200 transition hover:bg-pink-500/25"
          >
            Explorar / ↓ Siguiente
          </button>
        )}
      </div>
      {videoId ? (
        <div className="mx-auto w-full max-w-[420px]">
          <iframe
            key={videoId}
            src={getTikTokEmbedUrl(videoId)}
            title="Video de TikTok compartido"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="aspect-[9/16] max-h-[65vh] w-full rounded-lg bg-black"
          />
          <a
            href={`https://www.tiktok.com/video/${videoId}`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#263448] px-3 text-xs text-[#cbd6e5] hover:border-pink-300/50 hover:text-white"
          >
            Abrir en TikTok <ExternalLink size={13} />
          </a>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-[#263448] px-3 py-6 text-center text-xs text-muted">
          Todavía no hay un video de TikTok en la sala.
        </p>
      )}
      {canManage && (
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="Pega otro enlace de TikTok"
            aria-label="Cambiar video de TikTok"
            className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-pink-300/60 sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Cambiar video de TikTok"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#263448] text-pink-300 hover:border-pink-300/60 hover:bg-pink-300/10"
          >
            <Plus size={18} />
          </button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
    </section>
  );
}
