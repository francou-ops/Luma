# Luma (`dashboard-homelab`)

Ultra-lightweight, SSD-friendly, customizable self-hosted homelab dashboard with **6 live themes**, custom accents, card styles, rich **Plex / Tautulli** now-playing cards, and an **interactive qBittorrent torrent manager**.

Built with **Go (stdlib only) + Preact + TypeScript** into a single `~3.2 MB` compressed Docker image running at **~5 MiB RAM**.

> **Zero database. Zero constant disk writes. Zero automatic torrent deletion.**

## Features

- **Configure everything from the UI:** Add tabs, groups, services, API integrations, themes, and qBittorrent seed rules straight from Settings — no editing YAML or rebuilding code.
- **Interactive qBittorrent Manager (v4 & v5):**
  - Color-coded seed status (`Ready`, `In Progress`, `Pending`, `Downloading`, `Paused`, `Error`)
  - Editable rules for **minimum ratio**, **minimum seed days**, **`any` (OR) / `all` (AND)** mode, and **warning threshold**
  - **Tracker aliases** to group multiple announce hosts cleanly (passkeys are stripped server-side)
  - Filters for status, category, tracker, search, and **disk size in GB** (presets + custom min/max range)
  - **100% manual actions:** pause/resume, delete torrent (**keep files by default**), or delete torrent + files with explicit confirmation and extra warnings for unfinished torrents
  - Reclaimable space summary (GB) across torrents ready to remove
- **Built-in Integrations:**
  - **Media:** Plex, Tautulli (with live stream progress bars), Tdarr
  - **Automation (*arr):** Radarr, Sonarr, Prowlarr, Bazarr, Seerr, Maintainerr
  - **Downloads:** qBittorrent (WebAPI v2, compatible with v4 & v5)
  - **System & Network:** Glances (**auto-supports v4 & v5** with in-memory SVG sparklines), AdGuard Home (stats + quick protection toggle), Arcane
  - **Flexible:** Custom JSON API (dot-path mappings) & Generic Link / Ping cards
- **Whole-Dashboard PIN (optional):** Leave `DASHBOARD_PIN` empty for open LAN access, or set a PIN to protect the entire app with a **30-day persistent `HttpOnly` cookie**.
- **Public-repo & Secret Safe:** Credentials can be referenced as `${ENV_VAR}` from `.env`, or entered in the UI and stored only in your gitignored `data/config.json` (`0600`), always masked when returned to the browser.
- **Sanitized Backup:** Export/Import your layout safely without inline secrets.
- **Responsive Design:** Dark glassmorphic desktop view + mobile-first pill tabs, compact monitors, and touch-friendly torrent cards.

## Quick Start (Docker Compose)

1. Clone this repository:
   ```bash
   git clone https://github.com/francou-ops/dashboard-homelab.git
   cd dashboard-homelab
   ```
2. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
   Optionally set `DASHBOARD_PIN` in `.env` (leave empty to disable login).
3. Start the container:
   ```bash
   docker compose up -d --build
   ```
   *(If you pull the prebuilt image from GHCR, swap `build: .` for `image: ghcr.io/francou-ops/dashboard-homelab:latest` in `compose.yaml` to avoid building on low-power or SSD-sensitive hosts.)*
4. Open `http://<host>:3000`, click **Settings (gear icon)**, and add your tabs and services.

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server port |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory storing UI-managed `config.json` |
| `DASHBOARD_PIN` | *(empty)* | Optional PIN protecting the entire dashboard |
| `SESSION_SECRET` | *(derived)* | Optional HMAC secret for session cookies |
| `COOKIE_SECURE` | `false` | Set `true` when accessed over HTTPS |
| `INSECURE_SKIP_VERIFY` | `false` | Allow self-signed TLS certs on local services |

## Security Notes

- All external service calls are proxied by the Go backend — browsers never receive API keys or passwords.
- Inline secrets entered via the UI are written only to `DATA_DIR/config.json` with mode `0600` and are never sent back in plain text.
- Mutating requests require the `X-Dashboard-Action: 1` header.
- Exported config JSON strips inline secrets (preserving `${ENV_VAR}` placeholders).

## Hardware / SSD Care

- Runs with `read_only: true` and a single tiny `/data` volume.
- Keeps sparkline history and API cache purely in RAM.
- Writes `config.json` atomically **only** when you click Save in Settings.
- Caps Docker logs (`max-size: 1m`, `max-file: 1`).

## License

MIT
