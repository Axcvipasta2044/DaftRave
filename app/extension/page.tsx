import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageCircle,
  MonitorUp,
  Move,
  Puzzle,
  Radio,
  Tv,
} from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Extensión daftRave v1.1.1 — 2 modos en 1",
  description:
    "La extensión de daftRave tiene 2 modos separados con la misma sesión: Watch Party en Crunchyroll y Solo Chat Flotante movible al compartir pantalla.",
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
            <Puzzle size={14} /> v1.1.1 · Gratis · Chrome, Brave, Edge y Firefox
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-4xl">
            Extensión daftRave
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            Una sola descarga con <strong className="text-white">2 modos separados</strong> que usan tu <strong className="text-white">misma sesión</strong>:
          </p>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#F47521]/35 bg-[#16100c] p-5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#ff9a57]">
                <Tv size={17} /> 1. Crunchyroll Watch Party
              </div>
              <p className="mt-2 text-xs leading-5 text-[#d7c6bc]">
                Solo en <strong className="text-white">crunchyroll.com</strong>. Sincroniza play, pausa, episodio, lista de usuarios, roles y chat usando la cuenta propia de cada persona.
              </p>
            </div>

            <div className="rounded-xl border border-cyan-400/35 bg-[#08141a] p-5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-cyan-300">
                <MessageCircle size={17} /> 2. Solo Chat Flotante (al transmitir)
              </div>
              <p className="mt-2 text-xs leading-5 text-[#b8d3df]">
                Al <strong className="text-white">compartir pantalla</strong> y salir a otra pestaña, aparece <strong className="text-white">solo el chat</strong> con tu misma sesión (sin controles de Crunchyroll): arrastrable a cualquier parte, minimizable con globo de no leídos y botón <strong>↗</strong> para ventana aparte sobre apps.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="/daftrave-extension.zip?v=1.1.1"
              download="daftrave-extension.zip"
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-cyan-600 px-5 text-sm font-semibold text-white transition hover:bg-cyan-500"
            >
              <Download size={17} /> Descargar extensión v1.1.1 (.zip)
            </a>
            <Link
              href="/"
              className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#263448] px-4 text-sm font-medium text-[#dce4ef] transition hover:border-blue/70 hover:text-white"
            >
              Ir al inicio
            </Link>
          </div>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Instalar / actualizar en Brave, Chrome o Edge
            </h2>
            <ol className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  1
                </span>
                <span>
                  Descarga y descomprime <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">daftrave-extension.zip</code>.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  2
                </span>
                <span>
                  Abre <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">brave://extensions</code> (o <code className="rounded bg-white/5 px-1.5 py-0.5 text-xs">chrome://extensions</code>).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  3
                </span>
                <span>Activa <strong>Modo de desarrollador</strong> y pulsa <strong>Cargar descomprimida</strong>.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue/20 text-xs font-bold text-blue-bright">
                  4
                </span>
                <span>Verifica que diga versión <strong>1.1.1</strong> (reconoce automáticamente tu sala de pantalla compartida).</span>
              </li>
            </ol>
          </article>

          <article className="panel p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Controles del chat flotante
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-[#cbd6e5]">
              <li className="flex gap-2.5">
                <Move size={17} className="mt-0.5 shrink-0 text-cyan-300" />
                <span><strong>Mover:</strong> arrastra la barra superior o la burbuja minimizada a cualquier esquina.</span>
              </li>
              <li className="flex gap-2.5">
                <MonitorUp size={17} className="mt-0.5 shrink-0 text-blue-bright" />
                <span><strong>Minimizar / abrir:</strong> pulsa <strong>—</strong> para convertirlo en burbuja y clic para volver a abrirlo.</span>
              </li>
              <li className="flex gap-2.5">
                <ExternalLink size={17} className="mt-0.5 shrink-0 text-emerald-400" />
                <span><strong>Usar otras apps:</strong> pulsa <strong>↗</strong> para sacar el chat a una ventana aparte.</span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#F47521]" />
                <span><strong>Misma sesión:</strong> envía y lee mensajes como tú mismo sin duplicarte.</span>
              </li>
            </ul>
          </article>
        </div>
      </section>
    </main>
  );
}
