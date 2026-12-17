"use client";

import Link from "next/link";
import { ArrowRight, Link2, Radio, Users, Youtube } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cacheRoom, preloadAblySdk } from "@/lib/realtime/client";
import { extractYouTubeId } from "@/lib/youtube";
import type { RoomSnapshot } from "@/types";

export default function HomePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [videoLink, setVideoLink] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const savedName = window.localStorage.getItem("daftrave-name")?.trim();
    if (savedName) setDisplayName(savedName.slice(0, 24));
    preloadAblySdk();
  }, []);

  function getDisplayName(): string | null {
    const name = displayName.trim();
    if (!name) {
      setError("Escribe tu nombre para que tus amigos sepan quién eres.");
      return null;
    }
    if (name.length > 24) {
      setError("Tu nombre debe tener 24 caracteres o menos.");
      return null;
    }
    window.localStorage.setItem("daftrave-name", name);
    setError("");
    return name;
  }

  async function createRoom(event: FormEvent) {
    event.preventDefault();
    const name = getDisplayName();
    if (!name) return;
    const videoId = extractYouTubeId(videoLink);
    if (!videoId) {
      setError("Pega un enlace válido de YouTube para iniciar la sala.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/rooms", { method: "POST" });
      const result = (await response.json()) as {
        roomId?: string;
        hostId?: string;
        hostCredential?: string;
        error?: string;
      };
      if (!response.ok || !result.roomId || !result.hostId || !result.hostCredential) {
        throw new Error(result.error || "No se pudo crear la sala.");
      }

      const user = { id: result.hostId, name, isHost: true };
      const snapshot: RoomSnapshot = {
        roomId: result.roomId,
        name: `Sala de ${name}`,
        hostId: result.hostId,
        users: [user],
        messages: [],
        playlist: [],
        videoId,
        currentTime: 0,
        isPlaying: false,
      };
      cacheRoom(snapshot, result.hostId, result.hostCredential);
      router.push(`/room/${snapshot.roomId}`);
    } catch (cause) {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : "No se pudo crear la sala.");
    }
  }

  function joinRoom(event: FormEvent) {
    event.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (!/^[A-F0-9]{8}$/.test(code)) {
      setError("El código debe tener 8 caracteres.");
      return;
    }
    if (!getDisplayName()) return;
    setBusy(true);
    router.push(`/room/${code}`);
  }

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-ink px-4 text-white sm:px-6">
      <header className="mx-auto flex h-[72px] w-full max-w-6xl items-center sm:h-[82px]">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-blue/30 bg-blue/10 text-blue-bright">
            <Radio size={19} />
          </span>
          daft<span className="-ml-2 text-blue-bright">Rave</span>
        </Link>
        <span className="ml-auto hidden items-center gap-2 text-xs text-muted sm:flex">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Reproduce juntos, en tiempo real
        </span>
      </header>

      <section className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 pb-12 pt-4 sm:gap-12 sm:pt-10 lg:min-h-[calc(100vh-82px)] lg:grid-cols-[1.05fr_.8fr] lg:gap-14 lg:pb-24">
        <div className="min-w-0">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#263448] bg-[#0b1018] px-3 py-1.5 text-xs text-[#b8c5d8] sm:mb-6">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-bright" /> Tu cine compartido
          </div>
          <h1 className="max-w-2xl text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.04em] sm:text-5xl lg:text-6xl">
            Watch together.
            <br />
            <span className="text-blue-bright">Anywhere.</span>
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-muted sm:mt-6 sm:text-lg sm:leading-7">
            Disfruta YouTube con tus amigos, estés donde estés. Crea una sala, comparte el código y dale al play.
          </p>
          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5 text-xs text-[#a2afc2] sm:mt-9">
            <span className="flex items-center gap-2">
              <Youtube size={15} className="shrink-0 text-blue-bright" /> YouTube oficial
            </span>
            <span className="flex items-center gap-2">
              <Users size={15} className="shrink-0 text-blue-bright" /> Sincronizado
            </span>
            <span className="flex items-center gap-2">
              <Link2 size={15} className="shrink-0 text-blue-bright" /> Sin registro
            </span>
          </div>
        </div>

        <div className="panel mx-auto w-full min-w-0 max-w-[440px] p-5 sm:p-8">
          <h2 className="text-lg font-semibold">Empieza a ver juntos</h2>
          <p className="mt-1 text-sm text-muted">Elige un nombre y el video con el que empezará la sala.</p>
          <form onSubmit={createRoom}>
            <label className="mt-5 block text-xs font-medium text-[#cbd6e5] sm:mt-6" htmlFor="display-name">
              Tu nombre
            </label>
            <input
              id="display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={24}
              placeholder="¿Cómo te llamas?"
              className="mt-2 h-11 w-full rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
            />
            <label className="mt-4 block text-xs font-medium text-[#cbd6e5]" htmlFor="start-video">
              Video para empezar
            </label>
            <input
              id="start-video"
              type="url"
              value={videoLink}
              onChange={(event) => setVideoLink(event.target.value)}
              placeholder="Pega un enlace de YouTube"
              className="mt-2 h-11 w-full rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue text-sm font-semibold text-white transition hover:bg-blue-bright disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? "Conectando…" : "Crear sala"} {!busy && <ArrowRight size={16} />}
            </button>
          </form>
          <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[.15em] text-[#65748a] sm:my-6">
            <span className="h-px flex-1 bg-[#263448]" /> o únete a una sala <span className="h-px flex-1 bg-[#263448]" />
          </div>
          <form onSubmit={joinRoom}>
            <label htmlFor="room-code" className="block text-xs font-medium text-[#cbd6e5]">
              Código de sala
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="room-code"
                value={roomCode}
                onChange={(event) =>
                  setRoomCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8))
                }
                maxLength={8}
                placeholder="Ej. A1B2C3D4"
                className="h-11 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base uppercase tracking-widest outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#31435b] px-3.5 text-sm font-medium text-[#e1e9f4] transition hover:border-blue/70 hover:bg-blue/5 disabled:opacity-50 sm:px-4"
              >
                Unirse <ArrowRight size={15} />
              </button>
            </div>
          </form>
          {error && (
            <p role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
          <p className="mt-5 text-center text-[10px] leading-5 text-[#65748a] sm:mt-6">
            Los videos se reproducen directamente desde YouTube.
            <br />
            daftRave no almacena ni retransmite contenido.
          </p>
        </div>
      </section>
      <footer className="mx-auto w-full max-w-6xl border-t border-[#172231] py-5 text-xs text-[#65748a]">
        daftRave · Hecho para ver juntos
      </footer>
    </main>
  );
}
