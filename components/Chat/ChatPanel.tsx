"use client";

import {
  ChevronDown,
  Download,
  ImagePlus,
  Loader2,
  MessageCircle,
  Reply,
  Search,
  Send,
  Smile,
  X,
} from "lucide-react";
import { type ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import type { TypingUser } from "@/hooks/useRoom";
import { compressChatImageFile } from "@/lib/media/compressImage";
import { isValidGifUrl, type GifResultItem } from "@/lib/media/gifs";
import type {
  ChatMessage,
  ChatReply,
  CompetitionEntry,
  ConnectionStatus,
  RoomUser,
} from "@/types";
import type { TikTokGameEntry, RoomTikTokGame } from "@/types";

const EMOJI_GROUPS: Array<{ label: string; emojis: string[] }> = [
  {
    label: "Reacciones",
    emojis: [
      "😂", "🤣", "😭", "😍", "🥰", "😎", "🤩", "😮",
      "😱", "🤯", "🥺", "😤", "😈", "🤡", "🫠", "🫡",
      "💀", "👀", "😴", "🥳", "🤔", "😬", "😅", "😇",
    ],
  },
  {
    label: "Gestos y fiesta",
    emojis: [
      "🔥", "❤️", "🧡", "💙", "💜", "💔", "💯", "✨",
      "🎉", "👏", "🙌", "👍", "👎", "🫶", "🤝", "✌️",
      "🍿", "🎬", "🎵", "👑", "⭐", "⚡", "🚀", "💪",
    ],
  },
];

const gifSearchCache = new Map<
  string,
  { configured: boolean; provider: string | null; items: GifResultItem[] }
>();

const GIF_QUICK_TAGS = [
  { label: "Todos", query: "" },
  { label: "Risa", query: "risa" },
  { label: "Anime", query: "anime" },
  { label: "Baile", query: "baile" },
  { label: "Palomitas", query: "palomitas" },
  { label: "Wow", query: "wow" },
  { label: "Aplausos", query: "aplausos" },
  { label: "Triste", query: "triste" },
  { label: "Fuego", query: "fuego" },
  { label: "Hola", query: "hola" },
];

function formatTypingLabel(typingUsers: TypingUser[]): string {
  if (typingUsers.length === 0) return "";
  if (typingUsers.length === 1) return `${typingUsers[0].name} está escribiendo…`;
  if (typingUsers.length === 2) {
    return `${typingUsers[0].name} y ${typingUsers[1].name} están escribiendo…`;
  }
  return `${typingUsers[0].name}, ${typingUsers[1].name} y ${typingUsers.length - 2} más están escribiendo…`;
}

function verifyMediaLoads(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

function renderMentionText(text: string, users: RoomUser[]) {
  if (!text) return text;
  const names = [...new Set(users.map((user) => user.name).filter(Boolean))]
    .sort((a, b) => b.length - a.length);

  const escapedNames = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const emojiPattern = String.raw`(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?[\u{1F3FB}-\u{1F3FF}]?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?[\u{1F3FB}-\u{1F3FF}]?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)`;
  const mentionPattern = escapedNames.length
    ? `@(?:${escapedNames.join("|")})(?=$|[^\\p{L}\\p{N}_])|`
    : "";
  const matchPattern = new RegExp(`${mentionPattern}${emojiPattern}`, "giu");
  const matches = [...text.matchAll(matchPattern)];
  if (matches.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const match of matches) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    nodes.push(match[0].startsWith("@") ? (
      <span key={`${index}-${match[0]}`} className="font-semibold text-blue-bright">
        {match[0]}
      </span>
    ) : (
      <span key={`${index}-${match[0]}`} className="animated-emoji" aria-label={match[0]}>
        {match[0]}
      </span>
    ));
    cursor = index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function messageMentionsUser(text: string, userName: string): boolean {
  const escapedName = userName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`@${escapedName}(?=$|[^\\p{L}\\p{N}_])`, "iu").test(text);
}

function messageMentionsRoomUser(text: string, users: RoomUser[]): boolean {
  return users.some((user) => user.name && messageMentionsUser(text, user.name));
}

function ChatMediaPreview({
  src,
  isGif,
  onOpen,
  onLoaded,
}: {
  src: string;
  isGif: boolean;
  onOpen: () => void;
  onLoaded: () => void;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [retryCount, setRetryCount] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    setStatus("loading");
    if (img.complete) {
      if (img.naturalWidth > 0) {
        setStatus("loaded");
        onLoaded();
      } else {
        setStatus("error");
      }
    }
    const timeout = window.setTimeout(() => {
      setStatus((current) => (current === "loading" ? "error" : current));
    }, 12000);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, retryCount]);

  if (status === "error") {
    return (
      <div className="mb-1 flex items-center gap-2 rounded-lg border border-white/10 bg-[#0d1420] px-2.5 py-2 text-[11px] text-muted">
        <span>No se pudo cargar {isGif ? "el GIF" : "la foto"}.</span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setStatus("loading");
            setRetryCount((c) => c + 1);
          }}
          className="rounded border border-blue/40 px-2 py-0.5 text-[10px] font-medium text-blue-bright hover:bg-blue/15"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        if (status === "loaded") onOpen();
      }}
      className="relative mb-1 block overflow-hidden rounded-lg border border-white/10 bg-[#0d1420]"
    >
      {status === "loading" && (
        <div className="flex h-[112px] w-[168px] items-center justify-center gap-1.5 text-[11px] text-muted">
          <Loader2 size={14} className="animate-spin text-blue-bright" />
          <span>Cargando {isGif ? "GIF" : "foto"}…</span>
        </div>
      )}
      <img
        ref={imgRef}
        key={`${src}-${retryCount}`}
        src={src}
        alt={isGif ? "GIF enviado en el chat" : "Foto enviada en el chat"}
        loading="eager"
        decoding="async"
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0) {
            setStatus("loaded");
            onLoaded();
          } else {
            setStatus("error");
          }
        }}
        onError={() => setStatus("error")}
        className={
          status === "loading"
            ? "pointer-events-none absolute inset-0 h-full w-full opacity-0"
            : isGif
              ? "block max-h-[156px] max-w-[205px] rounded-lg object-contain sm:max-h-[168px] sm:max-w-[220px]"
              : "block max-h-[180px] max-w-[220px] rounded-lg object-contain"
        }
      />
    </button>
  );
}

interface ChatPanelProps {
  messages: ChatMessage[];
  users: RoomUser[];
  currentUserId: string;
  connectionStatus: ConnectionStatus;
  typingUsers?: TypingUser[];
  compact?: boolean;
  onInputFocusChange?: (focused: boolean) => void;
  onTypingChange?: (isTyping: boolean) => void;
  tiktokPoll?: {
    game: RoomTikTokGame;
    entry: TikTokGameEntry;
    isAdmin: boolean;
    onVote: (entryId: string, guessedId: string) => void;
  };
  competitionPoll?: {
    entry: CompetitionEntry;
    canVote: boolean;
    onVote: (videoId: string, scoreTenths: number) => void;
  };
  onSend: (
    text: string,
    replyTo?: ChatReply,
    image?: string | null,
    gifUrl?: string | null,
  ) => void;
}

export function ChatPanel({
  messages,
  users,
  currentUserId,
  connectionStatus,
  typingUsers = [],
  compact = false,
  onInputFocusChange,
  onTypingChange,
  tiktokPoll,
  competitionPoll,
  onSend,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [lightboxMedia, setLightboxMedia] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatReply | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifItems, setGifItems] = useState<GifResultItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifConfigured, setGifConfigured] = useState<boolean | null>(null);
  const [gifProvider, setGifProvider] = useState<string | null>(null);
  const [gifError, setGifError] = useState("");
  const [verifyingGifId, setVerifyingGifId] = useState<string | null>(null);
  const [directGifInput, setDirectGifInput] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [competitionDraft, setCompetitionDraft] = useState<{
    videoId: string;
    score: number;
  } | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const gifSearchRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerContainerRef = useRef<HTMLDivElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageRefs = useRef(new Map<string, HTMLDivElement>());
  const notificationAudioRef = useRef<AudioContext | null>(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);
  const previousMessageIdsRef = useRef(new Set(messages.map((message) => message.id)));
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    function unlockNotificationAudio() {
      if (typeof window.AudioContext === "undefined") return;
      if (!notificationAudioRef.current) {
        notificationAudioRef.current = new AudioContext();
      }
      if (notificationAudioRef.current.state === "suspended") {
        void notificationAudioRef.current.resume().catch((error: unknown) => {
          console.warn("Could not enable chat notification audio:", error);
        });
      }
    }

    document.addEventListener("pointerdown", unlockNotificationAudio);
    document.addEventListener("keydown", unlockNotificationAudio);
    return () => {
      document.removeEventListener("pointerdown", unlockNotificationAudio);
      document.removeEventListener("keydown", unlockNotificationAudio);
      void notificationAudioRef.current?.close();
      notificationAudioRef.current = null;
    };
  }, []);

  function handleScroll() {
    const list = listRef.current;
    if (!list) return;
    const distanceFromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
  }

  function scrollChatToBottom(smooth = true) {
    const list = listRef.current;
    if (!list) return;
    list.scrollTo({
      top: list.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
  }

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;
    const previousMessageIds = previousMessageIdsRef.current;
    const newMessages = messages.filter((message) => !previousMessageIds.has(message.id));
    previousMessageIdsRef.current = new Set(messages.map((message) => message.id));

    const currentUser = users.find((user) => user.id === currentUserId);
    if (
      currentUser &&
      newMessages.some(
        (message) =>
          message.kind !== "system" &&
          message.userId !== currentUserId &&
          message.timestamp >= mountedAtRef.current &&
          messageMentionsUser(message.text, currentUser.name),
      ) &&
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(120);
    }

    const mentionedMessages = newMessages.filter(
      (message) =>
        message.kind !== "system" &&
        message.userId !== currentUserId &&
        !message.pending &&
        messageMentionsRoomUser(message.text, users),
    );
    const audioContext = notificationAudioRef.current;
    if (mentionedMessages.length > 0 && audioContext?.state === "running") {
      const startAt = audioContext.currentTime;
      mentionedMessages.forEach((_, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const toneStart = startAt + index * 0.16;
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, toneStart);
        gain.gain.exponentialRampToValueAtTime(0.12, toneStart + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + 0.13);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(toneStart);
        oscillator.stop(toneStart + 0.14);
      });
    }

    if (messages.length === 0) return;

    const latest = messages[messages.length - 1];
    const isNewMessage = messages.length > prevCount;
    const isOwnLatest = latest?.userId === currentUserId;

    if (isNearBottomRef.current || (isNewMessage && isOwnLatest)) {
      scrollChatToBottom(prevCount > 0);
    } else if (isNewMessage && latest?.kind !== "system") {
      setShowScrollBottom(true);
    }
  }, [messages, currentUserId, users]);

  useEffect(() => {
    if (!compact) return;
    const raf = window.requestAnimationFrame(() => scrollChatToBottom(false));
    return () => window.cancelAnimationFrame(raf);
  }, [compact]);

  useEffect(() => {
    if (!emojiOpen && !gifOpen && !lightboxMedia) return;
    function onDocPointerDown(event: MouseEvent) {
      if (
        (emojiOpen || gifOpen) &&
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(event.target as Node)
      ) {
        setEmojiOpen(false);
        setGifOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEmojiOpen(false);
        setGifOpen(false);
        setLightboxMedia(null);
      }
    }
    document.addEventListener("mousedown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [emojiOpen, gifOpen, lightboxMedia]);

  useEffect(() => {
    if (!gifOpen) return;
    const key = gifQuery.trim().toLowerCase();
    const cached = gifSearchCache.get(key);
    if (cached) {
      setGifConfigured(cached.configured);
      setGifProvider(cached.provider);
      setGifItems(cached.items);
      setGifError("");
      setGifLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setGifLoading(true);
      setGifError("");
      try {
        const res = await fetch(`/api/gifs?q=${encodeURIComponent(gifQuery.trim())}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          configured?: boolean;
          provider?: string | null;
          items?: GifResultItem[];
          error?: string;
          warning?: string;
        };
        if (cancelled) return;
        const items = Array.isArray(data.items) ? data.items : [];
        const configured = data.configured !== false;
        const provider = data.provider ?? null;
        if (!data.error && !data.warning) {
          gifSearchCache.set(key, { configured, provider, items });
        }
        setGifConfigured(configured);
        setGifProvider(provider);
        setGifItems(items);
        if (data.error) setGifError(data.error);
        else if (data.warning) setGifError(data.warning);
      } catch (cause) {
        if (!cancelled && !(cause instanceof DOMException && cause.name === "AbortError")) {
          setGifError("No se pudieron cargar los GIFs.");
        }
      } finally {
        if (!cancelled) setGifLoading(false);
      }
    }, key ? 220 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [gifOpen, gifQuery]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  function handleInputFocus() {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    onInputFocusChange?.(true);
  }

  function handleInputBlur() {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    blurTimerRef.current = setTimeout(() => {
      blurTimerRef.current = null;
      if (document.activeElement !== inputRef.current) {
        onInputFocusChange?.(false);
      }
    }, 220);
  }

  function dismissKeyboard() {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setEmojiOpen(false);
    setGifOpen(false);
    inputRef.current?.blur();
    onInputFocusChange?.(false);
  }

  function handleTextChange(nextValue: string) {
    setText(nextValue);
    onTypingChange?.(nextValue.trim().length > 0);
    const atIndex = nextValue.lastIndexOf("@");
    if (atIndex >= 0 && (atIndex === 0 || /\s/.test(nextValue.charAt(atIndex - 1)))) {
      const query = nextValue.slice(atIndex + 1).trim();
      setMentionQuery(query.length <= 24 ? query : null);
    } else {
      setMentionQuery(null);
    }
  }

  function insertMention(user: RoomUser) {
    const atIndex = text.lastIndexOf("@");
    if (atIndex < 0) return;
    const next = `${text.slice(0, atIndex)}@${user.name} `;
    setText(next.slice(0, 500));
    setMentionQuery(null);
    onTypingChange?.(next.trim().length > 0);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.setSelectionRange(next.length, next.length);
    });
  }

  function insertEmoji(emoji: string) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, 500);
    setText(next);
    onTypingChange?.(next.trim().length > 0);
    window.requestAnimationFrame(() => {
      if (!input) return;
      const cursor = Math.min(next.length, start + emoji.length);
      input.focus({ preventScroll: true });
      input.setSelectionRange(cursor, cursor);
    });
  }

  async function sendGif(url: string, fallbackUrl?: string, itemId?: string) {
    const trimmedUrl = url.trim();
    if (!isValidGifUrl(trimmedUrl)) {
      setGifError("Pega un enlace HTTPS válido de GIF (terminado en .gif/.webp o de KLIPY/GIPHY).");
      return;
    }

    setGifError("");
    setVerifyingGifId(itemId ?? trimmedUrl);
    try {
      let verifiedUrl: string | null = null;
      if (await verifyMediaLoads(trimmedUrl)) {
        verifiedUrl = trimmedUrl;
      } else if (fallbackUrl && fallbackUrl !== trimmedUrl && isValidGifUrl(fallbackUrl)) {
        if (await verifyMediaLoads(fallbackUrl)) {
          verifiedUrl = fallbackUrl;
        }
      }

      if (!verifiedUrl) {
        setGifError("Ese GIF no cargó bien. Prueba eligiendo otro.");
        return;
      }

      onSend(text.trim(), replyingTo ?? undefined, null, verifiedUrl);
      setText("");
      setReplyingTo(null);
      setGifOpen(false);
      setDirectGifInput("");
      setGifError("");
      onTypingChange?.(false);
    } finally {
      setVerifyingGifId(null);
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImageError("");
    setImageBusy(true);
    try {
      const compressed = await compressChatImageFile(file);
      setPendingImage(compressed);
      inputRef.current?.focus({ preventScroll: true });
    } catch (cause) {
      setImageError(cause instanceof Error ? cause.message : "No se pudo cargar la foto.");
    } finally {
      setImageBusy(false);
    }
  }

  function selectReply(message: ChatMessage) {
    if (message.kind === "system") return;
    setReplyingTo({
      id: message.id,
      userName: message.userId === currentUserId ? "Tú" : message.userName,
      text: (
        message.text ||
        (message.gifUrl ? "🎞️ GIF" : message.image ? "📷 Foto" : "")
      ).slice(0, 140),
    });
    inputRef.current?.focus({ preventScroll: true });
  }

  function jumpToMessage(messageId: string) {
    const list = listRef.current;
    const target = messageRefs.current.get(messageId);
    if (!list || !target) return;

    const targetTop = target.offsetTop - list.clientHeight / 2 + target.clientHeight / 2;
    list.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    setHighlightedId(messageId);
    window.setTimeout(() => {
      setHighlightedId((current) => (current === messageId ? null : current));
    }, 1500);
  }

  async function downloadMedia(src: string) {
    try {
      const dataMatch = /^data:image\/(webp|jpeg|png);base64,(.+)$/.exec(src);
      let blob: Blob;
      let ext = "gif";

      if (dataMatch) {
        const mime = `image/${dataMatch[1]}`;
        ext = dataMatch[1] === "jpeg" ? "jpg" : dataMatch[1];
        const binary = window.atob(dataMatch[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: mime });
      } else {
        const res = await fetch(src);
        if (!res.ok) throw new Error("fetch failed");
        blob = await res.blob();
        if (blob.type.includes("webp")) ext = "webp";
        else if (blob.type.includes("png")) ext = "png";
        else if (blob.type.includes("jpeg")) ext = "jpg";
      }

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `daftrave-${Date.now()}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      window.open(src, "_blank", "noopener,noreferrer");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message && !pendingImage) return;
    onSend(message, replyingTo ?? undefined, pendingImage, null);
    setText("");
    setMentionQuery(null);
    setPendingImage(null);
    setImageError("");
    setReplyingTo(null);
    setEmojiOpen(false);
    setGifOpen(false);
    onTypingChange?.(false);
  }

  const typingLabel = formatTypingLabel(typingUsers);
  const canSend = Boolean(text.trim() || pendingImage) && !imageBusy;

  return (
    <>
      <aside
        className={`panel relative flex flex-col overflow-hidden lg:h-full lg:min-h-0 ${
          compact ? "h-full min-h-0" : "h-[min(38dvh,320px)] min-h-[220px] sm:h-[400px]"
        }`}
      >
        <div
          className={`flex shrink-0 items-center gap-2 border-b border-[#1c2838] px-3 sm:px-4 ${
            compact ? "h-[38px] lg:h-[54px]" : "h-[48px] sm:h-[54px]"
          }`}
        >
          <MessageCircle size={15} className="text-blue-bright" />
          <h2 className="text-xs font-semibold sm:text-sm">Chat</h2>
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-muted">
            {messages.filter((m) => m.kind !== "system").length}
          </span>
          {compact && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={dismissKeyboard}
              className="ml-auto inline-flex items-center gap-1 rounded-md border border-[#263448] px-2 py-1 text-[11px] font-medium text-[#cbd6e5] transition hover:border-blue/70 hover:text-white lg:hidden"
            >
              <ChevronDown size={13} /> Listo
            </button>
          )}
        </div>
        {connectionStatus !== "connected" && (
          <div className="shrink-0 border-b border-[#1c2838] bg-[#090e16] px-3 py-1.5 text-[11px] text-amber-200/90 sm:px-4">
            {connectionStatus === "connecting"
              ? "Conectando al chat… puedes escribir y se enviará al conectar."
              : "Conexión inestable… tus mensajes quedarán en cola y se enviarán al volver."}
          </div>
        )}
        <div
          ref={listRef}
          onScroll={handleScroll}
          className={`scrollbar-thin relative min-h-0 flex-1 touch-pan-y overflow-y-auto ${
            compact
              ? "overscroll-contain space-y-2 p-2.5 lg:space-y-3 lg:p-4"
              : "space-y-3 p-3 sm:p-4"
          }`}
        >
          {messages.length === 0 ? (
            <div className="grid h-full min-h-[100px] place-items-center text-center text-xs text-muted">
              <p>
                Aún no hay mensajes.
                <br />
                ¡Rompe el hielo! Toca un mensaje para responder.
              </p>
            </div>
          ) : (
            messages.map((message) => {
              if (message.kind === "system") {
                return (
                  <div key={message.id} className="flex justify-center py-0.5">
                    <span className="rounded-full border border-[#1f2d40] bg-[#0a1019] px-3 py-1 text-[11px] text-[#9cb1ca]">
                      {message.text}
                    </span>
                  </div>
                );
              }

              const own = message.userId === currentUserId;
              const isSelected = replyingTo?.id === message.id;
              const isHighlighted = highlightedId === message.id;
              const mediaSrc = message.gifUrl || message.image;

              return (
                <div
                  key={message.id}
                  ref={(node) => {
                    if (node) messageRefs.current.set(message.id, node);
                    else messageRefs.current.delete(message.id);
                  }}
                  className={`group flex flex-col rounded-lg px-1 py-0.5 transition-colors ${
                    own ? "items-end" : "items-start"
                  } ${isHighlighted ? "bg-blue/15" : ""}`}
                >
                  <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-muted">
                    {!own && message.userAvatar && (
                      <img
                        src={message.userAvatar}
                        alt=""
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    )}
                    {!own && <span className="font-medium text-[#cbd6e5]">{message.userName}</span>}
                    <time>
                      {new Date(message.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                    {own && (
                      <span className="font-medium text-blue-bright">
                        {message.pending ? "Enviando…" : "Tú"}
                      </span>
                    )}
                    {own && message.userAvatar && (
                      <img
                        src={message.userAvatar}
                        alt=""
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    )}
                  </div>
                  <div
                    className={`flex max-w-[94%] items-center gap-1.5 ${
                      own ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => selectReply(message)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          selectReply(message);
                        }
                      }}
                      title="Toca para responder"
                      className={`min-w-0 cursor-pointer break-words rounded-xl px-3 py-1.5 text-left text-sm leading-5 transition ${
                        own
                          ? `rounded-tr-sm bg-blue/20 text-[#e7f2ff] hover:bg-blue/25 ${
                              message.pending ? "opacity-75" : ""
                            }`
                          : "rounded-tl-sm bg-[#151e2a] text-[#dce4ef] hover:bg-[#1b2636]"
                      } ${isSelected ? "ring-1 ring-blue-bright" : ""}`}
                    >
                      {message.replyTo && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            jumpToMessage(message.replyTo!.id);
                          }}
                          className="mb-1.5 block w-full rounded-md border-l-2 border-blue-bright bg-black/25 px-2 py-1 text-left transition hover:bg-black/35"
                        >
                          <span className="block truncate text-[10px] font-semibold text-blue-bright">
                            {message.replyTo.userName}
                          </span>
                          <span className="block truncate text-[11px] text-[#a9b8cc]">
                            {message.replyTo.text}
                          </span>
                        </button>
                      )}
                      {mediaSrc && (
                        <ChatMediaPreview
                          src={mediaSrc}
                          isGif={Boolean(message.gifUrl)}
                          onOpen={() => setLightboxMedia(mediaSrc)}
                          onLoaded={() => {
                            if (isNearBottomRef.current) scrollChatToBottom(false);
                          }}
                        />
                      )}
                      {message.text && (
                        <p className="whitespace-pre-wrap break-words">
                          {renderMentionText(message.text, users)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => selectReply(message)}
                      aria-label={`Responder a ${own ? "tu mensaje" : message.userName}`}
                      className="shrink-0 rounded-md p-1.5 text-muted opacity-70 transition hover:bg-white/5 hover:text-white sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Reply size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {tiktokPoll &&
            (tiktokPoll.entry.phase === "voting" ||
              tiktokPoll.entry.phase === "revealed" ||
              tiktokPoll.game.status === "finished") && (
              <div className="mx-1 my-2 rounded-xl border border-blue/30 bg-[#0d1726] p-3">
                <p className="text-xs font-semibold text-blue-bright">
                  Encuesta · ¿Quién compartió este TikTok?
                </p>
                <p className="mt-1 text-[10px] text-muted">
                  {tiktokPoll.entry.phase === "voting"
                    ? tiktokPoll.isAdmin
                      ? "Elige a quién crees que compartió este video."
                      : "El Admin está votando quién compartió este video."
                    : tiktokPoll.game.status === "finished" ||
                        (tiktokPoll.game.mode === "quiz" &&
                          tiktokPoll.entry.phase === "revealed")
                      ? `Autor: ${tiktokPoll.entry.submittedByName}`
                      : "Votos guardados; el autor se revela al terminar el juego."}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {users
                    .filter((user) => user.id !== tiktokPoll.entry.submittedById)
                    .map((user) => {
                      const count = Object.values(tiktokPoll.entry.guesses).filter(
                        (guess) => guess === user.id,
                      ).length;
                      const currentGuess = tiktokPoll.entry.guesses[currentUserId];
                      const canVote =
                        tiktokPoll.isAdmin &&
                        tiktokPoll.entry.phase === "voting" &&
                        currentUserId !== tiktokPoll.entry.submittedById;
                      const revealed =
                        tiktokPoll.game.status === "finished" ||
                        (tiktokPoll.game.mode === "quiz" &&
                          tiktokPoll.entry.phase === "revealed");
                      return (
                        <button
                          key={user.id}
                          type="button"
                          disabled={!canVote}
                          onClick={() =>
                            tiktokPoll.onVote(tiktokPoll.entry.id, user.id)
                          }
                          className={`flex min-h-9 items-center justify-between gap-2 rounded-lg border px-2 text-left text-[11px] transition ${
                            currentGuess === user.id
                              ? "border-blue/60 bg-blue/15 text-blue-bright"
                              : "border-white/10 bg-black/10 text-[#dce4ef]"
                          } ${canVote ? "hover:border-blue/40 hover:bg-blue/10" : "disabled:cursor-default"}`}
                        >
                          <span className="truncate">{user.name}</span>
                          {(revealed || currentGuess) && (
                            <span className="shrink-0 text-[10px] text-muted">{count}</span>
                          )}
                        </button>
                      );
                    })}
                </div>
                {currentUserId === tiktokPoll.entry.submittedById && (
                  <p className="mt-2 text-[10px] text-muted">No puedes votar por tu propio video.</p>
                )}
                {!tiktokPoll.isAdmin && tiktokPoll.entry.phase === "voting" && (
                  <p className="mt-2 text-[10px] text-muted">Solo el Admin puede enviar el voto.</p>
                )}
              </div>
            )}
          {competitionPoll && (
            <div className="mx-1 my-2 rounded-xl border border-blue/30 bg-[#0d1726] p-3">
              <p className="text-xs font-semibold text-blue-bright">
                Encuesta · ¿Cuánto le das a este video?
              </p>
              <p className="mt-1 text-[10px] text-muted">
                Video de {competitionPoll.entry.submittedByName}
              </p>
              {(() => {
                const existingScore = competitionPoll.entry.votes[currentUserId];
                const draftScore =
                  (competitionDraft?.videoId === competitionPoll.entry.videoId
                    ? competitionDraft.score
                    : null) ??
                  existingScore ??
                  50;
                return (
                  <>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={draftScore}
                        disabled={!competitionPoll.canVote}
                        aria-label="Calificación del video de 0 a 10"
                        onChange={(event) =>
                          setCompetitionDraft({
                            videoId: competitionPoll.entry.videoId,
                            score: Number(event.target.value),
                          })
                        }
                        className="h-2 min-w-0 flex-1 cursor-pointer accent-blue-bright disabled:cursor-not-allowed disabled:opacity-50"
                      />
                      <output className="w-10 text-right text-xs font-semibold tabular-nums text-blue-bright">
                        {(draftScore / 10).toFixed(1)}
                      </output>
                    </div>
                    <button
                      type="button"
                      disabled={!competitionPoll.canVote}
                      onClick={() => {
                        competitionPoll.onVote(competitionPoll.entry.videoId, draftScore);
                        setCompetitionDraft(null);
                      }}
                      className="mt-2 min-h-9 w-full rounded-lg bg-blue px-3 text-xs font-semibold text-white transition hover:bg-blue-bright disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {existingScore === undefined ? "Enviar calificación" : "Actualizar calificación"}
                    </button>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {showScrollBottom && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => scrollChatToBottom(true)}
            className="absolute bottom-[74px] left-1/2 z-10 inline-flex min-h-10 -translate-x-1/2 items-center gap-1 rounded-full border border-blue/50 bg-[#0d1726]/95 px-3 py-1 text-[11px] font-semibold text-blue-bright shadow-lg backdrop-blur transition hover:bg-blue/20"
          >
            <ChevronDown size={15} /> Bajar al final del chat
          </button>
        )}

        {typingLabel && (
          <div className="flex shrink-0 items-center gap-2 border-t border-[#15202e] bg-[#080d14]/90 px-3 py-1 text-[11px] text-blue-bright">
            <span className="inline-flex gap-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-bright pulse-dot" />
              <span
                className="h-1.5 w-1.5 rounded-full bg-blue-bright pulse-dot"
                style={{ animationDelay: "0.25s" }}
              />
              <span
                className="h-1.5 w-1.5 rounded-full bg-blue-bright pulse-dot"
                style={{ animationDelay: "0.5s" }}
              />
            </span>
            <span className="truncate">{typingLabel}</span>
          </div>
        )}

        {replyingTo && (
          <div className="flex shrink-0 items-center gap-2 border-t border-[#1c2838] bg-[#080d14] px-3 py-1.5 text-xs">
            <Reply size={13} className="shrink-0 text-blue-bright" />
            <div className="min-w-0 flex-1 border-l-2 border-blue-bright pl-2">
              <p className="truncate text-[11px] font-medium text-blue-bright">
                Respondiendo a {replyingTo.userName}
              </p>
              <p className="truncate text-[11px] text-muted">{replyingTo.text}</p>
            </div>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setReplyingTo(null)}
              aria-label="Cancelar respuesta"
              className="shrink-0 rounded p-1 text-muted transition hover:bg-white/5 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {pendingImage && (
          <div className="flex shrink-0 items-center gap-2.5 border-t border-[#1c2838] bg-[#080d14] px-3 py-2">
            <img
              src={pendingImage}
              alt="Vista previa"
              className="h-12 w-12 rounded-lg border border-[#263448] object-cover"
            />
            <span className="min-w-0 flex-1 text-xs text-[#cbd6e5]">
              Foto lista para enviar
            </span>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setPendingImage(null)}
              aria-label="Quitar foto"
              className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {imageError && (
          <p role="alert" className="shrink-0 border-t border-[#1c2838] bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
            {imageError}
          </p>
        )}

        <div ref={pickerContainerRef} className="relative shrink-0 border-t border-[#1c2838]">
          {emojiOpen && (
            <div
              role="dialog"
              aria-label="Selector de emojis"
              className="scrollbar-thin absolute bottom-full left-2 right-2 z-20 mb-2 max-h-56 overflow-y-auto rounded-xl border border-[#263448] bg-[#0a1019] p-2.5 shadow-2xl"
            >
              {EMOJI_GROUPS.map((group) => (
                <div key={group.label} className="mb-2 last:mb-0">
                  <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-8 gap-0.5">
                    {group.emojis.map((emoji, index) => (
                      <button
                        key={emoji}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertEmoji(emoji)}
                        aria-label={`Insertar ${emoji}`}
                        className="grid h-8 place-items-center rounded-md text-lg transition hover:bg-white/10 active:scale-95"
                      >
                        <span
                          className="animated-emoji"
                          style={{ animationDelay: `${(index % 8) * 0.1}s` }}
                        >
                          {emoji}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {gifOpen && (
            <div
              role="dialog"
              aria-label="Buscar GIFs"
              className="absolute bottom-full left-2 right-2 z-20 mb-2 flex max-h-72 flex-col overflow-hidden rounded-xl border border-[#263448] bg-[#0a1019] shadow-2xl"
            >
              {gifConfigured !== false ? (
                <>
                  <div className="flex items-center gap-2 border-b border-[#1c2838] p-2">
                    <Search size={14} className="shrink-0 text-muted" />
                    <input
                      ref={gifSearchRef}
                      autoFocus
                      value={gifQuery}
                      onChange={(event) => setGifQuery(event.target.value)}
                      placeholder="Buscar GIF por nombre (ej. goku, gato, risa…)"
                      aria-label="Buscar GIF"
                      className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-[#65748a] sm:text-xs"
                    />
                    {gifQuery && (
                      <button
                        type="button"
                        onClick={() => setGifQuery("")}
                        aria-label="Limpiar búsqueda"
                        className="text-muted hover:text-white"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1 overflow-x-auto border-b border-[#1c2838] px-2 py-1.5">
                    {GIF_QUICK_TAGS.map((tag) => (
                      <button
                        key={tag.label}
                        type="button"
                        onClick={() => setGifQuery(tag.query)}
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium transition ${
                          gifQuery.toLowerCase() === tag.query
                            ? "bg-blue/25 text-blue-bright"
                            : "bg-white/5 text-[#a2afc2] hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        {tag.label}
                      </button>
                    ))}
                  </div>
                  <div className="scrollbar-thin min-h-[150px] flex-1 overflow-y-auto p-2">
                    {gifLoading ? (
                      <div className="grid h-36 place-items-center text-muted">
                        <Loader2 size={18} className="animate-spin text-blue-bright" />
                      </div>
                    ) : gifError && gifItems.length === 0 ? (
                      <p className="py-8 text-center text-xs text-rose-300">{gifError}</p>
                    ) : gifItems.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted">
                        No encontramos GIFs con esa búsqueda. Prueba con Risa, Anime, Baile o Palomitas.
                      </p>
                    ) : (
                      <>
                        {gifError && (
                          <p className="mb-1.5 rounded bg-amber-400/10 px-2 py-1 text-[10px] text-amber-200">
                            {gifError}
                          </p>
                        )}
                        <div className="grid grid-cols-3 gap-1.5">
                          {gifItems.map((item) => {
                            const isVerifying = verifyingGifId === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                disabled={Boolean(verifyingGifId)}
                                onClick={() => void sendGif(item.url, item.previewUrl, item.id)}
                                title={item.title}
                                className="relative aspect-square overflow-hidden rounded-lg border border-white/5 bg-[#121a26] transition hover:border-blue-bright disabled:opacity-60"
                              >
                                <img
                                  src={item.previewUrl}
                                  alt={item.title}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover"
                                />
                                {isVerifying && (
                                  <span className="absolute inset-0 grid place-items-center bg-black/60">
                                    <Loader2 size={18} className="animate-spin text-blue-bright" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {gifProvider && (
                          <p className="mt-2 text-center text-[9px] uppercase tracking-wider text-[#65748a]">
                            {gifProvider === "klipy"
                              ? "Búsqueda en vivo · KLIPY"
                              : gifProvider === "giphy"
                                ? "Búsqueda en vivo · GIPHY"
                                : "GIFs integrados"}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-3">
                  <p className="text-xs font-semibold text-white">Buscador de GIFs</p>
                  <p className="mt-1 text-[11px] leading-4 text-[#a2afc2]">
                    Para buscar millones de GIFs gratis, crea una clave en{" "}
                    <strong className="text-white">klipy.com</strong> y agrégala en Vercel como{" "}
                    <code className="rounded bg-white/10 px-1 py-0.5 text-[10px]">KLIPY_API_KEY</code>.
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    <input
                      type="url"
                      value={directGifInput}
                      onChange={(event) => setDirectGifInput(event.target.value)}
                      placeholder="O pega un enlace .gif aquí…"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-2.5 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-xs"
                    />
                    <button
                      type="button"
                      disabled={Boolean(verifyingGifId)}
                      onClick={() => void sendGif(directGifInput)}
                      className="h-9 shrink-0 rounded-lg bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-bright disabled:opacity-50"
                    >
                      {verifyingGifId ? "Verificando…" : "Enviar"}
                    </button>
                  </div>
                  {gifError && <p className="mt-2 text-[11px] text-rose-300">{gifError}</p>}
                </div>
              )}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />

          {mentionQuery !== null &&
            users.filter(
              (user) =>
                user.id !== currentUserId &&
                user.name.toLowerCase().includes(mentionQuery.toLowerCase()),
            ).length > 0 && (
              <div className="absolute bottom-[58px] left-2 z-30 max-h-36 w-[220px] overflow-y-auto rounded-lg border border-[#263448] bg-[#0a1019] p-1 shadow-2xl">
                {users
                  .filter(
                    (user) =>
                      user.id !== currentUserId &&
                      user.name.toLowerCase().includes(mentionQuery.toLowerCase()),
                  )
                  .slice(0, 6)
                  .map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => insertMention(user)}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[#dce4ef] hover:bg-blue/15"
                    >
                      {user.avatar ? (
                        <img src={user.avatar} alt="" className="h-5 w-5 rounded-full object-cover" />
                      ) : (
                        <span className="grid h-5 w-5 place-items-center rounded-full bg-blue/15 text-[9px] font-semibold text-blue-bright">
                          {user.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="truncate">@{user.name}</span>
                    </button>
                  ))}
              </div>
            )}

          <form onSubmit={submit} className="flex gap-1 p-2 sm:gap-1.5 sm:p-2.5">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setGifOpen(false);
                setEmojiOpen((open) => !open);
              }}
              aria-label="Insertar emoji"
              aria-expanded={emojiOpen}
              className={`grid h-10 w-8 shrink-0 place-items-center rounded-lg border transition sm:w-9 ${
                emojiOpen
                  ? "border-blue/70 bg-blue/15 text-blue-bright"
                  : "border-[#263448] bg-[#080d14] text-muted hover:border-blue/50 hover:text-white"
              }`}
            >
              <Smile size={16} />
            </button>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setEmojiOpen(false);
                setGifOpen((open) => !open);
              }}
              aria-label="Buscar GIF"
              aria-expanded={gifOpen}
              className={`grid h-10 shrink-0 place-items-center rounded-lg border px-1.5 text-[10px] font-bold tracking-tight transition sm:px-2 ${
                gifOpen
                  ? "border-blue/70 bg-blue/15 text-blue-bright"
                  : "border-[#263448] bg-[#080d14] text-muted hover:border-blue/50 hover:text-white"
              }`}
            >
              GIF
            </button>
            <button
              type="button"
              disabled={imageBusy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Enviar foto"
              title="Enviar foto"
              className="grid h-10 w-8 shrink-0 place-items-center rounded-lg border border-[#263448] bg-[#080d14] text-muted transition hover:border-blue/50 hover:text-white disabled:opacity-40 sm:w-9"
            >
              <ImagePlus size={16} />
            </button>
            <input
              ref={inputRef}
              name="chat-message"
              value={text}
              type="text"
              autoComplete="off"
              autoCapitalize="sentences"
              spellCheck={false}
              enterKeyHint="send"
              onFocus={handleInputFocus}
              onBlur={handleInputBlur}
              onChange={(event) => handleTextChange(event.target.value)}
              maxLength={500}
              placeholder={
                imageBusy
                  ? "Preparando foto…"
                  : replyingTo
                    ? `Responder a ${replyingTo.userName}…`
                    : pendingImage
                      ? "Comentario (opcional)…"
                      : "Mensaje…"
              }
              aria-label="Mensaje"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-2.5 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
            />
            <button
              type="submit"
              onMouseDown={(event) => event.preventDefault()}
              disabled={!canSend}
              aria-label="Enviar mensaje"
              className="grid h-10 w-9 shrink-0 place-items-center rounded-lg bg-blue text-white transition hover:bg-blue-bright disabled:cursor-not-allowed disabled:opacity-40 sm:w-10"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      </aside>

      {lightboxMedia && (
        <div
          role="dialog"
          aria-label="Imagen ampliada"
          onClick={() => setLightboxMedia(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-4 backdrop-blur-sm"
        >
          <div className="fixed right-4 top-4 flex items-center gap-2">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void downloadMedia(lightboxMedia);
              }}
              aria-label="Descargar"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-blue px-4 text-xs font-semibold text-white shadow-lg transition hover:bg-blue-bright"
            >
              <Download size={16} /> Descargar
            </button>
            <button
              type="button"
              onClick={() => setLightboxMedia(null)}
              aria-label="Cerrar imagen"
              className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X size={20} />
            </button>
          </div>
          <img
            src={lightboxMedia}
            alt="Imagen del chat ampliada"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[80vh] max-w-[92vw] rounded-xl border border-white/10 object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
