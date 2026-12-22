import { useState } from 'preact/hooks';
import { api, formatSpeed } from '../api';
import type { Dict } from '../i18n';
import type { LayoutMode, Service, ServiceStatus, StreamItem } from '../types';
import { ServiceIcon } from './ServiceIcon';
import { Sparkline } from './Sparkline';

interface Props {
  service: Service;
  status?: ServiceStatus;
  t: Dict;
  layoutMode?: LayoutMode;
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

function TileBarSvg({ pct, color = 'var(--accent-a)' }: { pct: number; color?: string }) {
  const w = Math.min(100, Math.max(0, pct || 0));
  return (
    <svg class="tile-svg-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="0" width="100" height="6" rx="3" fill="rgba(255,255,255,0.08)" />
      <rect x="0" y="0" width={w} height="6" rx="3" fill={color} />
    </svg>
  );
}

function TileRingSvg({ pct, color, label, valueText }: { pct: number; color: string; label: string; valueText: string }) {
  const clamped = Math.min(100, Math.max(0, pct || 0));
  const r = 18;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div class="tile-ring-item">
      <div class="tile-ring-wrap">
        <svg viewBox="0 0 46 46" class="tile-ring-svg" aria-hidden="true">
          <circle cx="23" cy="23" r={r} fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="4" />
          <circle
            cx="23"
            cy="23"
            r={r}
            fill="none"
            stroke={color}
            stroke-width="4"
            stroke-linecap="round"
            stroke-dasharray={c}
            stroke-dashoffset={offset}
            transform="rotate(-90 23 23)"
          />
        </svg>
        <span class="tile-ring-val mono-num">{valueText}</span>
      </div>
      <span class="tile-ring-lbl">{label}</span>
    </div>
  );
}

function parseNum(raw?: string): number {
  if (!raw) return 0;
  const m = raw.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : 0;
}

export function ServiceCard({
  service,
  status,
  t,
  layoutMode = 'classic',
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

  if (layoutMode === 'command') {
    const firstMetric = showMetrics && stats?.metrics?.[0];
    const badgeAccent = firstMetric && firstMetric.accent ? firstMetric.accent : '';
    const isWarn = badgeAccent === 'amber' || badgeAccent === 'yellow';
    const isOk = badgeAccent === 'green';
    const subText =
      glances && !glances.error
        ? `${glances.cpuPercent}% CPU · ${glances.memPercent}% RAM`
        : showDescriptions && service.description
          ? service.description
          : '';
    return (
      <a
        class={`cmd-tile${service.highlight ? ' hl' : ''}`}
        href={openHref}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        onClick={(e) => {
          if (service.type === 'qbittorrent' && onOpenTorrents) {
            e.preventDefault();
            onOpenTorrents(service.id);
          }
        }}
      >
        {showPing && (
          <span
            class={`ping-dot cmd-tile-dot ${ping ? (ping.online ? 'online' : 'offline') : ''}`}
            title={ping ? (ping.online ? `Online (${ping.latencyMs}ms)` : 'Offline') : 'Checking...'}
          />
        )}
        <div class="cmd-tile-icon">
          <ServiceIcon service={service} />
        </div>
        <div class="cmd-tile-info">
          <div class="cmd-tile-name">{service.name}</div>
          {subText && <div class="cmd-tile-sub">{subText}</div>}
        </div>
        {firstMetric && (
          <span class={`cmd-pill${isOk ? ' ok' : isWarn ? ' warn' : ''}`}>
            {firstMetric.value} {firstMetric.label}
          </span>
        )}
      </a>
    );
  }

  if (layoutMode === 'tiles') {
    const hasGlances = !!(glances && !glances.error);
    const hasStreams = !!(showStreams && stats?.streams && stats.streams.length > 0);
    const isWide = hasGlances || hasStreams;

    // Optional inline SVG progress bar for qBittorrent / Tdarr
    let barInfo: { pct: number; color: string; label: string } | null = null;
    if (showMetrics && stats?.metrics && stats.metrics.length >= 2) {
      if (service.type === 'qbittorrent') {
        const totalM = stats.metrics.find((m) => m.label.toLowerCase() === 'total');
        const readyM = stats.metrics.find((m) => m.label.toLowerCase() === 'ready');
        const tot = parseNum(totalM?.value);
        const rdy = parseNum(readyM?.value);
        if (tot > 0) {
          barInfo = { pct: (rdy / tot) * 100, color: 'var(--green)', label: `${rdy}/${tot} ready` };
        }
      } else if (service.type === 'tdarr') {
        const qM = stats.metrics.find((m) => m.label.toLowerCase().includes('queue'));
        const pM = stats.metrics.find((m) => m.label.toLowerCase().includes('process'));
        const q = parseNum(qM?.value);
        const p = parseNum(pM?.value);
        if (q + p > 0) {
          barInfo = { pct: (p / (q + p)) * 100, color: 'var(--accent-a)', label: `${Math.round((p / (q + p)) * 100)}% done` };
        }
      }
    }

    return (
      <div class={`service-tile${service.highlight ? ' highlight' : ''}${isWide ? ' tile-wide' : ''}`}>
        {showPing && (
          <div class="tile-status" title={ping ? (ping.online ? `Online (${ping.latencyMs}ms)` : 'Offline') : 'Checking...'}>
            <span class={`ping-dot ${ping ? (ping.online ? 'online' : 'offline') : ''}`} />
            {showPingMs && ping?.online && <span class="tile-ms mono-num">{ping.latencyMs}ms</span>}
          </div>
        )}

        <a
          class="tile-hero"
          href={openHref}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
        >
          <div class={`tile-icon-wrap ${colorClass}`}>
            <ServiceIcon service={service} />
          </div>
          <div class="tile-name">{service.name}</div>
          {showDescriptions && service.description && !isWide && (
            <div class="tile-desc">{service.description}</div>
          )}
        </a>

        {hasGlances && (
          <div class="tile-glances">
            <div class="tile-rings-row">
              <TileRingSvg pct={glances!.cpuPercent} color="var(--accent-a)" label="CPU" valueText={`${Math.round(glances!.cpuPercent)}%`} />
              <TileRingSvg pct={glances!.memPercent} color="var(--accent-b)" label="RAM" valueText={`${Math.round(glances!.memPercent)}%`} />
              <TileRingSvg pct={glances!.tempC ? (glances!.tempC / 90) * 100 : 0} color="#fbbf24" label="Temp" valueText={glances!.tempC ? `${Math.round(glances!.tempC)}°` : '—'} />
            </div>
            {glances!.disks && glances!.disks.length > 0 && (
              <div class="tile-bars-list">
                {glances!.disks.slice(0, 2).map((d) => (
                  <div class="tile-bar-row" key={d.mount}>
                    <div class="tile-bar-top">
                      <span>{d.mount}</span>
                      <span class="mono-num">{d.percent}%</span>
                    </div>
                    <TileBarSvg pct={d.percent} color={d.percent >= 85 ? 'var(--red)' : d.percent >= 70 ? 'var(--amber)' : 'var(--green)'} />
                  </div>
                ))}
              </div>
            )}
            <div class="tile-pills">
              <span class="tile-pill mono-num">↓ {formatSpeed(glances!.netRxBps)}</span>
              <span class="tile-pill mono-num">↑ {formatSpeed(glances!.netTxBps)}</span>
              {glances!.uptime && <span class="tile-pill">{glances!.uptime}</span>}
            </div>
          </div>
        )}

        {glances?.error && <div class="card-err">Glances: {glances.error}</div>}

        {showMetrics && stats?.metrics && stats.metrics.length > 0 && (
          <div class="tile-pills">
            {stats.metrics.map((m) => (
              <span class={`tile-pill mono-num ${m.accent || ''}`} key={m.label}>
                <strong>{m.value}</strong> {m.label}
              </span>
            ))}
          </div>
        )}

        {barInfo && (
          <div class="tile-bar-row">
            <div class="tile-bar-top">
              <span>{barInfo.label}</span>
              <span class="mono-num">{Math.round(barInfo.pct)}%</span>
            </div>
            <TileBarSvg pct={barInfo.pct} color={barInfo.color} />
          </div>
        )}

        {hasStreams && (
          <div class="tile-streams">
            {stats!.streams!.slice(0, 2).map((st, idx) => {
              const sState = (st.state || 'playing').toLowerCase();
              const isPaused = sState === 'paused';
              const sPct = Math.min(Math.max(st.progressPct || 0, 0), 100);
              return (
                <div class={`tile-stream-card${isPaused ? ' paused' : ''}`} key={idx}>
                  <div class="tile-stream-top">
                    <span class="tile-stream-title" title={st.title}>{st.title}</span>
                    <span class={`np-state np-state-${isPaused ? 'paused' : 'playing'}`}>
                      {isPaused ? '⏸' : '▶'} {isPaused ? t.paused : t.playing}
                    </span>
                  </div>
                  <div class="tile-pills" style={{ justifyContent: 'flex-start' }}>
                    {st.user && <span class="tile-pill">@{st.user}</span>}
                    {st.decision && <span class={`tile-pill ${st.decision.toLowerCase().includes('transcode') ? 'amber' : 'green'}`}>{st.decision}</span>}
                    {st.quality && <span class="tile-pill">{st.quality}</span>}
                    {st.bandwidthMbps ? <span class="tile-pill mono-num">{st.bandwidthMbps.toFixed(1)} Mbps</span> : null}
                  </div>
                  <TileBarSvg pct={sPct} color={isPaused ? 'var(--amber)' : 'var(--green)'} />
                </div>
              );
            })}
          </div>
        )}

        {showActions && stats?.toggles && stats.toggles.length > 0 && (
          <div class="tile-actions">
            {stats.toggles.map((tg) => (
              <button
                key={tg.key}
                class={`btn btn-sm tile-action-btn ${tg.enabled ? 'btn-danger' : 'btn-primary'}`}
                disabled={busyAction === tg.key}
                onClick={(e) => handleToggle(e, tg.key, tg.enabled)}
              >
                {tg.enabled ? `${tg.label}: ${t.active}` : `${tg.label}: ${t.paused}`}
              </button>
            ))}
          </div>
        )}

        {showActions && service.type === 'qbittorrent' && onOpenTorrents && (
          <button class="btn btn-sm btn-primary tile-action-btn" onClick={() => onOpenTorrents(service.id)}>
            {t.manageTorrents}
          </button>
        )}

        {stats?.error && <div class="card-err">{stats.error}</div>}
      </div>
    );
  }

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
