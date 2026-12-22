import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from './api';
import { QBitView } from './components/QBitView';
import { ServiceCard } from './components/ServiceCard';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import type { AppConfig, IntegrationMeta, StatusResponse } from './types';

const TORRENTS_TAB_ID = '__torrents__';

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
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('services');
  const [now, setNow] = useState(new Date());

  // Check auth status on load
  useEffect(() => {
    api.authStatus()
      .then((res) => {
        setPinEnabled(res.pinEnabled);
        setAuthenticated(res.authenticated);
      })
      .finally(() => setAuthReady(true));
  }, []);

  // Load config + catalog once authenticated
  useEffect(() => {
    if (!authenticated) return;
    Promise.all([api.getConfig(), api.catalog()]).then(([cfg, cat]) => {
      setConfig(cfg);
      setCatalog(cat);
      document.title = cfg.settings.title || 'Homelab Dashboard';
      document.body.dataset.theme = cfg.settings.theme || 'aurora';
      if (cfg.tabs.length > 0 && !activeTab) {
        setActiveTab(cfg.tabs[0].id);
      }
    });
  }, [authenticated]);

  // Poll status while authenticated and document visible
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
    const ms = Math.max(config.settings.statsIntervalSec || 15, 5) * 1000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadStatus(false);
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [authenticated, config?.settings.statsIntervalSec, config?.services.length]);

  // Clock tick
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

  const openSettings = (t: SettingsTab = 'services') => {
    setSettingsTab(t);
    setSettingsOpen(true);
  };

  if (!authReady) {
    return <div class="login-screen" style={{ color: 'var(--text-muted)' }}>Loading…</div>;
  }

  if (pinEnabled && !authenticated) {
    return (
      <div class="login-screen">
        <form class="login-card" onSubmit={handleLogin}>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
            <span class="brand-dot" />
            <h1 style={{ margin: 0, fontSize: 20 }}>Homelab Dashboard</h1>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Enter your PIN to unlock (stays signed in for 30 days)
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
            Unlock Dashboard
          </button>
        </form>
      </div>
    );
  }

  if (!config) {
    return <div class="login-screen" style={{ color: 'var(--text-muted)' }}>Loading configuration…</div>;
  }

  const locale = config.settings.locale || 'en-US';
  const timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });

  const currentGroups = config.groups
    .filter((g) => g.tabId === activeTab)
    .sort((a, b) => a.order - b.order);

  return (
    <div class="app-shell">
      {/* Header */}
      <header class="header-glass">
        <div class="header-left">
          <div class="brand-row">
            <div class="brand-title">
              <span class="brand-dot" />
              <span>{config.settings.title}</span>
            </div>
            <div class="header-actions">
              <div class="clock-block" style={{ marginRight: 6 }}>
                <div class="clock-time">{timeStr}</div>
                <div style={{ fontSize: 11 }}>{dateStr}</div>
              </div>
              <button class="btn btn-icon" title="Refresh now" onClick={() => loadStatus(true)}>↻</button>
              <button class="btn btn-icon" title="Settings" onClick={() => openSettings('services')}>⚙</button>
              {pinEnabled && (
                <button class="btn btn-icon" title="Lock dashboard" onClick={handleLogout}>⎋</button>
              )}
            </div>
          </div>

          {headerNodes.length > 0 && (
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
        </div>
      </header>

      {/* Pill Navigation Tabs */}
      <nav class="tabs-wrap">
        <div class="tabs-pill">
          {sortedTabs.map((t) => (
            <button
              key={t.id}
              class={`tab-btn${activeTab === t.id ? ' active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.name}
            </button>
          ))}
          {qbitServices.length > 0 && (
            <button
              class={`tab-btn${activeTab === TORRENTS_TAB_ID ? ' active' : ''}`}
              onClick={() => setActiveTab(TORRENTS_TAB_ID)}
            >
              Torrents
            </button>
          )}
        </div>
      </nav>

      {/* Main Content */}
      {activeTab === TORRENTS_TAB_ID ? (
        <QBitView
          qbitServices={qbitServices}
          initialServiceId={qbitTargetId}
          onOpenRules={() => openSettings('rules')}
        />
      ) : config.services.length === 0 ? (
        <div class="empty-state">
          <h2 style={{ margin: 0 }}>Welcome to {config.settings.title}</h2>
          <p style={{ margin: 0, maxWidth: 420, fontSize: 13.5, color: 'var(--text-muted)' }}>
            Everything is configured straight from the interface — no YAML editing required. Add your first service or integration to get started.
          </p>
          <button class="btn btn-primary" onClick={() => openSettings('services')}>
            + Add First Service
          </button>
        </div>
      ) : (
        currentGroups.map((group) => {
          const groupSvcs = config.services
            .filter((s) => s.enabled && s.tabId === activeTab && s.groupId === group.id)
            .sort((a, b) => a.order - b.order);
          if (groupSvcs.length === 0) return null;
          return (
            <section class="group-section" key={group.id}>
              <h2 class="group-title">{group.name}</h2>
              <div class="cards-grid" style={{ ['--cols' as string]: String(group.columns || 3) }}>
                {groupSvcs.map((svc) => (
                  <ServiceCard
                    key={svc.id}
                    service={svc}
                    status={status?.services[svc.id]}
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
        })
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          config={config}
          catalog={catalog}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          onSaved={(next) => {
            setConfig(next);
            document.title = next.settings.title || 'Homelab Dashboard';
            document.body.dataset.theme = next.settings.theme || 'aurora';
            if (next.tabs.length > 0 && activeTab !== TORRENTS_TAB_ID && !next.tabs.some((t) => t.id === activeTab)) {
              setActiveTab(next.tabs[0].id);
            }
            loadStatus(true);
          }}
        />
      )}
    </div>
  );
}
