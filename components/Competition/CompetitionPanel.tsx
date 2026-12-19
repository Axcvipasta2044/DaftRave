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

interface UserStanding {
  userId: string;
  userName: string;
  entries: CompetitionEntry[];
  totalScore: number;
  voteCount: number;
  average: number | null;
}

function getUserStandings(entries: CompetitionEntry[]): UserStanding[] {
  const standings = new Map<string, UserStanding>();
  for (const entry of entries) {
    const standing = standings.get(entry.submittedById) ?? {
      userId: entry.submittedById,
      userName: entry.submittedByName,
      entries: [],
      totalScore: 0,
      voteCount: 0,
      average: null,
    };
    standing.entries.push(entry);
    for (const score of Object.values(entry.votes)) {
      standing.totalScore += score;
      standing.voteCount += 1;
    }
    standing.average =
      standing.voteCount > 0
        ? standing.totalScore / standing.voteCount / 10
        : null;
    standings.set(entry.submittedById, standing);
  }
  return [...standings.values()].sort((a, b) => {
    if (a.average === null && b.average === null) return 0;
    if (a.average === null) return 1;
    if (b.average === null) return -1;
    return b.average - a.average || b.voteCount - a.voteCount;
  });
}

function formatPlace(position: number): string {
  if (position === 1) return "1.er lugar";
  if (position === 3) return "3.er lugar";
  return `${position}.º lugar`;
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
      ? getUserStandings(finishedCompetition.entries)
      : [];
    const winner = finishedCompetition
      ? finalStandings.find(
          (standing) =>
            standing.userId === finishedCompetition.winnerUserId ||
            (!finishedCompetition.winnerUserId &&
              standing.entries.some(
                (entry) => entry.videoId === finishedCompetition.winnerVideoId,
              )),
        ) ?? null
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
                  {winner.userName} · promedio de {winner.average?.toFixed(1)}/10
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
            <UserLeaderboard
              entries={finalStandings}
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

  const sortedEntries = [...competition.entries];
  const standings = getUserStandings(competition.entries);
  const winner = standings.find((standing) => standing.average !== null) ?? null;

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
        Cada participante puede agregar varios videos y todos califican cada uno de 0.0 a 10.0.
        El leaderboard muestra el promedio de todas las calificaciones recibidas por usuario.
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
                Lidera {winner.userName} · promedio de {winner.average?.toFixed(1)}/10
              </span>
            </div>
          )}
          <h3 className="mt-4 text-xs font-semibold text-[#dce4ef]">Leaderboard por usuario</h3>
          <UserLeaderboard entries={standings} />
          <h3 className="mt-4 text-xs font-semibold text-[#dce4ef]">
            Videos participantes y calificaciones
          </h3>
          <VideoRatings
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

function UserLeaderboard({ entries }: { entries: UserStanding[] }) {
  return (
    <ol className="mt-2 space-y-2">
      {entries.map((standing, index) => (
        <li
          key={standing.userId}
          className="rounded-xl border border-[#263448] bg-[#0a0f16] px-3 py-2.5"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-[11px] font-semibold text-[#a2afc2]">
              {formatPlace(index + 1)}:
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#dce4ef]">
              {standing.userName}
            </span>
            <span className="shrink-0 text-xs font-bold tabular-nums text-blue-bright">
              {standing.average === null ? "Sin promedio" : `${standing.average.toFixed(1)}/10`}
            </span>
          </div>
          <p className="mt-1 text-[10px] text-muted">
            Promedio de {standing.voteCount} calificaciones · {standing.entries.length}{" "}
            {standing.entries.length === 1 ? "video" : "videos"}
          </p>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {standing.entries.map((entry) => (
              <a
                key={entry.videoId}
                href={`https://www.youtube.com/watch?v=${entry.videoId}`}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] text-blue-bright hover:text-white"
              >
                Ver video · {averageScore(entry)?.toFixed(1) ?? "—"}/10
              </a>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

function VideoRatings({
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
            className="rounded-xl border border-[#263448] bg-[#0a0f16] px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[11px] font-semibold text-[#a2afc2]">
                {formatPlace(index + 1)}:
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#dce4ef]">
                {entry.submittedByName}
              </span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-blue-bright">
                {average === null ? "Sin promedio" : `${average.toFixed(1)}/10`}
              </span>
            </div>
            <p className="mt-1 pl-1 text-[10px] text-muted">
              {votes.length} {votes.length === 1 ? "voto" : "votos"}
              <a
                href={`https://www.youtube.com/watch?v=${entry.videoId}`}
                target="_blank"
                rel="noreferrer"
                className="ml-2 text-blue-bright hover:text-white"
              >
                Ver video
              </a>
            </p>
            {canVote && existingVote === undefined && (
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
            {canVote && existingVote !== undefined && (
              <p className="mt-2 text-[10px] font-medium text-emerald-300">
                Ya votaste: {(existingVote / 10).toFixed(1)}/10 · el voto no se puede cambiar.
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
