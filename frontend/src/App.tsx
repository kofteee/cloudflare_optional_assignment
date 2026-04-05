/**
 * App
 *
 * Root component. Orchestrates:
 *   1. Session provisioning (POST /api/session)
 *   2. WebSocket lifecycle (via useInterviewSocket)
 *   3. Layout composition
 *
 * Security: the shared secret (VITE_INTERVIEW_API_TOKEN) is read from env
 * and injected into all API calls. The token is also passed as a query param
 * on the WebSocket URL (see useInterviewSocket) because the browser WebSocket
 * API does not support custom headers.
 */

import { useCallback, useEffect, useState } from "react";
import { SessionHeader } from "./components/SessionHeader";
import { ChatPanel } from "./components/ChatPanel";
import { InputBar } from "./components/InputBar";
import { useInterviewSocket } from "./hooks/useInterviewSocket";

const WORKER_BASE_URL =
  import.meta.env.VITE_WORKER_URL ?? "http://localhost:8787";

const API_TOKEN =
  import.meta.env.VITE_INTERVIEW_API_TOKEN ?? "dev-secret-change-me";

async function createSession(): Promise<string> {
  const res = await fetch(`${WORKER_BASE_URL}/api/session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Interview-Token": API_TOKEN,
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Session creation failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { sessionId: string };
  return data.sessionId;
}

export default function App() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const { messages, status, sendMessage, clearMessages } =
    useInterviewSocket(sessionId);

  const isStreaming = messages.some((m) => m.isStreaming);

  // Create a session on mount
  const startNewSession = useCallback(async () => {
    setIsCreatingSession(true);
    setSessionError(null);
    clearMessages();
    try {
      const id = await createSession();
      setSessionId(id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSessionError(msg);
      console.error("[App] Session creation error:", msg);
    } finally {
      setIsCreatingSession(false);
    }
  }, [clearMessages]);

  useEffect(() => {
    startNewSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-terminal-bg">
      {/* Optional: subtle background grid */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 0%, rgba(88,166,255,0.04) 0%, transparent 60%)`,
        }}
      />

      {/* Main container — centred and max-width'd for readability */}
      <div className="relative flex flex-col h-full max-w-4xl w-full mx-auto">
        {/* Terminal window chrome */}
        <div className="terminal-container flex flex-col h-full m-2 sm:m-4 overflow-hidden">

          <SessionHeader
            status={status}
            sessionId={sessionId}
            onNewSession={startNewSession}
            isCreatingSession={isCreatingSession}
          />

          {/* Session error banner */}
          {sessionError && (
            <div
              id="session-error-banner"
              className="flex items-center gap-3 px-4 py-2.5 bg-[#1a0a08] border-b border-terminal-accent/30
                         text-terminal-accent text-xs font-mono"
            >
              <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd"
                  d="M18 10c0 4.418-3.582 8-8 8S2 14.418 2 10 5.582 2 10 2s8 3.582 8 8zm-8-3a1 1 0 00-1 1v2a1 1 0 002 0V8a1 1 0 00-1-1zm0 6a1 1 0 100-2 1 1 0 000 2z"
                  clipRule="evenodd"
                />
              </svg>
              <span>{sessionError}</span>
              <button
                onClick={startNewSession}
                className="ml-auto text-terminal-accent underline hover:no-underline"
              >
                Retry
              </button>
            </div>
          )}

          <ChatPanel messages={messages} status={status} />

          <InputBar
            onSend={sendMessage}
            isStreaming={isStreaming}
            disabled={!sessionId || isCreatingSession || status === "error"}
          />
        </div>

        {/* Footer attribution */}
        <p className="text-center text-[11px] text-terminal-muted font-mono pb-1 px-4">
          Built with{" "}
          <span className="text-terminal-blue">Cloudflare Workers AI</span>{" "}
          ·{" "}
          <span className="text-terminal-purple">Durable Objects</span>{" "}
          ·{" "}
          <span className="text-terminal-green">WebSockets</span>
        </p>
      </div>
    </div>
  );
}
