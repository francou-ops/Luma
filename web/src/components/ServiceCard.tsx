import { useState } from 'preact/hooks';
import { api, formatSpeed } from '../api';
import type { Service, ServiceStatus } from '../types';
import { Sparkline } from './Sparkline';

interface Props {
  service: Service;
  status?: ServiceStatus;
  onRefresh: () => void;
  onOpenTorrents?: (serviceId: string) => void;
}

function badgeText(svc: Service): string {
  const words = svc.name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return svc.name.slice(0, 2).toUpperCase();
}

export function ServiceCard({ service, status, onRefresh, onOpenTorrents }: Props) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const colorClass = `c-${service.color || 'slate'}`;
  const ping = status?.ping;
  const stats = status?.stats;
  const glances = status?.glances;

  const handleToggle = async (e: Event, key: string, current: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setBusyAction(key);
    try {
      await api.serviceAction(service.id, key, !current);
      onRefresh();
    } catch {
      // Errors surface on next poll
    } finally {
      setBusyAction(null);
    }
  };

  const openHref = service.url || '#';
  const isExternal = /^https?:\/\//i.test(openHref);

  return (
    <div class={`service-card${service.highlight ? ' highlight' : ''}`}>
      <div class="card-head">
        <a
          class="card-identity"
          href={openHref}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
          style={{ flex: 1 }}
        >
          <div class={`card-badge ${colorClass}`}>{badgeText(service)}</div>
          <div style={{ minWidth: 0 }}>
            <div class="card-name">{service.name}</div>
            {service.description && <div class="card-desc">{service.description}</div>}
          </div>
        </a>
        <div class="ping-pill" title={ping ? (ping.online ? 'Online' : 'Offline') : 'Checking...'}>
          <span class={`ping-dot ${ping ? (ping.online ? 'online' : 'offline') : ''}`} />
          {ping?.online ? `${ping.latencyMs}ms` : ping ? 'off' : '…'}
        </div>
      </div>

      {glances && !glances.error && (
        <>
          <div class="glances-grid">
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>CPU</span>
                <span class="monitor-mini-val">{glances.cpuPercent}%</span>
              </div>
              <Sparkline values={glances.cpuHistory} color="#818cf8" max={100} />
            </div>
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>RAM</span>
                <span class="monitor-mini-val">{glances.memPercent}%</span>
              </div>
              <Sparkline values={glances.memHistory} color="#2dd4bf" max={100} />
              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                {glances.memUsedGB} / {glances.memTotalGB} GB
              </div>
            </div>
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>Temp</span>
                <span class="monitor-mini-val">{glances.tempC ? `${glances.tempC}°C` : '—'}</span>
              </div>
              <Sparkline values={glances.tempHistory} color="#fbbf24" max={90} />
            </div>
            {glances.disks?.map((d) => (
              <div class="monitor-mini" key={d.mount}>
                <div class="monitor-mini-top">
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {d.mount}
                  </span>
                  <span class="monitor-mini-val" style={{ fontSize: 14 }}>{d.percent}%</span>
                </div>
                <div class="prog-track">
                  <div
                    class={`prog-fill ${d.percent >= 85 ? 'low' : d.percent >= 70 ? 'warn' : 'ok'}`}
                    style={{ width: `${Math.min(d.percent, 100)}%` }}
                  />
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {d.usedGB} / {d.sizeGB} GB
                </div>
              </div>
            ))}
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>Net {glances.netIface || ''}</span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 600 }}>↓ {formatSpeed(glances.netRxBps)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>↑ {formatSpeed(glances.netTxBps)}</div>
            </div>
          </div>
          {glances.containers && glances.containers.length > 0 && (
            <div class="containers-chips">
              {glances.containers.map((c) => (
                <span
                  key={c.name}
                  class={`container-chip${c.status.toLowerCase().startsWith('run') ? ' up' : ''}`}
                >
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {glances?.error && <div class="card-err">Glances: {glances.error}</div>}

      {stats?.metrics && stats.metrics.length > 0 && (
        <div class="metrics-row">
          {stats.metrics.map((m) => (
            <div class="metric-box" key={m.label}>
              <div class={`metric-val ${m.accent || ''}`}>{m.value}</div>
              <div class="metric-lbl">{m.label}</div>
            </div>
          ))}
        </div>
      )}

      {stats?.streams && stats.streams.length > 0 && (
        <div class="stream-list">
          {stats.streams.map((st, idx) => (
            <div class="stream-item" key={idx}>
              <div class="stream-bar" style={{ width: `${Math.min(Math.max(st.progressPct, 2), 100)}%` }} />
              <div class="stream-content">
                <span class="stream-title">{st.title}</span>
                <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {st.user ? `${st.user} · ` : ''}
                  {Math.round(st.progressPct)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {stats?.toggles && stats.toggles.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {stats.toggles.map((tg) => (
            <div class="toggle-row" key={tg.key}>
              <span>
                {tg.label}:{' '}
                <strong style={{ color: tg.enabled ? 'var(--green)' : 'var(--amber)' }}>
                  {tg.enabled ? 'Active' : 'Paused'}
                </strong>
              </span>
              <button
                class={`btn btn-sm ${tg.enabled ? 'btn-danger' : 'btn-primary'}`}
                disabled={busyAction === tg.key}
                onClick={(e) => handleToggle(e, tg.key, tg.enabled)}
              >
                {tg.enabled ? 'Pause' : 'Enable'}
              </button>
            </div>
          ))}
        </div>
      )}

      {service.type === 'qbittorrent' && onOpenTorrents && (
        <button class="btn btn-sm btn-primary" onClick={() => onOpenTorrents(service.id)}>
          Manage Torrents & Seed Rules
        </button>
      )}

      {stats?.error && <div class="card-err">{stats.error}</div>}
    </div>
  );
}
