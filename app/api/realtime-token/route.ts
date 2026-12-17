import * as Ably from "ably";
import { NextRequest, NextResponse } from "next/server";
import { getAblyApiKey, isValidRealtimeIdentity, isValidRoomId } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TokenParams {
  roomId: string;
  clientId: string;
  hostCredential: string | null;
}

async function parsePostParams(request: NextRequest): Promise<TokenParams> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      roomId: typeof body.roomId === "string" ? body.roomId.trim().toUpperCase() : "",
      clientId: typeof body.clientId === "string" ? body.clientId.trim() : "",
      hostCredential:
        typeof body.hostCredential === "string" && body.hostCredential.trim()
          ? body.hostCredential.trim()
          : null,
    };
  }

  const rawBody = await request.text();
  const form = new URLSearchParams(rawBody);
  const rawCredential = form.get("hostCredential")?.trim() ?? "";
  return {
    roomId: form.get("roomId")?.trim().toUpperCase() ?? "",
    clientId: form.get("clientId")?.trim() ?? "",
    hostCredential: rawCredential || null,
  };
}

function describeAblyServerError(error: unknown): { message: string; status: number } {
  const err = error as { code?: number; statusCode?: number; message?: string } | null;
  const code = err?.code ?? 0;

  if (code === 40160) {
    return {
      message:
        "La clave ABLY_API_KEY no tiene permisos suficientes (necesita publish, subscribe y presence).",
      status: 503,
    };
  }
  if (code >= 40100 && code < 40200) {
    return {
      message: `ABLY_API_KEY fue rechazada por Ably (código ${code}). Verifica que copiaste la clave completa y activa.`,
      status: 503,
    };
  }
  return {
    message: code
      ? `No se pudo autenticar con Ably (código ${code}). Intenta de nuevo.`
      : "No se pudo conectar al servicio realtime. Intenta de nuevo.",
    status: 503,
  };
}

export async function POST(request: NextRequest) {
  const { roomId, clientId, hostCredential } = await parsePostParams(request);

  if (!isValidRoomId(roomId) || !isValidRealtimeIdentity(roomId, clientId, hostCredential)) {
    return NextResponse.json(
      { error: "Identidad de sala no válida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const apiKey = getAblyApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "ABLY_API_KEY no está configurada o tiene un formato inválido (debe ser appId.keyId:secret).",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const tokenParams: Ably.TokenParams = {
    clientId,
    ttl: 3600 * 1000,
    capability: JSON.stringify({
      [`daftrave:${roomId}`]: ["publish", "subscribe", "presence"],
    }),
  };

  try {
    const ably = new Ably.Rest({ key: apiKey });
    // Exchange for a ready-to-use TokenDetails on the server so clients on slow/unstable
    // networks skip an extra round-trip to Ably REST and invalid keys fail fast with clear errors.
    const tokenDetails = await ably.auth.requestToken(tokenParams);
    return NextResponse.json(tokenDetails, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not issue Ably token:", error);
    const { message, status } = describeAblyServerError(error);
    return NextResponse.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
