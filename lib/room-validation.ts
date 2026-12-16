export const ROOM_ID_PATTERN = /^[A-F0-9]{8}$/;
export const HOST_ID_PATTERN = /^host\.([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/;
export const GUEST_ID_PATTERN = /^guest\.[a-f0-9-]{36}$/;

export function isValidRoomId(value: string): boolean {
  return ROOM_ID_PATTERN.test(value);
}

export function isHostClientId(value: string): boolean {
  return HOST_ID_PATTERN.test(value);
}

export function isGuestClientId(value: string): boolean {
  return GUEST_ID_PATTERN.test(value);
}
