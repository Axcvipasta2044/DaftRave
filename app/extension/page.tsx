import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, Puzzle, Radio, ShieldCheck, Tv } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Extensión para Crunchyroll",
  description:
    "Descarga gratis la extensión de daftRave para sincronizar Crunchyroll con tus amigos usando cada quien su propia cuenta.",
};

export default function ExtensionPage() {
  return (
    <main className="min-h-screen w-full overflow-x-hidden bg-ink px-4 text-white sm:px-6">
      <header className="mx-auto flex h-[72px] w-full max-w-4xl items-center justify-between sm:h-[82px]">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-blue/30 bg-blue/10 text-blue-bright">
            <Radio size={19} />
          </span>
          daft<span className="-ml-2 text-blue-bright">Rave</span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#263448] px-3 py-1.5 text-xs font-medium text-[#d9e3f2] transition hover:border-blue/70 hover:text-white"
        >
          <ArrowLeft size={14} /> Volver al inicio
        </Link>
      </header>

      <section className="mx-auto max-w-4xl pb-16 pt-4 sm:pt-8">
        <div className="panel overflow-hidden p-6 sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F47521]/35 bg-[#F47521]/15 px-3 py-1 text-xs font-semibold text-[#ff9a57]">
            <Tv size={14} /> 100% gratis · Chrome, Brave, Edge y Firefox
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-4xl">
            Extensión daftRave para Crunchyroll
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            Sincroniza <strong className="text-[#dce4ef]">play, pausa, segundo exacto, chat con respuestas y cambio de anfitrión</strong> directamente sobre{" "}
            <span className="text-[#ff9a57]">crunchyroll.com</span>. Cada participante usa su propia cuenta de Crunchyroll — daftRave nunca descarga ni retransmite video.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="/daftrave-extension.zip"
              download="daftrave-extension.zip"
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#F47521] px-5 text-sm font-semibold text-white transition hover:bg-[#ff8a3d]"
            >
              <Download size={17} /> Descargar extensión (.zip)
            </a>
            <Link
              href="/"
              className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#263448] px-4 text-sm font-medium text-[#dce4ef] transition hover:border-blue/70 hover:text-white"
            >
              Crear una sala ahora
            </Link>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <ShieldCheck size={16} className="mb-2 text-emerald-400" />
              <p className="font-semibold text-white">Cada quien su cuenta</p>
              <p className="mt-1">Funciona sobre el reproductor oficial de Crunchyroll sin pedir contraseñas.</p>
            </div>
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <Puzzle size={16} className="mb-2 text-[#F47521]" />
              <p className="font-semibold text-white">Chat flotante integrado</p>
              <p className="mt-1">Panel lateral minimizable encima del anime con respuestas y rol de anfitrión.</p>
            </div>
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <CheckCircle2 size={16} className="mb-2 text-blue-bright" />
              <p className="font-semibold text-white">Compatible con la web</p>
              <p className="mt-1">Quien vea en celular o TV puede entrar a la misma sala web para chatear y sincronizar.</p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Instalar en Chrome, Brave, Edge u Opera (PC)
            </h2>
            <ol className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  1
                </span>
                <span>
                  Descarga <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">daftrave-extension.zip</code> y descomprímelo en una carpeta permanente (por ejemplo <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">daftRave-ext</code>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  2
                </span>
                <span>
                  Abre <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">chrome://extensions</code> (o <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">edge://extensions</code> / <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">brave://extensions</code>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  3
                </span>
                <span>Activa el interruptor <strong>Modo de desarrollador</strong> (arriba a la derecha).</span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  4
                </span>
                <span>
                  Haz clic en <strong>Cargar descomprimida</strong> y selecciona la carpeta que descomprimiste. ¡Listo!
                </span>
              </li>
            </ol>
          </article>

          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Instalar en Firefox (PC) y cómo usarla
            </h2>
            <ol className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F47521]/20 text-xs font-bold text-[#ff9a57]">
                  1
                </span>
                <span>
                  Para probar al instante en Firefox PC: abre{" "}
                  <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">about:debugging#/runtime/this-firefox</code>, pulsa <strong>Cargar complemento temporal</strong> y elige el archivo <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">manifest.json</code>.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F47521]/20 text-xs font-bold text-[#ff9a57]">
                  2
                </span>
                <span>
                  Para dejarla permanente en Firefox PC y Android (gratis): puedes subir el mismo <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">.zip</code> como complemento no listado en <strong>addons.mozilla.org</strong>.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F47521]/20 text-xs font-bold text-[#ff9a57]">
                  3
                </span>
                <span>
                  <strong>Uso rápido:</strong> abre un episodio en Crunchyroll, pulsa el ícono de daftRave y crea la sala — o crea la sala desde <Link href="/" className="text-blue-bright underline">daftRave</Link> y pulsa <strong>Abrir episodio en Crunchyroll</strong>.
                </span>
              </li>
            </ol>
          </article>
        </div>
      </section>
    </main>
  );
}
