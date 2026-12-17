import { createHttpClient, type TokenParams } from "@ably/pubsub-server";
import { NextRequest, NextResponse } from "next/server";
import { getExtensionCorsHeaders } from "@/lib/cors";
import { getAblyApiKey, isValidRealtimeIdentity, isValidRoomId } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TokenRequestBody {
  roomId: string;
  clientId: string;
  hostCredential: string | null;
}

async function parsePostParams(request: NextRequest): Promise<TokenRequestBody> {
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
    const detail = err?.message ? `: ${err.message}` : "";
    return {
      message: `ABLY_API_KEY fue rechazada por Ably (código ${code})${detail}`,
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

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getExtensionCorsHeaders(request),
  });
}

export async function POST(request: NextRequest) {
  const headers = {
    "Cache-Control": "no-store",
    ...getExtensionCorsHeaders(request),
  };

  const { roomId, clientId, hostCredential } = await parsePostParams(request);

  if (!isValidRoomId(roomId) || !isValidRealtimeIdentity(roomId, clientId, hostCredential)) {
    return NextResponse.json({ error: "Identidad de sala no válida." }, { status: 400, headers });
  }

  const apiKey = getAblyApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "ABLY_API_KEY no está configurada o tiene un formato inválido (debe ser appId.keyId:secret).",
      },
      { status: 503, headers },
    );
  }

  const tokenParams: TokenParams = {
    clientId,
    ttl: 3600 * 1000,
    capability: JSON.stringify({
      [`daftrave:${roomId}`]: ["publish", "subscribe", "presence"],
    }),
  };

  try {
    const ably = createHttpClient({ key: apiKey });
    const tokenDetails = await ably.auth.requestToken(tokenParams);
    return NextResponse.json(tokenDetails, { headers });
  } catch (error) {
    console.error("Could not issue Ably token:", error);
    const { message, status } = describeAblyServerError(error);
    return NextResponse.json({ error: message }, { status, headers });
  }
}
