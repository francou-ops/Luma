---
layout: home

hero:
  name: Luma
  text: Tu dashboard homelab ultra-ligero
  tagline: Go (stdlib) + Preact + TypeScript en un único contenedor FROM scratch (~3.2 MB), ~5–15 MiB de RAM, sin base de datos y 100% configurable desde el navegador.
  image:
    src: /screenshots/dashboard-command.png
    alt: Luma Dashboard modo Command
  actions:
    - theme: brand
      text: Quick Start
      link: /guide/quick-start
    - theme: alt
      text: Integraciones
      link: /guide/integrations
    - theme: alt
      text: Ver en GitHub
      link: https://github.com/francou-ops/Luma

features:
  - title: Ultra-ligero y SSD-friendly
    details: Binario único de Go sin dependencias externas ni base de datos. Caché SWR y sparklines en RAM. config.json solo se escribe cuando guardas cambios.
  - title: 3 modos de diseño + Theme Studio
    details: Alterna entre Classic, Tiles y Command (paleta sobria + sidebar derecha fija configurable + pestaña Docker dedicada + barra móvil inferior).
  - title: Gestor qBittorrent seguro
    details: Reglas de ratio y días de seeding (any/all), alias de trackers sin passkeys, filtros por GB y borrado estrictamente manual con confirmación.
  - title: Propuestas Cleanup / Limpieza
    details: Detecta películas y series sin ver en Plex/Tautulli enlazadas con Radarr/Sonarr, con lista blanca y borrado 100% manual.
  - title: Seguridad por diseño
    details: Secretos solo en el servidor (${ENV_VAR} o config.json 0600), header CSRF X-Dashboard-Action, PIN opcional con cookie HttpOnly de 30 días y read_only true.
---

## Vista previa

![Luma Dashboard — Modo Command (Sobrio + Sidebar derecha fija)](/screenshots/dashboard-command.png)

![Pestaña Docker dedicada](/screenshots/docker-desktop.png)

## Arranque rápido en 1 minuto

```yaml
services:
  luma:
    image: ghcr.io/francou-ops/luma:latest
    container_name: luma
    restart: unless-stopped
    read_only: true
    tmpfs:
      - /tmp
    mem_limit: 64m
    ports:
      - "3000:3000"
    env_file:
      - .env
    volumes:
      - ./data:/data
    logging:
      driver: json-file
      options:
        max-size: "1m"
        max-file: "1"
```

```bash
docker compose up -d
```

Luego abre `http://<tu-host>:3000`, pulsa **Settings (⚙)** y empieza a agregar tus servicios.

## Inspiración

Luma se inspira en el diseño y la filosofía de widgets de [Homepage](https://github.com/gethomepage/homepage), pero está reescrito desde cero en **Go (stdlib) + Preact** para lograr un consumo mínimo de RAM y ofrecer acciones interactivas seguras.
