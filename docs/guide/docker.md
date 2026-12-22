# Guía de Docker

La pestaña dedicada **`Docker`** separa el estado de tus contenedores y *stacks* de las métricas de hardware de `System`, mostrándote consumo de RAM, imagen, estado e iconos en una vista limpia.

![Pestaña Docker dedicada](/screenshots/docker-desktop.png)

## Cómo activarla

La pestaña **`Docker`** aparece automáticamente cuando tienes habilitado al menos uno de estos servicios en **Settings → Services**:

1. **Glances (`type: "glances"`):** con la opción **`Show containers list`** (`showContainers: "true"`). Aporta la lista en vivo de contenedores, estado, nombre de imagen (`image`) y uso de RAM (`memoryMB`).
2. **Arcane (`type: "arcane"`):** aporta el conteo de actualizaciones disponibles (`Updates`) y un botón rápido **`Open Arcane`** para abrir tu panel de gestión Docker.

::: tip Sin escrituras ni base de datos
Todos los datos de contenedores se leen en memoria desde Glances/Arcane siguiendo el ciclo de caché SWR (`statsIntervalSec`). Luma no monta el socket de Docker (`/var/run/docker.sock`), manteniendo el contenedor `read_only: true` y mucho más seguro.
:::

## Qué muestra la vista

- **Tarjetas de resumen (KPIs):** `Running`, `Updates` (desde Arcane), `Stopped` y **`RAM Docker`** total acumulada.
- **Filtros rápidos y búsqueda:** `All`, `Running`, `Stopped` y filtro en tiempo real por nombre de contenedor o imagen.
- **Tarjetas de contenedor con iconos automáticos:** Luma asigna iconos SVG automáticamente según el nombre o la imagen (`plex`, `tautulli`, `qbittorrent`, `radarr`, `sonarr`, `prowlarr`, `bazarr`, `seerr`, `adguard`, `tdarr`, `glances`, `arcane`, `luma` o un icono genérico de contenedor).
- **Barra de consumo RAM:** escala visual proporcional al contenedor que más memoria usa en tu host.

## Comportamiento responsive

- **Escritorio (`≥ 1160px`):** grilla de **3 columnas** junto a la sidebar derecha fija (en modo `Command`).
- **Tablet (`768–1159px`):** grilla de **2 columnas**.
- **Móvil (`< 768px`):** tarjetas apiladas en **1 columna** accesibles desde la barra inferior nativa.
