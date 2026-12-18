import { createHttpClient } from "@ably/pubsub-server";
import { NextRequest, NextResponse } from "next/server";
import { getAblyApiKey, getSigningSecret } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const apiKey = getAblyApiKey();
  const ablyConfigured = Boolean(apiKey);
  const signingSecretConfigured = Boolean(getSigningSecret());
  const gifsConfigured = Boolean(
    process.env.KLIPY_API_KEY?.trim() || process.env.GIPHY_API_KEY?.trim(),
  );
  const checkAbly = request.nextUrl.searchParams.get("check") === "ably";

  let ablyReachable: boolean | undefined;
  let ablyError: string | undefined;

  if (checkAbly && apiKey) {
    try {
      const ably = createHttpClient({ key: apiKey });
      await ably.auth.requestToken({
        clientId: "healthcheck",
        ttl: 60 * 1000,
        capability: JSON.stringify({ "daftrave:HEALTH": ["publish", "subscribe", "presence"] }),
      });
      ablyReachable = true;
    } catch (error) {
      const err = error as { code?: number; message?: string } | null;
      ablyReachable = false;
      ablyError = err?.code
        ? `Ably error ${err.code}: ${err.message ?? "rejected"}`
        : err?.message ?? "No se pudo contactar a Ably.";
    }
  }

  const ok =
    ablyConfigured &&
    signingSecretConfigured &&
    (ablyReachable === undefined || ablyReachable === true);

  return NextResponse.json(
    {
      ok,
      configured: {
        ably: ablyConfigured,
        roomSigningSecret: signingSecretConfigured,
        gifs: gifsConfigured,
      },
      ...(checkAbly ? { ablyCheck: { ok: Boolean(ablyReachable), error: ablyError } } : {}),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
