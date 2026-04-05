/**
 * MessageBubble
 *
 * Renders a single chat message — user or assistant.
 * For assistant messages, renders the content as Markdown (via react-markdown).
 * Shows a blinking cursor while the message stream is in progress.
 */

import React, { memo } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMessage } from "../hooks/useInterviewSocket";

interface MessageBubbleProps {
  message: ChatMessage;
}

const UserBubble: React.FC<{ content: string }> = ({ content }) => (
  <div className="flex justify-end animate-fade-in">
    <div className="message-bubble-user">
      <p className="text-sm leading-relaxed whitespace-pre-wrap">{content}</p>
    </div>
  </div>
);

const AssistantBubble: React.FC<{ content: string; isStreaming?: boolean }> = ({
  content,
  isStreaming,
}) => (
  <div className="flex justify-start animate-fade-in">
    {/* Avatar */}
    <div className="flex-shrink-0 mr-3 mt-1">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center text-sm
                   border border-terminal-border bg-terminal-surface shadow-glow"
        style={{ boxShadow: "0 0 12px rgba(88,166,255,0.15)" }}
        title="Cloudflare AI Interviewer"
      >
        🤖
      </div>
    </div>

    <div className="message-bubble-assistant">
      {content ? (
        <div className="prose-terminal">
          <ReactMarkdown>{content}</ReactMarkdown>
          {isStreaming && (
            <span
              className="inline-block w-2 h-[1em] ml-0.5 bg-terminal-blue animate-blink"
              aria-hidden
              style={{ verticalAlign: "text-bottom", borderRadius: "1px" }}
            />
          )}
        </div>
      ) : (
        /* Typing indicator — shows while waiting for first token */
        <div className="flex items-center gap-1.5 py-1">
          <div className="typing-dot" />
          <div className="typing-dot" />
          <div className="typing-dot" />
        </div>
      )}
    </div>
  </div>
);

export const MessageBubble: React.FC<MessageBubbleProps> = memo(
  ({ message }) => {
    if (message.role === "user") {
      return <UserBubble content={message.content} />;
    }
    return (
      <AssistantBubble
        content={message.content}
        isStreaming={message.isStreaming}
      />
    );
  },
);

MessageBubble.displayName = "MessageBubble";
