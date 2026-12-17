"use client";

import type * as AblyTypes from "ably";
import type { RoomSession, RoomSnapshot } from "@/types";

const cachedRooms = new Map<string, RoomSession>();
let ablySdkPromise: Promise<void> | null = null;

export function preloadAblySdk(): void {
  if (typeof window === "undefined" || window.Ably?.Realtime || ablySdkPromise) return;
  void loadAblySdk().catch(() => undefined);
}

function loadAblySdk(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("El cliente realtime solo está disponible en el navegador."));
  }
  if (window.Ably?.Realtime) return Promise.resolve();
  if (ablySdkPromise) return ablySdkPromise;

  ablySdkPromise = new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      ablySdkPromise = null;
      reject(new Error("La carga del servicio realtime tardó demasiado. Revisa tu conexión."));
    }, 25000);

    const finishResolve = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (window.Ably?.Realtime) {
        resolve();
      } else {
        ablySdkPromise = null;
        reject(new Error("No se pudo cargar el SDK de Ably."));
      }
    };

    const finishReject = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      ablySdkPromise = null;
      reject(new Error("No se pudo cargar el SDK de Ably. Revisa tu conexión."));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://cdn.ably.com/lib/ably.min-2.js"]',
    );
    if (existing) {
      if (window.Ably?.Realtime) {
        finishResolve();
        return;
      }
      existing.addEventListener("load", finishResolve, { once: true });
      existing.addEventListener("error", finishReject, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://cdn.ably.com/lib/ably.min-2.js";
    script.async = true;
    script.onload = finishResolve;
    script.onerror = finishReject;
    document.head.appendChild(script);
  });

  return ablySdkPromise;
}

interface AuthFetchError extends Error {
  fatal?: boolean;
}

async function fetchRealtimeToken(
  params: Record<string, string>,
  attempt = 0,
): Promise<AblyTypes.TokenDetails | AblyTypes.TokenRequest> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch("/api/realtime-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = (await response.json().catch(() => null)) as
      | (AblyTypes.TokenDetails & { error?: undefined })
      | (AblyTypes.TokenRequest & { error?: undefined })
      | { error?: string }
      | null;

    if (!response.ok || !payload || "error" in payload) {
      const message =
        (payload && "error" in payload && typeof payload.error === "string" && payload.error) ||
        `No se pudo autenticar la sala (HTTP ${response.status}).`;
      const error = new Error(message) as AuthFetchError;
      // 400 invalid identity or 503 with explicit ABLY_API_KEY configuration error should surface clearly.
      if (response.status >= 400 && response.status < 500) {
        error.fatal = true;
      } else if (message.includes("ABLY_API_KEY")) {
        error.fatal = true;
      }
      throw error;
    }

    return payload as AblyTypes.TokenDetails | AblyTypes.TokenRequest;
  } catch (cause) {
    const isFatal = Boolean((cause as AuthFetchError | null)?.fatal);
    if (attempt < 2 && !isFatal) {
      await new Promise((resolve) => window.setTimeout(resolve, 1000 * (attempt + 1)));
      return fetchRealtimeToken(params, attempt + 1);
    }
    if (cause instanceof DOMException && cause.name === "AbortError") {
      throw new Error("Tu conexión tardó demasiado al autenticar. Reintentando…");
    }
    throw cause;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function createGuestId(): string {
  return `guest.${crypto.randomUUID()}`;
}

export async function createRealtimeClient(
  roomId: string,
  clientId: string,
  hostCredential: string | null,
  onAuthError?: (message: string, fatal: boolean) => void,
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
    echoMessages: true,
    queueMessages: true,
    // Skip Ably's external internet-up.ably-realtime.com check, which frequently false-fails on unstable mobile networks.
    disableConnectivityCheck: true,
    disconnectedRetryTimeout: 3000,
    suspendedRetryTimeout: 10000,
    realtimeRequestTimeout: 25000,
    httpRequestTimeout: 25000,
    authCallback: (_tokenParams, callback) => {
      void fetchRealtimeToken(params)
        .then((tokenDetailsOrRequest) => {
          callback(null, tokenDetailsOrRequest);
        })
        .catch((cause) => {
          const authErr = cause as AuthFetchError | null;
          const message =
            authErr instanceof Error ? authErr.message : "No se pudo autenticar con el servidor.";
          onAuthError?.(message, Boolean(authErr?.fatal));
          callback(message, null);
        });
    },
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
  const cleanSnapshot: RoomSnapshot = {
    ...snapshot,
    messages: snapshot.messages.map(({ pending: _pending, ...message }) => message),
  };
  const session = { snapshot: cleanSnapshot, userId, hostCredential };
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
