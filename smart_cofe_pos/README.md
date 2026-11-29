<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Smart Coffee & Bakery — Staff POS

React 19 + Vite app with a custom Express dev server ([server.ts](server.ts)) that
embeds Vite in middleware mode and proxies `/api/**` to the Spring Boot backend.
All completed domains run against the real backend API — no mock transport is
wired into the request path.

## Package manager: pnpm ONLY

This project is pnpm-managed (`pnpm-lock.yaml`, `node_modules/.pnpm`).
**Do not run `npm install` or `bun install` against this folder** — mixing
package managers over one `node_modules` corrupts esbuild's native service and
is the documented cause of past `The service is no longer running` crashes.
A `preinstall` guard (`only-allow pnpm`) now rejects the wrong manager outright.

```powershell
pnpm install --frozen-lockfile   # reproducible install
pnpm dev                         # start the dev server (tsx server.ts)
pnpm typecheck                   # tsc --noEmit
pnpm lint                        # tsc --noEmit (same gate until an eslint config lands)
pnpm test                        # node:test via tsx, fake timers supported
pnpm build                       # production build to dist/
```

## Local development ports

| App                | Port | Configured by                    |
|--------------------|------|----------------------------------|
| Customer Web       | 3000 | Next.js default                  |
| Management Dashboard | 5173 | vite default (see caveat below)  |
| **POS HTTP**       | **3005** | `PORT` in `.env` (default 3005) |
| POS HMR WebSocket  | shares 3005 | attached to the POS HTTP server — there is no standalone WS port anymore |
| Spring Boot backend | 8080 | `server.port` default           |

Caveat: the Dashboard's `dev` script currently forces `--port=3000`, which
collides with Customer Web. Start Customer first, or pass a different port to
one of them; the Dashboard is outside this app's scope.

The old standalone Vite HMR WebSocket on **24678** is gone: server.ts now
attaches HMR to the POS HTTP server, so restarting POS cannot produce
`WebSocket server error: Port 24678 is already in use`. If **3005** itself is
occupied (a stale POS instance), the server fails fast with an actionable
message and exits non-zero instead of half-starting.

## Backend first

The POS proxies to `API_PROXY_TARGET` (default `http://127.0.0.1:8080` —
IPv4 literal on purpose; `localhost` can resolve to `::1` from Node while
Tomcat binds IPv4). Start the Spring Boot backend from
`E:\cafe\BACKEND\smart-coffee-backend` (see its README; infra comes up via
`docker compose up -d`), then start POS. The startup summary prints whether the
backend is reachable. While the backend is down the POS:

- answers proxied API calls with a JSON `502 BACKEND_UNREACHABLE` (never a fake
  success, never an "invalid password" message);
- pauses notification polling with bounded exponential backoff and resumes on
  recovery (one log line per outage transition, no request floods);
- keeps the login screen usable with a **Retry** action.

## Environment

Copy [.env.example](.env.example) to `.env` to override any of: `PORT`, `HOST`,
`API_PROXY_TARGET`, `VITE_API_BASE_URL` (leave empty for the same-origin proxy),
`VITE_WS_URL` (leave empty to auto-derive the backend STOMP endpoint).
Starting **without** a `.env` is supported: safe local defaults are used and
clearly logged.
