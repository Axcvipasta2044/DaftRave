import type { NextRequest } from "next/server";

const ALLOWED_ORIGIN_PATTERNS = [
  /^chrome-extension:\/\/[a-z]{32}$/,
  /^moz-extension:\/\/[a-f0-9-]+$/i,
  /^https:\/\/(?:www\.)?crunchyroll\.com$/,
];

export function getExtensionCorsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (!ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin))) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}
