"use client";

import { Crown, Shield, ShieldOff, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { RoomUser } from "@/types";

interface UserListProps {
  users: RoomUser[];
  currentUserId: string;
  isAdmin: boolean;
  onTransferAdmin: (targetUserId: string) => void;
  onToggleSubAdmin: (targetUserId: string, enabled: boolean) => void;
}

export function UserList({
  users,
  currentUserId,
  isAdmin,
  onTransferAdmin,
  onToggleSubAdmin,
}: UserListProps) {
  const [confirmingAdminId, setConfirmingAdminId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingAdminId) return;
    const timer = window.setTimeout(() => setConfirmingAdminId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingAdminId]);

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
          const isSubAdmin = Boolean(user.isSubAdmin && !user.isHost);
          const canManageRoles = isAdmin && !user.isHost && !isSelf;
          const isConfirmingAdmin = confirmingAdminId === user.id;

          return (
            <div
              key={user.id}
              className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#263448] bg-[#0a0f16] py-1.5 pl-1.5 pr-3"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue/15 text-[11px] font-semibold text-blue-bright">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs text-[#dce4ef]">
                {user.name}
                {isSelf && <span className="ml-1 text-[10px] text-muted">(Tú)</span>}
              </span>
              {user.isHost && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  <Crown size={11} /> Admin
                </span>
              )}
              {isSubAdmin && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue/20 px-2 py-0.5 text-[10px] font-semibold text-blue-bright">
                  <Shield size={11} /> Sub-admin
                </span>
              )}
              {canManageRoles && (
                <div className="ml-0.5 flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleSubAdmin(user.id, !isSubAdmin)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                      isSubAdmin
                        ? "border-rose-400/30 bg-rose-400/10 text-rose-200 hover:bg-rose-400/20"
                        : "border-blue/40 bg-blue/10 text-blue-bright hover:bg-blue/20"
                    }`}
                  >
                    {isSubAdmin ? (
                      <>
                        <ShieldOff size={11} /> Quitar Sub-admin
                      </>
                    ) : (
                      <>
                        <Shield size={11} /> Sub-admin
                      </>
                    )}
                  </button>
                  {!isConfirmingAdmin ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingAdminId(user.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 transition hover:bg-amber-300/20"
                    >
                      <Crown size={11} /> Hacer Admin
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onTransferAdmin(user.id);
                          setConfirmingAdminId(null);
                        }}
                        className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-black transition hover:bg-amber-300"
                      >
                        ¿Confirmar?
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingAdminId(null)}
                        aria-label="Cancelar transferencia de Admin"
                        className="rounded-full p-0.5 text-muted hover:bg-white/10 hover:text-white"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2.5 text-[10px] text-muted">
        Admin gestiona roles y sala · Sub-admin puede reproducir, saltar y quitar videos.
      </p>
    </section>
  );
}
