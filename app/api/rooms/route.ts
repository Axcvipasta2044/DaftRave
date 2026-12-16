import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createHostIdentity, getAblyApiKey, getSigningSecret } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  if (!getAblyApiKey() || !getSigningSecret()) {
    return NextResponse.json(
      {
        error:
          "El servidor aún no está configurado correctamente. Revisa ABLY_API_KEY y ROOM_SIGNING_SECRET.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const roomId = randomBytes(4).toString("hex").toUpperCase();
    return NextResponse.json(
      { roomId, ...createHostIdentity(roomId) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Could not create room identity:", error);
    return NextResponse.json(
      { error: "No se pudo crear la sala. Revisa la configuración del servidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
