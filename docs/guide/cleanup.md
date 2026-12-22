# Guía de Cleanup / Limpieza

La pestaña **Cleanup (Limpieza)** evalúa tus bibliotecas de **Plex** con reglas configurables para identificar películas y series que llevan mucho tiempo sin verse o que nunca fueron reproducidas, mostrándote cuánto espacio en GB podrías recuperar de forma **100% manual y segura**.

![Vista Cleanup en escritorio](/screenshots/cleanup-desktop.png)

## Dependencias e integraciones

- **Plex (requerido):** provee las bibliotecas, títulos, fechas de agregado (`addedAt`), episodios y estado de visualización del propietario.
- **Tautulli (opcional, recomendado):** cuando activas `useTautulliHistory`, enriquece el historial de visualización para contemplar reproducciones de cualquier usuario (`watchScope: "any_user"`).
- **Radarr / Sonarr (opcional, necesario para borrar):** enlaza cada película/serie por TMDB/TVDB ID para consultar tamaño real en disco, estado de monitoreo y ejecutar el borrado manual desde Luma.

::: tip Caché en RAM
Las evaluaciones se guardan en memoria durante `cacheMinutes` (por defecto `15` minutos) para no sobrecargar Plex/Tautulli ni escribir a disco. Usa el botón **Refresh** cuando quieras forzar una re-evaluación inmediata.
:::

## Chips de resumen y filtros

En la parte superior verás el estado agregado de tus reglas:

- **All (verde):** total de propuestas activas que cumplen alguna regla.
- **Never watched (rojo):** títulos que nunca fueron vistos y superaron `minUnwatchedAddedDays`.
- **Stale watch (amarillo):** títulos vistos cuya última reproducción superó `minDaysSinceLastView`.
- **Ignored (morado):** títulos excluidos manualmente mediante la lista blanca (*whitelist*).
- **Reclaimable:** espacio total recuperable en GB sumando las propuestas activas.

Puedes filtrar por texto (título o regla), regla, tipo de medio (`Movie` / `Show`), rango **Min GB / Max GB** o presets rápidos (`Any size`, `≥ 5 GB`, `≥ 10 GB`, `≥ 20 GB`, `≥ 50 GB`), además de ordenar por título, tamaño, fecha de agregado o última vista.

## Configuración de reglas

Desde **Settings → Cleanup** (o pulsando **Edit Rules**) puedes crear una o más reglas por biblioteca de Plex:

| Campo | Descripción |
| :--- | :--- |
| `name` | Nombre descriptivo de la regla (ej. `Movies > 90d`) |
| `enabled` | Activa o pausa la evaluación de esta regla |
| `libraryId` / `mediaType` | Biblioteca de Plex asociada (`movie` o `show`) |
| `minUnwatchedAddedDays` | Días mínimos desde que se agregó un título **nunca visto** |
| `minDaysSinceLastView` | Días mínimos desde la **última reproducción** |
| `requireNoNewEpDays` | Para series: exige que no se hayan agregado episodios nuevos en los últimos N días |
| `minSizeGB` / `maxSizeGB` | Límites opcionales de tamaño en GB |
| `watchScope` | `any_user` (cualquier usuario vía Tautulli) u `owner` (solo propietario en Plex) |
| `respectShowAddedDate` | En series, evita proponer series agregadas recientemente |
| `protectMonitored` | Protege títulos que sigan monitoreados en Radarr/Sonarr |
| `arrServiceId` | Servicio Radarr o Sonarr vinculado para obtener tamaño y permitir borrado manual |

## Lista blanca / Ignorar

Pulsa **Ignore** en cualquier propuesta (o selecciona varias en la barra de acciones en lote) para añadirla a la lista de exclusiones (`exclusions`). Los elementos ignorados:

- Dejan de contar como propuestas activas y de sumar en **Reclaimable**.
- Se pueden consultar en el chip **Ignored** y restaurar en cualquier momento con un clic.

## Vista móvil

![Vista Cleanup en móvil](/screenshots/cleanup-mobile.png)

## Borrado 100% manual

::: danger Regla de seguridad inviolable
Luma **nunca borra películas ni series automáticamente**. Todas las acciones (`Ignore`, `Restore`, `Delete`) requieren intervención manual y el encabezado CSRF `X-Dashboard-Action: 1`.
:::

Al pulsar **Delete**, se abre un modal de confirmación explícita donde puedes revisar los títulos seleccionados, el total en GB a liberar y las opciones:

- **Delete files from disk (`deleteFiles`):** indica si Radarr/Sonarr también debe eliminar los archivos del almacenamiento.
- **Add import exclusion (`addImportExclusion`):** evita que Radarr/Sonarr vuelva a descargar el título automáticamente.

El servidor nunca almacena ni expone correos, nombres de usuario de Plex/Tautulli ni claves API en la respuesta de `/api/cleanup/proposals`.
