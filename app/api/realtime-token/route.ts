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

  try {
    const ably = new Ably.Rest({ key: apiKey });
    const tokenRequest = await ably.auth.createTokenRequest({
      clientId,
      capability: {
        [`daftrave:${roomId}`]: ["publish", "subscribe", "presence"],
      },
    });
    return NextResponse.json(tokenRequest, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not issue Ably token:", error);
    return NextResponse.json(
      { error: "No se pudo conectar al servicio realtime." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
