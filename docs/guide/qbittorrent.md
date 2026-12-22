# Guía de qBittorrent

Luma incluye un gestor interactivo compatible con **qBittorrent v4 y v5** pensado para evaluar rápidamente qué torrents ya cumplieron sus requisitos de *seeding* y liberar espacio en disco de forma **100% manual y segura**.

![Vista Torrents en escritorio](/screenshots/torrents-desktop.png)

## Estados codificados por color

Cada torrent se evalúa contra tu regla global (o una regla específica de tracker) y se clasifica en:

- **Ready (verde):** cumple la regla configurada de ratio/días. El total en GB aparece en el indicador **Reclaimable**.
- **In progress (amarillo):** está sembrando y superó el umbral de aviso (`warnProgressPct`, por defecto `70%`).
- **Pending (rojo):** aún por debajo del umbral de aviso.
- **Downloading (azul):** descargando o verificando.
- **Paused (morado):** pausado/detenido manualmente.
- **Error (rojo):** estado de error o archivos faltantes.

## Reglas de Ratio / Días (`any` vs `all`)

Desde **Settings → qBittorrent** puedes ajustar:

- **Minimum Ratio (`minRatio`):** ratio mínimo objetivo (por defecto `1.0`).
- **Minimum Seed Days (`minSeedDays`):** días mínimos sembrando (por defecto `10`).
- **Mode (`mode`):**
  - `any` (**OR**): se marca *Ready* cuando cumple el ratio **o** los días de seeding.
  - `all` (**AND**): se marca *Ready* solo cuando cumple el ratio **y** los días de seeding.
- **Warning Threshold (`warnProgressPct`):** porcentaje a partir del cual pasa de rojo (*Pending*) a amarillo (*In progress*).

## Alias de trackers y privacidad de passkeys

Puedes definir reglas personalizadas por tracker (`trackerRules`) indicando un nombre legible (`name`) y uno o más dominios de *announce* (`hosts`, por ejemplo `tracker.alpha.example.org`).

::: warning Privacidad garantizada
El servidor de Luma **nunca envía la URL completa del tracker al navegador**. Antes de responder a `/api/qbittorrent/torrents`, `ExtractTrackerHost` elimina el esquema, puerto, ruta, *passkey* y parámetros *query*, devolviendo únicamente el hostname y tu alias.
:::

## Filtros por GB y ordenamiento

- **Presets rápidos de tamaño:** `Any size`, `≥ 1 GB`, `≥ 5 GB`, `≥ 10 GB`, `≥ 20 GB`, `≥ 50 GB`.
- **Rango personalizado:** campos `Min GB` y `Max GB`.
- **Otros filtros:** texto libre (nombre/tracker/categoría), categoría, tracker y chips de estado.
- **Columnas ordenables en escritorio:** `Torrent`, `Status`, `Size`, `Ratio`, `Seed` y `Speed`.

## Experiencia móvil

En pantallas estrechas (360–430 px) los filtros se pliegan automáticamente, los títulos limpian puntos para facilitar la lectura y los botones cumplen objetivos táctiles de 44 px.

![Vista Torrents en móvil](/screenshots/torrents-mobile.png)

## Borrado 100% manual

::: danger Regla de seguridad inviolable
Luma **nunca borra torrents automáticamente**. Todas las operaciones (`Pause`, `Resume`, `Delete`) requieren acción manual y el encabezado CSRF `X-Dashboard-Action: 1`.
:::

En el modal de confirmación de borrado, la casilla **Delete files from disk** viene **desmarcada por defecto**, y se muestran advertencias adicionales si intentas eliminar un torrent que no ha terminado o que no ha cumplido su regla.
