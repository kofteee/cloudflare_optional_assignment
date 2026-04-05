/**
 * ChatPanel
 *
 * The main scrollable message list. Auto-scrolls to the bottom on new messages
 * and shows context-aware empty states.
 */

import React, { useEffect, useRef } from "react";
import { MessageBubble } from "./MessageBubble";
import type { ChatMessage } from "../hooks/useInterviewSocket";

interface ChatPanelProps {
  messages: ChatMessage[];
  status: string;
}

const EmptyState: React.FC<{ status: string }> = ({ status }) => (
  <div className="flex flex-col items-center justify-center h-full text-center px-4 py-16 select-none">
    <div
      className="w-20 h-20 rounded-2xl flex items-center justify-center text-4xl mb-6
                 border border-terminal-border bg-terminal-surface"
      style={{ boxShadow: "0 0 40px rgba(88,166,255,0.1)" }}
    >
      {status === "error" ? "⚠️" : "🤖"}
    </div>

    {status === "error" ? (
      <>
        <h2 className="text-lg font-semibold text-terminal-accent mb-2">
          Connection error
        </h2>
        <p className="text-terminal-dim text-sm max-w-xs">
          Could not reach the interview server. Check that the Worker is running
          and your <code className="text-terminal-blue">VITE_INTERVIEW_API_TOKEN</code> is set.
        </p>
      </>
    ) : status === "connecting" ? (
      <>
        <h2 className="text-lg font-semibold text-terminal-text mb-2">
          Connecting to interviewer…
        </h2>
        <div className="flex gap-1.5 mt-2">
          <div className="typing-dot" />
          <div className="typing-dot" />
          <div className="typing-dot" />
        </div>
      </>
    ) : (
      <>
        <h2 className="text-gradient text-2xl font-bold mb-3">
          Ready for your interview?
        </h2>
        <p className="text-terminal-dim text-sm max-w-sm leading-relaxed mb-6">
          You're connected to a{" "}
          <strong className="text-terminal-blue">Senior Staff Engineer at Cloudflare</strong>
          {" "}powered by{" "}
          <span className="text-terminal-purple">Llama 3.3 70B</span>.
          Send your first message to start.
        </p>

        {/* Feature chips */}
        <div className="flex flex-wrap justify-center gap-2">
          {[
            "🧠 System Design",
            "⚙️ Algorithms",
            "📡 Distributed Systems",
            "⚖️ Tradeoffs",
          ].map((tag) => (
            <span
              key={tag}
              className="badge border border-terminal-border bg-terminal-surface text-terminal-dim text-xs"
            >
              {tag}
            </span>
          ))}
        </div>
      </>
    )}
  </div>
);

export const ChatPanel: React.FC<ChatPanelProps> = ({ messages, status }) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom whenever messages change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div
      id="chat-panel"
      ref={containerRef}
      className="flex-1 overflow-y-auto px-4 py-6 space-y-5 relative"
    >
      {messages.length === 0 ? (
        <EmptyState status={status} />
      ) : (
        messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
      )}
      <div ref={bottomRef} />
    </div>
  );
};
