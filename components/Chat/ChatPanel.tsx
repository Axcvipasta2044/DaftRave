"use client";

import { MessageCircle, Send } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import type { ChatMessage, ConnectionStatus } from "@/types";

interface ChatPanelProps {
  messages: ChatMessage[];
  currentUserId: string;
  connectionStatus: ConnectionStatus;
  onSend: (text: string) => void;
}

export function ChatPanel({
  messages,
  currentUserId,
  connectionStatus,
  onSend,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    onSend(message);
    setText("");
  }

  return (
    <aside className="panel flex min-h-[360px] flex-col overflow-hidden lg:h-full lg:min-h-0">
      <div className="flex h-[54px] shrink-0 items-center gap-2 border-b border-[#1c2838] px-4">
        <MessageCircle size={16} className="text-blue-bright" />
        <h2 className="text-sm font-semibold">Chat</h2>
        <span className="ml-auto rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-muted">
          {messages.length}
        </span>
      </div>
      {connectionStatus !== "connected" && (
        <div className="border-b border-[#1c2838] bg-[#090e16] px-4 py-2 text-[11px] text-amber-200/90">
          {connectionStatus === "connecting"
            ? "Conectando al chat… puedes escribir y se enviará al conectar."
            : "Conexión inestable… tus mensajes quedarán en cola y se enviarán al volver."}
        </div>
      )}
      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="grid h-full min-h-[190px] place-items-center text-center text-xs text-muted">
            <p>
              Aún no hay mensajes.
              <br />
              ¡Rompe el hielo!
            </p>
          </div>
        ) : (
          messages.map((message) => {
            const own = message.userId === currentUserId;
            return (
              <div key={message.id} className={`flex flex-col ${own ? "items-end" : "items-start"}`}>
                <div className="mb-1 flex items-center gap-2 text-[10px] text-muted">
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
                </div>
                <p
                  className={`max-w-[92%] break-words rounded-xl px-3 py-2 text-sm leading-5 ${
                    own
                      ? `rounded-tr-sm bg-blue/20 text-[#e7f2ff] ${message.pending ? "opacity-75" : ""}`
                      : "rounded-tl-sm bg-[#151e2a] text-[#dce4ef]"
                  }`}
                >
                  {message.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-[#1c2838] p-3">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={500}
          placeholder="Escribe un mensaje…"
          aria-label="Mensaje"
          className="h-10 min-w-0 flex-1 rounded-lg border border-[#263448] bg-[#080d14] px-3 text-base text-white outline-none placeholder:text-[#65748a] focus:border-blue/70 sm:text-sm"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Enviar mensaje"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue text-white transition hover:bg-blue-bright disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </form>
    </aside>
  );
}
