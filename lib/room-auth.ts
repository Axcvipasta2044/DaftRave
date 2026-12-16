import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  GUEST_ID_PATTERN,
  HOST_ID_PATTERN,
  isValidRoomId,
} from "@/lib/room-validation";

export { isValidRoomId };

const MIN_SIGNING_SECRET_LENGTH = 32;
const ABLY_KEY_PATTERN = /^[^:\s]+\.[^:\s]+:[^:\s]+$/;

export function getAblyApiKey(): string | null {
  const apiKey = process.env.ABLY_API_KEY?.trim();
  if (!apiKey || !ABLY_KEY_PATTERN.test(apiKey)) {
    return null;
  }
  return apiKey;
}

export function getSigningSecret(): string | null {
  const secret = process.env.ROOM_SIGNING_SECRET?.trim();
  if (!secret || secret.length < MIN_SIGNING_SECRET_LENGTH) {
    return null;
  }
  return secret;
}

export function createHostIdentity(roomId: string): { hostId: string; hostCredential: string } {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("ROOM_SIGNING_SECRET must contain at least 32 characters.");
  }

  const nonce = randomUUID().replaceAll("-", "");
  const hostCredential = randomUUID() + randomUUID();
  const signature = signHostIdentity(secret, roomId, nonce, hostCredential);
  return { hostId: `host.${nonce}.${signature}`, hostCredential };
}

export function isValidRealtimeIdentity(
  roomId: string,
  clientId: string,
  hostCredential: string | null,
): boolean {
  if (GUEST_ID_PATTERN.test(clientId)) return !hostCredential;

  const match = HOST_ID_PATTERN.exec(clientId);
  const secret = getSigningSecret();
  if (!match || !secret || !hostCredential) return false;

  const expected = signHostIdentity(secret, roomId, match[1], hostCredential);
  const actual = Buffer.from(match[2]);
  const expectedBuffer = Buffer.from(expected);
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

function signHostIdentity(secret: string, roomId: string, nonce: string, credential: string): string {
  return createHmac("sha256", secret)
    .update(`${roomId}:${nonce}:${credential}`)
    .digest("base64url");
}
