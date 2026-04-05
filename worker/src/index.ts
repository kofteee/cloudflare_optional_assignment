/**
 * Cloudflare Worker — Entry Point
 *
 * Responsibilities:
 *   - Security: strict CORS allowlist + Shared Secret header validation
 *   - POST /api/session   → create a new interview session (DO ID)
 *   - GET  /ws/:sessionId → proxy WebSocket upgrade to the correct DO
 *   - All other routes    → 404
 *
 * Security model:
 *   - ALLOWED_ORIGINS (var):      comma-separated list of permitted Origins
 *   - INTERVIEW_API_TOKEN (secret): shared secret that the frontend must send
 *     in the `X-Interview-Token` header for ALL requests (REST + WS upgrade).
 *     Set it with: wrangler secret put INTERVIEW_API_TOKEN
 */

import { SessionDurableObject } from "./SessionDurableObject";

// Re-export the DO class so Wrangler can find it.
export { SessionDurableObject };

// ---------------------------------------------------------------------------
// Env interface — mirrors wrangler.toml bindings
// ---------------------------------------------------------------------------

export interface Env {
  INTERVIEW_SESSION: DurableObjectNamespace<SessionDurableObject>;
  AI: Ai;
  /** Comma-separated list of allowed origins. Set in wrangler.toml [vars]. */
  ALLOWED_ORIGINS: string;
  /**
   * Shared secret token. Must be set as a Wrangler secret:
   *   wrangler secret put INTERVIEW_API_TOKEN
   */
  INTERVIEW_API_TOKEN: string;
}

// ---------------------------------------------------------------------------
// CORS helpers
// ---------------------------------------------------------------------------

function parseAllowedOrigins(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  );
}

function buildCorsHeaders(
  origin: string | null,
  allowedOrigins: Set<string>,
): Record<string, string> {
  const allowed =
    origin && allowedOrigins.has(origin) ? origin : "";

  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Interview-Token",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function corsPreflightResponse(
  origin: string | null,
  allowedOrigins: Set<string>,
): Response {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(origin, allowedOrigins),
  });
}

function forbiddenResponse(message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });
}

function notFoundResponse(): Response {
  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// Auth helper — validates the Shared Secret
// ---------------------------------------------------------------------------

/**
 * Returns true if the request carries the correct shared secret.
 *
 * For WebSocket upgrade requests the browser cannot set custom headers via
 * the standard `new WebSocket()` constructor. We therefore accept the token
 * in the URL query string (?token=...) for WS upgrades ONLY, and always
 * require the header for regular HTTP.
 */
function isAuthenticated(request: Request, env: Env): boolean {
  const expectedToken = env.INTERVIEW_API_TOKEN;
  if (!expectedToken) {
    // If no secret is configured we deny all requests — fail secure.
    console.error(
      "[Worker] INTERVIEW_API_TOKEN is not set. All requests denied.",
    );
    return false;
  }

  // Check header first (used by REST + WebSocket via query fallback)
  const headerToken = request.headers.get("X-Interview-Token");
  if (headerToken === expectedToken) return true;

  // For WebSocket upgrades, also accept the token in the query string
  const upgradeHeader = request.headers.get("Upgrade");
  if (upgradeHeader?.toLowerCase() === "websocket") {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get("token");
    if (queryToken === expectedToken) return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Worker fetch handler
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS ?? "");

    // ── CORS Preflight ─────────────────────────────────────────────────────
    if (request.method === "OPTIONS") {
      return corsPreflightResponse(origin, allowedOrigins);
    }

    // ── Origin check (skip for same-origin / curl / Wrangler dev) ──────────
    if (origin && !allowedOrigins.has(origin)) {
      return forbiddenResponse("Origin not allowed.");
    }

    // ── Shared Secret Auth ─────────────────────────────────────────────────
    if (!isAuthenticated(request, env)) {
      return forbiddenResponse("Unauthorized. Provide a valid X-Interview-Token header.");
    }

    const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

    // ── POST /api/session — create a new interview session ─────────────────
    if (request.method === "POST" && url.pathname === "/api/session") {
      const id = env.INTERVIEW_SESSION.newUniqueId();
      return new Response(
        JSON.stringify({ sessionId: id.toString() }),
        {
          status: 201,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        },
      );
    }

    // ── GET /ws/:sessionId — proxy WebSocket upgrade to DO ─────────────────
    const wsMatch = url.pathname.match(/^\/ws\/([a-f0-9]{64})$/i);
    if (request.method === "GET" && wsMatch) {
      const sessionId = wsMatch[1];

      const upgradeHeader = request.headers.get("Upgrade");
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", {
          status: 426,
          headers: corsHeaders,
        });
      }

      let doId: DurableObjectId;
      try {
        doId = env.INTERVIEW_SESSION.idFromString(sessionId);
      } catch {
        return new Response(
          JSON.stringify({ error: "Invalid session ID format." }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } },
        );
      }

      const stub = env.INTERVIEW_SESSION.get(doId);
      // Proxy the request directly to the DO — the DO returns the 101.
      return stub.fetch(request);
    }

    // ── GET /api/health — simple health check ──────────────────────────────
    if (request.method === "GET" && url.pathname === "/api/health") {
      return new Response(
        JSON.stringify({ status: "ok", timestamp: Date.now() }),
        { headers: { "Content-Type": "application/json", ...corsHeaders } },
      );
    }

    return notFoundResponse();
  },
} satisfies ExportedHandler<Env>;
