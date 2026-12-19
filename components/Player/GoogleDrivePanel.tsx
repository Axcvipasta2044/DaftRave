"use client";

import { ExternalLink, HardDrive } from "lucide-react";
import { FormEvent, useState } from "react";
import {
  buildGoogleDriveFileUrl,
  buildGoogleDrivePreviewUrl,
  extractGoogleDriveFileId,
} from "@/lib/google-drive";

interface GoogleDrivePanelProps {
  fileId: string | null;
  canManage: boolean;
  compact?: boolean;
  onChangeFile: (fileId: string) => void;
}

export function GoogleDrivePanel({
  fileId,
  canManage,
  compact = false,
  onChangeFile,
}: GoogleDrivePanelProps) {
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextFileId = extractGoogleDriveFileId(link);
    if (!nextFileId) {
      setError("Pega un enlace válido de un archivo de video de Google Drive.");
      return;
    }
    onChangeFile(nextFileId);
    setLink("");
    setError("");
  }

  return (
    <section className="panel overflow-hidden">
      <div className={`border-b border-[#1c2838] p-4 sm:p-5 ${compact ? "hidden lg:block" : ""}`}>
        <div className="flex items-center gap-2">
          <HardDrive size={17} className="text-emerald-300" />
          <h2 className="text-sm font-semibold">Google Drive</h2>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">
          El video se abre con el reproductor de Drive. Cada participante controla su propia
          reproducción; pausa y posición no se sincronizan automáticamente.
        </p>
        <p className="mt-2 text-[11px] leading-4 text-amber-200/90">
          El archivo debe tener el acceso configurado como “Cualquier persona con el enlace”.
        </p>
        {fileId && (
          <p className="mt-2 text-[11px] leading-4 text-[#a2afc2]">
            Si Drive pide iniciar sesión, ábrelo desde aquí: el acceso no se puede completar dentro
            del reproductor incrustado.
          </p>
        )}
        {canManage && (
          <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="Pega un enlace compartido de Drive"
              aria-label="Enlace del video de Google Drive"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-emerald-400/70 sm:text-xs"
            />
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              Cambiar video
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}
      </div>
      {compact ? (
        <div className="flex items-center justify-between gap-2 p-3 lg:hidden">
          <span className="truncate text-xs font-medium text-[#dce4ef]">
            {fileId ? "Video de Google Drive" : "No hay video seleccionado"}
          </span>
          {fileId && (
            <a
              href={buildGoogleDriveFileUrl(fileId)}
              target="_self"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 text-xs font-semibold text-emerald-200"
            >
              Iniciar sesión / abrir Drive <ExternalLink size={13} />
            </a>
          )}
        </div>
      ) : fileId ? (
        <div className="relative aspect-video bg-black">
          <iframe
            key={fileId}
            src={buildGoogleDrivePreviewUrl(fileId)}
            title="Reproductor de Google Drive"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="grid aspect-video place-items-center bg-[#080d14] px-4 text-center text-xs text-muted">
          Esperando que el Admin comparta un video de Drive.
        </div>
      )}
      {fileId && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:px-4">
          <span className="min-w-0 truncate text-[10px] text-muted">Video compartido de Drive</span>
          <a
            href={buildGoogleDriveFileUrl(fileId)}
            target="_self"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 text-xs font-medium text-emerald-200 transition hover:bg-emerald-400/10"
          >
            Iniciar sesión / abrir en Google Drive <ExternalLink size={13} />
          </a>
        </div>
      )}
    </section>
  );
}
