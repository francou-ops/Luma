# Seguridad y Cuidado de SSD

Luma está diseñado para ejecutarse en homelabs con almacenamiento flash/SSD y poder publicarse de forma segura sin exponer secretos.

## Protección con PIN (cookie de 30 días)

Cuando configuras la variable de entorno `DASHBOARD_PIN`:

- Todo el dashboard y sus endpoints `/api/*` (excepto `/api/health` y `/api/auth/*`) quedan protegidos.
- La validación del PIN y de la firma HMAC usa comparación en tiempo constante (`crypto/subtle.ConstantTimeCompare`).
- La sesión se guarda en una cookie firmada `HttpOnly`, `SameSite=Lax`, con **TTL de 30 días** (`Secure` activado si `COOKIE_SECURE=true`).
- El login incluye **rate limiting en memoria** (6 intentos fallidos bloquean la IP durante 5 minutos).
- `X-Forwarded-For` solo se confía cuando el peer inmediato es una IP de loopback o red privada (proxy inverso local/Docker), evitando *spoofing* directo desde Internet.

## Secretos en el servidor (`${ENV_VAR}` y `0600`)

- Ninguna clave API, contraseña, token o *passkey* se devuelve al navegador. La API devuelve únicamente indicadores `hasSecrets`.
- Puedes referenciar secretos desde `.env` con la sintaxis `${NOMBRE_VARIABLE}`.
- Si introduces una clave desde la UI, se almacena únicamente en `data/config.json` (gitignored) con permisos de archivo **`0600`** dentro de un directorio **`0700`**.
- Al exportar un respaldo (`/api/config/export`), los secretos *inline* se eliminan automáticamente.

## Hardening HTTP y CSRF

- Todos los endpoints que cambian estado (`POST`, `PUT`, `PATCH`, `DELETE`) exigen el encabezado **`X-Dashboard-Action: 1`**.
- Todas las respuestas incluyen:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
- Las respuestas de `/api/*` añaden además `Cache-Control: no-store`.
- En qBittorrent, las URLs completas de trackers (con *passkeys*) se sanitizan en el servidor y nunca salen al cliente.
- En **Cleanup**, el borrado también es 100% manual con confirmación explícita, y `/api/cleanup/proposals` nunca expone correos ni nombres de usuario de Plex/Tautulli.

## Cuidado de SSD / flash (cero escrituras constantes)

- **Sin base de datos:** no usa SQLite, BoltDB, LevelDB ni Prometheus.
- **Memoria RAM únicamente:** la caché SWR y los históricos *sparkline* de Glances viven en ring buffers de tamaño fijo en RAM.
- **Escritura atómica bajo demanda:** `data/config.json` se escribe únicamente cuando pulsas **Save Changes** (escribiendo a `.config.json.tmp` con `0600`, haciendo `fsync` y renombrado atómico).
- **Contenedor endurecido:** `compose.yaml` ejecuta la imagen `FROM scratch` con `read_only: true`, `tmpfs: [/tmp]` y logs rotados (`max-size: "1m"`, `max-file: "1"`).
