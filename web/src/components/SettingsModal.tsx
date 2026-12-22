import { useState } from 'preact/hooks';
import { api, uid } from '../api';
import type {
  AppConfig,
  CardStyle,
  Density,
  HeaderStyle,
  IntegrationMeta,
  RadiusStyle,
  Service,
  Settings,
  ThemeId,
  TrackerRule,
} from '../types';

export type SettingsTab = 'appearance' | 'services' | 'rules' | 'layout' | 'general' | 'backup';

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
      setMsg('Saved! Changes applied.');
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
      setMsg('Config imported successfully (secrets stripped for safety).');
    } catch (ex) {
      setErr((ex as Error).message || 'Invalid JSON file');
    }
  };

  const currentMeta = editingSvc ? catalog.find((m) => m.type === editingSvc.type) : undefined;

  return (
    <div class="modal-backdrop" onClick={handleClose}>
      <div class="modal-box" onClick={(e) => e.stopPropagation()}>
        <div class="modal-head">
          <h2>Luma Settings</h2>
          <button class="btn btn-ghost btn-sm" onClick={handleClose}>✕</button>
        </div>

        <div class="modal-tabs-wrap">
          <div class="tabs-pill">
            {([
              ['appearance', 'Appearance'],
              ['services', 'Services'],
              ['rules', 'qBittorrent'],
              ['layout', 'Tabs & Groups'],
              ['general', 'General'],
              ['backup', 'Backup'],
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
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Preview changes live — click <strong>Save Changes</strong> to persist to your dashboard.
              </div>
              <div class="field">
                <label>Theme</label>
                <div class="theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      class={`theme-card${draft.settings.theme === t.id ? ' selected' : ''}`}
                      onClick={() => updateSettings({ theme: t.id }, true)}
                    >
                      <div class="theme-swatches">
                        {t.swatches.map((sw) => (
                          <span key={sw} class="theme-swatch" style={{ background: sw }} />
                        ))}
                      </div>
                      <strong style={{ fontSize: 13 }}>{t.name}</strong>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div class="field">
                <label>Custom Accent Color (overrides theme primary accent)</label>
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
                    <button class="btn btn-sm btn-ghost" onClick={() => updateSettings({ accent: '' }, true)}>Reset</button>
                  )}
                </div>
              </div>

              <div class="form-grid">
                <div class="field">
                  <label>Card Style</label>
                  <select class="select" value={draft.settings.cardStyle || 'glass'} onChange={(e) => updateSettings({ cardStyle: (e.target as HTMLSelectElement).value as CardStyle }, true)}>
                    <option value="glass">Glass (translucent blur)</option>
                    <option value="solid">Solid (clean opaque)</option>
                    <option value="minimal">Minimal (border only)</option>
                    <option value="bento">Bento (crisp matte)</option>
                  </select>
                </div>
                <div class="field">
                  <label>Density</label>
                  <select class="select" value={draft.settings.density || 'comfortable'} onChange={(e) => updateSettings({ density: (e.target as HTMLSelectElement).value as Density }, true)}>
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </div>
                <div class="field">
                  <label>Corner Radius</label>
                  <select class="select" value={draft.settings.radius || 'rounded'} onChange={(e) => updateSettings({ radius: (e.target as HTMLSelectElement).value as RadiusStyle }, true)}>
                    <option value="sharp">Sharp (8px)</option>
                    <option value="rounded">Rounded (16px)</option>
                    <option value="pill">Soft Pill (22px)</option>
                  </select>
                </div>
                <div class="field">
                  <label>Header Layout</label>
                  <select class="select" value={draft.settings.headerStyle || 'full'} onChange={(e) => updateSettings({ headerStyle: (e.target as HTMLSelectElement).value as HeaderStyle }, true)}>
                    <option value="full">Full (with system strip)</option>
                    <option value="compact">Compact bar</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, paddingTop: 4 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showPingMs !== false} onChange={(e) => updateSettings({ showPingMs: (e.target as HTMLInputElement).checked }, true)} />
                  Show latency (ms)
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showDescriptions !== false} onChange={(e) => updateSettings({ showDescriptions: (e.target as HTMLInputElement).checked }, true)} />
                  Show descriptions
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={draft.settings.showGlow !== false} onChange={(e) => updateSettings({ showGlow: (e.target as HTMLInputElement).checked }, true)} />
                  Ambient background glow
                </label>
              </div>
            </>
          )}

          {/* ===== Services ===== */}
          {tab === 'services' && !pickingCatalog && !editingSvc && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {draft.services.length} configured service(s)
                </span>
                <button class="btn btn-primary btn-sm" onClick={() => setPickingCatalog(true)}>+ Add Service / Integration</button>
              </div>
              {draft.services.map((svc, idx) => (
                <div class="settings-row" key={svc.id}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {svc.name} <span class="mini-tag" style={{ fontSize: 10.5, fontWeight: 500 }}>{svc.type}</span>
                      {!svc.enabled && <span class="mini-tag" style={{ color: 'var(--amber)' }}>disabled</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {svc.url || 'No URL set'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, services: moveItem(p.services, idx, -1) }))}>↑</button>
                    <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, services: moveItem(p.services, idx, 1) }))}>↓</button>
                    <button class="btn btn-sm" onClick={() => setEditingSvc({ ...svc, options: { ...svc.options } })}>Edit</button>
                    <button class="btn btn-sm btn-danger" onClick={() => setDraft((p) => ({ ...p, services: p.services.filter((s) => s.id !== svc.id) }))}>✕</button>
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'services' && pickingCatalog && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Choose an integration</strong>
                <button class="btn btn-sm" onClick={() => setPickingCatalog(false)}>← Back</button>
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
                <strong>Configure {currentMeta?.label || editingSvc.type}</strong>
                <button class="btn btn-sm" onClick={() => setEditingSvc(null)}>← Back</button>
              </div>
              <div class="form-grid">
                <div class="field">
                  <label>Name</label>
                  <input class="input" value={editingSvc.name} onInput={(e) => setEditingSvc({ ...editingSvc, name: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>Description</label>
                  <input class="input" value={editingSvc.description || ''} onInput={(e) => setEditingSvc({ ...editingSvc, description: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>Open URL</label>
                  <input class="input" placeholder="http://192.168.x.x:port" value={editingSvc.url} onInput={(e) => setEditingSvc({ ...editingSvc, url: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>Ping host (optional)</label>
                  <input class="input" placeholder="Defaults to URL" value={editingSvc.pingHost || ''} onInput={(e) => setEditingSvc({ ...editingSvc, pingHost: (e.target as HTMLInputElement).value })} />
                </div>
                <div class="field">
                  <label>Tab</label>
                  <select class="select" value={editingSvc.tabId} onChange={(e) => {
                    const tabId = (e.target as HTMLSelectElement).value;
                    const firstGroup = draft.groups.find((g) => g.tabId === tabId)?.id || '';
                    setEditingSvc({ ...editingSvc, tabId, groupId: firstGroup });
                  }}>
                    {draft.tabs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div class="field">
                  <label>Group</label>
                  <select class="select" value={editingSvc.groupId} onChange={(e) => setEditingSvc({ ...editingSvc, groupId: (e.target as HTMLSelectElement).value })}>
                    {draft.groups.filter((g) => g.tabId === editingSvc.tabId).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
                <div class="field">
                  <label>Accent Color</label>
                  <select class="select" value={editingSvc.color || 'slate'} onChange={(e) => setEditingSvc({ ...editingSvc, color: (e.target as HTMLSelectElement).value })}>
                    {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div class="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap', paddingTop: 18 }}>
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={editingSvc.enabled} onChange={(e) => setEditingSvc({ ...editingSvc, enabled: (e.target as HTMLInputElement).checked })} />
                    Enabled
                  </label>
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }} title="Highlights this card with an amber border & glow">
                    <input type="checkbox" checked={!!editingSvc.highlight} onChange={(e) => setEditingSvc({ ...editingSvc, highlight: (e.target as HTMLInputElement).checked })} />
                    Highlight (amber glow)
                  </label>
                  {editingSvc.type === 'glances' && (
                    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!editingSvc.showInHeader} onChange={(e) => setEditingSvc({ ...editingSvc, showInHeader: (e.target as HTMLInputElement).checked })} />
                      Show in Header
                    </label>
                  )}
                </div>
                <div class="field full" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface-deep)', border: '1px solid var(--border)' }}>
                  <label style={{ marginBottom: 4 }}>Card Display (choose what to show on this card)</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                      <input type="checkbox" checked={editingSvc.options.showPing !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showPing: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                      Status dot / ping
                    </label>
                    {editingSvc.type !== 'link' && editingSvc.type !== 'glances' && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showMetrics !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showMetrics: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        Counters / metrics
                      </label>
                    )}
                    {(editingSvc.type === 'plex' || editingSvc.type === 'tautulli') && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showStreams !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showStreams: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        Live Now Playing cards
                      </label>
                    )}
                    {(editingSvc.type === 'adguard' || editingSvc.type === 'qbittorrent') && (
                      <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}>
                        <input type="checkbox" checked={editingSvc.options.showActions !== 'false'} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, showActions: (e.target as HTMLInputElement).checked ? 'true' : 'false' } })} />
                        Quick action buttons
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
                        {isSecretSet && <span style={{ color: 'var(--green)', marginLeft: 6 }}>(saved)</span>}
                      </label>
                      {f.kind === 'select' ? (
                        <select class="select" value={editingSvc.options[f.key] || f.options?.[0]?.value || ''} onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLSelectElement).value } })}>
                          {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : f.key === 'mappings' ? (
                        <textarea class="textarea" rows={4} placeholder={f.placeholder} value={editingSvc.options[f.key] || ''} onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLTextAreaElement).value } })} />
                      ) : (
                        <input class="input" type={f.secret ? 'password' : 'text'} placeholder={isSecretSet ? '•••••••• (saved)' : f.placeholder} value={editingSvc.options[f.key] || ''} onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLInputElement).value } })} />
                      )}
                      {f.help && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.help}</span>}
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button class="btn" onClick={() => setEditingSvc(null)}>Cancel</button>
                <button class="btn btn-primary" onClick={commitService}>Apply Service</button>
              </div>
            </>
          )}

          {/* ===== qBittorrent Rules ===== */}
          {tab === 'rules' && (
            <>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Rules only control color badges and filters — <strong>nothing is ever deleted automatically</strong>.
              </div>
              <div class="form-grid">
                <div class="field">
                  <label>Default Min Ratio</label>
                  <input class="input" type="number" step="0.1" min="0" value={draft.settings.qbittorrentRules.minRatio} onInput={(e) => updateRule({ minRatio: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                </div>
                <div class="field">
                  <label>Default Min Seed Days</label>
                  <input class="input" type="number" step="1" min="0" value={draft.settings.qbittorrentRules.minSeedDays} onInput={(e) => updateRule({ minSeedDays: parseFloat((e.target as HTMLInputElement).value) || 0 })} />
                </div>
                <div class="field">
                  <label>Rule Mode</label>
                  <select class="select" value={draft.settings.qbittorrentRules.mode} onChange={(e) => updateRule({ mode: (e.target as HTMLSelectElement).value as 'any' | 'all' })}>
                    <option value="any">Match ANY (ratio OR days)</option>
                    <option value="all">Match ALL (ratio AND days)</option>
                  </select>
                </div>
                <div class="field">
                  <label>Amber Warning Threshold (%)</label>
                  <input class="input" type="number" min="10" max="99" value={draft.settings.qbittorrentRules.warnProgressPct} onInput={(e) => updateRule({ warnProgressPct: parseFloat((e.target as HTMLInputElement).value) || 70 })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Tracker Aliases & Overrides</strong>
                <button class="btn btn-sm btn-primary" onClick={addTrackerRule}>+ Add Tracker Rule</button>
              </div>
              {draft.settings.qbittorrentRules.trackerRules.map((tr, i) => (
                <div key={i} class="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div class="form-grid">
                    <div class="field">
                      <label>Display Alias</label>
                      <input class="input" value={tr.name} onInput={(e) => {
                        const next = [...draft.settings.qbittorrentRules.trackerRules];
                        next[i] = { ...tr, name: (e.target as HTMLInputElement).value };
                        updateRule({ trackerRules: next });
                      }} />
                    </div>
                    <div class="field">
                      <label>Tracker Hosts (comma-separated)</label>
                      <input class="input" placeholder="tracker.one.org, tracker.two.org" value={tr.hosts.join(', ')} onInput={(e) => {
                        const next = [...draft.settings.qbittorrentRules.trackerRules];
                        next[i] = { ...tr, hosts: (e.target as HTMLInputElement).value.split(',').map((h) => h.trim()).filter(Boolean) };
                        updateRule({ trackerRules: next });
                      }} />
                    </div>
                    <div class="field">
                      <label>Min Ratio / Seed Days</label>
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
                      <label>Mode</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select class="select" style={{ flex: 1 }} value={tr.mode} onChange={(e) => {
                          const next = [...draft.settings.qbittorrentRules.trackerRules];
                          next[i] = { ...tr, mode: (e.target as HTMLSelectElement).value as 'any' | 'all' };
                          updateRule({ trackerRules: next });
                        }}>
                          <option value="any">Ratio OR Days</option>
                          <option value="all">Ratio AND Days</option>
                        </select>
                        <button class="btn btn-sm btn-danger" onClick={() => updateRule({ trackerRules: draft.settings.qbittorrentRules.trackerRules.filter((_, idx) => idx !== i) })}>✕</button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* ===== Tabs & Groups ===== */}
          {tab === 'layout' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Tabs</strong>
                <button class="btn btn-sm btn-primary" onClick={() => setDraft((p) => ({ ...p, tabs: [...p.tabs, { id: uid('tab'), name: 'New Tab', order: p.tabs.length }] }))}>+ Add Tab</button>
              </div>
              {draft.tabs.map((t, idx) => (
                <div class="settings-row" key={t.id}>
                  <input class="input" style={{ flex: 1 }} value={t.name} onInput={(e) => {
                    const tabs = [...draft.tabs];
                    tabs[idx] = { ...t, name: (e.target as HTMLInputElement).value };
                    setDraft({ ...draft, tabs });
                  }} />
                  <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, tabs: moveItem(p.tabs, idx, -1) }))}>↑</button>
                  <button class="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, tabs: moveItem(p.tabs, idx, 1) }))}>↓</button>
                  <button class="btn btn-sm btn-danger" onClick={() => setDraft((p) => ({ ...p, tabs: p.tabs.filter((x) => x.id !== t.id) }))}>✕</button>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <strong>Groups</strong>
                <button class="btn btn-sm btn-primary" onClick={() => setDraft((p) => ({ ...p, groups: [...p.groups, { id: uid('grp'), tabId: p.tabs[0]?.id || '', name: 'New Group', columns: 3, order: p.groups.length }] }))}>+ Add Group</button>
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
                    {draft.tabs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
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
                <label>Dashboard Title</label>
                <input class="input" value={draft.settings.title} onInput={(e) => updateSettings({ title: (e.target as HTMLInputElement).value })} />
              </div>
              <div class="field">
                <label>Clock Locale</label>
                <input class="input" placeholder="es-CL or en-US" value={draft.settings.locale} onInput={(e) => updateSettings({ locale: (e.target as HTMLInputElement).value })} />
              </div>
              <div class="field">
                <label>Stats Refresh Interval (seconds)</label>
                <input class="input" type="number" min="5" value={draft.settings.statsIntervalSec} onInput={(e) => updateSettings({ statsIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 15 })} />
              </div>
              <div class="field">
                <label>Ping Interval (seconds)</label>
                <input class="input" type="number" min="10" value={draft.settings.pingIntervalSec} onInput={(e) => updateSettings({ pingIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 30 })} />
              </div>
            </div>
          )}

          {/* ===== Backup ===== */}
          {tab === 'backup' && (
            <>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Export creates a safe JSON file with all inline secrets removed (preserving <code>{'${ENV_VAR}'}</code> references) — safe to share or commit.
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a class="btn btn-primary" href="/api/config/export" download="luma-config.json">Export Sanitized Config</a>
                <label class="btn" style={{ cursor: 'pointer' }}>
                  Import JSON…
                  <input type="file" accept="application/json" onChange={handleImport} style={{ display: 'none' }} />
                </label>
              </div>
            </>
          )}
        </div>

        <div class="modal-footer">
          <button class="btn" onClick={handleClose}>Close</button>
          <button class="btn btn-primary" disabled={saving} onClick={saveAll}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
