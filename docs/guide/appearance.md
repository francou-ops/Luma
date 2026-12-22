# Personalización y Temas

Todo el aspecto visual de Luma se ajusta en vivo desde **Settings → Appearance** sin editar CSS ni reiniciar el contenedor.

![Panel Settings Appearance](/screenshots/settings-appearance.png)

## 6 temas curados

- **Obsidian:** pizarra carbono con acentos cian y esmeralda (predeterminado).
- **Aurora:** azul noche profundo con cristal índigo y verde azulado.
- **Nordic:** pizarra helada con acentos cielo limpios.
- **Bento:** mate cálido con acentos ámbar y terracota.
- **Terminal:** verde fósforo con detalles monoespaciados.
- **Daylight:** modo claro limpio con tarjetas blancas nítidas.

### Comparativa Obsidian vs Aurora

![Tema Obsidian](/screenshots/dashboard-obsidian.png)

![Tema Aurora](/screenshots/dashboard-aurora.png)

## Modo de diseño (`Classic` vs `Tiles` vs `Command`)

Desde **Settings → Appearance → Layout Mode** (`layoutMode` en `config.json`) puedes alternar sin perder tu configuración ni tus temas:

- **`classic` (por defecto):** tarjetas horizontales estilo Homepage.
- **`tiles`:** grilla bento compacta estilo Homarr con botones/iconos grandes protagonistas, punto de estado en la esquina, métricas en *pills*, **gráficos y barras SVG inline** (sin librerías pesadas) y acciones rápidas táctiles.
- **`command`:** paleta monocromática sobria con 1 solo acento (color reservado para estados), **sidebar derecha fija y configurable** (*Now Playing* con carátula, *Espacio en disco*, *Acciones rápidas*), **pestaña `Docker` dedicada** con iconos y barras de RAM, vista tablet compactada y **barra de navegación inferior nativa en móvil**.

![Modo Command en escritorio](/screenshots/dashboard-command.png)

![Pestaña Docker dedicada](/screenshots/docker-desktop.png)

![Modo Command en tablet](/screenshots/dashboard-command-tablet.png)

![Modo Command en móvil](/screenshots/dashboard-command-mobile.png)

## Sidebar derecha configurable y Creador de Temas

En **Settings → Appearance** también puedes:

- Activar o desactivar cada widget de la **sidebar derecha** (`showNowPlaying`, `hideEmptyStream`, `showDisks`, `showActions`). Esta sidebar se muestra únicamente cuando **`layoutMode` está en `"command"`**:
  - **Escritorio (`≥ 1160px`):** fija (`sticky`) a la derecha al cambiar entre pestañas.
  - **Tablet (`768–1159px`):** se compacta como una tira de 2 tarjetas en la parte superior.
  - **Móvil (`< 768px`):** muestra solo el widget compacto de *Now Playing* (los discos y acciones rápidas se ocultan para evitar ruido visual) junto a una barra de navegación inferior nativa.
- Personalizar los 5 colores base de tu propio tema (**Custom Theme Studio**: `Background`, `Card Surface`, `Primary Accent`, `Secondary Accent`, `Text Color`), guardados únicamente en `data/config.json` (sin base de datos).
  - Si defines `customTheme.accent`, tiene prioridad sobre el selector rápido de **Custom Accent Color** (`accent`).

![Modo Tiles en escritorio](/screenshots/dashboard-tiles.png)

![Modo Tiles en móvil](/screenshots/dashboard-tiles-mobile.png)

## Opciones de diseño en vivo

- **Custom Accent Color:** sobrescribe el color de acento principal del tema seleccionado (salvo que `customTheme.accent` esté definido).
- **Card Style:** `Glass` (translúcido con blur), `Solid`, `Minimal` o `Bento`.
- **Density:** `Compact`, `Comfortable` o `Spacious`.
- **Corner Radius:** `Sharp`, `Rounded` (16 px) o `Pill`.
- **Header Layout:** `Full` (con tira de métricas del sistema de Glances) o `Compact`.
- **Toggles de visibilidad:** latencia (`ms`), descripciones de servicio y brillo ambiental de fondo (*Ambient background glow*).

## Idioma (`ES` / `EN`) y toggles por tarjeta

- Desde **Settings → General** puedes cambiar al instante entre **English (`en`)** y **Español (`es`)**.
- En cada tarjeta de servicio puedes mostrar/ocultar de forma independiente el punto de ping, las métricas, los streams en vivo o los botones de acción rápida.
