"use client";

import type { PubSubClient, TokenDetails, TokenRequest } from "@ably/pubsub-device";
import type { RoomSession, RoomSnapshot } from "@/types";

const cachedRooms = new Map<string, RoomSession>();

interface AuthFetchError extends Error {
  fatal?: boolean;
}

async function fetchRealtimeToken(
  params: Record<string, string>,
  attempt = 0,
): Promise<TokenDetails | TokenRequest> {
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
      | (TokenDetails & { error?: undefined })
      | (TokenRequest & { error?: undefined })
      | { error?: string }
      | null;

    if (!response.ok || !payload || "error" in payload) {
      const message =
        (payload && "error" in payload && typeof payload.error === "string" && payload.error) ||
        `No se pudo autenticar la sala (HTTP ${response.status}).`;
      const error = new Error(message) as AuthFetchError;
      if (response.status >= 400 && response.status < 500) {
        error.fatal = true;
      } else if (message.includes("ABLY_API_KEY")) {
        error.fatal = true;
      }
      throw error;
    }

    return payload as TokenDetails | TokenRequest;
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
): Promise<PubSubClient> {
  const params: Record<string, string> = {
    roomId,
    clientId,
  };
  if (hostCredential) params.hostCredential = hostCredential;

  const {
    createClient,
    FetchRequest,
    RealtimePresence,
    WebSocketTransport,
    XHRPolling,
    XHRRequest,
  } = await import("@ably/pubsub-device/modular");

  return createClient({
    clientId,
    echoMessages: true,
    queueMessages: true,
    disableConnectivityCheck: true,
    disconnectedRetryTimeout: 3000,
    suspendedRetryTimeout: 10000,
    realtimeRequestTimeout: 25000,
    httpRequestTimeout: 25000,
    plugins: {
      WebSocketTransport,
      XHRPolling,
      FetchRequest,
      XHRRequest,
      RealtimePresence,
    },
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
      // If chat photos exceed sessionStorage quota, persist session without message image blobs.
      try {
        const lightSession: RoomSession = {
          ...session,
          snapshot: {
            ...cleanSnapshot,
            messages: cleanSnapshot.messages.map(({ image: _img, userAvatar: _av, ...m }) => m),
          },
        };
        window.sessionStorage.setItem(
          `daftrave-room:${snapshot.roomId}`,
          JSON.stringify(lightSession),
        );
      } catch {
        // Ignore private-mode storage failures.
      }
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
