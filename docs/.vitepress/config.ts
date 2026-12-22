import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Luma',
  description: 'Dashboard homelab ultra-ligero, amigable con tu SSD y 100% configurable desde el navegador.',
  lang: 'es-ES',
  base: '/Luma/',
  appearance: 'dark',
  lastUpdated: true,
  cleanUrls: true,
  head: [
    ['meta', { name: 'theme-color', content: '#09090b' }]
  ],
  themeConfig: {
    siteTitle: 'Luma',
    nav: [
      { text: 'Inicio', link: '/' },
      { text: 'Quick Start', link: '/guide/quick-start' },
      { text: 'Integraciones', link: '/guide/integrations' },
      { text: 'Docker', link: '/guide/docker' },
      { text: 'qBittorrent', link: '/guide/qbittorrent' },
      { text: 'Cleanup', link: '/guide/cleanup' },
      { text: 'Seguridad', link: '/guide/security' }
    ],
    sidebar: [
      {
        text: 'Empezando',
        items: [
          { text: 'Inicio / Quick Start', link: '/guide/quick-start' }
        ]
      },
      {
        text: 'Guías',
        items: [
          { text: 'Integraciones', link: '/guide/integrations' },
          { text: 'Docker', link: '/guide/docker' },
          { text: 'qBittorrent', link: '/guide/qbittorrent' },
          { text: 'Cleanup / Limpieza', link: '/guide/cleanup' },
          { text: 'Personalización y Temas', link: '/guide/appearance' },
          { text: 'Seguridad y Cuidado de SSD', link: '/guide/security' }
        ]
      }
    ],
    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: 'Buscar',
            buttonAriaLabel: 'Buscar en la documentación'
          },
          modal: {
            noResultsText: 'Sin resultados para',
            resetButtonTitle: 'Limpiar búsqueda',
            footer: {
              selectText: 'seleccionar',
              navigateText: 'navegar',
              closeText: 'cerrar'
            }
          }
        }
      }
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/francou-ops/Luma' }
    ],
    footer: {
      message: 'Publicado bajo licencia MIT.',
      copyright: 'Luma Homelab Dashboard'
    },
    outline: {
      label: 'En esta página',
      level: [2, 3]
    },
    docFooter: {
      prev: 'Anterior',
      next: 'Siguiente'
    }
  }
})
