"use client";

import type * as AblyTypes from "ably";
import type { RoomSession, RoomSnapshot } from "@/types";

const cachedRooms = new Map<string, RoomSession>();
let ablySdkPromise: Promise<void> | null = null;

function loadAblySdk(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("El cliente realtime solo está disponible en el navegador."));
  }
  if (window.Ably?.Realtime) return Promise.resolve();
  if (ablySdkPromise) return ablySdkPromise;

  ablySdkPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://cdn.ably.com/lib/ably.min-2.js"]',
    );
    if (existing) {
      existing.addEventListener(
        "load",
        () => {
          if (window.Ably?.Realtime) resolve();
          else {
            ablySdkPromise = null;
            reject(new Error("No se pudo cargar el SDK de Ably."));
          }
        },
        { once: true },
      );
      existing.addEventListener(
        "error",
        () => {
          ablySdkPromise = null;
          reject(new Error("No se pudo cargar el SDK de Ably."));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://cdn.ably.com/lib/ably.min-2.js";
    script.async = true;
    script.onload = () => {
      if (window.Ably?.Realtime) resolve();
      else {
        ablySdkPromise = null;
        reject(new Error("No se pudo cargar el SDK de Ably."));
      }
    };
    script.onerror = () => {
      ablySdkPromise = null;
      reject(new Error("No se pudo cargar el SDK de Ably."));
    };
    document.head.appendChild(script);
  });

  return ablySdkPromise;
}

export function createGuestId(): string {
  return `guest.${crypto.randomUUID()}`;
}

export async function createRealtimeClient(
  roomId: string,
  clientId: string,
  hostCredential: string | null,
): Promise<AblyTypes.RealtimeClient> {
  const params: Record<string, string> = {
    roomId,
    clientId,
  };
  if (hostCredential) params.hostCredential = hostCredential;

  await loadAblySdk();
  const Realtime = window.Ably?.Realtime;
  if (!Realtime) throw new Error("No se pudo iniciar el cliente de Ably.");

  return new Realtime({
    clientId,
    authUrl: "/api/realtime-token",
    authMethod: "POST",
    authParams: params,
  });
}

declare global {
  interface Window {
    Ably?: {
      Realtime: new (options: AblyTypes.ClientOptions) => AblyTypes.RealtimeClient;
    };
  }
}

export function cacheRoom(
  snapshot: RoomSnapshot,
  userId: string,
  hostCredential: string | null,
): RoomSession {
  const session = { snapshot, userId, hostCredential };
  cachedRooms.set(snapshot.roomId, session);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(`daftrave-room:${snapshot.roomId}`, JSON.stringify(session));
    } catch {
      // Ignore storage quota or private-mode failures.
    }
  }
  return session;
}

export function takeCachedRoom(roomId: string): RoomSession | undefined {
  const cached = cachedRooms.get(roomId);
  if (cached) return cached;

  if (typeof window === "undefined") return undefined;
  try {
    const stored = window.sessionStorage.getItem(`daftrave-room:${roomId}`);
    if (!stored) return undefined;
    const session = JSON.parse(stored) as RoomSession;
    if (session?.snapshot?.roomId !== roomId || typeof session.userId !== "string") return undefined;
    cachedRooms.set(roomId, session);
    return session;
  } catch {
    clearCachedRoom(roomId);
    return undefined;
  }
}

export function clearCachedRoom(roomId: string): void {
  cachedRooms.delete(roomId);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(`daftrave-room:${roomId}`);
    } catch {
      // Ignore storage failures.
    }
  }
}
