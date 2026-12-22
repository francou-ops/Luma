import { useState } from 'preact/hooks';
import { api, formatSpeed } from '../api';
import type { Dict } from '../i18n';
import type { Service, ServiceStatus, StreamItem } from '../types';
import { ServiceIcon } from './ServiceIcon';
import { Sparkline } from './Sparkline';

interface Props {
  service: Service;
  status?: ServiceStatus;
  t: Dict;
  showPingMs?: boolean;
  showDescriptions?: boolean;
  onRefresh: () => void;
  onOpenTorrents?: (serviceId: string) => void;
}

function fmtTime(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function StreamCard({ stream, t }: { stream: StreamItem; t: Dict }) {
  const st = (stream.state || 'playing').toLowerCase();
  const isPaused = st === 'paused';
  const isBuff = st === 'buffering';
  const stateLabel = isPaused ? t.paused : isBuff ? t.buffering : t.playing;
  const stateClass = isPaused ? 'paused' : isBuff ? 'buffering' : 'playing';
  const pct = Math.min(Math.max(stream.progressPct || 0, 0), 100);
  const elapsed = fmtTime(stream.elapsedSec);
  const dur = fmtTime(stream.durationSec);

  return (
    <div class={`np-card np-${stateClass}`}>
      <div class="np-top">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div class="np-title" title={stream.title}>{stream.title}</div>
          {stream.subtitle && <div class="np-sub" title={stream.subtitle}>{stream.subtitle}</div>}
        </div>
        <span class={`np-state np-state-${stateClass}`}>
          {isPaused ? '⏸' : isBuff ? '◌' : '▶'} {stateLabel}
        </span>
      </div>
      <div class="np-meta">
        {stream.user && <span class="np-chip np-user">@{stream.user}</span>}
        {stream.player && <span class="np-chip">{stream.player}</span>}
        {stream.decision && (
          <span class={`np-chip ${stream.decision.toLowerCase().includes('transcode') ? 'np-warn' : 'np-ok'}`}>
            {stream.decision}
          </span>
        )}
        {stream.quality && <span class="np-chip">{stream.quality}</span>}
        {stream.bandwidthMbps ? <span class="np-chip">{stream.bandwidthMbps.toFixed(1)} Mbps</span> : null}
      </div>
      <div class="np-progress-row">
        <div class="np-track">
          <div class={`np-fill np-fill-${stateClass}`} style={{ width: `${pct}%` }} />
        </div>
        <span class="np-time">
          {elapsed && dur ? `${elapsed} / ${dur}` : `${Math.round(pct)}%`}
        </span>
      </div>
    </div>
  );
}

export function ServiceCard({
  service,
  status,
  t,
  showPingMs = true,
  showDescriptions = true,
  onRefresh,
  onOpenTorrents,
}: Props) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const colorClass = `c-${service.color || 'slate'}`;
  const ping = status?.ping;
  const stats = status?.stats;
  const glances = status?.glances;
  const showMetrics = service.options?.showMetrics !== 'false';
  const showStreams = service.options?.showStreams !== 'false';
  const showActions = service.options?.showActions !== 'false';
  const showPing = service.options?.showPing !== 'false';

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
          <div class={`card-badge ${colorClass}`}>
            <ServiceIcon service={service} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div class="card-name">{service.name}</div>
            {showDescriptions && service.description && (
              <div class="card-desc">{service.description}</div>
            )}
          </div>
        </a>
        {showPing && (
          <div class="ping-pill" title={ping ? (ping.online ? `Online (${ping.latencyMs}ms)` : 'Offline') : 'Checking...'}>
            <span class={`ping-dot ${ping ? (ping.online ? 'online' : 'offline') : ''}`} />
            {showPingMs && (ping?.online ? `${ping.latencyMs}ms` : ping ? 'off' : '')}
          </div>
        )}
      </div>

      {glances && !glances.error && (
        <>
          <div class="glances-grid">
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>CPU</span>
                <span class="monitor-mini-val">{glances.cpuPercent}%</span>
              </div>
              <Sparkline values={glances.cpuHistory} color="var(--accent-a)" max={100} />
            </div>
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>RAM</span>
                <span class="monitor-mini-val">{glances.memPercent}%</span>
              </div>
              <Sparkline values={glances.memHistory} color="var(--accent-b)" max={100} />
              <div class="monitor-sub">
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
                <div class="monitor-sub">
                  {d.usedGB} / {d.sizeGB} GB
                </div>
              </div>
            ))}
            <div class="monitor-mini">
              <div class="monitor-mini-top">
                <span>Net {glances.netIface || ''}</span>
              </div>
              <div class="mono-num" style={{ fontSize: 12, fontWeight: 600 }}>↓ {formatSpeed(glances.netRxBps)}</div>
              <div class="mono-num monitor-sub">↑ {formatSpeed(glances.netTxBps)}</div>
            </div>
          </div>
          {glances.containers && glances.containers.length > 0 && (
            <div class="containers-chips">
              {glances.containers.map((c) => (
                <span
                  key={c.name}
                  class={`container-chip${/^(run|health|up)/i.test(c.status) ? ' up' : ''}`}
                >
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {glances?.error && <div class="card-err">Glances: {glances.error}</div>}

      {showMetrics && stats?.metrics && stats.metrics.length > 0 && (
        <div class="metrics-row">
          {stats.metrics.map((m) => (
            <div class="metric-box" key={m.label}>
              <div class={`metric-val mono-num ${m.accent || ''}`}>{m.value}</div>
              <div class="metric-lbl">{m.label}</div>
            </div>
          ))}
        </div>
      )}

      {showStreams && stats?.streams && stats.streams.length > 0 && (
        <div class="stream-list">
          {stats.streams.map((st, idx) => (
            <StreamCard key={idx} stream={st} t={t} />
          ))}
        </div>
      )}

      {showActions && stats?.toggles && stats.toggles.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {stats.toggles.map((tg) => (
            <div class="toggle-row" key={tg.key}>
              <span>
                {tg.label}:{' '}
                <strong style={{ color: tg.enabled ? 'var(--green)' : 'var(--amber)' }}>
                  {tg.enabled ? t.active : t.paused}
                </strong>
              </span>
              <button
                class={`btn btn-sm ${tg.enabled ? 'btn-danger' : 'btn-primary'}`}
                disabled={busyAction === tg.key}
                onClick={(e) => handleToggle(e, tg.key, tg.enabled)}
              >
                {tg.enabled ? t.pause : t.enable}
              </button>
            </div>
          ))}
        </div>
      )}

      {showActions && service.type === 'qbittorrent' && onOpenTorrents && (
        <button class="btn btn-sm btn-primary" onClick={() => onOpenTorrents(service.id)}>
          {t.manageTorrents}
        </button>
      )}

      {stats?.error && <div class="card-err">{stats.error}</div>}
    </div>
  );
}
