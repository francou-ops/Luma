import { useState } from 'preact/hooks';
import { api, uid } from '../api';
import type { AppConfig, IntegrationMeta, Service, TrackerRule } from '../types';

export type SettingsTab = 'general' | 'layout' | 'services' | 'rules' | 'backup';

interface Props {
  config: AppConfig;
  catalog: IntegrationMeta[];
  initialTab?: SettingsTab;
  onClose: () => void;
  onSaved: (cfg: AppConfig) => void;
}

const COLORS = ['slate', 'indigo', 'violet', 'blue', 'sky', 'cyan', 'teal', 'green', 'yellow', 'amber', 'orange', 'pink'];

export function SettingsModal({ config, catalog, initialTab = 'services', onClose, onSaved }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<AppConfig>(() => JSON.parse(JSON.stringify(config)));
  const [editingSvc, setEditingSvc] = useState<Service | null>(null);
  const [pickingCatalog, setPickingCatalog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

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
    setDraft((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        qbittorrentRules: { ...prev.settings.qbittorrentRules, ...patch },
      },
    }));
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
    <div class="modal-backdrop" onClick={onClose}>
      <div class="modal-box" onClick={(e) => e.stopPropagation()}>
        <div class="modal-head">
          <h2>Dashboard Settings</h2>
          <button class="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>

        <div class="tabs-pill" style={{ alignSelf: 'flex-start' }}>
          {([
            ['services', 'Services'],
            ['rules', 'qBittorrent Rules'],
            ['layout', 'Tabs & Groups'],
            ['general', 'General'],
            ['backup', 'Backup'],
          ] as [SettingsTab, string][]).map(([k, lbl]) => (
            <button key={k} class={`tab-btn${tab === k ? ' active' : ''}`} onClick={() => { setTab(k); setEditingSvc(null); setPickingCatalog(false); }}>
              {lbl}
            </button>
          ))}
        </div>

        {err && <div class="card-err">{err}</div>}
        {msg && <div style={{ fontSize: 12.5, color: 'var(--green)' }}>{msg}</div>}

        {/* ===== Services ===== */}
        {tab === 'services' && !pickingCatalog && !editingSvc && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
          </div>
        )}

        {/* Integration catalog picker */}
        {tab === 'services' && pickingCatalog && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
          </div>
        )}

        {/* Service editor */}
        {tab === 'services' && editingSvc && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
                <select
                  class="select"
                  value={editingSvc.tabId}
                  onChange={(e) => {
                    const tabId = (e.target as HTMLSelectElement).value;
                    const firstGroup = draft.groups.find((g) => g.tabId === tabId)?.id || '';
                    setEditingSvc({ ...editingSvc, tabId, groupId: firstGroup });
                  }}
                >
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
                <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!editingSvc.highlight} onChange={(e) => setEditingSvc({ ...editingSvc, highlight: (e.target as HTMLInputElement).checked })} />
                  Highlight
                </label>
                {editingSvc.type === 'glances' && (
                  <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!editingSvc.showInHeader} onChange={(e) => setEditingSvc({ ...editingSvc, showInHeader: (e.target as HTMLInputElement).checked })} />
                    Show in Header
                  </label>
                )}
              </div>

              {currentMeta?.fields.map((f) => {
                const isSecretSet = f.secret && editingSvc.hasSecrets?.[f.key] && !editingSvc.options[f.key];
                return (
                  <div class={`field${f.key === 'mappings' ? ' full' : ''}`} key={f.key}>
                    <label>
                      {f.label}
                      {isSecretSet && <span style={{ color: 'var(--green)', marginLeft: 6 }}>(saved — leave blank to keep)</span>}
                    </label>
                    {f.kind === 'select' ? (
                      <select
                        class="select"
                        value={editingSvc.options[f.key] || f.options?.[0]?.value || ''}
                        onChange={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLSelectElement).value } })}
                      >
                        {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : f.key === 'mappings' ? (
                      <textarea
                        class="textarea"
                        rows={4}
                        placeholder={f.placeholder}
                        value={editingSvc.options[f.key] || ''}
                        onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLTextAreaElement).value } })}
                      />
                    ) : (
                      <input
                        class="input"
                        type={f.secret ? 'password' : 'text'}
                        placeholder={isSecretSet ? '•••••••• (saved)' : f.placeholder}
                        value={editingSvc.options[f.key] || ''}
                        onInput={(e) => setEditingSvc({ ...editingSvc, options: { ...editingSvc.options, [f.key]: (e.target as HTMLInputElement).value } })}
                      />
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
          </div>
        )}

        {/* ===== qBittorrent Rules ===== */}
        {tab === 'rules' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Rules only control color badges and filters — <strong>nothing is ever deleted automatically</strong>.
            </div>
            <div class="form-grid">
              <div class="field">
                <label>Default Min Ratio</label>
                <input
                  class="input" type="number" step="0.1" min="0"
                  value={draft.settings.qbittorrentRules.minRatio}
                  onInput={(e) => updateRule({ minRatio: parseFloat((e.target as HTMLInputElement).value) || 0 })}
                />
              </div>
              <div class="field">
                <label>Default Min Seed Days</label>
                <input
                  class="input" type="number" step="1" min="0"
                  value={draft.settings.qbittorrentRules.minSeedDays}
                  onInput={(e) => updateRule({ minSeedDays: parseFloat((e.target as HTMLInputElement).value) || 0 })}
                />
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
                <input
                  class="input" type="number" min="10" max="99"
                  value={draft.settings.qbittorrentRules.warnProgressPct}
                  onInput={(e) => updateRule({ warnProgressPct: parseFloat((e.target as HTMLInputElement).value) || 70 })}
                />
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
          </div>
        )}

        {/* ===== Tabs & Groups ===== */}
        {tab === 'layout' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
          </div>
        )}

        {/* ===== General ===== */}
        {tab === 'general' && (
          <div class="form-grid">
            <div class="field">
              <label>Dashboard Title</label>
              <input class="input" value={draft.settings.title} onInput={(e) => setDraft({ ...draft, settings: { ...draft.settings, title: (e.target as HTMLInputElement).value } })} />
            </div>
            <div class="field">
              <label>Clock Locale</label>
              <input class="input" placeholder="es-CL or en-US" value={draft.settings.locale} onInput={(e) => setDraft({ ...draft, settings: { ...draft.settings, locale: (e.target as HTMLInputElement).value } })} />
            </div>
            <div class="field">
              <label>Theme Preset</label>
              <select class="select" value={draft.settings.theme} onChange={(e) => setDraft({ ...draft, settings: { ...draft.settings, theme: (e.target as HTMLSelectElement).value } })}>
                <option value="aurora">Aurora (Indigo / Teal)</option>
                <option value="ocean">Ocean (Sky / Emerald)</option>
                <option value="ember">Ember (Amber / Rose)</option>
              </select>
            </div>
            <div class="field">
              <label>Stats Refresh Interval (seconds)</label>
              <input class="input" type="number" min="5" value={draft.settings.statsIntervalSec} onInput={(e) => setDraft({ ...draft, settings: { ...draft.settings, statsIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 15 } })} />
            </div>
            <div class="field">
              <label>Ping Interval (seconds)</label>
              <input class="input" type="number" min="10" value={draft.settings.pingIntervalSec} onInput={(e) => setDraft({ ...draft, settings: { ...draft.settings, pingIntervalSec: parseInt((e.target as HTMLInputElement).value, 10) || 30 } })} />
            </div>
          </div>
        )}

        {/* ===== Backup ===== */}
        {tab === 'backup' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Export creates a safe JSON file with all inline secrets removed (preserving <code>{'${ENV_VAR}'}</code> references) — safe to share or commit.
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a class="btn btn-primary" href="/api/config/export" download="dashboard-homelab-config.json">Export Sanitized Config</a>
              <label class="btn" style={{ cursor: 'pointer' }}>
                Import JSON…
                <input type="file" accept="application/json" onChange={handleImport} style={{ display: 'none' }} />
              </label>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <button class="btn" onClick={onClose}>Close</button>
          <button class="btn btn-primary" disabled={saving} onClick={saveAll}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
