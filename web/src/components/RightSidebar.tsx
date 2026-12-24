import { useState } from 'preact/hooks';
import { api, formatSpeed } from '../api';
import type { Dict } from '../i18n';
import type { Service, SidebarConfig, StatusResponse, StreamItem } from '../types';

interface Props {
  services: Service[];
  status: StatusResponse | null;
  sidebar?: SidebarConfig;
  t: Dict;
  onRefresh: () => void;
}

function fmtTime(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function posterMonogram(title: string): string {
  return title
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join('\n')
    .toUpperCase();
}

export function RightSidebar({ services, status, sidebar, t, onRefresh }: Props) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const showNP = sidebar?.showNowPlaying !== false;
  const hideEmpty = sidebar?.hideEmptyStream === true;
  const showDisks = sidebar?.showDisks !== false;
  const showActions = sidebar?.showActions !== false;

  // Prefer Tautulli streams, fallback to Plex; auto-sort playing -> buffering -> paused
  const rawStreams: StreamItem[] = [];
  const tautulli = services.find((s) => s.type === 'tautulli' && s.enabled);
  const plex = services.find((s) => s.type === 'plex' && s.enabled);
  if (tautulli && status?.services[tautulli.id]?.stats?.streams?.length) {
    rawStreams.push(...status.services[tautulli.id].stats!.streams!);
  } else if (plex && status?.services[plex.id]?.stats?.streams?.length) {
    rawStreams.push(...status.services[plex.id].stats!.streams!);
  }
  const stateRank = (st?: string) => {
    const s = (st || '').toLowerCase();
    if (s === 'playing') return 0;
    if (s === 'buffering') return 1;
    return 2;
  };
  const streams = [...rawStreams].sort(
    (a, b) => stateRank(a.state) - stateRank(b.state) || (b.progressPct || 0) - (a.progressPct || 0),
  );

  // Primary Glances node for disks + network
  const glancesSvc =
    services.find((s) => s.type === 'glances' && s.enabled && s.showInHeader) ||
    services.find((s) => s.type === 'glances' && s.enabled);
  const gSnap = glancesSvc && status?.services[glancesSvc.id]?.glances;
  const disks = gSnap && !gSnap.error ? gSnap.disks || [] : [];

  // Quick actions: AdGuard toggle + Tdarr queue + Domain/SSL
  const adguardSvc = services.find((s) => s.type === 'adguard' && s.enabled);
  const adguardToggle = adguardSvc ? status?.services[adguardSvc.id]?.stats?.toggles?.[0] : undefined;
  const tdarrSvc = services.find((s) => s.type === 'tdarr' && s.enabled);
  const tdarrMetrics = tdarrSvc ? status?.services[tdarrSvc.id]?.stats?.metrics || [] : [];
  const sslSvc = services.find((s) => s.type === 'domainssl' && s.enabled);
  const sslMetrics = sslSvc ? status?.services[sslSvc.id]?.stats?.metrics || [] : [];

  const handleToggle = async (svcId: string, key: string, current: boolean) => {
    setBusyKey(`${svcId}:${key}`);
    try {
      await api.serviceAction(svcId, key, !current);
      onRefresh();
    } catch {
      // handled on next poll
    } finally {
      setBusyKey(null);
    }
  };

  const renderNP = showNP && (!hideEmpty || streams.length > 0);
  const renderDisks = showDisks && disks.length > 0;
  const renderActions = showActions && (adguardToggle || tdarrMetrics.length > 0 || sslMetrics.length > 0 || (gSnap && !gSnap.error));

  if (!renderNP && !renderDisks && !renderActions) return null;

  return (
    <aside class="cmd-sidebar">
      {renderNP && (
        <div class="cmd-side-card cmd-side-np">
          <div class="cmd-side-head">
            <span>{t.nowPlaying || 'Now Playing'}</span>
            {streams.length > 0 ? (
              streams.every((s) => (s.state || '').toLowerCase() === 'paused') ? (
                <span class="cmd-pill warn">⏸ {t.paused}</span>
              ) : (
                <span class="cmd-pill ok">● {t.liveBadge}</span>
              )
            ) : (
              <span class="cmd-pill">{t.idleBadge}</span>
            )}
          </div>
          {streams.length > 0 ? (
            streams.map((st, idx) => {
              const pct = Math.min(100, Math.max(0, st.progressPct || 0));
              const isPaused = (st.state || '').toLowerCase() === 'paused';
              const isMusic = (st.mediaType || '').toLowerCase() === 'track';
              const elapsed = fmtTime(st.elapsedSec);
              const dur = fmtTime(st.durationSec);
              const posterSrc = st.thumb && st.thumb.startsWith('/library/metadata/')
                ? `/api/poster?thumb=${encodeURIComponent(st.thumb)}`
                : '';
              return (
                <div class={`cmd-np-box${isMusic ? ' cmd-np-music' : ''}`} key={`${st.user || ''}-${st.title}-${idx}`}>
                  <div class={`cmd-np-poster${isMusic ? ' music' : ''}`} style={{ overflow: 'hidden', position: 'relative' }}>
                    {posterSrc ? (
                      <img
                        src={posterSrc}
                        alt={st.title}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      isMusic ? '♪' : posterMonogram(st.title)
                    )}
                  </div>
                  <div class="cmd-np-info">
                    <div class="cmd-np-title" title={st.title}>{st.title}</div>
                    {st.subtitle && <div class="cmd-np-sub" title={st.subtitle}>{st.subtitle}</div>}
                    <div class="cmd-np-state-row">
                      <span class={`cmd-np-state ${isPaused ? 'paused' : (st.state || '').toLowerCase() === 'buffering' ? 'buffering' : 'playing'}`}>
                        {isPaused ? `⏸ ${t.paused}` : (st.state || '').toLowerCase() === 'buffering' ? `◌ ${t.buffering}` : `▶ ${t.playing}`}
                      </span>
                      {isMusic && <span class="cmd-np-kind music">♪ {t.musicTag}</span>}
                    </div>
                    <div class="cmd-np-meta">
                      {st.user ? `@${st.user}` : ''}
                      {st.decision ? ` · ${st.decision}` : ''}
                      {st.quality ? ` · ${st.quality}` : ''}
                    </div>
                    <div class="cmd-bar">
                      <div class={`cmd-bar-fill${isPaused ? ' warn' : ' brand'}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div class="cmd-np-time mono-num">
                      {elapsed && dur ? `${elapsed} / ${dur}` : `${Math.round(pct)}%`}
                      {st.bandwidthMbps ? ` · ${st.bandwidthMbps.toFixed(1)} Mbps` : ''}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t.noActiveStreams}</div>
          )}
        </div>
      )}

      {renderDisks && (
        <div class="cmd-side-card cmd-side-disks">
          <div class="cmd-side-head">
            <span>{t.diskSpace || 'Disk Space'}</span>
            {glancesSvc && <span class="mono-num">{glancesSvc.name}</span>}
          </div>
          {disks.slice(0, 4).map((d) => (
            <div key={d.mount} class="cmd-disk-row">
              <div class="cmd-disk-top">
                <span class="cmd-disk-mount">{d.mount}</span>
                <span class="mono-num cmd-disk-val">
                  {d.usedGB >= 1000 ? `${(d.usedGB / 1024).toFixed(1)} / ${(d.sizeGB / 1024).toFixed(1)} TB` : `${Math.round(d.usedGB)} / ${Math.round(d.sizeGB)} GB`}
                </span>
              </div>
              <div class="cmd-bar">
                <div
                  class={`cmd-bar-fill${d.percent >= 85 ? ' err' : d.percent >= 62 ? ' warn' : d.percent >= 45 ? ' brand' : ''}`}
                  style={{ width: `${Math.min(100, d.percent)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {renderActions && (
        <div class="cmd-side-card cmd-side-actions">
          <div class="cmd-side-head">
            <span>{t.quickActions || 'Quick Actions'}</span>
          </div>
          {adguardSvc && adguardToggle && (
            <div class="cmd-qrow">
              <span>{adguardToggle.label}</span>
              <button
                type="button"
                class={`cmd-switch${adguardToggle.enabled ? ' on' : ''}`}
                disabled={busyKey === `${adguardSvc.id}:${adguardToggle.key}`}
                onClick={() => handleToggle(adguardSvc.id, adguardToggle.key, adguardToggle.enabled)}
                title={adguardToggle.enabled ? t.pause : t.enable}
              />
            </div>
          )}
          {tdarrMetrics.length > 0 && (
            <div class="cmd-qrow">
              <span>Tdarr</span>
              <span class="cmd-pill">{tdarrMetrics[0].value} {tdarrMetrics[0].label}</span>
            </div>
          )}
          {sslMetrics.length > 0 && (
            <div class="cmd-qrow">
              <span>{sslSvc?.name || 'SSL'}</span>
              <span class="cmd-pill ok">{sslMetrics[0].value}</span>
            </div>
          )}
          {gSnap && !gSnap.error && (
            <div class="cmd-qrow">
              <span>Net {gSnap.netIface || 'eth0'}</span>
              <span class="mono-num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                ↓ {formatSpeed(gSnap.netRxBps)} · ↑ {formatSpeed(gSnap.netTxBps)}
              </span>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
