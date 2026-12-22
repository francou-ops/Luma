# Luma

Ultra-lightweight, SSD-friendly, customizable self-hosted homelab dashboard built with **Go (stdlib only) + Preact + TypeScript**.

Ships as a single **`FROM scratch` container (~3.2 MB compressed)** that runs in **~5–15 MiB of RAM** with **zero database** and **zero constant disk writes**.

📖 **[Full Documentation →](https://francou-ops.github.io/Luma/)**

![Luma Dashboard — Command Mode (Calm Monochrome + Fixed Sidebar)](docs/public/screenshots/dashboard-command.png)

| Dedicated Docker Tab | Tablet View | Mobile Bottom Nav |
| :---: | :---: | :---: |
| ![Docker Tab](docs/public/screenshots/docker-desktop.png) | ![Tablet View](docs/public/screenshots/dashboard-command-tablet.png) | ![Mobile View](docs/public/screenshots/dashboard-command-mobile.png) |

| Classic Mode (Obsidian) | Torrents Manager (Desktop) | Torrents Manager (Mobile) |
| :---: | :---: | :---: |
| ![Obsidian](docs/public/screenshots/dashboard-obsidian.png) | ![Torrents Desktop](docs/public/screenshots/torrents-desktop.png) | ![Torrents Mobile](docs/public/screenshots/torrents-mobile.png) |

---

## Features

- **100% UI-Configurable (no YAML editing):** Add, edit, reorder, and organize tabs, groups, services, integrations, themes, right sidebar widgets, and qBittorrent/Cleanup rules right from the browser.
- **3 Layout Modes (`Classic`, `Tiles`, `Command`):** Switch live between Homepage-style horizontal cards (`classic`), Homarr-style icon bento tiles (`tiles`), and a calm monochrome layout with a **fixed configurable right sidebar** (`command`).
- **6 Curated Themes + Custom Theme Studio:** `Obsidian`, `Aurora`, `Nordic`, `Bento`, `Terminal`, and `Daylight` (light mode) — plus 5 custom color pickers (`Background`, `Card Surface`, `Primary Accent`, `Secondary Accent`, `Text`), card style (`Glass`, `Solid`, `Minimal`, `Bento`), density, corner radius, and visibility toggles.
- **Dedicated `Docker` Tab (no Docker socket required):** Automatically appears when **Arcane** or **Glances** (`showContainers: true`) is enabled — shows `Running`, `Updates`, `Stopped`, total RAM, auto-matched service icons, image tags, and RAM usage bars.
- **Configurable Fixed Right Sidebar (`Command` mode):** Toggle *Now Playing* (with optional auto-hide when idle), *Disk Space* bars, and *Quick Actions* (AdGuard toggle, Tdarr queue, Domain/SSL, network throughput). Adapts into a compact 2-card top strip on tablet and a minimal *Now Playing* card on mobile.
- **Interactive qBittorrent Manager (v4 & v5):**
  - Color-coded seed status (`Ready`, `In progress`, `Pending`, `Downloading`, `Paused`, `Error`)
  - Editable rules for **minimum ratio**, **minimum seed days**, **`any` (OR) / `all` (AND)** mode, and **warning threshold**
  - **Tracker aliases** to group multiple announce hosts cleanly (passkeys are stripped server-side)
  - Filters for status, category, tracker, search, and **disk size in GB** (presets + custom min/max range)
  - Clickable sortable column headers on desktop (`Torrent`, `Status`, `Size`, `Ratio`, `Seed`, `Speed`)
  - **100% manual actions:** pause/resume, delete torrent (**keep files by default**), or delete torrent + files with explicit confirmation and extra warnings for unfinished torrents
  - Reclaimable space summary (GB) across torrents ready to remove
- **Rich Now Playing Cards (Plex & Tautulli):** Title, episode/subtitle, `Playing` / `Paused` / `Buffering` badge, user, device, `Direct Play` / `Transcode`, resolution, bandwidth (Mbps), elapsed/duration timer, and animated progress bar.
- **Per-Card Display Toggles:** Independently show/hide ping dot, counters/metrics, live stream cards, or quick action buttons on every service card (great for keeping Plex highlighted while showing full streams only on Tautulli).
- **Mobile-First & Tablet Responsive UX:** Native bottom navigation bar in `Command` mode, 2-column touch tiles, tablet 3-column layout, collapsible filters, swipeable chip rows, dot-cleaned readable torrent titles, 44px touch targets, bottom-sheet modals, and sticky thumb-friendly bulk action bar.
- **Built-in Bilingual UI (`ES` / `EN`):** Switch between Spanish and English live from **Settings → General**.
- **Instant Stale-While-Revalidate (SWR) Cache:** Serves `/api/status` in **< 5 ms** from RAM while refreshing stale services asynchronously in the background.
- **Optional Whole-Dashboard PIN:** Leave `DASHBOARD_PIN` empty for open LAN access, or set a PIN to protect the entire app with a **30-day persistent `HttpOnly` cookie**.
- **Public-Repo & Secret Safe:** Credentials can be referenced as `${ENV_VAR}` from `.env`, or entered via the UI (stored only in gitignored `data/config.json` with mode `0600`, always masked when returned to the browser).
- **Sanitized Backup:** Export/Import your layout safely with inline secrets automatically stripped.

---

## Media Cleanup / Proposals (Maintainerr Replacement)

Luma includes an optional, zero-database **Cleanup** tab that proposes stale or unwatched movies, series, and anime using **Plex** watch history — with **zero background polling** and **strictly manual deletion** (nothing is ever deleted automatically).

📖 **[Cleanup Guide →](https://francou-ops.github.io/Luma/guide/cleanup)**

![Luma Cleanup Proposals — Desktop](docs/public/screenshots/cleanup-desktop.png)

### Prerequisites (Integrations)
- **Plex** *(required)*: Must be added and enabled in **Settings → Services** (with `X-Plex-Token` or `${PLEX_TOKEN}`). Luma reads your library list, item dates, episode dates, and `/status/sessions/history/all` (multi-user watch dates without exposing usernames).
- **Tautulli** *(recommended)*: Optional but strongly recommended if multiple users share Plex, so Luma can merge Tautulli's watch history when checking whether a title is still watched.
- **Radarr / Sonarr** *(optional, required for manual delete)*: Matches titles by `tmdbId` / `tvdbId` to display exact disk usage (`sizeOnDisk`) and enable manual **Delete** (files + Radarr/Sonarr record, with an optional import-exclusion checkbox).

### How to Configure
1. Open **Settings (⚙) → Services** and add **Plex** (plus **Tautulli**, **Radarr**, and/or **Sonarr** if you use them).
2. Open **Settings (⚙) → Cleanup**:
   - Check **Show Cleanup tab**.
   - Optionally enable **Merge multi-user watch history from Tautulli** and adjust **Memory cache TTL (minutes)** (default `15`).
   - Click **Load Plex libraries** and then **+ Add Rule**.
   - For each rule (e.g., *Movies*, *Series*, *Anime*), configure:
     - **Plex Library** & **Type** (`Movie` or `Series / Anime`)
     - **Unwatched added > (days)** (e.g. `60` or `90`)
     - **Last watched > (days)** (e.g. `90`)
     - **No new episode > (days)** *(shows only)*
     - Optional **Min/Max GB** filter, **Watch history scope** (`Any user` / `Owner only`), **Protect monitored items**, **Protect recently re-imported shows**, and linked **Radarr / Sonarr** instance.
3. Click **Save Changes**. Open the new **Cleanup** tab to inspect proposals, filter by rule/status/GB, **Ignore** items (stored in `config.json`), or manually **Delete…** with explicit confirmation.

> **SSD-friendly:** No database is created. Proposals live only in RAM for the cache TTL when you open the tab. `config.json` is written atomically only when you save rules or ignore/restore items.

---

## Supported Integrations

| Category | Integration | Features |
| :--- | :--- | :--- |
| **Downloads** | **qBittorrent** (v4 & v5) | Interactive torrent manager, seed rules, tracker aliases, GB filters, manual pause/resume/delete |
| **Media** | **Plex** | Active streams counter, *Now Playing* cards & data source for **Cleanup Proposals** |
| **Media** | **Tautulli** | Live streams with user, paused/playing state, quality, decision, Mbps & progress |
| **Media** | **Tdarr** | Queue, processed count, and disk space saved |
| **Automation** | **Radarr / Sonarr** | Wanted/missing count, queue, and total library items |
| **Automation** | **Prowlarr** | Grabs, queries, and enabled indexers |
| **Automation** | **Bazarr** | Missing episode and movie subtitles |
| **Automation** | **Seerr / Overseerr** | Pending, approved, and available request counts |
| **Automation** | **Maintainerr** | Collections and items count |
| **System** | **Glances** (v4 & v5) | Auto-detects v4/v5, CPU/RAM/temp sparklines (RAM ring buffer), disks, network & containers |
| **System** | **Arcane** (v2 & legacy) | Running, stopped, total containers, and available image updates |
| **Network** | **AdGuard Home** | Queries, blocked %, latency, and **quick protection toggle** |
| **Network** | **Domain / SSL** | Domain expiry via **RDAP** (no API key) + direct TLS certificate expiry check (cached 6h) |
| **General** | **Custom JSON API** | Poll any JSON endpoint with dot-path field mappings |
| **General** | **Link / Ping** | Clean bookmark card with TCP/HTTP status dot and latency |

---

## Quick Start (Starting from Scratch)

1. **Clone the repository:**
   ```bash
   git clone https://github.com/francou-ops/Luma.git
   cd Luma
   ```
2. **Create your `.env`:**
   ```bash
   cp .env.example .env
   ```
   Optionally set `DASHBOARD_PIN` (leave empty to disable login).
3. **Start with Docker Compose:**
   ```bash
   docker compose up -d --build
   ```
   *(If you prefer not to build locally, uncomment `image: ghcr.io/francou-ops/luma:latest` in `compose.yaml` and run `docker compose pull && docker compose up -d`.)*
4. **Open `http://<your-host>:3000`:**
   - Click the **Settings (⚙)** icon.
   - Open **Services → + Add Service / Integration** and add your apps.
   - Customize themes, card style, language (`ES`/`EN`), and qBittorrent rules directly from the UI.

No personal configuration, IPs, domains, or API keys are included in this repository — every user starts from a clean slate.

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP port inside the container |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory storing UI-managed `config.json` |
| `DASHBOARD_PIN` | *(empty)* | Optional PIN protecting the entire dashboard |
| `SESSION_SECRET` | *(derived)* | Optional HMAC secret for 30-day session cookies |
| `COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS |
| `INSECURE_SKIP_VERIFY` | `false` | Allow self-signed TLS certs on local services |

---

## Security & Hardware Care

- **Backend-only secret proxy:** Browsers never receive API keys, passwords, or tracker passkeys.
- **CSRF & auth hardening:** Mutating endpoints require `X-Dashboard-Action: 1`. PIN login is rate-limited in memory and uses `HttpOnly`, `SameSite=Lax` signed cookies.
- **SSD/flash-friendly:** Runs with `read_only: true`, a single tiny `/data` volume, capped logs (`1m`), and zero database. `config.json` is written atomically **only** when you click Save.

---

## Inspiration

Luma takes inspiration from the widget layout and visual philosophy of [Homepage](https://github.com/gethomepage/homepage), rewritten from scratch in **Go (stdlib only) + Preact** for minimal RAM usage, zero database, and safe interactive actions.

---

## License

MIT
