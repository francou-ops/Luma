# AGENTS.md

Engineering guide for AI agents and contributors working on `dashboard-homelab`.

## Project Goals & Non-Negotiable Constraints

1. **Ultra-low RAM & minimal binary size**
   - Backend: **Go 1.24** using **standard library only** (zero external Go modules unless strictly justified).
   - Frontend: **Preact + TypeScript + Vite** compiled into `internal/static/dist` and embedded with `//go:embed`.
   - Avoid heavy charting libraries (`recharts`, `chart.js`, etc.); use lightweight inline SVG sparklines.
   - Target runtime memory: **~15–25 MiB RAM** in a single `FROM scratch` Docker container.

2. **SSD / flash-friendly (zero constant disk writes)**
   - **No database** (no SQLite, BoltDB, LevelDB, Prometheus, etc.).
   - Caching and Glances sparkline histories live **only in memory** (fixed-size ring buffers).
   - `data/config.json` is written atomically **only when a user explicitly saves settings**.
   - Keep container logging minimal and never emit noisy per-request debug logs by default.

3. **Strict security & public-repo hygiene**
   - Never commit real IPs, hostnames, API keys, tokens, passwords, passkeys, or `.env` / `data/` files.
   - All service credentials must stay server-side. Never return inline secrets to the browser (return masked flags like `hasSecrets` instead; `${ENV_VAR}` references may be shown verbatim).
   - Never log credentials, cookies, full tracker URLs (passkeys), or Authorization headers.
   - State-changing API calls (`POST`, `PUT`, `PATCH`, `DELETE`) must require the `X-Dashboard-Action: 1` header.
   - When `DASHBOARD_PIN` is configured, protect the entire dashboard behind signed `HttpOnly`, `SameSite=Lax` cookies (30-day TTL).

4. **qBittorrent safety rule**
   - **Never implement automatic torrent deletion.**
   - All pause/resume/delete operations must be strictly manual user actions with explicit confirmation modals.
   - "Delete files from disk" must default to **unchecked**.
   - Strip tracker URL paths/queries before returning tracker data to the UI (hostname + user alias only).

5. **UI-first configurability**
   - Everything non-secret (tabs, groups, services, integration options, refresh intervals, theme accent, qBittorrent ratio/days rules, tracker aliases) should be editable from the browser Settings UI without touching source code or YAML files.

## Repository Structure

```text
cmd/server/main.go               Entrypoint, flags (-healthcheck), env vars, graceful shutdown
internal/auth/                   Optional PIN auth, 30-day HMAC cookie, rate limit, CSRF header
internal/cache/                  In-memory TTL cache and fixed-size float ring buffer
internal/config/                 Config schema, secret masking, atomic JSON persistence, catalog
internal/httpapi/                REST API routes, SPA static server, integration wiring
internal/integrations/glances/   Unified Glances v4 & v5 adapter + ring-buffer metric history
internal/integrations/ping/      TCP/HTTP reachability & latency checker
internal/integrations/qbittorrent/ qBittorrent WebAPI v2 (v4/v5) client + seed/ratio rule engine
internal/integrations/services/  Read-only stats & safe quick actions (*arr, Plex, Tautulli, AdGuard, Arcane, Tdarr, Custom API)
internal/static/                 //go:embed dist/* (populated at build time by Vite)
web/                             Preact + TypeScript + Vite frontend
```

## Build & Verification Commands

Frontend:
```bash
cd web
npm install
npx tsc --noEmit
npm run build
```

Backend (requires `web/dist` copied to `internal/static/dist`):
```bash
go vet ./...
go test -race -v ./...
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o dashboard-homelab ./cmd/server
```

Docker:
```bash
docker compose up -d --build
```

## Conventions

- Keep PRs/commits focused and small; preserve zero external Go dependencies unless discussed.
- Every new integration must:
  1. Register its metadata & UI form schema in `internal/config/catalog.go`.
  2. Implement a short-timeout HTTP client (`<= 5s`) with proper context cancellation.
  3. Cache responses in memory according to `statsIntervalSec`.
  4. Never crash the dashboard when a downstream service is offline; return graceful `error` fields per card.
- Ensure every UI view works cleanly on both desktop and narrow mobile viewports (~360–430px).
