import { useMemo, useState } from 'preact/hooks';
import type { Dict } from '../i18n';
import type { ContainerInfo, Service, StatusResponse } from '../types';
import { ServiceIcon } from './ServiceIcon';

interface Props {
  services: Service[];
  status: StatusResponse | null;
  t: Dict;
}

function guessIconType(name: string, image = ''): string {
  const s = `${name} ${image}`.toLowerCase();
  const known = ['plex', 'tautulli', 'qbittorrent', 'radarr', 'sonarr', 'prowlarr', 'bazarr', 'seerr', 'overseerr', 'adguard', 'tdarr', 'glances', 'arcane', 'maintainerr'];
  for (const k of known) {
    if (s.includes(k)) return k === 'overseerr' ? 'seerr' : k;
  }
  if (s.includes('qbit')) return 'qbittorrent';
  return 'container';
}

function isRunning(st: string): boolean {
  return /^(run|health|up)/i.test(st || '');
}

function formatMemMB(mb?: number): string {
  if (!mb || mb <= 0) return '—';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

export function DockerView({ services, status, t }: Props) {
  const [filter, setFilter] = useState<'all' | 'running' | 'stopped'>('all');
  const [query, setQuery] = useState('');

  const arcaneSvc = services.find((s) => s.type === 'arcane' && s.enabled);
  const arcaneMetrics = arcaneSvc ? status?.services[arcaneSvc.id]?.stats?.metrics || [] : [];
  const updatesMetric = arcaneMetrics.find((m) => m.label.toLowerCase().includes('update'));
  const updatesCount = updatesMetric ? updatesMetric.value : '0';

  const containers = useMemo(() => {
    const out: (ContainerInfo & { host: string; iconKey: string; running: boolean })[] = [];
    for (const svc of services) {
      if (svc.type !== 'glances' || !svc.enabled) continue;
      const list = status?.services[svc.id]?.glances?.containers || [];
      for (const c of list) {
        out.push({
          ...c,
          host: svc.name,
          iconKey: guessIconType(c.name, c.image),
          running: isRunning(c.status),
        });
      }
    }
    return out;
  }, [services, status]);

  const totalMemMB = useMemo(
    () => containers.reduce((acc, c) => acc + (c.memoryMB || 0), 0),
    [containers],
  );
  const runningCount = useMemo(() => containers.filter((c) => c.running).length, [containers]);
  const stoppedCount = containers.length - runningCount;
  const maxMemMB = useMemo(
    () => Math.max(512, ...containers.map((c) => c.memoryMB || 0)),
    [containers],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return containers.filter((c) => {
      if (filter === 'running' && !c.running) return false;
      if (filter === 'stopped' && c.running) return false;
      if (q && !c.name.toLowerCase().includes(q) && !(c.image || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [containers, filter, query]);

  return (
    <div class="cmd-docker-panel">
      <div class="cmd-docker-kpis">
        <div class="cmd-kpi-card">
          <div class="cmd-kpi-head"><span>{t.running || 'Running'}</span><span class="ping-dot online" /></div>
          <div class="cmd-kpi-val mono-num">{runningCount}</div>
        </div>
        <div class="cmd-kpi-card">
          <div class="cmd-kpi-head"><span>Updates</span><span class={`ping-dot${Number(updatesCount) > 0 ? ' warn' : ''}`} /></div>
          <div class="cmd-kpi-val mono-num" style={{ color: Number(updatesCount) > 0 ? 'var(--amber)' : undefined }}>{updatesCount}</div>
        </div>
        <div class="cmd-kpi-card">
          <div class="cmd-kpi-head"><span>{t.stopped || 'Stopped'}</span><span class={`ping-dot${stoppedCount > 0 ? ' offline' : ''}`} /></div>
          <div class="cmd-kpi-val mono-num">{stoppedCount}</div>
        </div>
        <div class="cmd-kpi-card">
          <div class="cmd-kpi-head"><span>RAM Docker</span></div>
          <div class="cmd-kpi-val mono-num">{totalMemMB > 0 ? formatMemMB(totalMemMB) : '—'}</div>
        </div>
      </div>

      <div class="cmd-docker-toolbar">
        <div class="chips-row" style={{ margin: 0 }}>
          <button class={`stat-chip${filter === 'all' ? ' active' : ''}`} onClick={() => setFilter('all')}>
            {t.all} <strong>{containers.length}</strong>
          </button>
          <button class={`stat-chip${filter === 'running' ? ' active' : ''}`} onClick={() => setFilter('running')}>
            <span class="chip-dot chip-ready" /> {t.running || 'Running'} <strong>{runningCount}</strong>
          </button>
          <button class={`stat-chip${filter === 'stopped' ? ' active' : ''}`} onClick={() => setFilter('stopped')}>
            <span class="chip-dot chip-early" /> {t.stopped || 'Stopped'} <strong>{stoppedCount}</strong>
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            class="input"
            type="search"
            placeholder="Filter container..."
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            style={{ minWidth: 180 }}
          />
          {arcaneSvc?.url && (
            <a class="btn btn-sm btn-primary" href={arcaneSvc.url} target="_blank" rel="noopener noreferrer">
              Open Arcane
            </a>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div class="empty-state">
          <p style={{ margin: 0, maxWidth: 420, fontSize: 13, color: 'var(--text-muted)' }}>
            Enable <strong>Show containers list</strong> in your Glances service settings to view live containers and RAM usage here.
          </p>
        </div>
      ) : (
        Array.from(
          filtered.reduce((map, c) => {
            const arr = map.get(c.host) || [];
            arr.push(c);
            map.set(c.host, arr);
            return map;
          }, new Map<string, typeof filtered>()),
        ).map(([hostName, hostItems]) => {
          const hostMem = hostItems.reduce((acc, c) => acc + (c.memoryMB || 0), 0);
          return (
            <section class="group-section" key={hostName} style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h2 class="group-title" style={{ margin: 0 }}>{hostName}</h2>
                <span class="mini-tag mono-num" style={{ fontSize: 11.5 }}>
                  {hostItems.length} {hostItems.length === 1 ? 'container' : 'containers'}
                  {hostMem > 0 ? ` · ${formatMemMB(hostMem)}` : ''}
                </span>
              </div>
              <div class="cmd-docker-grid">
                {hostItems.map((c) => {
                  const fakeSvc = {
                    id: c.name,
                    name: c.name,
                    url: '',
                    tabId: '',
                    groupId: '',
                    order: 0,
                    enabled: true,
                    type: c.iconKey,
                    icon: c.iconKey,
                    options: {},
                  } as Service;
                  const memPct = c.memoryMB ? Math.min(100, (c.memoryMB / maxMemMB) * 100) : 0;
                  return (
                    <div class={`cmd-dcard${c.running ? '' : ' stopped'}`} key={`${c.host}:${c.name}`}>
                      <div class="cmd-dtop">
                        <div class="cmd-dicobox">
                          {c.iconKey === 'luma' || c.name.toLowerCase().includes('luma') ? (
                            <strong style={{ fontSize: 13, color: 'var(--accent-a)' }}>L</strong>
                          ) : (
                            <ServiceIcon service={fakeSvc} />
                          )}
                        </div>
                        <div class="cmd-dinfo">
                          <div class="cmd-dname">
                            <span class={`ping-dot ${c.running ? 'online' : 'offline'}`} />
                            <span class="cmd-dname-txt">{c.name}</span>
                          </div>
                          <div class="cmd-dimg mono-num" title={c.image || c.host}>
                            {c.image || c.host}
                          </div>
                        </div>
                      </div>
                      <div class="cmd-bar">
                        <div class={`cmd-bar-fill${c.running ? ' brand' : ' err'}`} style={{ width: `${memPct}%` }} />
                      </div>
                      <div class="cmd-dfoot">
                        <span class="mono-num">{c.memoryMB ? `${formatMemMB(c.memoryMB)} RAM` : c.status}</span>
                        <span>{c.status}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
