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

## Modo de diseño (`Classic` vs `Tiles`)

Desde **Settings → Appearance → Layout Mode** (`layoutMode` en `config.json`) puedes alternar sin perder tu configuración ni tus temas:

- **`classic` (por defecto):** tarjetas horizontales estilo Homepage.
- **`tiles`:** grilla bento compacta estilo Homarr con botones/iconos grandes protagonistas, punto de estado en la esquina, métricas en *pills*, **gráficos y barras SVG inline** (sin librerías pesadas) para Glances, Tdarr, qBittorrent y Tautulli, y acciones rápidas táctiles al frente.

![Modo Tiles en escritorio](/screenshots/dashboard-tiles.png)

![Modo Tiles en móvil](/screenshots/dashboard-tiles-mobile.png)

## Opciones de diseño en vivo

- **Custom Accent Color:** sobrescribe el color de acento principal del tema seleccionado.
- **Card Style:** `Glass` (translúcido con blur), `Solid`, `Minimal` o `Bento`.
- **Density:** `Compact`, `Comfortable` o `Spacious`.
- **Corner Radius:** `Sharp`, `Rounded` (16 px) o `Pill`.
- **Header Layout:** `Full` (con tira de métricas del sistema de Glances) o `Compact`.
- **Toggles de visibilidad:** latencia (`ms`), descripciones de servicio y brillo ambiental de fondo (*Ambient background glow*).

## Idioma (`ES` / `EN`) y toggles por tarjeta

- Desde **Settings → General** puedes cambiar al instante entre **English (`en`)** y **Español (`es`)**.
- En cada tarjeta de servicio puedes mostrar/ocultar de forma independiente el punto de ping, las métricas, los streams en vivo o los botones de acción rápida.
