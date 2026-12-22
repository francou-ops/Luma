import type { Service } from '../types';

export function ServiceIcon({ service }: { service: Service }) {
  const key = `${service.type} ${service.name}`.toLowerCase();
  const s = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' as const, 'stroke-linejoin': 'round' as const };

  if (key.includes('plex')) {
    return (
      <svg {...s} fill="currentColor" stroke="none">
        <path d="M7 4l12 8-12 8 4.2-8L7 4z" />
      </svg>
    );
  }
  if (key.includes('tautulli')) {
    return (
      <svg {...s}>
        <path d="M3 12h4l3-7 4 14 3-7h4" />
      </svg>
    );
  }
  if (key.includes('qbittorrent') || key.includes('torrent')) {
    return (
      <svg {...s}>
        <path d="M12 3v12" />
        <path d="m7 10 5 5 5-5" />
        <path d="M5 19h14" />
      </svg>
    );
  }
  if (key.includes('radarr') || key.includes('movie')) {
    return (
      <svg {...s}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 4v16M17 4v16M3 12h18" />
      </svg>
    );
  }
  if (key.includes('sonarr') || key.includes('tv')) {
    return (
      <svg {...s}>
        <rect x="2" y="6" width="20" height="13" rx="2" />
        <path d="m8 2 4 4 4-4" />
      </svg>
    );
  }
  if (key.includes('prowlarr')) {
    return (
      <svg {...s}>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
    );
  }
  if (key.includes('bazarr') || key.includes('submanager') || key.includes('lingarr') || key.includes('subtitle')) {
    return (
      <svg {...s}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 13h4M13 13h4M7 16h6" />
      </svg>
    );
  }
  if (key.includes('seerr')) {
    return (
      <svg {...s}>
        <path d="M12 3l2.6 5.3L20.5 9l-4.2 4.1 1 5.9L12 16.2 6.7 19l1-5.9L3.5 9l5.9-.7L12 3z" />
      </svg>
    );
  }
  if (key.includes('tdarr')) {
    return (
      <svg {...s}>
        <path d="M4 7h12M16 4l4 3-4 3M20 17H8M8 14l-4 3 4 3" />
      </svg>
    );
  }
  if (key.includes('maintainerr')) {
    return (
      <svg {...s}>
        <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
      </svg>
    );
  }
  if (key.includes('adguard')) {
    return (
      <svg {...s}>
        <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (key.includes('arcane') || key.includes('docker')) {
    return (
      <svg {...s}>
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
        <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
      </svg>
    );
  }
  if (key.includes('glances') || key.includes('monitor')) {
    return (
      <svg {...s}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4M7 10h2l2-3 2 6 2-3h2" />
      </svg>
    );
  }
  if (key.includes('home assistant')) {
    return (
      <svg {...s}>
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9.5z" />
        <path d="M9 21v-6h6v6" />
      </svg>
    );
  }
  if (key.includes('vaultwarden') || key.includes('vault')) {
    return (
      <svg {...s}>
        <rect x="4" y="10" width="16" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
    );
  }
  if (key.includes('proxmox')) {
    return (
      <svg {...s}>
        <path d="M5 6l7 6-7 6M19 6l-7 6 7 6" />
      </svg>
    );
  }
  if (key.includes('filebrowser')) {
    return (
      <svg {...s}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      </svg>
    );
  }
  if (key.includes('mediashare')) {
    return (
      <svg {...s}>
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
      </svg>
    );
  }
  if (key.includes('ps5')) {
    return (
      <svg {...s}>
        <rect x="3" y="7" width="18" height="10" rx="4" />
        <path d="M7 12h4M9 10v4M15 11h.01M17 13h.01" />
      </svg>
    );
  }
  if (key.includes('nginx') || key.includes('proxy') || key.includes('caddy') || key.includes('domainssl')) {
    return (
      <svg {...s}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
    );
  }
  if (key.includes('tailscale')) {
    return (
      <svg {...s} fill="currentColor" stroke="none">
        <circle cx="6" cy="6" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="18" cy="6" r="2" />
        <circle cx="6" cy="12" r="2" opacity="0.35" /><circle cx="12" cy="12" r="2" /><circle cx="18" cy="12" r="2" opacity="0.35" />
        <circle cx="6" cy="18" r="2" opacity="0.35" /><circle cx="12" cy="18" r="2" /><circle cx="18" cy="18" r="2" opacity="0.35" />
      </svg>
    );
  }
  return (
    <svg {...s}>
      <path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9" />
      <path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1L13 19.1" />
    </svg>
  );
}
