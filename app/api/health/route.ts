import { NextResponse } from "next/server";
import { getAblyApiKey, getSigningSecret } from "@/lib/room-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const ablyConfigured = Boolean(getAblyApiKey());
  const signingSecretConfigured = Boolean(getSigningSecret());
  const ok = ablyConfigured && signingSecretConfigured;

  return NextResponse.json(
    {
      ok,
      configured: {
        ably: ablyConfigured,
        roomSigningSecret: signingSecretConfigured,
      },
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
