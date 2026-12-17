"use client";

import { Crown, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { RoomUser } from "@/types";

interface UserListProps {
  users: RoomUser[];
  currentUserId: string;
  isHost: boolean;
  onTransferHost: (targetUserId: string) => void;
}

export function UserList({ users, currentUserId, isHost, onTransferHost }: UserListProps) {
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingUserId) return;
    const timer = window.setTimeout(() => setConfirmingUserId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingUserId]);

  return (
    <section className="panel p-4">
      <div className="mb-3 flex items-center gap-2 sm:mb-4">
        <Users size={16} className="text-blue-bright" />
        <h2 className="text-sm font-semibold">En la sala</h2>
        <span className="ml-auto text-xs text-muted">{users.length}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {users.map((user) => {
          const isSelf = user.id === currentUserId;
          const canPromote = isHost && !user.isHost && !isSelf;
          const isConfirming = confirmingUserId === user.id;

          return (
            <div
              key={user.id}
              className="flex flex-wrap items-center gap-2 rounded-full border border-[#263448] bg-[#0a0f16] py-1.5 pl-1.5 pr-3"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue/15 text-[11px] font-semibold text-blue-bright">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs text-[#dce4ef]">
                {user.name}
                {isSelf && <span className="ml-1 text-[10px] text-muted">(Tú)</span>}
              </span>
              {user.isHost && (
                <Crown size={13} className="text-amber-300" aria-label="Anfitrión" />
              )}
              {canPromote && !isConfirming && (
                <button
                  type="button"
                  onClick={() => setConfirmingUserId(user.id)}
                  className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 transition hover:bg-amber-300/20"
                >
                  <Crown size={11} /> Hacer anfitrión
                </button>
              )}
              {canPromote && isConfirming && (
                <span className="ml-0.5 inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onTransferHost(user.id);
                      setConfirmingUserId(null);
                    }}
                    className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-black transition hover:bg-amber-300"
                  >
                    ¿Confirmar?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingUserId(null)}
                    aria-label="Cancelar transferencia de anfitrión"
                    className="rounded-full p-0.5 text-muted hover:bg-white/10 hover:text-white"
                  >
                    <X size={12} />
                  </button>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {isHost && users.length > 1 && (
        <p className="mt-2.5 text-[10px] text-muted">
          Como anfitrión, puedes tocar &ldquo;Hacer anfitrión&rdquo; para pasar el control a otra persona.
        </p>
      )}
    </section>
  );
}
