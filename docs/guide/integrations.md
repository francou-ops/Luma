# Integraciones

Todas las integraciones se configuran desde **Settings → Services → + Add Service / Integration** y su esquema exacto proviene de `internal/config/catalog.go`.

::: tip Secretos seguros con `${ENV_VAR}`
Cualquier campo marcado como secreto (`password`, `apiKey`, `token`, `bearerToken`) puede escribirse como una referencia `${NOMBRE_VARIABLE}` tomada desde `.env`, o pegarse directamente en la UI (se guarda únicamente en `data/config.json` con permisos `0600` y nunca se devuelve al navegador).
:::

---

## Downloads

### qBittorrent (`type: "qbittorrent"`)

Gestor interactivo (v4 y v5) con reglas de ratio/días, filtros en GB, pausa/reanudación y borrado estrictamente manual. **Tiene acciones (`hasActions: true`).**

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Usa la URL del servicio si se deja vacío |
| `username` | Username | `text` | No | No | Ej. `admin` o `${QBIT_USER}` |
| `password` | Password | `password` | Sí | No | Contraseña o `${QBIT_PASS}` |

---

## Media

### Plex (`type: "plex"`)

Tarjeta de servidor multimedia con contador de streams activos e información de biblioteca.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:32400` |
| `token` | X-Plex-Token | `password` | Sí | No | Token o `${PLEX_TOKEN}` |

### Tautulli (`type: "tautulli"`)

Streams de Plex en vivo con barras de progreso, usuario, dispositivo, calidad, `Direct Play`/`Transcode` y ancho de banda.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Usa la URL del servicio si se deja vacío |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Tdarr (`type: "tdarr"`)

Cola de transcodificación, elementos procesados y espacio en disco ahorrado.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:8265` |

---

## Automation

### Radarr (`type: "radarr"`)

Automatización de películas: faltantes (*wanted*), cola activa y total en biblioteca.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:7878` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Sonarr (`type: "sonarr"`)

Automatización de series: episodios faltantes, cola y total de series.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:8989` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Prowlarr (`type: "prowlarr"`)

Estadísticas del gestor de indexadores: *grabs*, *queries* e indexadores activos.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:9696` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Bazarr (`type: "bazarr"`)

Automatización de subtítulos: subtítulos faltantes de series y películas.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:6767` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Seerr / Overseerr (`type: "seerr"`)

Contadores de solicitudes multimedia (*pending*, *approved*, *available*).

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:5055` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Maintainerr (`type: "maintainerr"`)

Colecciones de limpieza automática multimedia y conteo de reglas.

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:6246` |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

---

## System

### Arcane (`type: "arcane"`)

Estadísticas de gestión Docker por entorno (*running*, *stopped*, *updates*).

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Ej. `http://host:3552` |
| `envId` | Environment ID | `text` | No | No | `0` o UUID del entorno |
| `apiKey` | API Key | `password` | Sí | No | Clave API o `${ENV_VAR}` |

### Glances (v4 & v5) (`type: "glances"`)

Métricas en vivo de CPU, RAM, temperatura, discos, red y contenedores con sparklines en memoria (ring buffer en RAM, cero escrituras a disco).

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción / Opciones |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL | `text` | No | No | Ej. `http://host:61208` |
| `apiVersion` | API Version | `select` | No | No | `auto` (Auto-detect v5/v4), `5` (Glances v5), `4` (Glances v4) |
| `diskMounts` | Disk mounts (comma-separated) | `text` | No | No | Ej. `/,/mnt/media,/downloads` |
| `sensor` | Temp sensor label (optional) | `text` | No | No | Ej. `Package id 0` o `cpu_thermal 0` |
| `netIface` | Network interface | `text` | No | No | Ej. `eth0` |
| `showContainers` | Show containers list | `select` | No | No | `false` (No) / `true` (Yes) |

Cuando `showContainers` está en `true`, Luma también expone opcionalmente los campos `image` y `memoryMB` de cada contenedor para alimentar la [pestaña dedicada **Docker**](/guide/docker) (sin necesidad de montar `/var/run/docker.sock`).

---

## Network

### AdGuard Home (`type: "adguard"`)

Consultas DNS, porcentaje bloqueado y botón rápido para activar/pausar la protección. **Tiene acciones (`hasActions: true`).**

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | API URL (optional) | `text` | No | No | Usa la URL del servicio si se deja vacío |
| `username` | Username | `text` | No | No | Ej. `admin` o `${ADGUARD_USER}` |
| `password` | Password | `password` | Sí | No | Contraseña o `${ADGUARD_PASS}` |

### Domain / SSL (`type: "domainssl"`)

Muestra los días restantes de vencimiento del dominio (vía **RDAP**, sin API key) y del certificado TLS (cacheado 6 horas en memoria).

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `domain` | Domain name | `text` | No | Sí | Ej. `example.org` |
| `tlsHost` | TLS endpoint (optional) | `text` | No | No | Ej. `192.168.1.10:443` (por defecto `domain:443`) |
| `tlsServerName` | TLS SNI hostname (optional) | `text` | No | No | Ej. `sub.example.org` (por defecto `domain`) |

---

## General

### Link / Ping (`type: "link"`)

Tarjeta de marcador limpia con indicador opcional de disponibilidad y latencia TCP/HTTP. No requiere campos adicionales.

### Custom JSON API (`type: "customapi"`)

Consulta cualquier endpoint JSON y mapea campos usando rutas con punto (*dot-path*).

| Campo (`key`) | Etiqueta | Tipo | Secreto | Requerido | Descripción |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `apiUrl` | JSON Endpoint URL | `text` | No | Sí | Ej. `http://host:port/api/status` |
| `mappings` | Field Mappings (Label:json.path, one per line) | `text` | No | No | Ej. `Active:active`, `Peers:peers`, `Upload:upload_speed` |
| `bearerToken` | Bearer Token (optional) | `password` | Sí | No | Token o `${MY_TOKEN}` |
