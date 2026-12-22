import { useEffect, useMemo, useState } from 'preact/hooks';
import { api, formatBytes, formatSpeed } from '../api';
import type { EvaluatedTorrent, Service, TorrentStatusGroup, TorrentsResponse } from '../types';

interface Props {
  qbitServices: Service[];
  initialServiceId?: string;
  onOpenRules: () => void;
}

type SortKey = 'seedDays' | 'ratio' | 'sizeBytes' | 'overallProgress' | 'addedOn' | 'name' | 'upSpeed';

const STATUS_LABEL: Record<TorrentStatusGroup, string> = {
  ready: 'Ready',
  progress: 'In progress',
  early: 'Pending',
  downloading: 'Downloading',
  paused: 'Paused',
  error: 'Error',
};

const SIZE_PRESETS = [
  { label: 'Any size', min: '' },
  { label: '≥ 1 GB', min: '1' },
  { label: '≥ 5 GB', min: '5' },
  { label: '≥ 10 GB', min: '10' },
  { label: '≥ 20 GB', min: '20' },
  { label: '≥ 50 GB', min: '50' },
];

export function QBitView({ qbitServices, initialServiceId, onOpenRules }: Props) {
  const [serviceId, setServiceId] = useState(initialServiceId || qbitServices[0]?.id || '');
  const [data, setData] = useState<TorrentsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [tracker, setTracker] = useState('all');
  const [minGB, setMinGB] = useState('');
  const [maxGB, setMaxGB] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('seedDays');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Selection & safe delete modal
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteTargets, setDeleteTargets] = useState<EvaluatedTorrent[] | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(false); // ALWAYS false by default
  const [confirmUnfinished, setConfirmUnfinished] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialServiceId) setServiceId(initialServiceId);
  }, [initialServiceId]);

  const load = async (id = serviceId) => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.qbitTorrents(id);
      setData(res);
      setSelected((prev) => {
        const alive = new Set(res.torrents.map((t) => t.hash));
        const next = new Set<string>();
        prev.forEach((h) => {
          if (alive.has(h)) next.add(h);
        });
        return next;
      });
    } catch (e) {
      setError((e as Error).message || 'Failed to load qBittorrent torrents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(serviceId);
  }, [serviceId]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const min = minGB !== '' ? parseFloat(minGB) : NaN;
    const max = maxGB !== '' ? parseFloat(maxGB) : NaN;

    const list = data.torrents.filter((t) => {
      if (statusFilter !== 'all' && t.statusGroup !== statusFilter) return false;
      if (category !== 'all') {
        const cat = t.category || '__none__';
        if (cat !== category) return false;
      }
      if (tracker !== 'all' && t.trackerAlias !== tracker) return false;
      if (!Number.isNaN(min) && t.sizeGB < min) return false;
      if (!Number.isNaN(max) && t.sizeGB > max) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.trackerAlias.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else cmp = (a[sortBy] as number) - (b[sortBy] as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [data, statusFilter, search, category, tracker, minGB, maxGB, sortBy, sortDir]);

  const selectedTorrents = useMemo(
    () => (data ? data.torrents.filter((t) => selected.has(t.hash)) : []),
    [data, selected],
  );

  const toggleSelect = (hash: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected(new Set(filtered.map((t) => t.hash)));
  };

  const selectReadyVisible = () => {
    setSelected(new Set(filtered.filter((t) => t.ready).map((t) => t.hash)));
  };

  const openDeleteModal = (targets: EvaluatedTorrent[]) => {
    setDeleteTargets(targets);
    setDeleteFiles(false);
    setConfirmUnfinished(false);
  };

  const runPauseResume = async (kind: 'stop' | 'start', hashes: string[]) => {
    if (!hashes.length || !data) return;
    setActionBusy(true);
    setNotice('');
    try {
      if (kind === 'stop') await api.qbitStop(data.serviceId, hashes);
      else await api.qbitStart(data.serviceId, hashes);
      setNotice(`${kind === 'stop' ? 'Paused' : 'Resumed'} ${hashes.length} torrent(s).`);
      await load(data.serviceId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargets || !data) return;
    setActionBusy(true);
    setNotice('');
    try {
      const hashes = deleteTargets.map((t) => t.hash);
      await api.qbitDelete(data.serviceId, hashes, deleteFiles);
      setNotice(
        `Removed ${hashes.length} torrent(s) (${deleteFiles ? 'files deleted' : 'files kept on disk'}).`,
      );
      setDeleteTargets(null);
      setSelected(new Set());
      await load(data.serviceId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const hasUnfinishedInDelete = useMemo(
    () => (deleteTargets ? deleteTargets.some((t) => !t.ready) : false),
    [deleteTargets],
  );
  const deleteTotalBytes = useMemo(
    () => (deleteTargets ? deleteTargets.reduce((acc, t) => acc + t.sizeBytes, 0) : 0),
    [deleteTargets],
  );

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      // Numbers start highest->lowest (desc); name starts A->Z (asc)
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const sortArrow = (key: SortKey) => (sortBy === key ? (sortDir === 'desc' ? ' ↓' : ' ↑') : ' ↕');

  const sortTh = (key: SortKey, label: string) => (
    <th
      class={`sort-th${sortBy === key ? ' active' : ''}`}
      onClick={() => handleSort(key)}
      title={`Sort by ${label}`}
    >
      <span>{label}</span>
      <span class="sort-arrow">{sortArrow(key)}</span>
    </th>
  );

  const progClass = (pct: number, met: boolean) => (met ? 'ok' : pct >= (data?.rules.warnProgressPct ?? 70) ? 'warn' : 'low');

  const sum = data?.summary;

  return (
    <div class="qbit-panel">
      {/* Top toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {qbitServices.length > 1 && (
            <select class="select" value={serviceId} onChange={(e) => setServiceId((e.target as HTMLSelectElement).value)}>
              {qbitServices.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Rule: ratio ≥ {data?.rules.minRatio ?? '—'} {data?.rules.mode === 'all' ? 'AND' : 'OR'} seed ≥ {data?.rules.minSeedDays ?? '—'}d
            {' · '}manual delete only
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button class="btn btn-sm" onClick={onOpenRules}>Edit Seed Rules</button>
          <button class="btn btn-sm btn-primary" onClick={() => load()} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div class="card-err">{error}</div>}
      {notice && (
        <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(52,211,153,0.14)', border: '1px solid rgba(52,211,153,0.35)', fontSize: 12.5, color: '#a7f3d0' }}>
          {notice}
        </div>
      )}

      {/* Summary status chips */}
      {sum && (
        <div class="chips-row">
          <button class={`stat-chip${statusFilter === 'all' ? ' active' : ''}`} onClick={() => setStatusFilter('all')}>
            All <strong>{sum.total}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'ready' ? ' active' : ''}`} onClick={() => setStatusFilter('ready')}>
            <span class="chip-dot chip-ready" /> Ready <strong>{sum.ready}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'progress' ? ' active' : ''}`} onClick={() => setStatusFilter('progress')}>
            <span class="chip-dot chip-progress" /> In progress <strong>{sum.progress}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'early' ? ' active' : ''}`} onClick={() => setStatusFilter('early')}>
            <span class="chip-dot chip-early" /> Pending <strong>{sum.early}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'downloading' ? ' active' : ''}`} onClick={() => setStatusFilter('downloading')}>
            <span class="chip-dot chip-downloading" /> Downloading <strong>{sum.downloading}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'paused' ? ' active' : ''}`} onClick={() => setStatusFilter('paused')}>
            <span class="chip-dot chip-paused" /> Paused <strong>{sum.paused}</strong>
          </button>
          {sum.error > 0 && (
            <button class={`stat-chip${statusFilter === 'error' ? ' active' : ''}`} onClick={() => setStatusFilter('error')}>
              <span class="chip-dot chip-error" /> Errors <strong>{sum.error}</strong>
            </button>
          )}
          <span class="reclaim-badge" title="Total disk size of torrents meeting seed rules">
            Reclaimable: {formatBytes(sum.readySizeBytes)}
          </span>
        </div>
      )}

      {/* Filters including GB size filter */}
      <div class="filters-bar">
        <input
          class="input"
          type="search"
          placeholder="Search name, tracker, category…"
          value={search}
          onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
          style={{ flex: '1 1 200px' }}
        />
        <select class="select" value={category} onChange={(e) => setCategory((e.target as HTMLSelectElement).value)}>
          <option value="all">All categories</option>
          <option value="__none__">No category</option>
          {data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select class="select" value={tracker} onChange={(e) => setTracker((e.target as HTMLSelectElement).value)}>
          <option value="all">All trackers</option>
          {data?.trackers.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
        </select>
        <input
          class="input"
          type="number"
          min="0"
          step="0.5"
          placeholder="Min GB"
          value={minGB}
          onInput={(e) => setMinGB((e.target as HTMLInputElement).value)}
          style={{ width: 88 }}
        />
        <input
          class="input"
          type="number"
          min="0"
          step="0.5"
          placeholder="Max GB"
          value={maxGB}
          onInput={(e) => setMaxGB((e.target as HTMLInputElement).value)}
          style={{ width: 88 }}
        />
        <div class="mobile-sort-only">
          <select class="select" value={sortBy} onChange={(e) => handleSort((e.target as HTMLSelectElement).value as SortKey)}>
            <option value="seedDays">Sort: Seed days</option>
            <option value="sizeBytes">Sort: Size (GB)</option>
            <option value="ratio">Sort: Ratio</option>
            <option value="overallProgress">Sort: Status / Progress</option>
            <option value="upSpeed">Sort: Speed</option>
            <option value="addedOn">Sort: Date added</option>
            <option value="name">Sort: Name</option>
          </select>
          <button class="btn btn-sm" onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
            {sortDir === 'asc' ? '↑ Asc' : '↓ Desc'}
          </button>
        </div>
        <div style={{ width: '100%', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 2 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Size:</span>
          {SIZE_PRESETS.map((p) => (
            <button
              key={p.label}
              class={`btn btn-sm${minGB === p.min && maxGB === '' ? ' btn-primary' : ''}`}
              onClick={() => { setMinGB(p.min); setMaxGB(''); }}
            >
              {p.label}
            </button>
          ))}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button class="btn btn-sm" onClick={selectReadyVisible}>Select ready</button>
            <button class="btn btn-sm" onClick={selectAllVisible}>Select visible ({filtered.length})</button>
            {selected.size > 0 && (
              <button class="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>Clear</button>
            )}
          </span>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedTorrents.length > 0 && (
        <div class="bulk-bar">
          <span>
            <strong>{selectedTorrents.length}</strong> selected ·{' '}
            {formatBytes(selectedTorrents.reduce((s, t) => s + t.sizeBytes, 0))}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button class="btn btn-sm" disabled={actionBusy} onClick={() => runPauseResume('stop', selectedTorrents.map((t) => t.hash))}>
              Pause
            </button>
            <button class="btn btn-sm" disabled={actionBusy} onClick={() => runPauseResume('start', selectedTorrents.map((t) => t.hash))}>
              Resume
            </button>
            <button class="btn btn-sm btn-danger" disabled={actionBusy} onClick={() => openDeleteModal(selectedTorrents)}>
              Delete selected…
            </button>
          </div>
        </div>
      )}

      {/* Desktop Table */}
      <div class="table-card">
        <table class="qbit-table">
          <thead>
            <tr>
              <th style={{ width: 32 }}>
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && filtered.every((t) => selected.has(t.hash))}
                  onChange={(e) => ((e.target as HTMLInputElement).checked ? selectAllVisible() : setSelected(new Set()))}
                />
              </th>
              {sortTh('name', 'Torrent')}
              {sortTh('overallProgress', 'Status')}
              {sortTh('sizeBytes', 'Size')}
              {sortTh('ratio', 'Ratio')}
              {sortTh('seedDays', 'Seed')}
              {sortTh('upSpeed', 'Speed')}
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t.hash} class={`row-${t.statusGroup}`}>
                <td>
                  <input type="checkbox" checked={selected.has(t.hash)} onChange={() => toggleSelect(t.hash)} />
                </td>
                <td>
                  <div class="torrent-name" title={t.name}>{t.name}</div>
                  <div class="torrent-meta">
                    <span class="mini-tag">{t.trackerAlias}</span>
                    {t.category && <span class="mini-tag">{t.category}</span>}
                    <span class="mini-tag">{t.state}</span>
                  </div>
                </td>
                <td>
                  <span class={`status-pill sp-${t.statusGroup}`}>{STATUS_LABEL[t.statusGroup]}</span>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatBytes(t.sizeBytes)}</td>
                <td>
                  <div class="prog-stack" style={{ minWidth: 88 }}>
                    <div class="prog-line">
                      <strong>{t.ratio.toFixed(2)}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>/ {t.minRatio}</span>
                    </div>
                    <div class="prog-track">
                      <div class={`prog-fill ${progClass(t.ratioProgress, t.ratioMet)}`} style={{ width: `${t.ratioProgress}%` }} />
                    </div>
                  </div>
                </td>
                <td>
                  <div class="prog-stack" style={{ minWidth: 88 }}>
                    <div class="prog-line">
                      <strong>{t.seedDays.toFixed(1)}d</strong>
                      <span style={{ color: 'var(--text-muted)' }}>/ {t.minSeedDays}d</span>
                    </div>
                    <div class="prog-track">
                      <div class={`prog-fill ${progClass(t.timeProgress, t.timeMet)}`} style={{ width: `${t.timeProgress}%` }} />
                    </div>
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <div>↑ {formatSpeed(t.upSpeed)}</div>
                  {t.dlSpeed > 0 && <div>↓ {formatSpeed(t.dlSpeed)}</div>}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {t.statusGroup === 'paused' ? (
                      <button class="btn btn-sm" onClick={() => runPauseResume('start', [t.hash])}>Resume</button>
                    ) : (
                      <button class="btn btn-sm" onClick={() => runPauseResume('stop', [t.hash])}>Pause</button>
                    )}
                    <button class="btn btn-sm btn-danger" onClick={() => openDeleteModal([t])}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && !loading && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                  No torrents match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div class="qbit-cards-mobile">
        {filtered.map((t) => (
          <div key={t.hash} class={`t-card b-${t.statusGroup}`}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={selected.has(t.hash)} onChange={() => toggleSelect(t.hash)} style={{ marginTop: 3 }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5, wordBreak: 'break-word' }}>{t.name}</div>
                <div class="torrent-meta">
                  <span class={`status-pill sp-${t.statusGroup}`}>{STATUS_LABEL[t.statusGroup]}</span>
                  <span class="mini-tag">{formatBytes(t.sizeBytes)}</span>
                  <span class="mini-tag">{t.trackerAlias}</span>
                  {t.category && <span class="mini-tag">{t.category}</span>}
                </div>
              </div>
            </div>
            <div class="prog-stack">
              <div class="prog-line">
                <span>Ratio</span>
                <strong>{t.ratio.toFixed(2)} / {t.minRatio}</strong>
              </div>
              <div class="prog-track">
                <div class={`prog-fill ${progClass(t.ratioProgress, t.ratioMet)}`} style={{ width: `${t.ratioProgress}%` }} />
              </div>
              <div class="prog-line">
                <span>Seed days</span>
                <strong>{t.seedDays.toFixed(1)} / {t.minSeedDays}d</strong>
              </div>
              <div class="prog-track">
                <div class={`prog-fill ${progClass(t.timeProgress, t.timeMet)}`} style={{ width: `${t.timeProgress}%` }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {t.statusGroup === 'paused' ? (
                <button class="btn btn-sm" style={{ flex: 1 }} onClick={() => runPauseResume('start', [t.hash])}>Resume</button>
              ) : (
                <button class="btn btn-sm" style={{ flex: 1 }} onClick={() => runPauseResume('stop', [t.hash])}>Pause</button>
              )}
              <button class="btn btn-sm btn-danger" style={{ flex: 1 }} onClick={() => openDeleteModal([t])}>Delete…</button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && !loading && (
          <div class="empty-state">No torrents match the current filters.</div>
        )}
      </div>

      {/* Safe Delete Confirmation Modal */}
      {deleteTargets && (
        <div class="modal-backdrop" onClick={() => !actionBusy && setDeleteTargets(null)}>
          <div class="modal-box narrow" onClick={(e) => e.stopPropagation()}>
            <div class="modal-head">
              <h2>Remove {deleteTargets.length} torrent(s)?</h2>
              <button class="btn btn-ghost btn-sm" onClick={() => setDeleteTargets(null)}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Total size: <strong style={{ color: 'var(--text)' }}>{formatBytes(deleteTotalBytes)}</strong>
            </div>
            <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {deleteTargets.map((t) => (
                <div key={t.hash} class="settings-row" style={{ padding: '7px 10px', fontSize: 12 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
                  <span class={`status-pill sp-${t.statusGroup}`}>{t.seedDays.toFixed(1)}d</span>
                </div>
              ))}
            </div>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={deleteFiles}
                onChange={(e) => setDeleteFiles((e.target as HTMLInputElement).checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                <strong>Also delete downloaded files from disk</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Unchecked = remove only from qBittorrent and keep your files on disk.
                </div>
              </span>
            </label>

            {hasUnfinishedInDelete && (
              <div class="warn-box">
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={confirmUnfinished}
                    onChange={(e) => setConfirmUnfinished((e.target as HTMLInputElement).checked)}
                    style={{ marginTop: 2 }}
                  />
                  <span>One or more selected torrents have NOT met the configured ratio/seed-days rule yet. Confirm you want to remove them anyway.</span>
                </label>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button class="btn" disabled={actionBusy} onClick={() => setDeleteTargets(null)}>Cancel</button>
              <button
                class="btn btn-danger"
                disabled={actionBusy || (hasUnfinishedInDelete && !confirmUnfinished)}
                onClick={confirmDelete}
              >
                {actionBusy ? 'Removing…' : deleteFiles ? 'Delete torrent + files' : 'Remove torrent (keep files)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
