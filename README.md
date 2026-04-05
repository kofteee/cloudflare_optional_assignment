# cf_ai_tech_interviewer

> **Smart Technical Interviewer** — A real-time AI-powered mock interview simulator built entirely on the Cloudflare developer platform.

An LLM-powered Staff Engineer persona conducts progressive system design and algorithms interviews inside a persistent, memory-aware session. Every interview is isolated, stateful, and streams responses character-by-character to the browser.

---

## Architecture

```
Browser (React + Vite + Tailwind)
        │  WebSocket  wss://
        ▼
Cloudflare Worker (TypeScript)
  ├─ POST /api/session   → provision new Durable Object ID
  ├─ GET  /ws/:sessionId → proxy WS upgrade to the correct DO
  └─ CORS allowlist + Shared Secret auth on every request
        │
        ▼
SessionDurableObject  (DurableObject<Env>)
  ├─ ctx.acceptWebSocket()      ← WebSocket Hibernation API
  ├─ ctx.storage.sql            ← SQLite for message history
  ├─ webSocketMessage()
  │    ├─ INSERT user msg → SQLite
  │    ├─ SELECT full history → build LLM context
  │    └─ env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {stream:true})
  │         └─ stream SSE tokens → ws.send({type:"token",...})
  └─ webSocketClose / webSocketError
```

### Cloudflare primitives used

| Primitive | Role |
|---|---|
| **Cloudflare Workers** | API routing, session provisioning, auth |
| **Durable Objects** (SQLite) | Per-session singleton, persistent message history |
| **WebSocket Hibernation API** | Cost-efficient real-time bi-directional streaming |
| **Workers AI** (`llama-3.3-70b-instruct-fp8-fast`) | LLM inference with streaming |
| **Cloudflare Pages** (Vite/React) | Frontend SPA hosting |

### Why Durable Objects?

Each interview session requires **consistent, stateful context** — the LLM must receive the full conversation history on every turn to maintain coherent dialogue. A Durable Object gives us:

- **Single-instance consistency** — one DO per session, no race conditions.
- **Built-in SQLite** — persistent, transactional storage for the message table.
- **WebSocket Hibernation** — the DO sleeps between messages, saving cost, while clients remain connected.
- **Geographic affinity** — the DO runs close to the user who created it.

---

## Project Structure

```
cf_ai_tech_interviewer/
├── worker/                          # Cloudflare Worker + Durable Object
│   ├── src/
│   │   ├── index.ts                 # Worker entry — routing, CORS, auth
│   │   └── SessionDurableObject.ts  # Core: WebSocket + SQLite + AI
│   ├── wrangler.toml
│   ├── package.json
│   └── tsconfig.json
├── frontend/                        # React + Vite + Tailwind SPA
│   ├── src/
│   │   ├── App.tsx                  # Session lifecycle, layout
│   │   ├── main.tsx
│   │   ├── index.css                # Terminal theme + animations
│   │   ├── components/
│   │   │   ├── SessionHeader.tsx    # Status badge, new interview button
│   │   │   ├── ChatPanel.tsx        # Scrollable message list
│   │   │   ├── MessageBubble.tsx    # User/assistant bubbles + streaming cursor
│   │   │   └── InputBar.tsx         # Auto-resize textarea + send button
│   │   └── hooks/
│   │       └── useInterviewSocket.ts  # WS client + streaming reassembly
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── wrangler.toml                # Pages config
│   └── .env.example
├── README.md
├── PROMPTS.md
└── .gitignore
```

---

## Prerequisites

- **Node.js** ≥ 18  
- **npm** ≥ 9  
- **Wrangler CLI** — `npm install -g wrangler`  
- A **Cloudflare account** with Workers AI enabled (free tier works)

---

## Local Development

### 1. Clone & install

```bash
git clone <your-repo-url>
cd cf_ai_tech_interviewer

# Install Worker dependencies
cd worker && npm install && cd ..

# Install frontend dependencies
cd frontend && npm install && cd ..
```

### 2. Authenticate Wrangler

```bash
wrangler login
```

### 3. Set the shared secret (local dev)

For local development, create a `.dev.vars` file in the `worker/` directory to store your secrets. This file is gitignored and will not be committed to source control.

```bash
cd worker
# Create the .dev.vars file
echo "INTERVIEW_API_TOKEN=dev-secret-change-me" > .dev.vars
```

Alternatively, you can use the Wrangler CLI to set a local secret (stored in `.wrangler/`):

```bash
echo "dev-secret-change-me" | wrangler secret put INTERVIEW_API_TOKEN
```

> ⚠️ Use a strong random string in production (e.g., `openssl rand -hex 32`).

### 4. Configure the frontend env

```bash
cd frontend
cp .env.example .env.local
# Edit .env.local:
#   VITE_WORKER_URL=http://localhost:8787
#   VITE_INTERVIEW_API_TOKEN=dev-secret-change-me
```

### 5. Start the Worker

```bash
cd worker
npm run dev        # → http://localhost:8787
```

### 6. Start the frontend

In a **second terminal**:

```bash
cd frontend
npm run dev        # → http://localhost:5173
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` and `/ws` to the Worker automatically.

---

## Wire Protocol

All WebSocket messages are JSON strings.

| Direction | Shape | Description |
|---|---|---|
| Client → Server | `{ type: "message", content: string }` | User's chat message |
| Server → Client | `{ type: "token", content: string }` | Streaming LLM token |
| Server → Client | `{ type: "done" }` | Stream complete |
| Server → Client | `{ type: "error", message: string }` | Error |
| Server → Client | `{ type: "history", messages: [...] }` | Session history on connect |

---

## Security Model

| Layer | Mechanism |
|---|---|
| **CORS** | `ALLOWED_ORIGINS` var in `wrangler.toml`; only listed origins receive `Access-Control-Allow-Origin` |
| **Shared Secret** | All HTTP requests require `X-Interview-Token: <secret>` header; WebSocket upgrades accept the token via `?token=<secret>` query param (browser WS API limitation) |
| **Fail-secure default** | If `INTERVIEW_API_TOKEN` is unset, the Worker rejects **all** requests |
| **CORS Vary header** | Sent on all responses to prevent cache poisoning across origins |

---

## Deployment

### Deploy the Worker

```bash
cd worker

# Set the production secret
wrangler secret put INTERVIEW_API_TOKEN
# → Enter a strong random value (e.g. from `openssl rand -hex 32`)

# Add your Pages URL to the allowed origins in wrangler.toml:
# ALLOWED_ORIGINS = "http://localhost:5173,https://your-pages-url.pages.dev"

wrangler deploy
# Note the deployed Worker URL (e.g. https://cf-ai-tech-interviewer-worker.<account>.workers.dev)
```

### Deploy the frontend to Cloudflare Pages

```bash
cd frontend

# Update .env.local (or set Pages env vars in the dashboard):
#   VITE_WORKER_URL=https://cf-ai-tech-interviewer-worker.<account>.workers.dev
#   VITE_INTERVIEW_API_TOKEN=<your-production-secret>

npm run deploy
# This runs: tsc && vite build && wrangler pages deploy dist
```

Alternatively, connect the `frontend/` directory to a Cloudflare Pages project via GitHub for automatic CI/CD deploys.

---

## Testing the API Directly

```bash
# Health check
curl http://localhost:8787/api/health \
  -H "X-Interview-Token: dev-secret-change-me"

# Create session
SESSION=$(curl -s -X POST http://localhost:8787/api/session \
  -H "X-Interview-Token: dev-secret-change-me" | jq -r .sessionId)

echo "Session: $SESSION"

# Connect via WebSocket (requires wscat: npm install -g wscat)
wscat -c "ws://localhost:8787/ws/$SESSION?token=dev-secret-change-me"
# Then type: {"type":"message","content":"Hi, I'm ready to start."}
```
