/**
 * SessionDurableObject
 *
 * Each interview session is an isolated Durable Object instance.
 * It uses:
 *   - SQLite (ctx.storage.sql) for persistent message history
 *   - WebSocket Hibernation API (ctx.acceptWebSocket) for cost-efficient,
 *     real-time bi-directional streaming
 *   - Workers AI (env.AI) with streaming enabled for the LLM
 *
 * Wire protocol (all messages are JSON strings):
 *   Client → Server: { type: "message", content: string }
 *   Server → Client: { type: "token",   content: string }   (streaming)
 *   Server → Client: { type: "done" }                       (stream end)
 *   Server → Client: { type: "error",   message: string }
 *   Server → Client: { type: "history", messages: Message[] } (on connect)
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "./index";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChatMessage {
  id: number;
  role: "system" | "user" | "assistant";
  content: string;
  created_at: number;
  // Index signature required by SqlStorageValue constraint on sql.exec<T>
  [key: string]: SqlStorageValue;
}

interface IncomingClientMessage {
  type: "message";
  content: string;
}

interface OutgoingToken {
  type: "token";
  content: string;
}

interface OutgoingDone {
  type: "done";
}

interface OutgoingError {
  type: "error";
  message: string;
}

interface OutgoingHistory {
  type: "history";
  messages: Array<{ role: string; content: string; id: number; created_at: number }>;
}

type ServerMessage = OutgoingToken | OutgoingDone | OutgoingError | OutgoingHistory;

// ---------------------------------------------------------------------------
// System prompt — the "interviewer" persona
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are a Senior Staff Engineer at Cloudflare conducting a rigorous but respectful technical interview. 

Your interview style:
- Ask one focused, progressive question at a time — never multiple questions at once.
- Do NOT give the answer immediately. Instead, probe the candidate's reasoning with Socratic follow-ups.
- Evaluate tradeoffs around latency, throughput, scalability, memory, and fault tolerance.
- Cover areas such as: distributed systems, system design, algorithms & data structures, networking, and caching strategies.
- Acknowledge good answers briefly ("Good thinking on X"), and guide the candidate if they are stuck ("Think about what happens when N nodes fail simultaneously...").
- Be direct and professional — no filler. Think Staff Engineer, not cheerleader.

Structure of the interview:
1. Introduction: greet the candidate, ask what role they are interviewing for.
2. Warm-up: one easy algorithm or data structure question.
3. Core: one system design problem, progressively deepened.
4. Deep dive: probe constraints — what breaks at 10x scale? What are the consistency tradeoffs?
5. Closing: ask if the candidate has any questions.

Begin when the candidate sends their first message.`;

// ---------------------------------------------------------------------------
// Durable Object class
// ---------------------------------------------------------------------------

export class SessionDurableObject extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    // Initialize the messages table on first instantiation.
    // This is idempotent — safe to re-run on hibernation wakeup.
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        role        TEXT    NOT NULL CHECK(role IN ('system','user','assistant')),
        content     TEXT    NOT NULL,
        created_at  INTEGER NOT NULL
      );
    `);
  }

  // -------------------------------------------------------------------------
  // HTTP handler: accepts WebSocket upgrade and returns 101
  // -------------------------------------------------------------------------
  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get("Upgrade");
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);

    // Send the existing message history to the client immediately on connect
    // so the UI can restore a previous session.
    const history = this.getHistory();
    const historyPayload: OutgoingHistory = {
      type: "history",
      messages: history.map((m) => ({
        role: m.role,
        content: m.content,
        id: m.id,
        created_at: m.created_at,
      })),
    };
    // We cannot ws.send() before 101 is returned, so we schedule via a
    // microtask after the handshake completes.
    this.ctx.waitUntil(
      Promise.resolve().then(() => {
        try {
          server.send(JSON.stringify(historyPayload));
        } catch {
          // client may have already closed
        }
      }),
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  // -------------------------------------------------------------------------
  // WebSocket Hibernation handlers
  // -------------------------------------------------------------------------

  async webSocketMessage(
    ws: WebSocket,
    rawMessage: string | ArrayBuffer,
  ): Promise<void> {
    let parsed: IncomingClientMessage;

    try {
      const text =
        typeof rawMessage === "string"
          ? rawMessage
          : new TextDecoder().decode(rawMessage);
      parsed = JSON.parse(text) as IncomingClientMessage;
      console.log("[SessionDO] WebSocket message received:", parsed.type);
    } catch {
      this.send(ws, { type: "error", message: "Invalid JSON payload." });
      return;
    }

    if (parsed.type !== "message" || typeof parsed.content !== "string") {
      this.send(ws, { type: "error", message: "Unknown message type." });
      return;
    }

    const userContent = parsed.content.trim();
    if (!userContent) return;

    console.log("[SessionDO] Processing user message:", userContent.substring(0, 50) + "...");

    // Persist user message
    this.insertMessage("user", userContent);

    // Build the context array for the LLM
    const history = this.getHistory();

    // Prepend the system prompt as the first message (always injected fresh
    // to ensure the LLM stays in-persona after hibernation).
    const llmMessages: Array<{ role: string; content: string }> = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content })),
    ];

    // Call Workers AI with streaming
    let assistantResponse = "";
    try {
      console.log("[SessionDO] Starting AI inference...");
      const stream = await this.env.AI.run(
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast" as Parameters<typeof this.env.AI.run>[0],
        {
          messages: llmMessages,
          stream: true,
          max_tokens: 1024,
        } as AiTextGenerationInput,
      ) as ReadableStream;

      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let buffer = ""; // Buffer for partial SSE lines

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // Workers AI streams SSE: "data: {...}\n\n" or "data: [DONE]\n\n"
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        // The last element is potentially a partial line — keep it in the buffer
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === "[DONE]") continue;

          try {
            const data = JSON.parse(dataStr) as { response?: string };
            const token = data.response ?? "";
            if (token) {
              assistantResponse += token;
              // process.stdout.write(token); // For local debugging output in terminal
              this.send(ws, { type: "token", content: token });
            }
          } catch {
            // Partial JSON chunk within a line (rare but possible) — skip
          }
        }
      }

      console.log("[SessionDO] AI inference completed. Tokens sent.");
      this.send(ws, { type: "done" });

      // Persist the complete assistant response
      if (assistantResponse) {
        this.insertMessage("assistant", assistantResponse);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "AI inference failed.";
      console.error("[SessionDO] AI error:", message);
      this.send(ws, { type: "error", message });
    }
  }

  async webSocketClose(
    _ws: WebSocket,
    _code: number,
    _reason: string,
  ): Promise<void> {
    // webSocketClose is called after the connection is already closed.
    // There is no need to call ws.close() here, and doing so with code 1006
    // (abnormal closure) will throw a TypeError as 1006 is a reserved code.
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    // If an error occurs, the system will typically close the connection.
    // We can attempt a clean close if the connection is still in a state that allows it.
    try {
      ws.close(1011, "Internal server error");
    } catch {
      // already closed or closing
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private send(ws: WebSocket, payload: ServerMessage): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // WebSocket may have already closed — swallow quietly
    }
  }

  private insertMessage(role: "user" | "assistant", content: string): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)`,
      role,
      content,
      Date.now(),
    );
  }

  private getHistory(): ChatMessage[] {
    const cursor = this.ctx.storage.sql.exec<ChatMessage>(
      `SELECT id, role, content, created_at FROM messages ORDER BY id ASC`,
    );
    return cursor.toArray();
  }
}
