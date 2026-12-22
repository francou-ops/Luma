import type {
  AppConfig,
  CleanupProposalsResponse,
  IntegrationMeta,
  PlexLibrary,
  StatusResponse,
  TorrentsResponse,
} from './types';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== 'GET') {
    headers.set('X-Dashboard-Action', '1');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }
  const resp = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  const text = await resp.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!resp.ok) {
    const errMsg = (data as { error?: string })?.error || `HTTP ${resp.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data as T;
}

export const api = {
  authStatus: () => request<{ pinEnabled: boolean; authenticated: boolean }>('/api/auth/status'),
  login: (pin: string) =>
    request<{ authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  logout: () => request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),
  catalog: () => request<IntegrationMeta[]>('/api/catalog'),
  getConfig: () => request<AppConfig>('/api/config'),
  saveConfig: (cfg: AppConfig) =>
    request<AppConfig>('/api/config', { method: 'PUT', body: JSON.stringify(cfg) }),
  importConfig: (cfg: AppConfig) =>
    request<AppConfig>('/api/config/import', { method: 'POST', body: JSON.stringify(cfg) }),
  status: (force = false) => request<StatusResponse>(`/api/status${force ? '?force=1' : ''}`),
  serviceAction: (id: string, action: string, value: boolean) =>
    request<{ status: string }>(`/api/services/${encodeURIComponent(id)}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, value }),
    }),
  qbitTorrents: (serviceId = '') =>
    request<TorrentsResponse>(
      `/api/qbittorrent/torrents${serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : ''}`,
    ),
  qbitStop: (serviceId: string, hashes: string[]) =>
    request<{ status: string }>('/api/qbittorrent/torrents/stop', {
      method: 'POST',
      body: JSON.stringify({ serviceId, hashes }),
    }),
  qbitStart: (serviceId: string, hashes: string[]) =>
    request<{ status: string }>('/api/qbittorrent/torrents/start', {
      method: 'POST',
      body: JSON.stringify({ serviceId, hashes }),
    }),
  cleanupLibraries: () => request<{ libraries: PlexLibrary[] }>('/api/cleanup/libraries'),
  cleanupProposals: (refresh = false) =>
    request<CleanupProposalsResponse>(`/api/cleanup/proposals${refresh ? '?refresh=1' : ''}`),
  cleanupExclude: (payload: {
    action: 'add' | 'remove';
    mediaServerId: string;
    mediaType: 'movie' | 'show';
    title: string;
    ruleId?: string;
    reason?: string;
  }) =>
    request<{ status: string }>('/api/cleanup/exclusions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cleanupDelete: (
    items: {
      mediaServerId: string;
      mediaType: 'movie' | 'show';
      arrServiceId: string;
      arrId: number;
      title: string;
    }[],
    deleteFiles: boolean,
    addImportExclusion: boolean,
  ) =>
    request<{
      status: string;
      deleted: number;
      failed?: string[];
      deleteFiles: boolean;
      addImportExclusion: boolean;
    }>('/api/cleanup/delete', {
      method: 'POST',
      body: JSON.stringify({ items, deleteFiles, addImportExclusion }),
    }),
  qbitDelete: (serviceId: string, hashes: string[], deleteFiles: boolean) =>
    request<{ status: string; deleted: number; deleteFiles: boolean }>(
      '/api/qbittorrent/torrents/delete',
      {
        method: 'POST',
        body: JSON.stringify({ serviceId, hashes, deleteFiles }),
      },
    ),
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`;
}

export function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '0 B/s';
  return `${formatBytes(bps)}/s`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
