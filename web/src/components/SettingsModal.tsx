import { useState } from 'preact/hooks';
import { api, uid } from '../api';
import { getDict, resolveLang } from '../i18n';
import type {
  AppConfig,
  CardStyle,
  CleanupRule,
  CleanupRulesConfig,
  Density,
  FontScale,
  HeaderStyle,
  IconSize,
  IntegrationMeta,
  Lang,
  LayoutMode,
  PlexLibrary,
  RadiusStyle,
  Service,
  Settings,
  ThemeId,
  TrackerRule,
} from '../types';

export type SettingsTab = 'appearance' | 'services' | 'rules' | 'cleanup' | 'layout' | 'general' | 'backup';

interface Props {
  config: AppConfig;
  catalog: IntegrationMeta[];
  initialTab?: SettingsTab;
  onPreviewAppearance: (s: Settings) => void;
  onClose: () => void;
  onSaved: (cfg: AppConfig) => void;
}

const COLORS = ['slate', 'indigo', 'violet', 'blue', 'sky', 'cyan', 'teal', 'green', 'yellow', 'amber', 'orange', 'pink'];

const THEMES: { id: ThemeId; name: string; desc: string; swatches: [string, string, string] }[] = [
  { id: 'obsidian', name: 'Obsidian', desc: 'Carbon slate · cyan/emerald', swatches: ['#09090b', '#22d3ee', '#34d399'] },
  { id: 'aurora', name: 'Aurora', desc: 'Deep navy · indigo/teal glass', swatches: ['#0b1020', '#818cf8', '#2dd4bf'] },
  { id: 'nordic', name: 'Nordic', desc: 'Frost slate · crisp sky', swatches: ['#0d1526', '#38bdf8', '#818cf8'] },
  { id: 'bento', name: 'Bento', desc: 'Warm matte · amber/terracotta', swatches: ['#121110', '#f59e0b', '#fb923c'] },
  { id: 'terminal', name: 'Terminal', desc: 'Phosphor green · mono accents', swatches: ['#050907', '#34d399', '#10b981'] },
  { id: 'daylight', name: 'Daylight', desc: 'Clean light · crisp white cards', swatches: ['#f1f5f9', '#0284c7', '#059669'] },
];

const ACCENT_PRESETS = ['', '#22d3ee', '#38bdf8', '#818cf8', '#a78bfa', '#34d399', '#f59e0b', '#fb7185'];

export function SettingsModal({ config, catalog, initialTab = 'services', onPreviewAppearance, onClose, onSaved }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<AppConfig>(() => JSON.parse(JSON.stringify(config)));
  const [editingSvc, setEditingSvc] = useState<Service | null>(null);
  const [pickingCatalog, setPickingCatalog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [plexLibs, setPlexLibs] = useState<PlexLibrary[]>([]);

  const t = getDict(resolveLang(draft.settings.lang, draft.settings.locale));

  const updateSettings = (patch: Partial<Settings>, preview = false) => {
    setDraft((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      if (preview) onPreviewAppearance(nextSettings);
      return { ...prev, settings: nextSettings };
    });
  };

  const handleClose = () => {
    onPreviewAppearance(config.settings);
    onClose();
  };

  const saveAll = async () => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const saved = await api.saveConfig(draft);
      setDraft(JSON.parse(JSON.stringify(saved)));
      onSaved(saved);
      setMsg(getDict(resolveLang(saved.settings.lang, saved.settings.locale)).saved);
    } catch (e) {
      setErr((e as Error).message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const addServiceFromMeta = (meta: IntegrationMeta) => {
    const firstTab = draft.tabs[0]?.id || 'media';
    const firstGroup = draft.groups.find((g) => g.tabId === firstTab)?.id || draft.groups[0]?.id || '';
    const svc: Service = {
      id: uid('svc'),
      name: meta.label,
      description: meta.description,
      url: '',
      pingHost: '',
      icon: meta.defaultIcon,
      color: meta.defaultColor,
      tabId: firstTab,
      groupId: firstGroup,
      order: draft.services.length,
      enabled: true,
      type: meta.type,
      showInHeader: meta.type === 'glances',
      highlight: meta.type === 'plex',
      options: {},
    };
    setPickingCatalog(false);
    setEditingSvc(svc);
  };

  const commitService = () => {
    if (!editingSvc) return;
    setDraft((prev) => {
      const idx = prev.services.findIndex((s) => s.id === editingSvc.id);
      const services = [...prev.services];
      if (idx >= 0) services[idx] = editingSvc;
      else services.push(editingSvc);
      return { ...prev, services };
    });
    setEditingSvc(null);
  };

  const moveItem = <T extends { order: number }>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    return copy.map((item, i) => ({ ...item, order: i }));
  };

  const updateRule = (patch: Partial<AppConfig['settings']['qbittorrentRules']>) => {
    updateSettings({ qbittorrentRules: { ...draft.settings.qbittorrentRules, ...patch } });
  };

  const cleanupCfg: CleanupRulesConfig = draft.settings.cleanupRules || {
    enabled: false,
    useTautulliHistory: true,
    cacheMinutes: 15,
    rules: [],
    exclusions: [],
  };

  const updateCleanup = (patch: Partial<CleanupRulesConfig>) => {
    updateSettings({ cleanupRules: { ...cleanupCfg, ...patch } });
  };

  const addCleanupRule = () => {
    const firstLib = plexLibs[0];
    const next: CleanupRule = {
      id: uid('clr'),
      name: firstLib ? firstLib.title : 'New Rule',
      enabled: true,
      libraryId: firstLib ? firstLib.id : '',
      mediaType: firstLib ? firstLib.type : 'movie',
      minUnwatchedAddedDays: 60,
      minDaysSinceLastView: 90,
      requireNoNewEpDays: firstLib?.type === 'show' ? 90 : 0,
      watchScope: 'any_user',
      respectShowAddedDate: false,
      protectMonitored: false,
      arrServiceId: '',
    };
    updateCleanup({ rules: [...cleanupCfg.rules, next] });
  };

  const loadPlexLibraries = async () => {
    setErr('');
    try {
      const res = await api.cleanupLibraries();
      setPlexLibs(res.libraries || []);
    } catch (e) {
      setErr((e as Error).message || 'Could not load Plex libraries');
    }
  };

  const arrServices = draft.services.filter((s) => s.enabled && (s.type === 'radarr' || s.type === 'sonarr'));

  const addTrackerRule = () => {
    const next: TrackerRule = { name: 'New Tracker', hosts: [], minRatio: 1.0, minSeedDays: 10, mode: 'any' };
    updateRule({ trackerRules: [...draft.settings.qbittorrentRules.trackerRules, next] });
  };

  const handleImport = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    setErr('');
    try {
      const parsed = JSON.parse(await file.text()) as AppConfig;
      const saved = await api.importConfig(parsed);
      setDraft(JSON.parse(JSON.stringify(saved)));
      onSaved(saved);
      setMsg(t.importOk);
    } catch (ex) {
      setErr((ex as Error).message || 'Invalid JSON file');
    }
  };

  const currentMeta = editingSvc ? catalog.find((m) => m.type === editingSvc.type) : undefined;

  return (
    <div class="modal-backdrop" onClick={handleClose}>
      <div class="modal-box" onClick={(e) => e.stopPropagation()}>
        <div class="modal-head">
          <h2>{t.settingsTitle}</h2>
          <button class="btn btn-ghost btn-sm" onClick={handleClose}>✕</button>
        </div>

        <div class="modal-tabs-wrap">
          <div class="tabs-pill">
            {([
              ['appearance', t.tabAppearance],
              ['services', t.tabServices],
              ['rules', t.tabRules],
              ['cleanup', t.tabCleanup],
              ['layout', t.tabLayout],
              ['general', t.tabGeneral],
              ['backup', t.tabBackup],
            ] as [SettingsTab, string][]).map(([k, lbl]) => (
              <button
                key={k}
                class={`tab-btn${tab === k ? ' active' : ''}`}
                onClick={() => { setTab(k); setEditingSvc(null); setPickingCatalog(false); }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div class="modal-body">
          {err && <div class="card-err">{err}</div>}
          {msg && <div style={{ fontSize: 12.5, color: 'var(--green)' }}>{msg}</div>}

          {/* ===== Appearance ===== */}
          {tab === 'appearance' && (
            <>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t.previewHint}</div>
              <div class="field">
                <label>{t.themeLabel}</label>
                <div class="theme-grid">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      class={`theme-card${draft.settings.theme === th.id ? ' selected' : ''}`}
                      onClick={() => updateSettings({ theme: th.id }, true)}
                    >
                      <div class="theme-swatches">
                        {th.swatches.map((sw) => (
                          <span key={sw} class="theme-swatch" style={{ background: sw }} />
                        ))}
                      </div>
                      <strong style={{ fontSize: 13 }}>{th.name}</strong>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{th.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div class="field">
                <label>{t.accentLabel}</label>
                <div class="accent-row">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex || 'auto'}
                      title={hex || 'Theme default'}
                      class={`accent-dot${(draft.settings.accent || '') === hex ? ' selected' : ''}`}
                      style={{ background: hex || 'linear-gradient(135deg, #22d3ee, #818cf8)' }}
                      onClick={() => updateSettings({ accent: hex }, true)}
                    />
                  ))}
                  <input
                    type="color"
                    value={draft.settings.accent || '#22d3ee'}
                    onInput={(e) => updateSettings({ accent: (e.target as HTMLInputElement).value }, true)}
                    style={{ width: 32, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                  {draft.settings.accent && (
                    <button class="btn btn-sm btn-ghost" onClick={() => updateSettings({ accent: '' }, true)}>{t.reset}</button>
                  )}
                </div>
              </div>

              <div class="form-grid">
                <div class="field">
                  <label>{t.layoutMode}</label>
                  <select class="select" value={draft.settings.layoutMode || 'classic'} onChange={(e) => updateSettings({ layoutMode: (e.target as HTMLSelectElement).value as LayoutMode }, true)}>
                    <option value="classic">{t.layoutClassic}</option>
                    <option value="tiles">{t.layoutTiles}</option>
                    <option value="command">{t.layoutCommand}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.cardStyle}</label>
                  <select class="select" value={draft.settings.cardStyle || 'glass'} onChange={(e) => updateSettings({ cardStyle: (e.target as HTMLSelectElement).value as CardStyle }, true)}>
                    <option value="glass">{t.styleGlass}</option>
                    <option value="solid">{t.styleSolid}</option>
                    <option value="minimal">{t.styleMinimal}</option>
                    <option value="bento">{t.styleBento}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.density}</label>
                  <select class="select" value={draft.settings.density || 'comfortable'} onChange={(e) => updateSettings({ density: (e.target as HTMLSelectElement).value as Density }, true)}>
                    <option value="compact">{t.densityCompact}</option>
                    <option value="comfortable">{t.densityComfortable}</option>
                    <option value="spacious">{t.densitySpacious}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.fontSizeLabel}</label>
                  <select class="select" value={draft.settings.fontScale || 'md'} onChange={(e) => updateSettings({ fontScale: (e.target as HTMLSelectElement).value as FontScale }, true)}>
                    <option value="sm">{t.sizeSm} (90%)</option>
                    <option value="md">{t.sizeMd} (100%)</option>
                    <option value="lg">{t.sizeLg} (112%)</option>
                    <option value="xl">{t.sizeXl} (124%)</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.iconSizeLabel}</label>
                  <select class="select" value={draft.settings.iconSize || 'md'} onChange={(e) => updateSettings({ iconSize: (e.target as HTMLSelectElement).value as IconSize }, true)}>
                    <option value="sm">{t.sizeSm}</option>
                    <option value="md">{t.sizeMd}</option>
                    <option value="lg">{t.sizeLg}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.cornerRadius}</label>
                  <select class="select" value={draft.settings.radius || 'rounded'} onChange={(e) => updateSettings({ radius: (e.target as HTMLSelectElement).value as RadiusStyle }, true)}>
                    <option value="sharp">{t.radiusSharp}</option>
                    <option value="rounded">{t.radiusRounded}</option>
                    <option value="pill">{t.radiusPill}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.headerLayout}</label>
                  <select class="select" value={draft.settings.headerStyle || 'full'} onChange={(e) => updateSettings({ headerStyle: (e.target as HTMLSelectElement).value as HeaderStyle }, true)}>
                    <option value="full">{t.headerFull}</option>
                    <option value="compact">{t.headerCompact}</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, paddingTop: 4 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showPingMs !== false} onChange={(e) => updateSettings({ showPingMs: (e.target as HTMLInputElement).checked }, true)} />
                  {t.showPingMs}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showDescriptions !== false} onChange={(e) => updateSettings({ showDescriptions: (e.target as HTMLInputElement).checked }, true)} />
                  {t.showDescriptions}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showGlow !== false} onChange={(e) => updateSettings({ showGlow: (e.target as HTMLInputElement).checked }, true)} />
                  {t.showGlow}
                </label>
              </div>

              <div class="field" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <label>{t.sidebarTitle}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={draft.settings.sidebar?.showNowPlaying !== false} onChange={(e) => updateSettings({ sidebar: { ...draft.settings.sidebar, showNowPlaying: (e.target as HTMLInputElement).checked } }, true)} />
                    {t.sbNowPlaying}
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={draft.settings.sidebar?.hideEmptyStream === true} onChange={(e) => updateSettings({ sidebar: { ...draft.settings.sidebar, hideEmptyStream: (e.target as HTMLInputElement).checked } }, true)} />
                    {t.sbHideEmpty}
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={draft.settings.sidebar?.showDisks !== false} onChange={(e) => updateSettings({ sidebar: { ...draft.settings.sidebar, showDisks: (e.target as HTMLInputElement).checked } }, true)} />
                    {t.sbDisks}
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={draft.settings.sidebar?.showActions !== false} onChange={(e) => updateSettings({ sidebar: { ...draft.settings.sidebar, showActions: (e.target as HTMLInputElement).checked } }, true)} />
                    {t.sbActions}
                  </label>
                </div>
              </div>

              <div class="field" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ margin: 0 }}>{t.customThemeTitle}</label>
                  {draft.settings.customTheme && Object.values(draft.settings.customTheme).some(Boolean) && (
                    <button class="btn btn-sm btn-ghost" onClick={() => updateSettings({ customTheme: {} }, true)}>{t.reset}</button>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                  {([
                    ['bg', t.ctBg, '#090a0c'],
                    ['surface', t.ctSurface, '#111317'],
                    ['accent', t.ctAccent, '#2dd4bf'],
                    ['accent2', t.ctAccent2, '#34d399'],
                    ['text', t.ctText, '#f4f4f5'],
                  ] as const).map(([key, lbl, fallback]) => (
                    <label key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 9px', borderRadius: 10, background: 'var(--surface-deep)', border: '1px solid var(--border)', fontSize: 11.5, cursor: 'pointer' }}>
                      <span>{lbl}</span>
                      <input
                        type="color"
                        value={draft.settings.customTheme?.[key] || fallback}
                        onInput={(e) => updateSettings({ customTheme: { ...draft.settings.customTheme, [key]: (e.target as HTMLInputElement).value } }, true)}
                        style={{ width: 22, height: 22, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ===== Services ===== */}
          {tab === 'services' && !pickingCatalog && !editingSvc && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {t.configuredServices(draft.services.length)}
                </span>
                <button class="btn btn-primary btn-sm" onClick={() => setPickingCatalog(true)}>{t.addServiceBtn}</button>
              </div>
              {draft.services.map((svc, idx) => (
                <div class="settings-row" key={svc.id}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {svc.name} <span class="mini-tag" style={{ fontSize: 10.5, fontWeight: 500 }}>{svc.type}</span>
                      {!svc.enabled && <span class="mini-tag" style={{ color: 'var(--amber)' }}>{t.disabled}</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {svc.url || t.noUrl}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, services: moveItem(p.services, idx, -1) }))}>↑</button>
                    <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, services: moveItem(p.services, idx, 1) }))}>↓</button>
                    <button class="btn btn-sm" onClick={() => setEditingSvc({ ...svc, options: { ...svc.options } })}>{t.edit}</button>
                    <button class="btn btn-sm btn-danger" onClick={() => setDraft((p) => ({ ...p, services: p.services.filter((s) => s.id !== svc.id) }))}>✕</button>
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'services' && pickingCatalog && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.chooseIntegration}</strong>
                <button class="btn btn-sm" onClick={() => setPickingCatalog(false)}>{t.back}</button>
              </div>
              <div class="catalog-grid">
                {catalog.map((m) => (
                  <button key={m.type} class="catalog-item" onClick={() => addServiceFromMeta(m)}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.label}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--accent-b)' }}>{m.category}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{m.description}</div>
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === 'services' && editingSvc && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.configureSvc} {currentMeta?.label || editingSvc.type}</strong>
                <button class="btn btn-sm" onClick={() => setEditingSvc(null)}>{t.back}</button>
              </div>
              <div class="form-grid">
                <div class="field">
                  <label>{t.name}</label>
                  <input class="input" value={editingSvc.name} onInput={(e) => setEditingSvc({ ...editingSvc, name: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>{t.description}</label>
                  <input class="input" value={editingSvc.description || ''} onInput={(e) => setEditingSvc({ ...editingSvc, description: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>{t.openUrl}</label>
                  <input class="input" placeholder="http://192.168.x.x:port" value={editingSvc.url} onInput={(e) => setEditingSvc({ ...editingSvc, url: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>{t.pingHost}</label>
                  <input class="input" placeholder={t.defaultsToUrl} value={editingSvc.pingHost || ''} onInput={(e) => setEditingSvc({ ...editingSvc, pingHost: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>{t.tabLabel}</label>
                  <select class="select" value={editingSvc.tabId} onChange={(e) => {
                    const tabId = (e.target as HTMLSelectElement).value;
                    const firstGroup = draft.groups.find((g) => g.tabId === tabId)?.id || '';
                    setEditingSvc({ ...editingSvc, tabId, groupId: firstGroup });
                  }}>
                    {draft.tabs.map((tb) => <option key={tb.id} value={tb.id}>{tb.name}</option>)}
                  </select>
                </div>
                <div class="field">
                  <label>{t.groupLabel}</label>
                  <select class="select" value={editingSvc.groupId} onChange={(e) => setEditingSvc({ ...editingSvc, groupId: (e.target as HTMLSelectElement).value })}>
                    {draft.groups.filter((g) => g.tabId === editingSvc.tabId).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
                <div class="field">
                  <label>{t.accentColor}</label>
                  <select class="select" value={editingSvc.color || 'slate'} onChange={(e) => setEditingSvc({ ...editingSvc, color: (e.target as HTMLSelectElement).value })}>
                    {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div class="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap', paddingTop: 18 }}>
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={editingSvc.enabled} onChange={(e) => setEditingSvc({ ...editingSvc, enabled: (e.target as HTMLInputElement).checked })} />
                    {t.enabled}
                  </label>
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!editingSvc.highlight} onChange={(e) => setEditingSvc({ ...editingSvc, highlight: (e.target as HTMLInputElement).checked })} />
                    {t.highlightLbl}
                  </label>
                  {editingSvc.type === 'glances' && (
                    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!editingSvc.showInHeader} onChange={(e) => setEditingSvc({ ...editingSvc, showInHeader: (e.target as HTMLInputElement).checked })} />
                      {t.showInHeader}
                    </label>
                  )}
                </div>
                <div class="field full" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface-deep)', border: '1px solid var(--border)' }}>
                  <label style={{ marginBottom: 4 }}>{t.cardDisplay}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                      <input type="checkbox" checked={editingSvc.options.showPing !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showPing: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                      {t.dispPing}
                    </label>
                    {editingSvc.type !== 'link' && editingSvc.type !== 'glances' && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showMetrics !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showMetrics: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        {t.dispMetrics}
                      </label>
                    )}
                    {(editingSvc.type === 'plex' || editingSvc.type === 'tautulli') && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showStreams !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showStreams: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        {t.dispStreams}
                      </label>
                    )}
                    {(editingSvc.type === 'adguard' || editingSvc.type === 'qbittorrent') && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showActions !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showActions: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        {t.dispActions}
                      </label>
                    )}
                  </div>
                </div>
                {currentMeta?.fields.map((f) => {
                  const isSecretSet = f.secret && editingSvc.hasSecrets?.[f.key] && !editingSvc.options[f.key];
                  return (
                    <div class={`field${f.key === 'mappings' ? ' full' : ''}`} key={f.key}>
                      <label>
                        {f.label}
                        {isSecretSet && <span style={{ color: 'var(--green)', marginLeft: 6 }}>{t.savedTag}</span>}
                      </label>
                      {f.kind === 'select' ? (
                        <select class="select" value={editingSvc.options[f.key] || f.options?.[0]?.value || ''} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLSelectElement).value } })}>
                          {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : f.key === 'mappings' ? (
                        <textarea class="textarea" rows={4} placeholder={f.placeholder} value={editingSvc.options[f.key] || ''} onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLTextAreaElement).value } })} />
                      ) : (
                        <input class="input" type={f.secret ? 'password' : 'text'} placeholder={isSecretSet ? '••••••••' : f.placeholder} value={editingSvc.options[f.key] || ''} onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLInputElement).value } })} />
                      )}
                      {f.help && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.help}</span>}
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button class="btn" onClick={() => setEditingSvc(null)}>{t.cancel}</button>
                <button class="btn btn-primary" onClick={commitService}>{t.applyService}</button>
              </div>
            </>
          )}

          {/* ===== qBittorrent Rules ===== */}
          {tab === 'rules' && (
            <>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t.rulesNote}</div>
              <div class="form-grid">
                <div class="field">
                  <label>{t.defaultMinRatio}</label>
                  <input class="input" type="number" step="0.1" min="0" value={draft.settings.qbittorrentRules.minRatio} onInput={(e) => updateRule({ minRatio: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                </div>
                <div class="field">
                  <label>{t.defaultMinSeed}</label>
                  <input class="input" type="number" step="1" min="0" value={draft.settings.qbittorrentRules.minSeedDays} onInput={(e) => updateRule({ minSeedDays: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                </div>
                <div class="field">
                  <label>{t.ruleMode}</label>
                  <select class="select" value={draft.settings.qbittorrentRules.mode} onChange={(e) => updateRule({ mode: (e.target as HTMLSelectElement).value as 'any' | 'all' })}>
                    <option value="any">{t.modeAny}</option>
                    <option value="all">{t.modeAll}</option>
                  </select>
                </div>
                <div class="field">
                  <label>{t.warnThreshold}</label>
                  <input class="input" type="number" min="10" max="99" value={draft.settings.qbittorrentRules.warnProgressPct} onInput={(e) => updateRule({ warnProgressPct: parseFloat((e.target as HTMLInputElement).value) || 70 })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.trackerAliases}</strong>
                <button class="btn btn-sm btn-primary" onClick={addTrackerRule}>{t.addTrackerRule}</button>
              </div>
              {draft.settings.qbittorrentRules.trackerRules.map((tr, i) => (
                <div key={i} class="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div class="form-grid">
                    <div class="field">
                      <label>{t.displayAlias}</label>
                      <input class="input" value={tr.name} onInput={(e) => {
                        const next = [...draft.settings.qbittorrentRules.trackerRules];
                        next[i] = { ...tr, name: (e.target as HTMLInputElement).value };
                        updateRule({ trackerRules: next });
                      }} />
                    </div>
                    <div class="field">
                      <label>{t.trackerHosts}</label>
                      <input class="input" placeholder="tracker.one.org, tracker.two.org" value={tr.hosts.join(', ')} onInput={(e) => {
                        const next = [...draft.settings.qbittorrentRules.trackerRules];
                        next[i] = { ...tr, hosts: (e.target as HTMLInputElement).value.split(',').map((h) => h.trim()).filter(Boolean) };
                        updateRule({ trackerRules: next });
                      }} />
                    </div>
                    <div class="field">
                      <label>{t.minRatioDays}</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input class="input" type="number" step="0.1" min="0" style={{ width: '50%' }} value={tr.minRatio} onInput={(e) => {
                          const next = [...draft.settings.qbittorrentRules.trackerRules];
                          next[i] = { ...tr, minRatio: parseFloat((e.target as HTMLInputElement).value) || 0 };
                          updateRule({ trackerRules: next });
                        }} />
                        <input class="input" type="number" step="1" min="0" style={{ width: '50%' }} value={tr.minSeedDays} onInput={(e) => {
                          const next = [...draft.settings.qbittorrentRules.trackerRules];
                          next[i] = { ...tr, minSeedDays: parseFloat((e.target as HTMLInputElement).value) || 0 };
                          updateRule({ trackerRules: next });
                        }} />
                      </div>
                    </div>
                    <div class="field">
                      <label>{t.modeLabel}</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select class="select" style={{ flex: 1 }} value={tr.mode} onChange={(e) => {
                          const next = [...draft.settings.qbittorrentRules.trackerRules];
                          next[i] = { ...tr, mode: (e.target as HTMLSelectElement).value as 'any' | 'all' };
                          updateRule({ trackerRules: next });
                        }}>
                          <option value="any">{t.ratioOrDays}</option>
                          <option value="all">{t.ratioAndDays}</option>
                        </select>
                        <button class="btn btn-sm btn-danger" onClick={() => updateRule({ trackerRules: draft.settings.qbittorrentRules.trackerRules.filter((_, idx) => idx !== i) })}>✕</button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* ===== Cleanup Rules ===== */}
          {tab === 'cleanup' && (
            <>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t.cleanupSettingsNote}</div>
              <div class="form-grid">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={cleanupCfg.enabled} onChange={(e) => updateCleanup({ enabled: (e.target as HTMLInputElement).checked })} />
                  <span>{t.cleanupEnableLbl}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={cleanupCfg.useTautulliHistory} onChange={(e) => updateCleanup({ useTautulliHistory: (e.target as HTMLInputElement).checked })} />
                  <span>{t.cleanupUseTautulliLbl}</span>
                </label>
                <div class="field">
                  <label>{t.cleanupCacheMinLbl}</label>
                  <input class="input" type="number" min="1" max="1440" value={cleanupCfg.cacheMinutes} onInput={(e) => updateCleanup({ cacheMinutes: parseInt((e.target as HTMLInputElement).value, 10) || 15 })} />
                </div>
                <div class="field" style={{ justifyContent: 'flex-end' }}>
                  <button class="btn btn-sm" type="button" onClick={loadPlexLibraries}>{t.cleanupLoadLibs}</button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.cleanupRulesHeading}</strong>
                <button class="btn btn-sm btn-primary" onClick={addCleanupRule}>{t.cleanupAddRule}</button>
              </div>

              {cleanupCfg.rules.map((r, i) => {
                const patchRule = (patch: Partial<CleanupRule>) => {
                  const next = [...cleanupCfg.rules];
                  next[i] = { ...r, ...patch };
                  updateCleanup({ rules: next });
                };
                return (
                  <div key={r.id} class="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                    <div class="form-grid">
                      <div class="field">
                        <label>{t.name}</label>
                        <input class="input" value={r.name} onInput={(e) => patchRule({ name: (e.target as HTMLInputElement).value })} />
                      </div>
                      <div class="field">
                        <label>{t.cleanupLibraryLbl}</label>
                        {plexLibs.length > 0 ? (
                          <select class="select" value={r.libraryId} onChange={(e) => {
                            const id = (e.target as HTMLSelectElement).value;
                            const found = plexLibs.find((l) => l.id === id);
                            patchRule({ libraryId: id, ...(found ? { mediaType: found.type } : {}) });
                          }}>
                            <option value="">—</option>
                            {plexLibs.map((l) => (
                              <option key={l.id} value={l.id}>{l.title} ({l.type})</option>
                            ))}
                          </select>
                        ) : (
                          <input class="input" placeholder="1" value={r.libraryId} onInput={(e) => patchRule({ libraryId: (e.target as HTMLInputElement).value })} />
                        )}
                      </div>
                      <div class="field">
                        <label>{t.cleanupMediaTypeLbl}</label>
                        <select class="select" value={r.mediaType} onChange={(e) => patchRule({ mediaType: (e.target as HTMLSelectElement).value as 'movie' | 'show' })}>
                          <option value="movie">{t.cleanupTypeMovie}</option>
                          <option value="show">{t.cleanupTypeShow}</option>
                        </select>
                      </div>
                      <div class="field">
                        <label>{t.cleanupArrLinkLbl}</label>
                        <select class="select" value={r.arrServiceId || ''} onChange={(e) => patchRule({ arrServiceId: (e.target as HTMLSelectElement).value })}>
                          <option value="">{t.cleanupArrAuto}</option>
                          {arrServices.map((s) => (
                            <option key={s.id} value={s.id}>{s.name} ({s.type})</option>
                          ))}
                        </select>
                      </div>
                      <div class="field">
                        <label>{t.cleanupUnwatchedDaysLbl}</label>
                        <input class="input" type="number" min="0" value={r.minUnwatchedAddedDays} onInput={(e) => patchRule({ minUnwatchedAddedDays: parseInt((e.target as HTMLInputElement).value, 10) || 0 })} />
                      </div>
                      <div class="field">
                        <label>{t.cleanupStaleDaysLbl}</label>
                        <input class="input" type="number" min="0" value={r.minDaysSinceLastView} onInput={(e) => patchRule({ minDaysSinceLastView: parseInt((e.target as HTMLInputElement).value, 10) || 0 })} />
                      </div>
                      {r.mediaType === 'show' && (
                        <div class="field">
                          <label>{t.cleanupNoNewEpDaysLbl}</label>
                          <input class="input" type="number" min="0" value={r.requireNoNewEpDays} onInput={(e) => patchRule({ requireNoNewEpDays: parseInt((e.target as HTMLInputElement).value, 10) || 0 })} />
                        </div>
                      )}
                      <div class="field">
                        <label>{t.cleanupWatchScopeLbl}</label>
                        <select class="select" value={r.watchScope} onChange={(e) => patchRule({ watchScope: (e.target as HTMLSelectElement).value as 'any_user' | 'owner' })}>
                          <option value="any_user">{t.cleanupScopeAny}</option>
                          <option value="owner">{t.cleanupScopeOwner}</option>
                        </select>
                      </div>
                      <div class="field">
                        <label>{t.cleanupMinMaxGBLbl}</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input class="input" type="number" min="0" step="1" placeholder={t.minGB} style={{ width: '50%' }} value={r.minSizeGB || ''} onInput={(e) => patchRule({ minSizeGB: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                          <input class="input" type="number" min="0" step="1" placeholder={t.maxGB} style={{ width: '50%' }} value={r.maxSizeGB || ''} onInput={(e) => patchRule({ maxSizeGB: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={r.enabled} onChange={(e) => patchRule({ enabled: (e.target as HTMLInputElement).checked })} />
                          <span>{t.enabled}</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={r.protectMonitored} onChange={(e) => patchRule({ protectMonitored: (e.target as HTMLInputElement).checked })} />
                          <span>{t.cleanupProtectMonitored}</span>
                        </label>
                        {r.mediaType === 'show' && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                            <input type="checkbox" checked={r.respectShowAddedDate} onChange={(e) => patchRule({ respectShowAddedDate: (e.target as HTMLInputElement).checked })} />
                            <span>{t.cleanupRespectShowAdded}</span>
                          </label>
                        )}
                      </div>
                      <button class="btn btn-sm btn-danger" onClick={() => updateCleanup({ rules: cleanupCfg.rules.filter((_, idx) => idx !== i) })}>✕</button>
                    </div>
                  </div>
                );
              })}

              <div style={{ marginTop: 8 }}>
                <strong>{t.cleanupExclusionsHeading}</strong>
              </div>
              {cleanupCfg.exclusions.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t.cleanupNoExclusions}</div>
              ) : (
                cleanupCfg.exclusions.map((ex, i) => (
                  <div key={`${ex.mediaServerId}-${ex.ruleId || 'global'}-${i}`} class="settings-row">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{ex.title || ex.mediaServerId}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ex.mediaType} · ID {ex.mediaServerId}{ex.ruleId ? ` · ${ex.ruleId}` : ' · global'}
                      </div>
                    </div>
                    <button class="btn btn-sm" onClick={() => updateCleanup({ exclusions: cleanupCfg.exclusions.filter((_, idx) => idx !== i) })}>
                      {t.cleanupRestoreBtn}
                    </button>
                  </div>
                ))
              )}
            </>
          )}

          {/* ===== Tabs & Groups ===== */}
          {tab === 'layout' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.tabsHeading}</strong>
                <button class="btn btn-sm btn-primary" onClick={() => setDraft((p) => ({ ...p, tabs: [...p.tabs, { id: uid('tab'), name: 'New Tab', order: p.tabs.length }] }))}>{t.addTab}</button>
              </div>
              {draft.tabs.map((tb, idx) => (
                <div class="settings-row" key={tb.id}>
                  <input class="input" style={{ flex: 1 }} value={tb.name} onInput={(e) => {
                    const tabs = [...draft.tabs];
                    tabs[idx] = { ...tb, name: (e.target as HTMLInputElement).value };
                    setDraft({ ...draft, tabs });
                  }} />
                  <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, tabs: moveItem(p.tabs, idx, -1) }))}>↑</button>
                  <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, tabs: moveItem(p.tabs, idx, 1) }))}>↓</button>
                  <button class="btn btn-sm btn-danger" onClick={() => setDraft((p) => ({ ...p, tabs: p.tabs.filter((x) => x.id !== tb.id) }))}>✕</button>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <strong>{t.groupsHeading}</strong>
                <button class="btn btn-sm btn-primary" onClick={() => setDraft((p) => ({ ...p, groups: [...p.groups, { id: uid('grp'), tabId: p.tabs[0]?.id || '', name: 'New Group', columns: 3, order: p.groups.length }] }))}>{t.addGroup}</button>
              </div>
              {draft.groups.map((g, idx) => (
                <div class="settings-row" key={g.id} style={{ flexWrap: 'wrap' }}>
                  <input class="input" style={{ flex: '1 1 160px' }} value={g.name} onInput={(e) => {
                    const groups = [...draft.groups];
                    groups[idx] = { ...g, name: (e.target as HTMLInputElement).value };
                    setDraft({ ...draft, groups });
                  }} />
                  <select class="select" value={g.tabId} onChange={(e) => {
                    const groups = [...draft.groups];
                    groups[idx] = { ...g, tabId: (e.target as HTMLSelectElement).value };
                    setDraft({ ...draft, groups });
                  }}>
                    {draft.tabs.map((tb) => <option key={tb.id} value={tb.id}>{tb.name}</option>)}
                  </select>
                  <select class="select" value={String(g.columns)} onChange={(e) => {
                    const groups = [...draft.groups];
                    groups[idx] = { ...g, columns: parseInt((e.target as HTMLSelectElement).value, 10) || 3 };
                    setDraft({ ...draft, groups });
                  }}>
                    <option value="2">2 cols</option>
                    <option value="3">3 cols</option>
                    <option value="4">4 cols</option>
                  </select>
                  <button class="btn btn-sm btn-danger" onClick={() => setDraft((p) => ({ ...p, groups: p.groups.filter((x) => x.id !== g.id) }))}>✕</button>
                </div>
              ))}
            </>
          )}

          {/* ===== General ===== */}
          {tab === 'general' && (
            <div class="form-grid">
              <div class="field">
                <label>{t.dashboardTitle}</label>
                <input class="input" value={draft.settings.title} onInput={(e) => updateSettings({ title: (e.target as HTMLInputElement).value })} />
              </div>
              <div class="field">
                <label>{t.language}</label>
                <select class="select" value={resolveLang(draft.settings.lang, draft.settings.locale)} onChange={(e) => updateSettings({ lang: (e.target as HTMLSelectElement).value as Lang }, true)}>
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div class="field">
                <label>{t.clockLocale}</label>
                <input class="input" placeholder="es-CL or en-US" value={draft.settings.locale} onInput={(e) => updateSettings({ locale: (e.target as HTMLInputElement).value })} />
              </div>
              <div class="field">
                <label>{t.statsInterval}</label>
                <input class="input" type="number" min="5" value={draft.settings.statsIntervalSec} onInput={(e) => updateSettings({ statsIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 15 })} />
              </div>
              <div class="field">
                <label>{t.pingInterval}</label>
                <input class="input" type="number" min="10" value={draft.settings.pingIntervalSec} onInput={(e) => updateSettings({ pingIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 30 })} />
              </div>
            </div>
          )}

          {/* ===== Backup ===== */}
          {tab === 'backup' && (
            <>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t.backupDesc}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a class="btn btn-primary" href="/api/config/export" download="luma-config.json">{t.exportBtn}</a>
                <label class="btn" style={{ cursor: 'pointer' }}>
                  {t.importBtn}
                  <input type="file" accept="application/json" onChange={handleImport} style={{ display: 'none' }} />
                </label>
              </div>
            </>
          )}
        </div>

        <div class="modal-footer">
          <button class="btn" onClick={handleClose}>{t.close}</button>
          <button class="btn btn-primary" disabled={saving} onClick={saveAll}>
            {saving ? t.saving : t.save}
          </button>
        </div>
      </div>
    </div>
  );
}
