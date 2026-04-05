/**
 * useInterviewSocket
 *
 * Custom hook that manages the WebSocket connection to the interview Worker.
 * Handles:
 *   - Connection lifecycle (connect / reconnect on sessionId change)
 *   - Streaming token reassembly from the "token" / "done" protocol
 *   - History hydration on reconnect (from the "history" server event)
 *   - Shared Secret injection via query param for the WS upgrade
 */

import { useCallback, useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Types (mirror the server wire protocol)
// ---------------------------------------------------------------------------

export type MessageRole = "user" | "assistant";

export interface ChatMessage {
  id: string;         // client-side unique ID
  role: MessageRole;
  content: string;
  isStreaming?: boolean;
  timestamp: number;
}

type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error"
  | "closed";

interface UseInterviewSocketReturn {
  messages: ChatMessage[];
  status: ConnectionStatus;
  sendMessage: (text: string) => void;
  clearMessages: () => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORKER_BASE_URL =
  import.meta.env.VITE_WORKER_URL ?? "http://localhost:8787";

const API_TOKEN =
  import.meta.env.VITE_INTERVIEW_API_TOKEN ?? "dev-secret-change-me";

// Convert HTTP(S) base URL to WS(S)
function toWsUrl(base: string, sessionId: string): string {
  const wsBase = base.replace(/^http/, "ws");
  // Token is passed as a query param because browsers cannot set custom
  // headers on native WebSocket connections.
  return `${wsBase}/ws/${sessionId}?token=${encodeURIComponent(API_TOKEN)}`;
}

let clientMsgCounter = 0;
function nextId(): string {
  return `msg-${Date.now()}-${++clientMsgCounter}`;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useInterviewSocket(
  sessionId: string | null,
): UseInterviewSocketReturn {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("idle");

  const wsRef = useRef<WebSocket | null>(null);
  const streamingIdRef = useRef<string | null>(null);

  const clearMessages = useCallback(() => setMessages([]), []);

  // Open the WebSocket connection when sessionId becomes available
  useEffect(() => {
    if (!sessionId) return;

    // Close any existing connection before opening a new one
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close(1000, "New session");
    }

    setStatus("connecting");
    setMessages([]); // Clear stale messages before connecting

    const wsUrl = toWsUrl(WORKER_BASE_URL, sessionId);
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus("connected");
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        console.error("[WS] Failed to parse message:", event.data);
        return;
      }

      const type = payload.type as string;

      // ── History hydration on connect ──────────────────────────────────────
      if (type === "history") {
        const serverMsgs = payload.messages as Array<{
          role: string;
          content: string;
          id: number;
          created_at: number;
        }>;
        const restored: ChatMessage[] = serverMsgs
          .filter((m) => m.role !== "system")
          .map((m) => ({
            id: `server-${m.id}`,
            role: m.role as MessageRole,
            content: m.content,
            timestamp: m.created_at,
          }));
        setMessages(restored);
        return;
      }

      // ── Streaming token ───────────────────────────────────────────────────
      if (type === "token") {
        const token = payload.content as string;

        setMessages((prev) => {
          const last = prev[prev.length - 1];
          // If already streaming into the last message, append token
          if (last && last.isStreaming) {
            return [
              ...prev.slice(0, -1),
              { ...last, content: last.content + token },
            ];
          }
          // New streaming message
          const newMsg: ChatMessage = {
            id: nextId(),
            role: "assistant",
            content: token,
            isStreaming: true,
            timestamp: Date.now(),
          };
          streamingIdRef.current = newMsg.id;
          return [...prev, newMsg];
        });
        return;
      }

      // ── Stream complete ───────────────────────────────────────────────────
      if (type === "done") {
        setMessages((prev) =>
          prev.map((m) =>
            m.isStreaming ? { ...m, isStreaming: false } : m,
          ),
        );
        streamingIdRef.current = null;
        return;
      }

      // ── Server error ──────────────────────────────────────────────────────
      if (type === "error") {
        const errMsg = payload.message as string;
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: "assistant",
            content: `⚠️ **Server error:** ${errMsg}`,
            timestamp: Date.now(),
          },
        ]);
        // Finalise any partial streaming message
        setMessages((prev) =>
          prev.map((m) =>
            m.isStreaming ? { ...m, isStreaming: false } : m,
          ),
        );
        streamingIdRef.current = null;
      }
    };

    ws.onerror = () => {
      setStatus("error");
    };

    ws.onclose = (event) => {
      if (event.code === 1000) {
        setStatus("closed");
      } else {
        setStatus("error");
      }
      wsRef.current = null;
    };

    return () => {
      ws.onclose = null;
      ws.close(1000, "Component unmounted");
    };
  }, [sessionId]);

  // ── sendMessage ────────────────────────────────────────────────────────────

  const sendMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }

    // Optimistically append user message
    setMessages((prev) => [
      ...prev,
      {
        id: nextId(),
        role: "user",
        content: trimmed,
        timestamp: Date.now(),
      },
    ]);

    wsRef.current.send(
      JSON.stringify({ type: "message", content: trimmed }),
    );
  }, []);

  return { messages, status, sendMessage, clearMessages };
}
