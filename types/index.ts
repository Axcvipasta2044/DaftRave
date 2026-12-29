export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "failed";

export type RoomPlatform = "youtube" | "crunchyroll" | "bilibili" | "tiktok" | "facebook" | "screen";

export interface RoomUser {
  id: string;
  name: string;
  avatar?: string | null;
  isHost: boolean;
  isSubAdmin?: boolean;
}

export interface ChatReply {
  id: string;
  userName: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  text: string;
  image?: string | null;
  gifUrl?: string | null;
  kind?: "user" | "system";
  timestamp: number;
  replyTo?: ChatReply;
  pending?: boolean;
}

export interface RoomSnapshot {
  roomId: string;
  name: string;
  platform?: RoomPlatform;
  hostId: string;
  subAdminIds?: string[];
  users: RoomUser[];
  messages: ChatMessage[];
  playlist: string[];
  videoId: string | null;
  crunchyrollUrl?: string | null;
  bilibiliVideoId?: string | null;
  tiktokVideoId?: string | null;
  facebookUrl?: string | null;
  currentTime: number;
  isPlaying: boolean;
  competition?: RoomCompetition | null;
  tiktokGame?: RoomTikTokGame | null;
}

export interface PlaybackSync {
  type: "play" | "pause" | "seek";
  currentTime: number;
  isPlaying: boolean;
  sentAt: number;
  videoId?: string | null;
}

export interface CompetitionEntry {
  videoId: string;
  submittedById: string;
  submittedByName: string;
  votes: Record<string, number>;
}

export interface RoomCompetition {
  id: string;
  type: "music" | "video";
  status: "active" | "finished";
  startedBy: string;
  startedAt: number;
  endedAt?: number;
  winnerVideoId?: string | null;
  winnerUserId?: string | null;
  entries: CompetitionEntry[];
}

export interface TikTokGameEntry {
  id: string;
  videoId: string;
  submittedById: string;
  submittedByName: string;
  phase: "queued" | "playing" | "voting" | "revealed";
  guesses: Record<string, string>;
}

export interface RoomTikTokGame {
  id: string;
  mode: "blind" | "quiz";
  status: "active" | "finished";
  entries: TikTokGameEntry[];
  currentEntryId: string | null;
}

export interface RoomSession {
  snapshot: RoomSnapshot;
  userId: string;
  hostCredential: string | null;
}
