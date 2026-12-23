import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  MonitorUp,
  Move,
  Puzzle,
  Radio,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Extensión v1.1 — Crunchyroll y Chat Flotante",
  description:
    "Descarga gratis la extensión de daftRave v1.1: sincroniza Crunchyroll y lleva el chat flotante movible y minimizable al compartir pantalla o usar otras apps.",
};

export default function ExtensionPage() {
  return (
    <main className="min-h-screen w-full overflow-x-clip bg-ink px-4 text-white sm:px-6">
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
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-300">
            <Puzzle size={14} /> v1.1.0 · 100% gratis · Chrome, Brave, Edge y Firefox
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-4xl">
            Extensión daftRave: Crunchyroll y Chat Flotante
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            Una sola extensión para <strong className="text-[#dce4ef]">dos cosas</strong>: sincronizar{" "}
            <span className="text-[#ff9a57]">Crunchyroll</span> con tu propia cuenta y llevar el{" "}
            <strong className="text-cyan-300">chat flotante movible y minimizable</strong> en cualquier pestaña o ventana aparte cuando{" "}
            <strong className="text-white">compartes pantalla</strong> o usas otras apps.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="/daftrave-extension.zip?v=1.1.0"
              download="daftrave-extension.zip"
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-cyan-600 px-5 text-sm font-semibold text-white transition hover:bg-cyan-500"
            >
              <Download size={17} /> Descargar extensión v1.1 (.zip)
            </a>
            <Link
              href="/"
              className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#263448] px-4 text-sm font-medium text-[#dce4ef] transition hover:border-blue/70 hover:text-white"
            >
              Crear una sala ahora
            </Link>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <Move size={16} className="mb-2 text-cyan-300" />
              <p className="font-semibold text-white">Movible y minimizable</p>
              <p className="mt-1">Arrástralo a cualquier lugar y minimízalo en una burbuja con contador de no leídos.</p>
            </div>
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <MonitorUp size={16} className="mb-2 text-blue-bright" />
              <p className="font-semibold text-white">Chat al compartir pantalla</p>
              <p className="mt-1">Al salir de la sala mientras compartes, el chat aparece en tus demás pestañas.</p>
            </div>
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <ExternalLink size={16} className="mb-2 text-emerald-400" />
              <p className="font-semibold text-white">Ventana para apps</p>
              <p className="mt-1">Botón ↗ para abrir una mini ventana independiente junto a cualquier app de PC.</p>
            </div>
            <div className="rounded-xl border border-[#1c2838] bg-[#080d14] p-3.5 text-xs text-[#a2afc2]">
              <ShieldCheck size={16} className="mb-2 text-[#F47521]" />
              <p className="font-semibold text-white">Crunchyroll oficial</p>
              <p className="mt-1">Sincroniza play, pausa y episodio usando cada quien su propia cuenta.</p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Instalar / actualizar en Chrome, Brave o Edge (PC)
            </h2>
            <ol className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  1
                </span>
                <span>
                  Descarga <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">daftrave-extension.zip</code> y descomprímelo en una carpeta permanente (si ya tenías la v1.0, reemplázala).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  2
                </span>
                <span>
                  Abre <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">brave://extensions</code> (o <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">chrome://extensions</code> / <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">edge://extensions</code>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  3
                </span>
                <span>Activa <strong>Modo de desarrollador</strong> (arriba a la derecha).</span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  4
                </span>
                <span>
                  Pulsa <strong>Cargar descomprimida</strong> y elige la carpeta (verifica que diga <strong>v1.1.0</strong>).
                </span>
              </li>
            </ol>
          </article>

          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Cómo usarla al compartir pantalla o Crunchyroll
            </h2>
            <ol className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-cyan-400/20 text-xs font-bold text-cyan-300">
                  1
                </span>
                <span>
                  <strong>Compartir pantalla:</strong> inicia la transmisión en <Link href="/" className="text-blue-bright underline">daftRave</Link>. Al cambiar de pestaña verás el chat flotante listo para mover, minimizar o abrir en ventana aparte (<strong>↗</strong>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-cyan-400/20 text-xs font-bold text-cyan-300">
                  2
                </span>
                <span>
                  <strong>Otras apps de PC:</strong> abre el ícono de la extensión y pulsa <strong>Ventana flotante (para apps)</strong>.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F47521]/20 text-xs font-bold text-[#ff9a57]">
                  3
                </span>
                <span>
                  <strong>Crunchyroll:</strong> abre el episodio en <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">crunchyroll.com</code>, pulsa la extensión y crea la sala o únete con el código.
                </span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" />
                <span>
                  En <strong>Firefox PC</strong>: abre <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">about:debugging#/runtime/this-firefox</code> → <strong>Cargar complemento temporal</strong> → <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">manifest.json</code>.
                </span>
              </li>
            </ol>
          </article>
        </div>
      </section>
    </main>
  );
}
