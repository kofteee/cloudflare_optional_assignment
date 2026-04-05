/**
 * InputBar
 *
 * Textarea + Send button with:
 *   - Enter to send, Shift+Enter for newline
 *   - Auto-resize (grows with content, capped at 200px)
 *   - Disabled while AI is streaming
 *   - Character counter
 */

import React, { useCallback, useEffect, useRef, useState } from "react";

interface InputBarProps {
  onSend: (text: string) => void;
  isStreaming: boolean;
  disabled: boolean;
}

const MAX_CHARS = 2000;

export const InputBar: React.FC<InputBarProps> = ({
  onSend,
  isStreaming,
  disabled,
}) => {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const handleSend = useCallback(() => {
    if (!text.trim() || isStreaming || disabled) return;
    onSend(text);
    setText("");
    // Reset height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [text, isStreaming, disabled, onSend]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  const charsLeft = MAX_CHARS - text.length;
  const isOverLimit = charsLeft < 0;

  return (
    <div className="border-t border-terminal-border bg-terminal-surface px-4 py-3">
      {/* Keyboard hint */}
      <p className="text-[11px] text-terminal-muted font-mono mb-2">
        <kbd className="px-1 py-0.5 rounded border border-terminal-border bg-terminal-bg text-terminal-dim">Enter</kbd>{" "}
        to send ·{" "}
        <kbd className="px-1 py-0.5 rounded border border-terminal-border bg-terminal-bg text-terminal-dim">Shift+Enter</kbd>{" "}
        for newline
      </p>

      <div className="flex items-end gap-3">
        {/* Textarea */}
        <div className="flex-1 relative">
          <textarea
            id="chat-input"
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS + 50))}
            onKeyDown={handleKeyDown}
            disabled={disabled || isStreaming}
            placeholder={
              isStreaming
                ? "Interviewer is thinking…"
                : disabled
                ? "Starting session…"
                : "Type your answer here…"
            }
            rows={1}
            className="chat-input"
            aria-label="Chat input"
          />

          {/* Character counter */}
          {text.length > MAX_CHARS * 0.8 && (
            <span
              className={`absolute bottom-2 right-3 text-[10px] font-mono transition-colors ${
                isOverLimit ? "text-terminal-accent" : "text-terminal-muted"
              }`}
            >
              {charsLeft}
            </span>
          )}
        </div>

        {/* Send button */}
        <button
          id="send-btn"
          onClick={handleSend}
          disabled={!text.trim() || isStreaming || disabled || isOverLimit}
          className="send-btn"
          aria-label="Send message"
        >
          {isStreaming ? (
            <>
              <span className="w-3.5 h-3.5 rounded-full border-2 border-terminal-blue border-t-transparent animate-spin" />
              <span className="hidden sm:inline">Thinking</span>
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
              <span className="hidden sm:inline">Send</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
