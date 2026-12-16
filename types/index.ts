export interface RoomUser {
  id: string;
  name: string;
  isHost: boolean;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  timestamp: number;
}

export interface RoomSnapshot {
  roomId: string;
  name: string;
  hostId: string;
  users: RoomUser[];
  messages: ChatMessage[];
  playlist: string[];
  videoId: string | null;
  currentTime: number;
  isPlaying: boolean;
}

export interface PlaybackSync {
  type: "play" | "pause" | "seek";
  currentTime: number;
  isPlaying: boolean;
  sentAt: number;
}

export interface RoomSession {
  snapshot: RoomSnapshot;
  userId: string;
  hostCredential: string | null;
}
