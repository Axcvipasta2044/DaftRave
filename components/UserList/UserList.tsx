"use client";

import { Camera, Crown, Shield, ShieldOff, Users, X } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { compressAvatarFile } from "@/lib/media/compressImage";
import type { RoomUser } from "@/types";

interface UserListProps {
  users: RoomUser[];
  currentUserId: string;
  isAdmin: boolean;
  onTransferAdmin: (targetUserId: string) => void;
  onToggleSubAdmin: (targetUserId: string, enabled: boolean) => void;
  onUpdateAvatar?: (avatar: string | null) => void;
}

export function UserList({
  users,
  currentUserId,
  isAdmin,
  onTransferAdmin,
  onToggleSubAdmin,
  onUpdateAvatar,
}: UserListProps) {
  const [confirmingAdminId, setConfirmingAdminId] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!confirmingAdminId) return;
    const timer = window.setTimeout(() => setConfirmingAdminId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingAdminId]);

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onUpdateAvatar) return;
    try {
      setAvatarError("");
      const compressed = await compressAvatarFile(file);
      onUpdateAvatar(compressed);
    } catch (cause) {
      setAvatarError(cause instanceof Error ? cause.message : "No se pudo actualizar tu foto.");
    }
  }

  return (
    <section className="panel p-4">
      <div className="mb-3 flex items-center gap-2 sm:mb-4">
        <Users size={16} className="text-blue-bright" />
        <h2 className="text-sm font-semibold">En la sala</h2>
        <span className="ml-auto text-xs text-muted">{users.length}</span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarChange}
        className="hidden"
      />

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
              {isSelf && onUpdateAvatar ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Cambiar tu foto de perfil"
                  aria-label="Cambiar tu foto de perfil"
                  className="group relative grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-blue/15 text-[11px] font-semibold text-blue-bright"
                >
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.name} className="h-full w-full object-cover" />
                  ) : (
                    user.name.slice(0, 1).toUpperCase()
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-black/55 text-white opacity-0 transition group-hover:opacity-100">
                    <Camera size={11} />
                  </span>
                </button>
              ) : (
                <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-blue/15 text-[11px] font-semibold text-blue-bright">
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.name} className="h-full w-full object-cover" />
                  ) : (
                    user.name.slice(0, 1).toUpperCase()
                  )}
                </span>
              )}
              <span className="text-xs text-[#dce4ef]">
                {user.name}
                {isSelf && <span className="ml-1 text-[10px] text-muted">(Tú)</span>}
              </span>
              {isSelf && onUpdateAvatar && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#263448] px-2 py-0.5 text-[10px] text-[#a2afc2] transition hover:border-blue/60 hover:text-white"
                >
                  <Camera size={10} /> {user.avatar ? "Cambiar foto" : "Poner foto"}
                </button>
              )}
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
      {avatarError && (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          {avatarError}
        </p>
      )}
      <p className="mt-2.5 text-[10px] text-muted">
        Admin gestiona roles y sala · Sub-admin puede reproducir, saltar y quitar videos.
      </p>
    </section>
  );
}
