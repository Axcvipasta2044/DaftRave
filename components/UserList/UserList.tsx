"use client";

import { Crown, Users } from "lucide-react";
import type { RoomUser } from "@/types";

export function UserList({ users }: { users: RoomUser[] }) {
  return (
    <section className="panel p-4">
      <div className="mb-4 flex items-center gap-2">
        <Users size={16} className="text-blue-bright" />
        <h2 className="text-sm font-semibold">En la sala</h2>
        <span className="ml-auto text-xs text-muted">{users.length}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {users.map((user) => (
          <div key={user.id} className="flex items-center gap-2 rounded-full border border-[#263448] bg-[#0a0f16] py-1.5 pl-1.5 pr-3">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-blue/15 text-[11px] font-semibold text-blue-bright">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-xs text-[#dce4ef]">{user.name}</span>
            {user.isHost && <Crown size={13} className="text-amber-300" aria-label="Anfitrión" />}
          </div>
        ))}
      </div>
    </section>
  );
}
