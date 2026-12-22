# Roadmap

Tracks implemented features and planned improvements.

## Done (v0.1 Foundation)

- [x] Single-binary Go 1.24 server (`FROM scratch` Docker image, zero external Go deps)
- [x] Optional whole-dashboard PIN auth with 30-day persistent signed cookie & rate limiting
- [x] CSRF header protection (`X-Dashboard-Action: 1`) on all mutating endpoints
- [x] In-memory TTL cache + ring buffers (zero database, SSD-friendly)
- [x] Atomic `data/config.json` persistence (only writes on explicit Save) with inline secret masking and `${ENV_VAR}` support
- [x] Sanitized JSON Export / Import (strips inline secrets)
- [x] Integration catalog driving a user-friendly "Add Service" UI modal
- [x] Built-in integration adapters: Link/Ping, qBittorrent (v4/v5), Glances (v4/v5), Radarr, Sonarr, Prowlarr, Bazarr, Seerr, Maintainerr, Tdarr, Plex, Tautulli, AdGuard Home (stats + protection toggle), Arcane, Custom JSON API
- [x] Interactive qBittorrent manager:
  - Configurable ratio / seed-days rules (`any` / `all` mode + warning threshold)
  - Tracker host grouping / aliases (passkeys never exposed)
  - Color-coded statuses (ready, in progress, early, downloading, paused, error)
  - Filters: status, category, tracker, search, **disk size (GB presets & custom min/max)**
  - Desktop table + mobile card layout, multi-select, pause/resume, manual safe delete modal (keep files by default)
- [x] Dark glassmorphic UI with pill tabs, responsive layout, header system widgets, SVG sparklines
- [x] Multi-arch GitHub Actions workflow (`linux/amd64`, `linux/arm64`) publishing to GHCR

## Planned / Next Steps

- [ ] **Live deployment polish & memory profiling:** Verify actual RSS memory usage under real load (~15–25 MiB target) and fine-tune polling intervals
- [ ] **SSE / adaptive polling:** Pause background polling when no browser tab is open or visible
- [ ] **Expanded quick actions:**
  - AdGuard parental/service quick toggles
  - Expandable Radarr/Sonarr queue & wanted drawer
  - Custom API action buttons (configurable POST/GET triggers with confirmation)
- [ ] **Proxmox VE read-only integration (optional):** Node status, VM/LXC list, ZFS pool health, and SSD wear metrics via read-only API token
- [ ] **Drag-and-drop reordering** for tabs, groups, and service cards in Settings
- [ ] **Custom SVG/image icons upload or URL preview** + additional accent themes
- [ ] **Optional unit & integration test coverage expansion** (mock HTTP servers for Glances v4/v5, *arr, Tautulli, AdGuard, qBittorrent v5)
- [ ] **i18n polish:** Full UI translation toggle (`en`, `es`)
