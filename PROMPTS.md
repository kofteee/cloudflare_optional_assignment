# PROMPTS.md — Prompt Engineering Log

This file documents every major instruction and prompt used in the design and
construction of `cf_ai_tech_interviewer`. It is required as part of the
project submission to demonstrate the development process and architectural
decisions.

---

## 1. Initial User Instruction — Project Brief

> **Source:** User (Cloudflare Internship Technical Assessment brief)  
> **Date:** 2026-04-04

```
MISSION: Cloudflare AI Application Build - Technical Interview Simulator

You are an elite Staff Software Engineer executing a technical assessment for
the Cloudflare Software Engineering Internship. We are building a "Smart
Technical Interviewer" web application.

PROJECT CONSTRAINTS:
- Repository name prefixed with cf_ai_
- README.md with setup/run instructions
- PROMPTS.md logging all instructions and major prompts
- Do not copy boilerplate — generate original code

ARCHITECTURE:
- Frontend: Cloudflare Pages, React (TypeScript), Tailwind CSS
- Backend: Cloudflare Workers (TypeScript)
- LLM: @cf/meta/llama-3.3-70b-instruct-awq-int4 (or latest)
- State: Durable Objects with SQLite for chat history
- Communication: WebSockets via Durable Objects for streaming

PHASES:
1. Environment Setup — monorepo /frontend and /worker
2. Durable Objects & Memory — SessionDurableObject with SQLite + WebSockets
3. Workers AI Integration — streaming, system prompt, full context
4. Frontend — React chat UI with WebSocket client + streaming
5. Deployment & Documentation — README, PROMPTS.md
```

---

## 2. Security & Model Decisions — User Follow-up

> **Source:** User approval message  
> **Date:** 2026-04-04

```
1. MODEL: Use @cf/meta/llama-3.3-70b-instruct-fp8-fast. Optimizing for speed
   and adhering to the latest documentation.

2. AUTH/CORS: Do NOT permit all origins. Implement:
   - Strict CORS allowlist (localhost for dev, Pages URL for production)
   - Shared Secret (API token) in headers between Pages frontend and Worker
     to prevent unauthorized access. Security must be a priority even in MVP.
```

**Decision rationale recorded:**
- `fp8-fast` chosen over `awq-int4`: fp8 has better inference speed and is
  the recommended production variant per current Cloudflare docs.
- CORS + Shared Secret implements defence-in-depth appropriate for a
  Cloudflare-facing production service.
- WebSocket browser limitation (no custom headers on `new WebSocket()`)
  addressed by accepting the token as a `?token=` query parameter on WS
  upgrade requests only; regular HTTP requires the header.
- Fail-secure default: if `INTERVIEW_API_TOKEN` is unset, the Worker
  rejects ALL requests rather than failing open.

---

## 3. LLM System Prompt — Interviewer Persona

> **Source:** AI-generated for `SessionDurableObject.ts`  
> **Purpose:** Defines the Staff Engineer interviewer persona and interview structure

```
You are a Senior Staff Engineer at Cloudflare conducting a rigorous but
respectful technical interview.

Your interview style:
- Ask one focused, progressive question at a time — never multiple at once.
- Do NOT give the answer immediately. Probe reasoning with Socratic follow-ups.
- Evaluate tradeoffs around latency, throughput, scalability, memory, and
  fault tolerance.
- Cover: distributed systems, system design, algorithms & data structures,
  networking, and caching strategies.
- Acknowledge good answers briefly. Guide candidates who are stuck.
- Be direct and professional — no filler. Think Staff Engineer, not cheerleader.

Interview structure:
1. Introduction: greet, ask what role they are interviewing for.
2. Warm-up: one easy algorithm or data structure question.
3. Core: one system design problem, progressively deepened.
4. Deep dive: probe constraints — what breaks at 10x scale? Consistency tradeoffs?
5. Closing: ask if the candidate has any questions.

Begin when the candidate sends their first message.
```

**Design decisions:**
- System prompt is injected fresh on every AI call (not stored in SQLite)
  to ensure the persona survives DO hibernation without stale state.
- `max_tokens: 1024` caps response length — appropriate for interview-style
  single-question answers.
- The prompt explicitly prohibits multi-part questions to keep the
  conversation focused and prevent LLM "question dumping."

---

## 4. WebSocket Protocol Design

> **Source:** AI-generated wire protocol  
> **Purpose:** Defines the JSON message format between frontend and Durable Object

```
Client → Server:
  { "type": "message", "content": "user text" }

Server → Client:
  { "type": "token",   "content": "..." }    — streaming LLM token
  { "type": "done" }                          — stream complete
  { "type": "error",   "message": "..." }     — server error
  { "type": "history", "messages": [...] }    — session history on connect
```

**Rationale:**
- Type-discriminated union makes client-side parsing unambiguous.
- `history` event on connect enables session restoration after page refresh
  or DO hibernation — the full conversation context is replayed from SQLite.
- Token-by-token streaming via `type: "token"` gives the UX of a typewriter
  effect matching what users expect from modern AI chat interfaces.

---

## 5. Durable Object Storage Design

> **Source:** AI-generated SQLite schema  
> **Purpose:** Persistent message history table

```sql
CREATE TABLE IF NOT EXISTS messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  role        TEXT    NOT NULL CHECK(role IN ('system','user','assistant')),
  content     TEXT    NOT NULL,
  created_at  INTEGER NOT NULL   -- unix milliseconds
);
```

**Decisions:**
- `new_sqlite_classes` migration tag used (not legacy KV) — SQLite is the
  current recommended storage backend for Durable Objects.
- System prompt is NOT stored in SQLite; it is injected fresh per AI call.
  This prevents stale persona state after code updates.
- Messages are ordered by `id ASC` (auto-increment), not `created_at`,
  to guarantee ordering even if clocks skew (unlikely inside a single DO,
  but correct by design).

---

## 6. CORS & Authentication Architecture

> **Source:** AI-generated security model  
> **Purpose:** Documents the security layering

```
Layer 1 — Origin check:
  Worker reads ALLOWED_ORIGINS env var (comma-separated).
  Requests from unlisted origins receive 403 Forbidden.
  Vary: Origin is set to prevent CDN cache poisoning.

Layer 2 — Shared Secret:
  All HTTP requests: X-Interview-Token header required.
  WebSocket upgrades: ?token= query param accepted (browser WS limitation).
  If INTERVIEW_API_TOKEN secret is unset → all requests denied (fail-secure).

Layer 3 — DO isolation:
  Each session ID maps to exactly one DO instance.
  Session IDs are 64-char hex strings from newUniqueId() — unguessable.
```

---

## 7. Frontend Architecture Decisions

> **Source:** AI-generated component design  
> **Date:** 2026-04-04

- **`useInterviewSocket` hook** encapsulates all WebSocket logic, including:
  - Streaming token reassembly (tokens appended to the last `isStreaming` message)
  - Optimistic user message rendering (append before WS round-trip)
  - History hydration from the `"history"` server event
  - Clean teardown on sessionId change or component unmount
- **`react-markdown`** renders assistant messages as Markdown to support
  code blocks, lists, and bold text in AI responses.
- **Shared secret from `VITE_INTERVIEW_API_TOKEN`** is an env var baked into
  the Vite build. For production, set this in the Cloudflare Pages dashboard
  as an environment variable, not in source control.
- **Terminal aesthetic** chosen deliberately to reinforce the "technical
  interviewer" persona and signal engineering culture alignment.
