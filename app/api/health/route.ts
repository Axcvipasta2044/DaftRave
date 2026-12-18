import { createHttpClient } from "@ably/pubsub-server";
import { NextRequest, NextResponse } from "next/server";
import { getAblyApiKey, getSigningSecret } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const apiKey = getAblyApiKey();
  const ablyConfigured = Boolean(apiKey);
  const signingSecretConfigured = Boolean(getSigningSecret());
  const klipyKey = process.env.KLIPY_API_KEY?.trim();
  const giphyKey = process.env.GIPHY_API_KEY?.trim();
  const gifProvider = klipyKey ? "klipy" : giphyKey ? "giphy" : "builtin";
  const check = request.nextUrl.searchParams.get("check");
  const checkAbly = check === "ably";
  const checkGifs = check === "gifs";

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

  let gifCheck: { ok: boolean; provider: string; status?: number; error?: string } | undefined;
  if (checkGifs) {
    if (klipyKey) {
      try {
        const res = await fetch(
          `https://api.klipy.com/api/v1/${encodeURIComponent(klipyKey)}/gifs/search?q=anime&per_page=3&page=1&customer_id=daftrave&locale=es`,
          { headers: { Accept: "application/json" }, cache: "no-store" },
        );
        gifCheck = {
          ok: res.ok,
          provider: "klipy",
          status: res.status,
          ...(!res.ok ? { error: `KLIPY HTTP ${res.status}` } : {}),
        };
      } catch (error) {
        gifCheck = {
          ok: false,
          provider: "klipy",
          error: error instanceof Error ? error.message : "Error de red",
        };
      }
    } else if (giphyKey) {
      try {
        const res = await fetch(
          `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=anime&limit=3`,
          { headers: { Accept: "application/json" }, cache: "no-store" },
        );
        gifCheck = {
          ok: res.ok,
          provider: "giphy",
          status: res.status,
          ...(!res.ok ? { error: `GIPHY HTTP ${res.status}` } : {}),
        };
      } catch (error) {
        gifCheck = {
          ok: false,
          provider: "giphy",
          error: error instanceof Error ? error.message : "Error de red",
        };
      }
    } else {
      gifCheck = { ok: true, provider: "builtin" };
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
        gifs: true,
        gifProvider,
      },
      ...(checkAbly ? { ablyCheck: { ok: Boolean(ablyReachable), error: ablyError } } : {}),
      ...(gifCheck ? { gifCheck } : {}),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
