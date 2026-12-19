"use client";

import { Medal, Music2, Trophy, Video } from "lucide-react";
import { useEffect, useState } from "react";
import type { CompetitionEntry, RoomCompetition } from "@/types";

interface CompetitionPanelProps {
  competition: RoomCompetition | null | undefined;
  currentUserId: string;
  isAdmin: boolean;
  canVote: boolean;
  onStart: (type: "music" | "video") => void;
  onVote: (videoId: string, scoreTenths: number) => void;
  onEnd: () => void;
}

function averageScore(entry: CompetitionEntry): number | null {
  const scores = Object.values(entry.votes);
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length / 10;
}

function compareEntries(a: CompetitionEntry, b: CompetitionEntry): number {
  const scoresA = Object.values(a.votes);
  const scoresB = Object.values(b.votes);
  if (scoresA.length === 0 && scoresB.length === 0) return 0;
  if (scoresA.length === 0) return 1;
  if (scoresB.length === 0) return -1;
  const totalA = scoresA.reduce((sum, score) => sum + score, 0);
  const totalB = scoresB.reduce((sum, score) => sum + score, 0);
  return (
    totalB * scoresA.length -
    totalA * scoresB.length ||
    scoresB.length - scoresA.length
  );
}

function getWinner(entries: CompetitionEntry[]): CompetitionEntry | null {
  return [...entries].sort(compareEntries).find((entry) => averageScore(entry) !== null) ?? null;
}

export function CompetitionPanel({
  competition,
  currentUserId,
  isAdmin,
  canVote,
  onStart,
  onVote,
  onEnd,
}: CompetitionPanelProps) {
  const [competitionType, setCompetitionType] = useState<"music" | "video">("music");
  const [draftScores, setDraftScores] = useState<Record<string, number>>({});

  useEffect(() => {
    setDraftScores({});
  }, [competition?.id]);

  if (!competition || competition.status === "finished") {
    const finishedCompetition = competition?.status === "finished" ? competition : null;
    const finalStandings = finishedCompetition
      ? [...finishedCompetition.entries].sort(compareEntries)
      : [];
    const winner = finishedCompetition
      ? finishedCompetition.entries.find((entry) => entry.videoId === finishedCompetition.winnerVideoId) ??
        null
      : null;

    return (
      <section className="panel p-4">
        <div className="flex items-center gap-2">
          <Trophy size={16} className="text-amber-300" />
          <h2 className="text-sm font-semibold">Competencia de YouTube</h2>
        </div>
        {finishedCompetition ? (
          <>
            <div className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-200">
                {winner ? "Ganador" : "Competencia finalizada"}
              </p>
              {winner ? (
                <p className="mt-1 text-sm font-semibold text-white">
                  Video de {winner.submittedByName} · {averageScore(winner)?.toFixed(1)}/10
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#cbd6e5]">No hubo calificaciones para elegir un ganador.</p>
              )}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#dce4ef]">Clasificación final</h3>
              <span className="text-[10px] text-muted">
                {finalStandings.length} {finalStandings.length === 1 ? "participante" : "participantes"}
              </span>
            </div>
            <Leaderboard
              entries={finalStandings}
              currentUserId={currentUserId}
              canVote={false}
              draftScores={draftScores}
              onDraftChange={(videoId, score) =>
                setDraftScores((current) => ({ ...current, [videoId]: score }))
              }
              onVote={onVote}
            />
            {isAdmin && (
              <StartControls
                competitionType={competitionType}
                onTypeChange={setCompetitionType}
                onStart={() => onStart(competitionType)}
              />
            )}
          </>
        ) : (
          <>
            <p className="mt-2 text-xs leading-5 text-muted">
              El Admin puede iniciar una competencia de música o videos. Durante la competencia,
              cada video agregado a la cola aparecerá aquí con el nombre de quien lo envió.
            </p>
            {isAdmin && (
              <StartControls
                competitionType={competitionType}
                onTypeChange={setCompetitionType}
                onStart={() => onStart(competitionType)}
              />
            )}
          </>
        )}
      </section>
    );
  }

  const sortedEntries = [...competition.entries].sort(compareEntries);
  const winner = getWinner(competition.entries);

  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Trophy size={16} className="text-amber-300" />
        <h2 className="text-sm font-semibold">
          Competencia de {competition.type === "music" ? "música" : "videos"}
        </h2>
        <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          EN VIVO
        </span>
        {isAdmin && (
          <button
            type="button"
            onClick={onEnd}
            className="ml-auto min-h-9 rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/10"
          >
            Terminar competencia
          </button>
        )}
      </div>
      <p className="mt-2 text-xs leading-5 text-muted">
        Agrega un enlace de YouTube en la cola para competir. Todos pueden calificar cada video de
        0.0 a 10.0; puedes cambiar tu nota mientras siga activa.
      </p>
      {sortedEntries.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-[#263448] px-3 py-5 text-center text-xs text-muted">
          Aún no hay participantes. Agrega el primer video a la cola.
        </div>
      ) : (
        <>
          {winner && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-300/20 bg-amber-300/5 px-3 py-2 text-xs">
              <Medal size={15} className="shrink-0 text-amber-300" />
              <span className="min-w-0 truncate text-[#dce4ef]">
                Lidera {winner.submittedByName} · {averageScore(winner)?.toFixed(1)}/10
              </span>
            </div>
          )}
          <Leaderboard
            entries={sortedEntries}
            currentUserId={currentUserId}
            canVote={canVote}
            draftScores={draftScores}
            onDraftChange={(videoId, score) =>
              setDraftScores((current) => ({ ...current, [videoId]: score }))
            }
            onVote={onVote}
          />
        </>
      )}
      {!canVote && (
        <p className="mt-2 text-[10px] text-amber-200">
          Conéctate a la sala para enviar o actualizar tu calificación.
        </p>
      )}
    </section>
  );
}

function StartControls({
  competitionType,
  onTypeChange,
  onStart,
}: {
  competitionType: "music" | "video";
  onTypeChange: (type: "music" | "video") => void;
  onStart: () => void;
}) {
  return (
    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#080d14] p-1 sm:flex">
        <button
          type="button"
          aria-pressed={competitionType === "music"}
          onClick={() => onTypeChange("music")}
          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition ${
            competitionType === "music" ? "bg-blue/20 text-blue-bright" : "text-muted hover:text-white"
          }`}
        >
          <Music2 size={14} /> Música
        </button>
        <button
          type="button"
          aria-pressed={competitionType === "video"}
          onClick={() => onTypeChange("video")}
          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition ${
            competitionType === "video" ? "bg-blue/20 text-blue-bright" : "text-muted hover:text-white"
          }`}
        >
          <Video size={14} /> Videos
        </button>
      </div>
      <button
        type="button"
        onClick={onStart}
        className="min-h-10 rounded-lg bg-blue px-4 text-xs font-semibold text-white transition hover:bg-blue-bright sm:ml-auto"
      >
        Iniciar competencia
      </button>
    </div>
  );
}

function Leaderboard({
  entries,
  currentUserId,
  canVote,
  draftScores,
  onDraftChange,
  onVote,
}: {
  entries: CompetitionEntry[];
  currentUserId: string;
  canVote: boolean;
  draftScores: Record<string, number>;
  onDraftChange: (videoId: string, score: number) => void;
  onVote: (videoId: string, scoreTenths: number) => void;
}) {
  return (
    <ol className="mt-3 space-y-2">
      {entries.map((entry, index) => {
        const votes = Object.values(entry.votes);
        const average = averageScore(entry);
        const existingVote = entry.votes[currentUserId];
        const draftScore = draftScores[entry.videoId] ?? existingVote ?? 50;

        return (
          <li
            key={entry.videoId}
            className="rounded-xl border border-[#263448] bg-[#0a0f16] p-3"
          >
            <div className="flex items-start gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/5 text-xs font-bold text-[#cbd6e5]">
                {index + 1}
              </span>
              <img
                src={`https://i.ytimg.com/vi/${entry.videoId}/default.jpg`}
                alt=""
                loading="lazy"
                className="h-10 w-[72px] shrink-0 rounded-md bg-[#151e2a] object-cover"
              />
              <div className="min-w-0 flex-1">
                <a
                  href={`https://www.youtube.com/watch?v=${entry.videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-xs font-semibold text-[#dce4ef] hover:text-blue-bright"
                >
                  Video de {entry.submittedByName}
                </a>
                <p className="mt-0.5 text-[10px] text-muted">
                  {average === null ? "Sin calificaciones" : `${average.toFixed(1)}/10`}
                  {" · "}
                  {votes.length} {votes.length === 1 ? "voto" : "votos"}
                </p>
              </div>
            </div>
            {canVote && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="flex min-w-[150px] flex-1 items-center gap-2">
                  <span className="sr-only">Tu calificación para el video de {entry.submittedByName}</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={draftScore}
                    onChange={(event) => onDraftChange(entry.videoId, Number(event.target.value))}
                    className="h-2 min-w-0 flex-1 cursor-pointer accent-blue-bright"
                  />
                  <output className="w-10 text-right text-xs font-semibold tabular-nums text-blue-bright">
                    {(draftScore / 10).toFixed(1)}
                  </output>
                </label>
                <button
                  type="button"
                  onClick={() => onVote(entry.videoId, draftScore)}
                  className="min-h-9 rounded-lg border border-blue/40 px-3 text-[11px] font-semibold text-blue-bright transition hover:bg-blue/15"
                >
                  {existingVote === undefined ? "Enviar nota" : "Actualizar nota"}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
