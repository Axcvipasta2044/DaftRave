"use client";

import { ChevronDown, ChevronUp, ListVideo, Loader2, Play, Plus, Trash2, Youtube } from "lucide-react";
import { FormEvent, useState } from "react";
import { extractYouTubeId, extractYouTubePlaylistId } from "@/lib/youtube";

interface PlaylistProps {
  videos: string[];
  currentVideoId: string | null;
  canManage: boolean;
  onAdd: (videoId: string) => void;
  onSelect: (videoId: string) => void;
  onMove: (videoId: string, direction: "up" | "down") => void;
  onRemove?: (videoId: string) => void;
}

export function Playlist({
  videos,
  currentVideoId,
  canManage,
  onAdd,
  onSelect,
  onMove,
  onRemove,
}: PlaylistProps) {
  const [links, setLinks] = useState("");
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "success"; message: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loadingPlaylist) return;

    const entries = links.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean);
    if (entries.length === 0) {
      setFeedback({ kind: "error", message: "Pega un enlace de video o playlist de YouTube." });
      return;
    }

    const found = new Set<string>();
    const playlistRequests: Array<{ playlistId: string; videoId: string | null }> = [];
    const seenPlaylists = new Set<string>();
    let invalidCount = 0;

    for (const entry of entries) {
      const playlistId = extractYouTubePlaylistId(entry);
      const videoId = extractYouTubeId(entry);

      if (playlistId && !seenPlaylists.has(playlistId)) {
        seenPlaylists.add(playlistId);
        playlistRequests.push({ playlistId, videoId });
      } else if (videoId) {
        found.add(videoId);
      } else if (!playlistId) {
        invalidCount += 1;
      }
    }

    let playlistErrors = 0;
    let lastPlaylistError = "";
    let loadedPlaylistTitle: string | null = null;

    if (playlistRequests.length > 0) {
      setLoadingPlaylist(true);
      setFeedback({ kind: "success", message: "Cargando playlist de YouTube…" });
      try {
        for (const req of playlistRequests) {
          const params = new URLSearchParams({ list: req.playlistId });
          if (req.videoId) params.set("v", req.videoId);
          const response = await fetch(`/api/youtube-playlist?${params.toString()}`, {
            cache: "no-store",
          });
          const data = (await response.json().catch(() => null)) as
            | { ok?: boolean; title?: string | null; videoIds?: string[]; error?: string }
            | null;

          if (!response.ok || !data?.ok || !Array.isArray(data.videoIds) || data.videoIds.length === 0) {
            playlistErrors += 1;
            lastPlaylistError =
              data?.error || "No se pudo cargar la playlist (verifica que sea pública).";
            continue;
          }

          if (!loadedPlaylistTitle && data.title) loadedPlaylistTitle = data.title;
          for (const id of data.videoIds) found.add(id);
        }
      } catch {
        playlistErrors += 1;
        lastPlaylistError = "Error de conexión al cargar la playlist.";
      } finally {
        setLoadingPlaylist(false);
      }
    }

    // If a watch?v=...&list=... link failed as playlist (e.g. private/auto mix), still add the single video.
    for (const entry of entries) {
      const videoId = extractYouTubeId(entry);
      if (videoId && playlistErrors > 0) found.add(videoId);
    }

    const existing = new Set([...videos, ...(currentVideoId ? [currentVideoId] : [])]);
    const newVideoIds = [...found].filter((videoId) => !existing.has(videoId));
    newVideoIds.forEach(onAdd);
    setLinks("");

    if (newVideoIds.length === 0 && (invalidCount > 0 || playlistErrors > 0)) {
      setFeedback({
        kind: "error",
        message:
          lastPlaylistError ||
          `No reconocí ${invalidCount === 1 ? "ese enlace" : `esos ${invalidCount} enlaces`}. Prueba con un enlace de video o playlist de YouTube.`,
      });
      return;
    }

    const messages = [];
    if (newVideoIds.length > 0) {
      const suffix = loadedPlaylistTitle ? ` de «${loadedPlaylistTitle}»` : "";
      messages.push(
        `${newVideoIds.length} ${newVideoIds.length === 1 ? "video añadido" : "videos añadidos"}${suffix} a la cola.`,
      );
    }
    if (playlistErrors > 0) {
      messages.push(lastPlaylistError);
    }
    if (invalidCount > 0) {
      messages.push(`${invalidCount} ${invalidCount === 1 ? "enlace ignorado" : "enlaces ignorados"} por formato no válido.`);
    }
    if (newVideoIds.length === 0) {
      messages.push("Esos videos ya estaban en la cola o reproduciéndose.");
    }
    setFeedback({
      kind: (invalidCount > 0 || playlistErrors > 0) && newVideoIds.length === 0 ? "error" : "success",
      message: messages.join(" "),
    });
  }

  return (
    <section id="playlist" className="panel scroll-mt-4 p-4">
      <div className="mb-4 flex items-center gap-2">
        <ListVideo size={16} className="text-blue-bright" />
        <h2 className="text-sm font-semibold">Videos siguientes</h2>
        <span className="ml-auto text-xs text-muted">
          {videos.length} {videos.length === 1 ? "video" : "videos"}
        </span>
      </div>
      <form onSubmit={submit} className="flex items-end gap-2">
        <textarea
          value={links}
          onChange={(event) => setLinks(event.target.value)}
          rows={2}
          placeholder="Pega enlaces de video o playlist de YouTube"
          aria-label="Enlace de YouTube o playlist"
          disabled={loadingPlaylist}
          className="min-h-10 min-w-0 flex-1 resize-y rounded-lg border border-[#263448] bg-[#080d14] px-3 py-2.5 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 disabled:opacity-60 sm:text-sm"
        />
        <button
          aria-label="Añadir videos o playlist a la cola"
          disabled={loadingPlaylist}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#263448] text-blue-bright transition hover:border-blue hover:bg-blue/10 disabled:opacity-60"
        >
          {loadingPlaylist ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
        </button>
      </form>
      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-2 text-xs ${feedback.kind === "error" ? "text-rose-300" : "text-emerald-300"}`}
        >
          {feedback.message}
        </p>
      )}
      <div className="scrollbar-thin mt-3 max-h-80 space-y-2 overflow-y-auto">
        {videos.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted">La lista está vacía. Añade el primer video.</p>
        ) : (
          videos.map((videoId, index) => (
            <div key={videoId} className="flex items-center gap-2 rounded-lg bg-[#0a0f16] p-2">
              <img
                src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
                alt=""
                loading="lazy"
                className="h-12 w-[86px] shrink-0 rounded-md bg-[#151e2a] object-cover"
              />
              <div className="min-w-0 flex-1">
                <a
                  href={`https://www.youtube.com/watch?v=${videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 truncate text-xs text-[#cbd6e5] hover:text-blue-bright"
                >
                  <Youtube size={14} className="shrink-0 text-[#ff5555]" />
                  <span className="truncate">{videoId}</span>
                </a>
                <span className="mt-1 block text-[10px] text-muted">
                  {index === 0 ? "Siguiente en la cola" : `#${index + 1} en la cola`}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => onMove(videoId, "up")}
                    disabled={index === 0}
                    aria-label={`Mover video ${index + 1} arriba`}
                    className="rounded p-0.5 text-muted hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(videoId, "down")}
                    disabled={index === videos.length - 1}
                    aria-label={`Mover video ${index + 1} abajo`}
                    className="rounded p-0.5 text-muted hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <ChevronDown size={16} />
                  </button>
                </div>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(videoId)}
                      className="flex items-center gap-1 rounded-md bg-blue/15 px-2 py-1.5 text-[11px] font-medium text-blue-bright transition hover:bg-blue/25"
                    >
                      <Play size={12} /> <span className="hidden sm:inline">Reproducir</span>
                    </button>
                    {onRemove && (
                      <button
                        type="button"
                        onClick={() => onRemove(videoId)}
                        aria-label={`Quitar video ${index + 1} de la cola`}
                        className="rounded-md p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
      {videos.length > 0 && (
        <p className="mt-2 text-[10px] text-muted">
          Al terminar un video se reproduce automáticamente el siguiente.{!canManage && " Solo Admin o Sub-admin pueden cambiar o quitar uno."}
        </p>
      )}
    </section>
  );
}
