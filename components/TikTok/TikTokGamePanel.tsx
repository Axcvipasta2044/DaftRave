"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Check, Eye, Play, Plus, Trophy } from "lucide-react";
import type { RoomTikTokGame, RoomUser, TikTokGameEntry } from "@/types";
import { getTikTokEmbedUrl, getTikTokVideoId } from "@/lib/tiktok";

interface TikTokGamePanelProps {
  game: RoomTikTokGame | null | undefined;
  users: RoomUser[];
  currentUserId: string;
  isAdmin: boolean;
  canManage: boolean;
  onStart: (mode: RoomTikTokGame["mode"]) => void;
  onSubmit: (link: string) => void;
  onPlay: (entryId: string) => void;
  onVideoEnded: (entryId: string) => void;
  onClosePoll: (entryId: string) => void;
  onEnd: () => void;
}

function TikTokEmbed({
  videoId,
  onEnded,
}: {
  videoId: string;
  onEnded: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (
        event.source !== frameRef.current?.contentWindow ||
        !event.origin.endsWith(".tiktok.com")
      ) {
        return;
      }
      let payload = event.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (
        payload &&
        typeof payload === "object" &&
        payload.type === "onStateChange" &&
        (payload.value === 0 || payload.value === "ended")
      ) {
        onEnded();
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onEnded]);

  return (
    <iframe
      ref={frameRef}
      key={videoId}
      src={getTikTokEmbedUrl(videoId)}
      title="Video de TikTok del juego"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      className="aspect-[9/16] max-h-[60vh] w-full rounded-lg bg-black sm:max-w-[340px]"
    />
  );
}

function rankEntries(entries: TikTokGameEntry[], users: RoomUser[]) {
  const scores = new Map<string, { name: string; correct: number }>(
    users.map((user) => [user.id, { name: user.name, correct: 0 }]),
  );
  for (const entry of entries) {
    for (const [voterId, guess] of Object.entries(entry.guesses)) {
      const voter = scores.get(voterId) ?? {
        name: "Jugador",
        correct: 0,
      };
      voter.correct += Number(guess === entry.submittedById);
      scores.set(voterId, voter);
    }
  }
  return [...scores.entries()].sort((a, b) => b[1].correct - a[1].correct);
}

export function TikTokGamePanel({
  game,
  users,
  currentUserId,
  isAdmin,
  canManage,
  onStart,
  onSubmit,
  onPlay,
  onVideoEnded,
  onClosePoll,
  onEnd,
}: TikTokGamePanelProps) {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  const currentEntry =
    game?.entries.find((entry) => entry.id === game.currentEntryId) ??
    game?.entries.find((entry) => entry.phase === "playing" || entry.phase === "voting") ??
    null;
  const canSubmit = Boolean(game?.status === "active") &&
    (game?.mode !== "quiz" || !game.entries.some((entry) => entry.submittedById === currentUserId));
  const queuedEntry = game?.entries.find((entry) => entry.phase === "queued");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!getTikTokVideoId(link)) {
      setError("Pega un enlace válido de TikTok.");
      return;
    }
    onSubmit(link);
    setLink("");
    setError("");
  }

  if (!game || game.status === "finished") {
    const standings = game ? rankEntries(game.entries, users) : [];
    return (
      <section id="tiktok-game" className="panel scroll-mt-4 p-4">
        <div className="flex items-center gap-2">
          <Trophy size={16} className="text-amber-300" />
          <h2 className="text-sm font-semibold">Juegos de TikTok</h2>
        </div>
        {game ? (
          <>
            <p className="mt-2 text-xs text-[#cbd6e5]">
              {game.entries.length} {game.entries.length === 1 ? "video" : "videos"} ·
              autorías reveladas
            </p>
            <h3 className="mt-3 text-xs font-semibold text-[#dce4ef]">Leaderboard de aciertos</h3>
            {standings.length ? (
              <ol className="mt-2 space-y-1">
                {standings.map(([id, score], index) => (
                  <li
                    key={id}
                    className="flex items-center justify-between rounded-lg bg-[#080d14] px-3 py-2 text-xs"
                  >
                    <span>{index + 1}. {users.find((user) => user.id === id)?.name ?? score.name}</span>
                    <span className="font-semibold text-amber-200">{score.correct} aciertos</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-muted">No se registraron votos.</p>
            )}
          </>
        ) : (
          <p className="mt-2 text-xs leading-5 text-muted">
            Comparte videos y adivina quién los agregó. El Admin puede iniciar uno de los dos modos.
          </p>
        )}
        {isAdmin && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onStart("blind")}
              className="min-h-10 rounded-lg border border-blue/40 px-3 text-xs font-semibold text-blue-bright hover:bg-blue/10"
            >
              Iniciar ronda ciega
            </button>
            <button
              type="button"
              onClick={() => onStart("quiz")}
              className="min-h-10 rounded-lg bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-bright"
            >
              Iniciar reto (1 video por jugador)
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section id="tiktok-game" className="panel scroll-mt-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Trophy size={16} className="text-amber-300" />
        <h2 className="text-sm font-semibold">
          {game.mode === "blind" ? "Ronda ciega de TikTok" : "Reto: ¿quién compartió?"}
        </h2>
        <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          EN VIVO
        </span>
        {isAdmin && (
          <button
            type="button"
            onClick={onEnd}
            className="ml-auto min-h-9 rounded-lg border border-rose-400/30 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-400/10"
          >
            Terminar y revelar
          </button>
        )}
      </div>
      <p className="mt-2 text-xs leading-5 text-muted">
        {game.mode === "blind"
          ? "Todos pueden agregar videos. La identidad de los autores se revela al terminar la ronda."
          : "Cada jugador agrega un video. Al terminar, voten en la encuesta del chat; al final se muestra el leaderboard."}
      </p>

      {canSubmit && (
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="Pega un enlace de TikTok"
            aria-label="Enlace de TikTok para el juego"
            className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Agregar TikTok al juego"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#263448] text-blue-bright hover:border-blue hover:bg-blue/10"
          >
            <Plus size={18} />
          </button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}

      {currentEntry && (
        <div className="mt-3 rounded-xl border border-[#263448] bg-[#080d14] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold">
              Video {game.entries.findIndex((entry) => entry.id === currentEntry.id) + 1}
              {currentEntry.phase === "voting" ? " · votación abierta" : " · en reproducción"}
            </p>
            {canManage && game.status === "active" && currentEntry.phase === "playing" && (
              <button
                type="button"
                onClick={() => onVideoEnded(currentEntry.id)}
                className="min-h-8 rounded-md border border-blue/40 px-2 text-[10px] font-semibold text-blue-bright"
              >
                Terminó el video
              </button>
            )}
          </div>
          <TikTokEmbed
            videoId={currentEntry.videoId}
            onEnded={() => onVideoEnded(currentEntry.id)}
          />
          {game.mode === "quiz" && currentEntry.phase === "revealed" && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-200">
              <Eye size={14} /> Lo compartió {currentEntry.submittedByName}
            </p>
          )}
          {isAdmin && currentEntry.phase === "voting" && (
            <button
              type="button"
              onClick={() => onClosePoll(currentEntry.id)}
              className="mt-2 min-h-9 w-full rounded-lg bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-bright"
            >
              Cerrar encuesta{game.mode === "quiz" ? " y revelar autor" : ""}
            </button>
          )}
        </div>
      )}

      <div className="mt-3 space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
          Videos agregados ({game.entries.length})
        </p>
        {game.entries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#263448] px-3 py-3 text-center text-xs text-muted">
            Aún no hay videos.
          </p>
        ) : (
          game.entries.map((entry) => (
            <div key={entry.id} className="flex items-center gap-2 rounded-lg bg-[#080d14] px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-xs">
                Video {game.entries.indexOf(entry) + 1}
                {entry.phase === "revealed" &&
                (game.mode === "quiz" || game.status === "finished")
                  ? ` · ${entry.submittedByName}`
                  : ""}
              </span>
              {canManage && entry.phase === "queued" && (
                <button
                  type="button"
                  onClick={() => onPlay(entry.id)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-md border border-blue/40 px-2 text-[10px] font-semibold text-blue-bright hover:bg-blue/10"
                >
                  <Play size={12} /> Reproducir
                </button>
              )}
              {entry.phase === "revealed" && (
                <Check size={14} className="shrink-0 text-emerald-300" aria-label="Resultado revelado" />
              )}
            </div>
          ))
        )}
      </div>
      {canManage && queuedEntry && !currentEntry && (
        <button
          type="button"
          onClick={() => onPlay(queuedEntry.id)}
          className="mt-3 min-h-10 w-full rounded-lg bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-bright"
        >
          Reproducir siguiente TikTok
        </button>
      )}
      {isAdmin && !queuedEntry && game.entries.length > 0 && !currentEntry && (
        <p className="mt-3 text-center text-xs text-muted">
          No quedan videos por reproducir. Termina el juego para revelar las autorías.
        </p>
      )}
    </section>
  );
}
