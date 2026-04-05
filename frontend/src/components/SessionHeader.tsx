/**
 * SessionHeader
 *
 * Top bar showing branding, connection status badge, and the "New Interview" button.
 */

import React from "react";

interface SessionHeaderProps {
  status: "idle" | "connecting" | "connected" | "reconnecting" | "error" | "closed";
  sessionId: string | null;
  onNewSession: () => void;
  isCreatingSession: boolean;
}

const STATUS_CONFIG = {
  idle:         { dot: "bg-terminal-muted",  label: "Idle",        textColor: "text-terminal-dim" },
  connecting:   { dot: "bg-terminal-orange", label: "Connecting…", textColor: "text-terminal-orange" },
  connected:    { dot: "bg-terminal-green",  label: "Connected",   textColor: "text-terminal-green" },
  reconnecting: { dot: "bg-terminal-orange", label: "Reconnecting…",textColor: "text-terminal-orange" },
  error:        { dot: "bg-terminal-accent", label: "Error",       textColor: "text-terminal-accent" },
  closed:       { dot: "bg-terminal-muted",  label: "Disconnected",textColor: "text-terminal-dim" },
};

export const SessionHeader: React.FC<SessionHeaderProps> = ({
  status,
  sessionId,
  onNewSession,
  isCreatingSession,
}) => {
  const cfg = STATUS_CONFIG[status];

  return (
    <header className="flex items-center justify-between px-5 py-4 border-b border-terminal-border bg-terminal-surface">
      {/* Left: branding */}
      <div className="flex items-center gap-3">
        {/* Traffic-light dots for terminal chrome feel */}
        <div className="flex items-center gap-1.5 mr-1">
          <span className="w-3 h-3 rounded-full bg-[#ff5f57]" />
          <span className="w-3 h-3 rounded-full bg-[#febc2e]" />
          <span className="w-3 h-3 rounded-full bg-[#28c840]" />
        </div>

        <div className="flex flex-col">
          <h1 className="text-sm font-semibold text-terminal-text leading-none">
            <span className="text-gradient">CF Technical Interviewer</span>
          </h1>
          <p className="text-xs text-terminal-dim font-mono mt-0.5 leading-none">
            Powered by Cloudflare Workers AI · Llama 3.3 70B
          </p>
        </div>
      </div>

      {/* Right: status + session ID + new session button */}
      <div className="flex items-center gap-4">
        {/* Connection status */}
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${cfg.dot} ${
              status === "connected" ? "animate-pulse-ring" : ""
            }`}
          />
          <span className={`text-xs font-mono ${cfg.textColor}`}>
            {cfg.label}
          </span>
        </div>

        {/* Session ID chip */}
        {sessionId && (
          <span className="hidden sm:inline-flex badge bg-terminal-surface border border-terminal-border text-terminal-dim font-mono">
            session:{sessionId.slice(0, 8)}…
          </span>
        )}

        {/* New interview button */}
        <button
          id="new-interview-btn"
          onClick={onNewSession}
          disabled={isCreatingSession}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold
                     border border-terminal-border bg-terminal-surface text-terminal-dim
                     transition-all duration-200
                     hover:border-terminal-blue hover:text-terminal-blue hover:bg-[#0d1e35]
                     disabled:opacity-40 disabled:cursor-not-allowed"
          title="Start a fresh interview session"
        >
          {isCreatingSession ? (
            <>
              <span className="w-3 h-3 rounded-full border border-terminal-blue border-t-transparent animate-spin" />
              Starting…
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              New Interview
            </>
          )}
        </button>
      </div>
    </header>
  );
};
