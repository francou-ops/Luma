import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from './api';
import { CleanupView } from './components/CleanupView';
import { DockerView } from './components/DockerView';
import { NodesPanel } from './components/NodesPanel';
import { QBitView } from './components/QBitView';
import { RightSidebar } from './components/RightSidebar';
import { ServiceCard } from './components/ServiceCard';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { getDict, resolveLang } from './i18n';
import type { AppConfig, IntegrationMeta, Settings, StatusResponse } from './types';

const TORRENTS_TAB_ID = '__torrents__';
const CLEANUP_TAB_ID = '__cleanup__';
const DOCKER_TAB_ID = '__docker__';

function applyAppearance(s: Settings) {
  document.title = s.title || 'Luma';
  document.body.dataset.theme = s.theme || 'obsidian';
  document.body.dataset.cardStyle = s.cardStyle || 'glass';
  document.body.dataset.layoutMode = s.layoutMode || 'classic';
  document.body.dataset.density = s.density || 'comfortable';
  document.body.dataset.fontScale = s.fontScale || 'md';
  document.body.dataset.iconSize = s.iconSize || 'md';
  document.body.dataset.radius = s.radius || 'rounded';
  document.body.dataset.glow = s.showGlow === false ? 'off' : 'on';
  const root = document.documentElement.style;
  const ct = s.customTheme || {};
  const setOrClear = (prop: string, val?: string) => {
    if (val) root.setProperty(prop, val);
    else root.removeProperty(prop);
  };
  setOrClear('--bg', ct.bg);
  setOrClear('--surface', ct.surface);
  setOrClear('--accent-a', ct.accent || s.accent);
  setOrClear('--accent-b', ct.accent2);
  setOrClear('--text', ct.text);
}

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [catalog, setCatalog] = useState<IntegrationMeta[]>([]);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [activeTab, setActiveTab] = useState<string>('');
  const [qbitTargetId, setQbitTargetId] = useState<string>('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    api.authStatus()
      .then((res) => {
        setPinEnabled(res.pinEnabled);
        setAuthenticated(res.authenticated);
      })
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    Promise.all([api.getConfig(), api.catalog()]).then(([cfg, cat]) => {
      setConfig(cfg);
      setCatalog(cat);
      applyAppearance(cfg.settings);
      if (cfg.tabs.length > 0 && !activeTab) {
        setActiveTab(cfg.tabs[0].id);
      }
    });
  }, [authenticated]);

  const loadStatus = async (force = false) => {
    if (!authenticated) return;
    try {
      const res = await api.status(force);
      setStatus(res);
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        setAuthenticated(false);
      }
    }
  };

  useEffect(() => {
    if (!authenticated || !config) return;
    loadStatus(false);
    // Poll faster (6s) so SWR updates Plex/Tautulli & Glances smoothly with zero blocking!
    const ms = Math.min(Math.max(config.settings.statsIntervalSec || 15, 5), 10) * 1000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadStatus(false);
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [authenticated, config?.settings.statsIntervalSec, config?.services.length]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const handleLogin = async (e: Event) => {
    e.preventDefault();
    setLoginErr('');
    try {
      await api.login(pin);
      setPin('');
      setAuthenticated(true);
    } catch (ex) {
      setLoginErr((ex as Error).message || 'Invalid PIN');
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthenticated(false);
  };

  const qbitServices = useMemo(
    () => (config ? config.services.filter((s) => s.type === 'qbittorrent' && s.enabled) : []),
    [config],
  );

  const headerNodes = useMemo(
    () => (config ? config.services.filter((s) => s.type === 'glances' && s.enabled && s.showInHeader) : []),
    [config],
  );

  const sortedTabs = useMemo(
    () => (config ? [...config.tabs].sort((a, b) => a.order - b.order) : []),
    [config],
  );

  // Count active streams from Tautulli (prefer) or Plex for header badge
  const streamList = useMemo(() => {
    if (!status || !config) return [];
    const tautulli = config.services.find((s) => s.type === 'tautulli' && s.enabled);
    if (tautulli && status.services[tautulli.id]?.stats?.streams?.length) {
      return status.services[tautulli.id].stats!.streams!;
    }
    const plex = config.services.find((s) => s.type === 'plex' && s.enabled);
    if (plex && status.services[plex.id]?.stats?.streams?.length) {
      return status.services[plex.id].stats!.streams!;
    }
    return [];
  }, [status, config]);
  const pausedStreams = streamList.filter((s) => (s.state || '').toLowerCase() === 'paused').length;
  const activeStreams = streamList.length - pausedStreams;

  const openSettings = (t: SettingsTab = 'appearance') => {
    setSettingsTab(t);
    setSettingsOpen(true);
  };

  const lang = resolveLang(config?.settings.lang, config?.settings.locale);
  const t = getDict(lang);

  if (!authReady) {
    return <div class="login-screen" style={{ color: 'var(--text-muted)' }}>{t.loading}</div>;
  }

  if (pinEnabled && !authenticated) {
    return (
      <div class="login-screen">
        <form class="login-card" onSubmit={handleLogin}>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <span class="brand-mark">L</span>
            <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.02em' }}>Luma</h1>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {t.pinSubtitle}
          </div>
          <input
            class="input pin-input"
            type="password"
            inputMode="numeric"
            autoFocus
            placeholder="••••"
            value={pin}
            onInput={(e) => setPin((e.target as HTMLInputElement).value)}
          />
          {loginErr && <div class="card-err">{loginErr}</div>}
          <button class="btn btn-primary" type="submit" style={{ padding: '10px 14px' }}>
            {t.unlockBtn}
          </button>
        </form>
      </div>
    );
  }

  if (!config) {
    return <div class="login-screen" style={{ color: 'var(--text-muted)' }}>{t.loading}</div>;
  }

  const locale = config.settings.locale || 'en-US';
  const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const isCompactHeader = config.settings.headerStyle === 'compact';

  const currentGroups = config.groups
    .filter((g) => g.tabId === activeTab)
    .sort((a, b) => a.order - b.order);

  const hasDockerTab =
    config.services.some((s) => s.enabled && (s.type === 'arcane' || (s.type === 'glances' && s.options?.showContainers === 'true')));
  const isCommand = config.settings.layoutMode === 'command';
  const primaryGlancesSvc =
    config.services.find((s) => s.type === 'glances' && s.enabled && s.showInHeader) ||
    config.services.find((s) => s.type === 'glances' && s.enabled);
  const primaryGlances = primaryGlancesSvc && status?.services[primaryGlancesSvc.id]?.glances;
  // In Command mode, Glances nodes living in the active tab are rendered as full chart panels
  const nodeSvcs = isCommand
    ? config.services
        .filter((s) => s.type === 'glances' && s.enabled && s.tabId === activeTab)
        .sort((a, b) => a.order - b.order)
    : [];

  const mainContent = activeTab === CLEANUP_TAB_ID ? (
    <CleanupView
      t={t}
      onOpenRules={() => openSettings('cleanup')}
    />
  ) : activeTab === TORRENTS_TAB_ID ? (
    <QBitView
      qbitServices={qbitServices}
      initialServiceId={qbitTargetId}
      t={t}
      onOpenRules={() => openSettings('rules')}
    />
  ) : activeTab === DOCKER_TAB_ID ? (
    <DockerView
      services={config.services}
      status={status}
      t={t}
    />
  ) : config.services.length === 0 ? (
    <div class="empty-state">
      <h2 style={{ margin: 0 }}>{t.welcomeTitle} {config.settings.title}</h2>
      <p style={{ margin: 0, maxWidth: 420, fontSize: 13.5, color: 'var(--text-muted)' }}>
        {t.welcomeDesc}
      </p>
      <button class="btn btn-primary" onClick={() => openSettings('services')}>
        {t.addFirstSvc}
      </button>
    </div>
  ) : (
    <>
      {isCommand && nodeSvcs.length === 0 && primaryGlances && !primaryGlances.error && (
        <div class="cmd-kpi-strip">
          <div class="cmd-kpi-card">
            <div class="cmd-kpi-head">
              <span>CPU · {primaryGlancesSvc?.name}</span>
              <span class="mono-num">{primaryGlances.uptime || ''}</span>
            </div>
            <div class="cmd-kpi-val mono-num">{Math.round(primaryGlances.cpuPercent)}<small>%</small></div>
          </div>
          <div class="cmd-kpi-card">
            <div class="cmd-kpi-head">
              <span>RAM · {primaryGlances.memUsedGB} / {primaryGlances.memTotalGB} GB</span>
              <span>OK</span>
            </div>
            <div class="cmd-kpi-val mono-num">{Math.round(primaryGlances.memPercent)}<small>%</small></div>
          </div>
          <div class="cmd-kpi-card">
            <div class="cmd-kpi-head">
              <span>TEMP</span>
              <span>{primaryGlances.tempC && primaryGlances.tempC < 75 ? 'Normal' : ''}</span>
            </div>
            <div class="cmd-kpi-val mono-num">{primaryGlances.tempC ? `${Math.round(primaryGlances.tempC)}` : '—'}<small>{primaryGlances.tempC ? '°C' : ''}</small></div>
          </div>
        </div>
      )}
      <NodesPanel nodes={nodeSvcs} status={status} t={t} />
      {currentGroups.map((group) => {
        const groupSvcs = config.services
          .filter((s) => s.enabled && s.tabId === activeTab && s.groupId === group.id)
          .filter((s) => !(isCommand && s.type === 'glances'))
          .sort((a, b) => a.order - b.order);
        if (groupSvcs.length === 0) return null;
        return (
          <section class="group-section" key={group.id}>
            <h2 class="group-title">{group.name}</h2>
            <div
              class={`cards-grid${config.settings.layoutMode === 'tiles' ? ' cards-grid-tiles' : isCommand ? ' cards-grid-command' : ''}`}
              style={{ ['--cols' as string]: String(group.columns || 3) }}
            >
              {groupSvcs.map((svc) => (
                <ServiceCard
                  key={svc.id}
                  service={svc}
                  status={status?.services[svc.id]}
                  t={t}
                  layoutMode={config.settings.layoutMode || 'classic'}
                  showPingMs={config.settings.showPingMs !== false}
                  showDescriptions={config.settings.showDescriptions !== false}
                  onRefresh={() => loadStatus(true)}
                  onOpenTorrents={(id) => {
                    setQbitTargetId(id);
                    setActiveTab(TORRENTS_TAB_ID);
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );

  const tabBar = (
    <div class="tabs-pill">
      {sortedTabs.map((tb) => (
        <button key={tb.id} class={`tab-btn${activeTab === tb.id ? ' active' : ''}`} onClick={() => setActiveTab(tb.id)}>
          {tb.name}
        </button>
      ))}
      {hasDockerTab && (
        <button class={`tab-btn${activeTab === DOCKER_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(DOCKER_TAB_ID)}>
          {t.dockerTab || 'Docker'}
        </button>
      )}
      {qbitServices.length > 0 && (
        <button class={`tab-btn${activeTab === TORRENTS_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(TORRENTS_TAB_ID)}>
          {t.torrentsTab}
        </button>
      )}
      {config.settings.cleanupRules?.enabled && (
        <button class={`tab-btn${activeTab === CLEANUP_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(CLEANUP_TAB_ID)}>
          {t.cleanupTab}
        </button>
      )}
    </div>
  );

  return (
    <div class={`app-shell${isCommand ? ' app-shell-cmd' : ''}`}>
      {isCommand ? (
        <header class="cmd-topbar">
          <div class="cmd-topbar-left">
            <span class="cmd-logo">L</span>
            <strong class="cmd-brand">{config.settings.title}</strong>
            <div class="cmd-topbar-tabs">{tabBar}</div>
          </div>
          <div class="cmd-topbar-right">
            {activeStreams > 0 && (
              <span class="cmd-pill ok">● {activeStreams} {activeStreams === 1 ? t.stream : t.streams}</span>
            )}
            {pausedStreams > 0 && (
              <span class="cmd-pill warn">⏸ {pausedStreams} {t.streamsPaused}</span>
            )}
            <div class="clock-time cmd-clock">{timeStr}</div>
            <button class="btn btn-icon" title={t.refresh} onClick={() => loadStatus(true)}>↻</button>
            <button class="btn btn-icon" title={t.settings} onClick={() => openSettings('appearance')}>⚙</button>
            {pinEnabled && (
              <button class="btn btn-icon" title={t.lock} onClick={handleLogout}>⎋</button>
            )}
          </div>
        </header>
      ) : (
        <>
          <header class={`header-glass${isCompactHeader ? ' compact' : ''}`}>
            <div class="brand-row">
              <div class="brand-title">
                <span class="brand-mark">L</span>
                <span>{config.settings.title}</span>
                {activeStreams > 0 && (
                  <span class="live-stream-pill">
                    ● {activeStreams} {activeStreams === 1 ? t.stream : t.streams}
                  </span>
                )}
                {pausedStreams > 0 && (
                  <span class="live-stream-pill">⏸ {pausedStreams} {t.streamsPaused}</span>
                )}
              </div>
              <div class="header-actions">
                <div class="clock-block">
                  <div class="clock-time">{timeStr}</div>
                  <div style={{ fontSize: 11 }}>{dateStr}</div>
                </div>
                <button class="btn btn-icon" title={t.refresh} onClick={() => loadStatus(true)}>↻</button>
                <button class="btn btn-icon" title={t.settings} onClick={() => openSettings('appearance')}>⚙</button>
                {pinEnabled && (
                  <button class="btn btn-icon" title={t.lock} onClick={handleLogout}>⎋</button>
                )}
              </div>
            </div>

            {!isCompactHeader && headerNodes.length > 0 && (
              <div class="header-nodes">
                {headerNodes.map((node) => {
                  const g = status?.services[node.id]?.glances;
                  return (
                    <div class="header-node" key={node.id}>
                      <span class="header-node-label">{node.name}</span>
                      <span class="header-stat">
                        <span class="header-stat-label">CPU</span>
                        <span class="header-stat-val">{g && !g.error ? `${g.cpuPercent}%` : '—'}</span>
                      </span>
                      <span class="header-stat">
                        <span class="header-stat-label">RAM</span>
                        <span class="header-stat-val">{g && !g.error ? `${g.memPercent}%` : '—'}</span>
                      </span>
                      <span class="header-stat">
                        <span class="header-stat-label">Temp</span>
                        <span class="header-stat-val">{g && g.tempC ? `${g.tempC}°C` : '—'}</span>
                      </span>
                      {g?.disks?.slice(0, 2).map((d) => (
                        <span class="header-stat" key={d.mount}>
                          <span class="header-stat-label">{d.mount}</span>
                          <span class="header-stat-val">{d.percent}%</span>
                        </span>
                      ))}
                      {g?.uptime && (
                        <span class="header-stat">
                          <span class="header-stat-label">Up</span>
                          <span class="header-stat-val">{g.uptime}</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </header>

          <nav class="tabs-wrap">{tabBar}</nav>
        </>
      )}

      {isCommand ? (
        <div class="cmd-split">
          <div class="cmd-main">{mainContent}</div>
          <RightSidebar
            services={config.services}
            status={status}
            sidebar={config.settings.sidebar}
            t={t}
            onRefresh={() => loadStatus(true)}
          />
        </div>
      ) : (
        mainContent
      )}

      {isCommand && (
        <nav class="cmd-bottom-nav" aria-label="Primary navigation">
          {sortedTabs.slice(0, 2).map((tb) => (
            <button key={tb.id} class={`cmd-bn-btn${activeTab === tb.id ? ' active' : ''}`} onClick={() => setActiveTab(tb.id)}>
              {tb.name}
            </button>
          ))}
          {hasDockerTab && (
            <button class={`cmd-bn-btn${activeTab === DOCKER_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(DOCKER_TAB_ID)}>
              {t.dockerTab || 'Docker'}
            </button>
          )}
          {qbitServices.length > 0 && (
            <button class={`cmd-bn-btn${activeTab === TORRENTS_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(TORRENTS_TAB_ID)}>
              {t.torrentsTab}
            </button>
          )}
          {config.settings.cleanupRules?.enabled && (
            <button class={`cmd-bn-btn${activeTab === CLEANUP_TAB_ID ? ' active' : ''}`} onClick={() => setActiveTab(CLEANUP_TAB_ID)}>
              {t.cleanupTab}
            </button>
          )}
        </nav>
      )}

      {settingsOpen && (
        <SettingsModal
          config={config}
          catalog={catalog}
          initialTab={settingsTab}
          onPreviewAppearance={applyAppearance}
          onClose={() => setSettingsOpen(false)}
          onSaved={(next) => {
            setConfig(next);
            applyAppearance(next.settings);
            if (next.tabs.length > 0 && activeTab !== TORRENTS_TAB_ID && activeTab !== CLEANUP_TAB_ID && activeTab !== DOCKER_TAB_ID && !next.tabs.some((t) => t.id === activeTab)) {
              setActiveTab(next.tabs[0].id);
            }
            loadStatus(true);
          }}
        />
      )}
    </div>
  );
}
