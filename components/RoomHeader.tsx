"use client";

import Link from "next/link";
import { Check, Copy, LogOut, Radio, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { ConnectionStatus } from "@/types";

interface RoomHeaderProps {
  roomName: string;
  roomId: string;
  connectionStatus: ConnectionStatus;
  onReconnect: () => void;
  onLeave: () => void;
}

const STATUS_META: Record<ConnectionStatus, { label: string; dotClass: string }> = {
  connecting: { label: "Conectando…", dotClass: "bg-blue-bright pulse-dot" },
  connected: { label: "En línea", dotClass: "bg-emerald-400" },
  reconnecting: { label: "Reconectando…", dotClass: "bg-amber-400 pulse-dot" },
  disconnected: { label: "Sin conexión", dotClass: "bg-rose-400" },
  failed: { label: "Error de conexión", dotClass: "bg-rose-500" },
};

export function RoomHeader({
  roomName,
  roomId,
  connectionStatus,
  onReconnect,
  onLeave,
}: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const status = STATUS_META[connectionStatus];
  const canRetry = connectionStatus === "disconnected" || connectionStatus === "failed";

  async function copyInvite() {
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    const inviteMessage = `¡Te invito a la sala «${roomName}» en daftRave! 🎉\nCódigo: ${roomId}\n${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(inviteMessage);
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <header className="flex min-h-[54px] items-center justify-between gap-2 border-b border-[#172231] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] sm:min-h-[72px] sm:px-8">
      <Link
        href="/"
        onClick={onLeave}
        className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight text-white"
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue/15 text-blue-bright">
          <Radio size={18} />
        </span>
        daft<span className="-ml-1.5 text-blue-bright">Rave</span>
      </Link>
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {copyError && (
          <span role="alert" className="hidden text-[11px] text-rose-300 sm:inline">
            No se pudo copiar
          </span>
        )}
        <div className="hidden min-w-0 sm:block">
          <p className="truncate text-sm font-medium text-white">{roomName}</p>
          <p className="text-xs text-muted">Sala {roomId}</p>
        </div>
        <button
          type="button"
          onClick={copyInvite}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#263448] px-2.5 text-xs font-medium text-[#d9e3f2] transition hover:border-blue/70 hover:text-white sm:px-3"
          aria-label="Copiar invitación"
        >
          {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
          <span>{copied ? "Copiado" : "Invitar"}</span>
        </button>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted" title={status.label}>
          <span className={`h-2 w-2 rounded-full ${status.dotClass}`} />
          <span className="hidden md:inline">{status.label}</span>
        </span>
        {canRetry && (
          <button
            type="button"
            onClick={onReconnect}
            aria-label="Reintentar conexión"
            className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-blue/40 bg-blue/10 px-2 text-xs font-medium text-blue-bright transition hover:bg-blue/20"
          >
            <RefreshCw size={12} />
            <span className="hidden sm:inline">Reintentar</span>
          </button>
        )}
        <button
          type="button"
          onClick={onLeave}
          className="shrink-0 rounded-lg p-2 text-muted transition hover:bg-white/5 hover:text-white"
          aria-label="Salir de la sala"
        >
          <LogOut size={17} />
        </button>
      </div>
    </header>
  );
}
