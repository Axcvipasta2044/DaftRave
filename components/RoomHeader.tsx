"use client";

import Link from "next/link";
import { Check, Copy, LogOut, Radio } from "lucide-react";
import { useState } from "react";

interface RoomHeaderProps {
  roomName: string;
  roomId: string;
  connected: boolean;
  onLeave: () => void;
}

export function RoomHeader({ roomName, roomId, connected, onLeave }: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  async function copyInvite() {
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <header className="flex min-h-[72px] items-center justify-between border-b border-[#172231] px-4 sm:px-8">
      <Link href="/" onClick={onLeave} className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue/15 text-blue-bright">
          <Radio size={18} />
        </span>
        daft<span className="-ml-2 text-blue-bright">Rave</span>
      </Link>
      <div className="flex min-w-0 items-center gap-3">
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
          className="flex h-9 items-center gap-2 rounded-lg border border-[#263448] px-3 text-xs font-medium text-[#d9e3f2] transition hover:border-blue/70 hover:text-white"
          aria-label="Copiar invitación"
        >
          {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
          <span>{copied ? "Copiado" : "Invitar"}</span>
        </button>
        <span className="flex items-center gap-2 text-xs text-muted" title={connected ? "Conectado" : "Reconectando"}>
          <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400" : "bg-amber-400 pulse-dot"}`} />
          <span className="hidden md:inline">{connected ? "En línea" : "Reconectando"}</span>
        </span>
        <button
          type="button"
          onClick={onLeave}
          className="rounded-lg p-2 text-muted transition hover:bg-white/5 hover:text-white"
          aria-label="Salir de la sala"
        >
          <LogOut size={17} />
        </button>
      </div>
    </header>
  );
}
