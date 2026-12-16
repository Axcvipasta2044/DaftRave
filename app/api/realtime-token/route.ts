import * as Ably from "ably";
import { NextRequest, NextResponse } from "next/server";
import { isValidRealtimeIdentity, isValidRoomId } from "@/lib/room-auth";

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
      roomId: typeof body.roomId === "string" ? body.roomId.toUpperCase() : "",
      clientId: typeof body.clientId === "string" ? body.clientId : "",
      hostCredential: typeof body.hostCredential === "string" ? body.hostCredential : null,
    };
  }

  const rawBody = await request.text();
  const form = new URLSearchParams(rawBody);
  return {
    roomId: form.get("roomId")?.toUpperCase() ?? "",
    clientId: form.get("clientId") ?? "",
    hostCredential: form.get("hostCredential"),
  };
}

async function issueToken({ roomId, clientId, hostCredential }: TokenParams) {
  if (!isValidRoomId(roomId) || !isValidRealtimeIdentity(roomId, clientId, hostCredential)) {
    return NextResponse.json(
      { error: "Identidad de sala no válida." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const apiKey = process.env.ABLY_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "El servicio realtime no está configurado." },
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

export async function POST(request: NextRequest) {
  const params = await parsePostParams(request);
  return issueToken(params);
}
