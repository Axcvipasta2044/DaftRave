"use client";

import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Clapperboard,
  Globe,
  Link2,
  MonitorUp,
  Puzzle,
  Radio,
  Music2,
  Tv,
  Users,
  X,
  Youtube,
} from "lucide-react";
import { type ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { normalizeCrunchyrollUrl } from "@/lib/crunchyroll";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { extractBilibiliVideoId, serializeBilibiliVideoId } from "@/lib/bilibili";
import { normalizeFacebookVideoUrl } from "@/lib/facebook";
import {
  compressAvatarFile,
  isValidImageDataUrl,
  MAX_AVATAR_DATA_URL_LENGTH,
} from "@/lib/media/compressImage";
import { cacheRoom } from "@/lib/realtime/client";
import { extractYouTubeId } from "@/lib/youtube";
import { getTikTokVideoId } from "@/lib/tiktok";
import type { RoomPlatform, RoomSnapshot } from "@/types";

export default function HomePage() {
  const router = useRouter();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [platform, setPlatform] = useState<RoomPlatform>("youtube");
  const [displayName, setDisplayName] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [videoLink, setVideoLink] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const savedName = window.localStorage.getItem("daftrave-name")?.trim();
    if (savedName) setDisplayName(savedName.slice(0, 24));
    const savedAvatar = window.localStorage.getItem("daftrave-avatar");
    if (isValidImageDataUrl(savedAvatar, MAX_AVATAR_DATA_URL_LENGTH)) {
      setAvatar(savedAvatar);
    }
  }, []);

  async function handleAvatarSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const compressed = await compressAvatarFile(file);
      setAvatar(compressed);
      window.localStorage.setItem("daftrave-avatar", compressed);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo procesar tu foto de perfil.");
    }
  }

  function clearAvatar() {
    setAvatar(null);
    window.localStorage.removeItem("daftrave-avatar");
  }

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

    let videoId: string | null = null;
    let crunchyrollUrl: string | null = null;
    let bilibiliVideoId: string | null = null;
    let tiktokVideoId: string | null = null;
    let facebookUrl: string | null = null;

    if (platform === "youtube") {
      videoId = extractYouTubeId(videoLink);
      if (!videoId) {
        setError("Pega un enlace válido de YouTube para iniciar la sala.");
        return;
      }
    } else if (platform === "crunchyroll") {
      crunchyrollUrl = normalizeCrunchyrollUrl(videoLink);
      if (!crunchyrollUrl) {
        setError(
          "Pega un enlace válido de un episodio o serie de Crunchyroll (ej. crunchyroll.com/es/watch/...).",
        );
        return;
      }
    } else if (platform === "bilibili") {
      const parsedVideo = extractBilibiliVideoId(videoLink);
      if (!parsedVideo) {
        setError("Pega un enlace válido de un video de Bilibili (bilibili.com/video/BV...).");
        return;
      }
      bilibiliVideoId = serializeBilibiliVideoId(parsedVideo);
    } else if (platform === "tiktok") {
      if (videoLink.trim()) {
        tiktokVideoId = getTikTokVideoId(videoLink);
        if (!tiktokVideoId) {
          setError("Pega un enlace válido de un video de TikTok o déjalo vacío.");
          return;
        }
      } else {
        tiktokVideoId = null;
      }
    } else if (platform === "facebook") {
      facebookUrl = normalizeFacebookVideoUrl(videoLink);
      if (!facebookUrl) {
        setError("Pega un enlace válido de un video o reel público de Facebook.");
        return;
      }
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

      const user = { id: result.hostId, name, avatar, isHost: true, isSubAdmin: false };
      const snapshot: RoomSnapshot = {
        roomId: result.roomId,
        name: `Sala de ${name}`,
        platform,
        hostId: result.hostId,
        subAdminIds: [],
        users: [user],
        messages: [],
        playlist: [],
        videoId,
        crunchyrollUrl,
        bilibiliVideoId,
        tiktokVideoId,
        facebookUrl,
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

  const isCrunchyroll = platform === "crunchyroll";
  const isBilibili = platform === "bilibili";
  const isTikTok = platform === "tiktok";
  const isFacebook = platform === "facebook";
  const isScreen = platform === "screen";

  return (
    <main className="safe-area-x relative min-h-[100dvh] w-full overflow-x-clip bg-ink pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white">
      <header className="mx-auto flex h-[72px] w-full max-w-6xl items-center gap-3 sm:h-[82px]">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-blue/30 bg-blue/10 text-blue-bright">
            <Radio size={19} />
          </span>
          daft<span className="-ml-2 text-blue-bright">Rave</span>
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <Link
            href="/extension"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-[#0b1018] px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:border-cyan-300/70 hover:text-white"
          >
            <Puzzle size={14} className="text-cyan-300" />
            <span>Extensión v1.1</span>
          </Link>
          <span className="hidden items-center gap-2 text-xs text-muted sm:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> En tiempo real
          </span>
        </div>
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
            Disfruta YouTube, Crunchyroll, Bilibili, TikTok o comparte tu pantalla con amigos en tiempo real.
          </p>
          <PwaInstallButton />
          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5 text-xs text-[#a2afc2] sm:mt-9">
            <span className="flex items-center gap-2">
              <Youtube size={15} className="shrink-0 text-blue-bright" /> YouTube
            </span>
            <span className="flex items-center gap-2">
              <Tv size={15} className="shrink-0 text-[#F47521]" /> Crunchyroll
            </span>
            <span className="flex items-center gap-2">
              <Clapperboard size={15} className="shrink-0 text-emerald-300" /> Bilibili
            </span>
            <span className="flex items-center gap-2">
              <MonitorUp size={15} className="shrink-0 text-cyan-300" /> Compartir pantalla
            </span>
            <span className="flex items-center gap-2">
              <Users size={15} className="shrink-0 text-blue-bright" /> Salas compartidas
            </span>
            <span className="flex items-center gap-2">
              <Link2 size={15} className="shrink-0 text-blue-bright" /> Sin registro
            </span>
          </div>
        </div>

        <div className="panel mx-auto w-full min-w-0 max-w-[440px] p-5 sm:p-8">
          <h2 className="text-lg font-semibold">Empieza a ver juntos</h2>
          <p className="mt-1 text-sm text-muted">
            Elige plataforma, tu perfil y el enlace para iniciar la sala.
          </p>

          <div
            role="tablist"
            aria-label="Plataforma de video"
            className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[#1c2838] bg-[#070b11] p-1 sm:grid-cols-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={platform === "youtube"}
              onClick={() => {
                setPlatform("youtube");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition ${
                platform === "youtube"
                  ? "bg-blue/20 text-white ring-1 ring-blue/60"
                  : "text-muted hover:text-white"
              }`}
            >
              <Youtube size={15} className={platform === "youtube" ? "text-[#ff5555]" : "text-muted"} />
              YouTube
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isCrunchyroll}
              onClick={() => {
                setPlatform("crunchyroll");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition ${
                isCrunchyroll
                  ? "bg-[#F47521]/20 text-white ring-1 ring-[#F47521]/60"
                  : "text-muted hover:text-white"
              }`}
            >
              <Tv size={15} className={isCrunchyroll ? "text-[#F47521]" : "text-muted"} />
              Crunchyroll
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isBilibili}
              onClick={() => {
                setPlatform("bilibili");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition sm:gap-2 sm:text-xs ${
                isBilibili
                  ? "bg-emerald-400/15 text-white ring-1 ring-emerald-300/60"
                  : "text-muted hover:text-white"
              }`}
            >
              <Clapperboard size={14} className={isBilibili ? "text-emerald-300" : "text-muted"} />
              <span>Bilibili</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isTikTok}
              onClick={() => {
                setPlatform("tiktok");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition sm:gap-2 sm:text-xs ${
                isTikTok
                  ? "bg-pink-400/15 text-white ring-1 ring-pink-300/60"
                  : "text-muted hover:text-white"
              }`}
            >
              <Music2 size={14} className={isTikTok ? "text-pink-300" : "text-muted"} />
              <span>TikTok</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isFacebook}
              onClick={() => {
                setPlatform("facebook");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition sm:gap-2 sm:text-xs ${
                isFacebook
                  ? "bg-[#1877F2]/20 text-white ring-1 ring-[#1877F2]/70"
                  : "text-muted hover:text-white"
              }`}
            >
              <Globe size={14} className={isFacebook ? "text-[#4599ff]" : "text-muted"} />
              <span>Facebook</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isScreen}
              onClick={() => {
                setPlatform("screen");
                setVideoLink("");
                setError("");
              }}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold transition sm:text-xs ${
                isScreen
                  ? "bg-cyan-400/15 text-white ring-1 ring-cyan-300/60"
                  : "text-muted hover:text-white"
              }`}
            >
              <MonitorUp size={14} className={isScreen ? "text-cyan-300" : "text-muted"} />
              <span>Compartir pantalla</span>
            </button>
          </div>

          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarSelect}
            className="hidden"
          />

          <form onSubmit={createRoom}>
            <label className="mt-5 block text-xs font-medium text-[#cbd6e5]" htmlFor="display-name">
              Tu nombre y foto (opcional)
            </label>
            <div className="mt-2 flex items-center gap-2.5">
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  title="Elegir foto de perfil"
                  aria-label="Elegir foto de perfil"
                  className="grid h-11 w-11 place-items-center overflow-hidden rounded-full border border-[#263448] bg-[#080d14] text-muted transition hover:border-blue/70 hover:text-white"
                >
                  {avatar ? (
                    <img src={avatar} alt="Tu foto" className="h-full w-full object-cover" />
                  ) : (
                    <Camera size={17} />
                  )}
                </button>
                {avatar && (
                  <button
                    type="button"
                    onClick={clearAvatar}
                    aria-label="Quitar foto de perfil"
                    className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-[#263448] bg-[#0b1018] text-muted hover:text-white"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={24}
                placeholder="¿Cómo te llamas?"
                className="h-11 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
              />
            </div>
            {!isScreen ? (
              <>
                <label className="mt-4 block text-xs font-medium text-[#cbd6e5]" htmlFor="start-video">
                  {isCrunchyroll
                    ? "Episodio de Crunchyroll"
                    : isBilibili
                      ? "Video de Bilibili"
                      : isTikTok
                        ? "Video de TikTok (opcional)"
                        : isFacebook
                          ? "Video o reel de Facebook"
                          : "Video para empezar"}
                </label>
                <input
                  id="start-video"
                  type="url"
                  value={videoLink}
                  onChange={(event) => setVideoLink(event.target.value)}
                  placeholder={
                    isCrunchyroll
                      ? "https://www.crunchyroll.com/es/watch/..."
                      : isBilibili
                        ? "https://www.bilibili.com/video/BV..."
                        : isTikTok
                          ? "Opcional: pega un enlace o créala directo"
                          : isFacebook
                            ? "https://www.facebook.com/watch/?v=... o /reel/..."
                            : "Pega un enlace de YouTube"
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
                />
              </>
            ) : (
              <p className="mt-4 rounded-lg border border-cyan-400/20 bg-cyan-400/5 px-3 py-2.5 text-[11px] leading-4 text-[#b8d3df]">
                Crea una sala para transmitir tu pantalla (con audio opcional) sin pegar ningún enlace.
                Con la{" "}
                <Link href="/extension" className="font-medium text-cyan-300 underline underline-offset-2 hover:text-white">
                  extensión v1.1
                </Link>{" "}
                tendrás solo el chat flotante movible y minimizable al cambiar de pestaña o usar apps.
              </p>
            )}
            {isCrunchyroll && (
              <p className="mt-2 text-[11px] leading-4 text-[#a2afc2]">
                Cada persona abre Crunchyroll con su propia cuenta.{" "}
                <Link href="/extension" className="font-medium text-[#F47521] underline underline-offset-2 hover:text-white">
                  Instala la extensión gratis
                </Link>{" "}
                para sincronizar play, pausa y chat sobre Crunchyroll.
              </p>
            )}
            {isBilibili && (
              <p className="mt-2 text-[11px] leading-4 text-[#a2afc2]">
                Bilibili se reproduce en su reproductor integrado. La pausa y la posición pueden no
                sincronizarse automáticamente.
              </p>
            )}
            {isTikTok && (
              <p className="mt-2 text-[11px] leading-4 text-[#a2afc2]">
                El video se abre en el reproductor integrado. En la sala también encontrarás el
                juego para adivinar quién compartió cada TikTok.
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className={`mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-white transition disabled:cursor-wait disabled:opacity-60 ${
                isCrunchyroll
                  ? "bg-[#F47521] hover:bg-[#ff8a3d]"
                  : isBilibili
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : isTikTok
                      ? "bg-pink-600 hover:bg-pink-500"
                      : isScreen
                        ? "bg-cyan-600 hover:bg-cyan-500"
                        : "bg-blue hover:bg-blue-bright"
              }`}
            >
              {busy
                ? "Conectando…"
                : isCrunchyroll
                  ? "Crear sala de Crunchyroll"
                  : isBilibili
                    ? "Crear sala de Bilibili"
                    : isTikTok
                      ? "Crear sala de TikTok"
                      : isScreen
                        ? "Crear sala para compartir pantalla"
                        : "Crear sala"}{" "}
              {!busy && <ArrowRight size={16} />}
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
            YouTube se reproduce desde su reproductor oficial y Crunchyroll con la cuenta de cada usuario.
            <br />
            daftRave no almacena ni retransmite contenido.
          </p>
        </div>
      </section>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-[#172231] py-5 text-xs text-[#65748a]">
        <span>daftRave · Hecho para ver juntos</span>
        <Link href="/extension" className="text-[#9cb1ca] hover:text-white">
          Descargar extensión v1.1 (Crunchyroll y chat flotante) →
        </Link>
      </footer>
    </main>
  );
}
