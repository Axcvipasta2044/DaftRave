import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

export async function GET() {
  const meteredDomain = process.env.METERED_TURN_DOMAIN?.trim();
  const meteredApiKey = process.env.METERED_TURN_API_KEY?.trim();

  if (meteredDomain && meteredApiKey) {
    try {
      const response = await fetch(
        `https://${meteredDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`,
        { cache: "no-store" },
      );
      if (response.ok) {
        const servers = (await response.json()) as RTCIceServer[];
        if (Array.isArray(servers) && servers.length > 0) {
          return NextResponse.json({
            ok: true,
            hasTurn: true,
            iceServers: [...DEFAULT_ICE_SERVERS, ...servers],
          });
        }
      }
    } catch {
      // fall through to env/default servers
    }
  }

  const turnUrls = process.env.TURN_URLS?.split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  const turnUsername = process.env.TURN_USERNAME?.trim();
  const turnCredential = process.env.TURN_CREDENTIAL?.trim();

  if (turnUrls && turnUrls.length > 0 && turnUsername && turnCredential) {
    return NextResponse.json({
      ok: true,
      hasTurn: true,
      iceServers: [
        ...DEFAULT_ICE_SERVERS,
        {
          urls: turnUrls,
          username: turnUsername,
          credential: turnCredential,
        },
      ],
    });
  }

  return NextResponse.json({
    ok: true,
    hasTurn: false,
    iceServers: DEFAULT_ICE_SERVERS,
  });
}
