"use client";

import { ChevronDown, Download, ImagePlus, MessageCircle, Reply, Send, Smile, X } from "lucide-react";
import { type ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import type { TypingUser } from "@/hooks/useRoom";
import { compressChatImageFile } from "@/lib/media/compressImage";
import type { ChatMessage, ChatReply, ConnectionStatus } from "@/types";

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

function formatTypingLabel(typingUsers: TypingUser[]): string {
  if (typingUsers.length === 0) return "";
  if (typingUsers.length === 1) return `${typingUsers[0].name} está escribiendo…`;
  if (typingUsers.length === 2) {
    return `${typingUsers[0].name} y ${typingUsers[1].name} están escribiendo…`;
  }
  return `${typingUsers[0].name}, ${typingUsers[1].name} y ${typingUsers.length - 2} más están escribiendo…`;
}

interface ChatPanelProps {
  messages: ChatMessage[];
  currentUserId: string;
  connectionStatus: ConnectionStatus;
  typingUsers?: TypingUser[];
  compact?: boolean;
  onInputFocusChange?: (focused: boolean) => void;
  onTypingChange?: (isTyping: boolean) => void;
  onSend: (text: string, replyTo?: ChatReply, image?: string | null) => void;
}

export function ChatPanel({
  messages,
  currentUserId,
  connectionStatus,
  typingUsers = [],
  compact = false,
  onInputFocusChange,
  onTypingChange,
  onSend,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatReply | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiContainerRef = useRef<HTMLDivElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageRefs = useRef(new Map<string, HTMLDivElement>());
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);

  function handleScroll() {
    const list = listRef.current;
    if (!list) return;
    const distanceFromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setShowScrollBottom(false);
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
    if (messages.length === 0) return;

    const latest = messages[messages.length - 1];
    const isNewMessage = messages.length > prevCount;
    const isOwnLatest = latest?.userId === currentUserId;

    if (isNearBottomRef.current || (isNewMessage && isOwnLatest)) {
      scrollChatToBottom(prevCount > 0);
    } else if (isNewMessage && latest?.kind !== "system") {
      setShowScrollBottom(true);
    }
  }, [messages, currentUserId]);

  useEffect(() => {
    if (!compact) return;
    const raf = window.requestAnimationFrame(() => scrollChatToBottom(false));
    return () => window.cancelAnimationFrame(raf);
  }, [compact]);

  useEffect(() => {
    if (!emojiOpen && !lightboxImage) return;
    function onDocPointerDown(event: MouseEvent) {
      if (
        emojiOpen &&
        emojiContainerRef.current &&
        !emojiContainerRef.current.contains(event.target as Node)
      ) {
        setEmojiOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEmojiOpen(false);
        setLightboxImage(null);
      }
    }
    document.addEventListener("mousedown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [emojiOpen, lightboxImage]);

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
    inputRef.current?.blur();
    onInputFocusChange?.(false);
  }

  function handleTextChange(nextValue: string) {
    setText(nextValue);
    onTypingChange?.(nextValue.trim().length > 0);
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
      text: (message.text || (message.image ? "📷 Foto" : "")).slice(0, 140),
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

  function downloadImage(dataUrl: string) {
    try {
      const match = /^data:image\/(webp|jpeg|png);base64,(.+)$/.exec(dataUrl);
      if (!match) return;
      const mime = `image/${match[1]}`;
      const ext = match[1] === "jpeg" ? "jpg" : match[1];
      const binary = window.atob(match[2]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `daftrave-foto-${Date.now()}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      // Fallback for browsers that disallow programmatic blob downloads.
      window.open(dataUrl, "_blank", "noopener,noreferrer");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message && !pendingImage) return;
    onSend(message, replyingTo ?? undefined, pendingImage);
    setText("");
    setPendingImage(null);
    setImageError("");
    setReplyingTo(null);
    setEmojiOpen(false);
    onTypingChange?.(false);
  }

  const typingLabel = formatTypingLabel(typingUsers);
  const canSend = Boolean(text.trim() || pendingImage) && !imageBusy;

  return (
    <>
      <aside
        className={`panel relative flex flex-col overflow-hidden lg:h-full lg:min-h-0 ${
          compact ? "h-full min-h-0" : "h-[340px] sm:h-[400px]"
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
                      {message.image && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setLightboxImage(message.image ?? null);
                          }}
                          className="mb-1.5 block overflow-hidden rounded-lg border border-white/10"
                        >
                          <img
                            src={message.image}
                            alt="Foto enviada en el chat"
                            loading="lazy"
                            className="max-h-56 w-auto max-w-full rounded-lg object-contain"
                          />
                        </button>
                      )}
                      {message.text && (
                        <p className="whitespace-pre-wrap break-words">{message.text}</p>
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
        </div>

        {showScrollBottom && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => scrollChatToBottom(true)}
            className="absolute bottom-[74px] left-1/2 z-10 -translate-x-1/2 rounded-full border border-blue/40 bg-[#0d1726]/95 px-3 py-1 text-[11px] font-medium text-blue-bright shadow-lg backdrop-blur transition hover:bg-blue/20"
          >
            ↓ Ver mensajes nuevos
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

        <div ref={emojiContainerRef} className="relative shrink-0 border-t border-[#1c2838]">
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
                    {group.emojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertEmoji(emoji)}
                        aria-label={`Insertar ${emoji}`}
                        className="grid h-8 place-items-center rounded-md text-lg transition hover:bg-white/10 active:scale-95"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />

          <form onSubmit={submit} className="flex gap-1.5 p-2 sm:gap-2 sm:p-3">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setEmojiOpen((open) => !open)}
              aria-label="Insertar emoji"
              aria-expanded={emojiOpen}
              className={`grid h-10 w-9 shrink-0 place-items-center rounded-lg border transition sm:w-10 ${
                emojiOpen
                  ? "border-blue/70 bg-blue/15 text-blue-bright"
                  : "border-[#263448] bg-[#080d14] text-muted hover:border-blue/50 hover:text-white"
              }`}
            >
              <Smile size={17} />
            </button>
            <button
              type="button"
              disabled={imageBusy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Enviar foto"
              title="Enviar foto"
              className="grid h-10 w-9 shrink-0 place-items-center rounded-lg border border-[#263448] bg-[#080d14] text-muted transition hover:border-blue/50 hover:text-white disabled:opacity-40 sm:w-10"
            >
              <ImagePlus size={17} />
            </button>
            <input
              ref={inputRef}
              value={text}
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
                      ? "Añade un comentario (opcional)…"
                      : "Escribe un mensaje…"
              }
              aria-label="Mensaje"
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
            />
            <button
              type="submit"
              onMouseDown={(event) => event.preventDefault()}
              disabled={!canSend}
              aria-label="Enviar mensaje"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue text-white transition hover:bg-blue-bright disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      </aside>

      {lightboxImage && (
        <div
          role="dialog"
          aria-label="Foto ampliada"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-4 backdrop-blur-sm"
        >
          <div className="fixed right-4 top-4 flex items-center gap-2">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                downloadImage(lightboxImage);
              }}
              aria-label="Descargar foto"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-blue px-4 text-xs font-semibold text-white shadow-lg transition hover:bg-blue-bright"
            >
              <Download size={16} /> Descargar
            </button>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Cerrar imagen"
              className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X size={20} />
            </button>
          </div>
          <img
            src={lightboxImage}
            alt="Foto del chat ampliada"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[80vh] max-w-[92vw] rounded-xl border border-white/10 object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
