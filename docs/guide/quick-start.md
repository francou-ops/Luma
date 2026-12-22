# Inicio / Quick Start

Luma se distribuye como una imagen Docker multi-arquitectura (`linux/amd64` y `linux/arm64`) construida `FROM scratch`. No incluye IPs, dominios ni claves de ejemplo: cada usuario arranca desde una configuración limpia.

## Opción 1: Imagen precompilada (recomendada)

Crea un archivo `.env` (opcionalmente define `DASHBOARD_PIN` si quieres proteger el panel con PIN):

```bash
touch .env
```

Crea `compose.yaml`:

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
    cpus: "0.50"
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
    healthcheck:
      test: ["CMD", "/luma", "-healthcheck"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 5s
```

Levanta el contenedor:

```bash
docker compose pull && docker compose up -d
```

## Opción 2: Compilar localmente desde el repositorio

```bash
git clone https://github.com/francou-ops/Luma.git
cd Luma
cp .env.example .env
docker compose up -d --build
```

## Primer arranque

1. Abre `http://<tu-host>:3000`.
2. Haz clic en el icono **Settings (⚙)** en la esquina superior derecha.
3. Ve a **Services → + Add Service / Integration** y elige tus servicios.
4. Personaliza el **modo de diseño** (`Classic`, `Tiles` o `Command`), tema, widgets de la sidebar derecha, **Custom Theme Studio**, idioma (`ES`/`EN`), y las reglas de **qBittorrent**, **Docker** y **Cleanup** desde la misma ventana.

## Variables de entorno

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `3000` | Puerto HTTP dentro del contenedor |
| `DATA_DIR` | `./data` (`/data` en Docker) | Directorio donde se guarda `config.json` |
| `DASHBOARD_PIN` | *(vacío)* | PIN opcional que protege todo el dashboard |
| `SESSION_SECRET` | *(derivado)* | Secreto HMAC opcional para cookies de sesión (30 días) |
| `COOKIE_SECURE` | `false` | Ponlo en `true` si sirves Luma bajo HTTPS |
| `INSECURE_SKIP_VERIFY` | `false` | Permite certificados TLS autofirmados en servicios LAN |
