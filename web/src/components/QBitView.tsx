import { useEffect, useMemo, useState } from 'preact/hooks';
import { api, formatBytes, formatSpeed } from '../api';
import { statusLabel, type Dict } from '../i18n';
import type { EvaluatedTorrent, Service, TorrentsResponse } from '../types';

interface Props {
  qbitServices: Service[];
  initialServiceId?: string;
  t: Dict;
  onOpenRules: () => void;
}

type SortKey = 'seedDays' | 'ratio' | 'sizeBytes' | 'overallProgress' | 'addedOn' | 'name' | 'upSpeed';

export function QBitView({ qbitServices, initialServiceId, t, onOpenRules }: Props) {
  const SIZE_PRESETS = [
    { label: t.anySize, min: '' },
    { label: '≥ 1 GB', min: '1' },
    { label: '≥ 5 GB', min: '5' },
    { label: '≥ 10 GB', min: '10' },
    { label: '≥ 20 GB', min: '20' },
    { label: '≥ 50 GB', min: '50' },
  ];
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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFilterCount =
    (category !== 'all' ? 1 : 0) +
    (tracker !== 'all' ? 1 : 0) +
    (minGB !== '' ? 1 : 0) +
    (maxGB !== '' ? 1 : 0);

  // Make dot-separated release names cleanly readable on narrow mobile screens
  const readableName = (raw: string) => raw.replace(/[._]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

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
      setNotice(kind === 'stop' ? t.pausedNotice(hashes.length) : t.resumedNotice(hashes.length));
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
      setNotice(t.deletedNotice(hashes.length, deleteFiles));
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
            {t.rulePrefix} {data?.rules.minRatio ?? '—'} {data?.rules.mode === 'all' ? t.ruleAnd : t.ruleOr} {t.ruleSeed} {data?.rules.minSeedDays ?? '—'}d
            {' · '}{t.manualOnly}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button class="btn btn-sm" onClick={onOpenRules}>{t.editRules}</button>
          <button class="btn btn-sm btn-primary" onClick={() => load()} disabled={loading}>
            {loading ? t.loading : t.refresh}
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
            {t.all} <strong>{sum.total}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'ready' ? ' active' : ''}`} onClick={() => setStatusFilter('ready')}>
            <span class="chip-dot chip-ready" /> {t.ready} <strong>{sum.ready}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'progress' ? ' active' : ''}`} onClick={() => setStatusFilter('progress')}>
            <span class="chip-dot chip-progress" /> {t.inProgress} <strong>{sum.progress}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'early' ? ' active' : ''}`} onClick={() => setStatusFilter('early')}>
            <span class="chip-dot chip-early" /> {t.pending} <strong>{sum.early}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'downloading' ? ' active' : ''}`} onClick={() => setStatusFilter('downloading')}>
            <span class="chip-dot chip-downloading" /> {t.downloading} <strong>{sum.downloading}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'paused' ? ' active' : ''}`} onClick={() => setStatusFilter('paused')}>
            <span class="chip-dot chip-paused" /> {t.paused} <strong>{sum.paused}</strong>
          </button>
          {sum.error > 0 && (
            <button class={`stat-chip${statusFilter === 'error' ? ' active' : ''}`} onClick={() => setStatusFilter('error')}>
              <span class="chip-dot chip-error" /> {t.errors} <strong>{sum.error}</strong>
            </button>
          )}
          <span class="reclaim-badge" title={t.reclaimTip}>
            {t.reclaimable}: {formatBytes(sum.readySizeBytes)}
          </span>
        </div>
      )}

      {/* Filters including GB size filter */}
      <div class={`filters-bar${mobileFiltersOpen ? ' open' : ''}`}>
        <div class="search-row">
          <input
            class="input search-input"
            type="search"
            placeholder={t.searchPlaceholder}
            value={search}
            onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            class={`btn mobile-filter-toggle${mobileFiltersOpen || activeFilterCount > 0 ? ' btn-primary' : ''}`}
            onClick={() => setMobileFiltersOpen((v) => !v)}
          >
            {t.filtersBtn}{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''} {mobileFiltersOpen ? '▴' : '▾'}
          </button>
        </div>
        <div class="filters-collapsible">
          <select class="select" value={category} onChange={(e) => setCategory((e.target as HTMLSelectElement).value)}>
            <option value="all">{t.allCategories}</option>
            <option value="__none__">{t.noCategory}</option>
            {data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select class="select" value={tracker} onChange={(e) => setTracker((e.target as HTMLSelectElement).value)}>
            <option value="all">{t.allTrackers}</option>
            {data?.trackers.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
          </select>
          <div class="gb-pair">
            <input
              class="input"
              type="number"
              min="0"
              step="0.5"
              placeholder={t.minGB}
              value={minGB}
              onInput={(e) => setMinGB((e.target as HTMLInputElement).value)}
            />
            <input
              class="input"
              type="number"
              min="0"
              step="0.5"
              placeholder={t.maxGB}
              value={maxGB}
              onInput={(e) => setMaxGB((e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="mobile-sort-only">
            <select class="select" style={{ flex: 1 }} value={sortBy} onChange={(e) => handleSort((e.target as HTMLSelectElement).value as SortKey)}>
              <option value="seedDays">{t.sortSeed}</option>
              <option value="sizeBytes">{t.sortSize}</option>
              <option value="ratio">{t.sortRatio}</option>
              <option value="overallProgress">{t.sortStatus}</option>
              <option value="upSpeed">{t.sortSpeed}</option>
              <option value="addedOn">{t.sortAdded}</option>
              <option value="name">{t.sortName}</option>
            </select>
            <button class="btn" onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
              {sortDir === 'asc' ? t.asc : t.desc}
            </button>
          </div>
          <div class="size-actions-row">
            <div class="size-presets-scroll">
              <span class="size-lbl">{t.sizeLabel}</span>
              {SIZE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  class={`btn btn-sm${minGB === p.min && maxGB === '' ? ' btn-primary' : ''}`}
                  onClick={() => { setMinGB(p.min); setMaxGB(''); }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div class="select-actions-row">
              <button class="btn btn-sm" onClick={selectReadyVisible}>{t.selectReady}</button>
              <button class="btn btn-sm" onClick={selectAllVisible}>{t.selectVisible} ({filtered.length})</button>
              {selected.size > 0 && (
                <button class="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>{t.clear}</button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedTorrents.length > 0 && (
        <div class="bulk-bar">
          <span>
            <strong>{selectedTorrents.length}</strong> {t.selected} ·{' '}
            {formatBytes(selectedTorrents.reduce((s, x) => s + x.sizeBytes, 0))}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button class="btn btn-sm" disabled={actionBusy} onClick={() => runPauseResume('stop', selectedTorrents.map((x) => x.hash))}>
              {t.pause}
            </button>
            <button class="btn btn-sm" disabled={actionBusy} onClick={() => runPauseResume('start', selectedTorrents.map((x) => x.hash))}>
              {t.resume}
            </button>
            <button class="btn btn-sm btn-danger" disabled={actionBusy} onClick={() => openDeleteModal(selectedTorrents)}>
              {t.deleteSelected}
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
              {sortTh('name', t.colTorrent)}
              {sortTh('overallProgress', t.colStatus)}
              {sortTh('sizeBytes', t.colSize)}
              {sortTh('ratio', t.colRatio)}
              {sortTh('seedDays', t.colSeed)}
              {sortTh('upSpeed', t.colSpeed)}
              <th style={{ textAlign: 'right' }}>{t.colActions}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.hash} class={`row-${item.statusGroup}`}>
                <td>
                  <input type="checkbox" checked={selected.has(item.hash)} onChange={() => toggleSelect(item.hash)} />
                </td>
                <td>
                  <div class="torrent-name" title={item.name}>{item.name}</div>
                  <div class="torrent-meta">
                    <span class="mini-tag">{item.trackerAlias}</span>
                    {item.category && <span class="mini-tag">{item.category}</span>}
                    <span class="mini-tag">{item.state}</span>
                  </div>
                </td>
                <td>
                  <span class={`status-pill sp-${item.statusGroup}`}>{statusLabel(item.statusGroup, t)}</span>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatBytes(item.sizeBytes)}</td>
                <td>
                  <div class="prog-stack" style={{ minWidth: 88 }}>
                    <div class="prog-line">
                      <strong>{item.ratio.toFixed(2)}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>/ {item.minRatio}</span>
                    </div>
                    <div class="prog-track">
                      <div class={`prog-fill ${progClass(item.ratioProgress, item.ratioMet)}`} style={{ width: `${item.ratioProgress}%` }} />
                    </div>
                  </div>
                </td>
                <td>
                  <div class="prog-stack" style={{ minWidth: 88 }}>
                    <div class="prog-line">
                      <strong>{item.seedDays.toFixed(1)}d</strong>
                      <span style={{ color: 'var(--text-muted)' }}>/ {item.minSeedDays}d</span>
                    </div>
                    <div class="prog-track">
                      <div class={`prog-fill ${progClass(item.timeProgress, item.timeMet)}`} style={{ width: `${item.timeProgress}%` }} />
                    </div>
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <div>↑ {formatSpeed(item.upSpeed)}</div>
                  {item.dlSpeed > 0 && <div>↓ {formatSpeed(item.dlSpeed)}</div>}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {item.statusGroup === 'paused' ? (
                      <button class="btn btn-sm" onClick={() => runPauseResume('start', [item.hash])}>{t.resume}</button>
                    ) : (
                      <button class="btn btn-sm" onClick={() => runPauseResume('stop', [item.hash])}>{t.pause}</button>
                    )}
                    <button class="btn btn-sm btn-danger" onClick={() => openDeleteModal([item])}>{t.delete}</button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && !loading && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                  {t.noTorrentsMatch}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div class={`qbit-cards-mobile${selectedTorrents.length > 0 ? ' has-bulk' : ''}`}>
        {filtered.map((item) => (
          <div key={item.hash} class={`t-card b-${item.statusGroup}`}>
            <div class="t-card-top">
              <label class="t-check-wrap">
                <input type="checkbox" checked={selected.has(item.hash)} onChange={() => toggleSelect(item.hash)} />
              </label>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div class="t-card-title" title={item.name}>{readableName(item.name)}</div>
                <div class="torrent-meta">
                  <span class={`status-pill sp-${item.statusGroup}`}>{statusLabel(item.statusGroup, t)}</span>
                  <span class="mini-tag mono-num"><strong>{formatBytes(item.sizeBytes)}</strong></span>
                  <span class="mini-tag">{item.trackerAlias}</span>
                  {item.category && <span class="mini-tag">{item.category}</span>}
                </div>
              </div>
            </div>
            <div class="t-stats-grid">
              <div class="t-stat-cell">
                <div class="prog-line">
                  <span style={{ color: 'var(--text-muted)' }}>{t.colRatio}</span>
                  <strong class="mono-num">{item.ratio.toFixed(2)} / {item.minRatio}</strong>
                </div>
                <div class="prog-track">
                  <div class={`prog-fill ${progClass(item.ratioProgress, item.ratioMet)}`} style={{ width: `${item.ratioProgress}%` }} />
                </div>
              </div>
              <div class="t-stat-cell">
                <div class="prog-line">
                  <span style={{ color: 'var(--text-muted)' }}>{t.colSeed}</span>
                  <strong class="mono-num">{item.seedDays.toFixed(1)} / {item.minSeedDays}d</strong>
                </div>
                <div class="prog-track">
                  <div class={`prog-fill ${progClass(item.timeProgress, item.timeMet)}`} style={{ width: `${item.timeProgress}%` }} />
                </div>
              </div>
            </div>
            <div class="t-card-actions">
              {item.statusGroup === 'paused' ? (
                <button class="btn" onClick={() => runPauseResume('start', [item.hash])}>{t.resume}</button>
              ) : (
                <button class="btn" onClick={() => runPauseResume('stop', [item.hash])}>{t.pause}</button>
              )}
              <button class="btn btn-danger" onClick={() => openDeleteModal([item])}>{t.delete}…</button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && !loading && (
          <div class="empty-state">{t.noTorrentsMatch}</div>
        )}
      </div>

      {/* Safe Delete Confirmation Modal */}
      {deleteTargets && (
        <div class="modal-backdrop" onClick={() => !actionBusy && setDeleteTargets(null)}>
          <div class="modal-box narrow" onClick={(e) => e.stopPropagation()}>
            <div class="modal-head">
              <h2>{t.deleteTitle(deleteTargets.length)}</h2>
              <button class="btn btn-ghost btn-sm" onClick={() => setDeleteTargets(null)}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {t.totalSize} <strong style={{ color: 'var(--text)' }}>{formatBytes(deleteTotalBytes)}</strong>
            </div>
            <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {deleteTargets.map((item) => (
                <div key={item.hash} class="settings-row" style={{ padding: '7px 10px', fontSize: 12 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                  <span class={`status-pill sp-${item.statusGroup}`}>{item.seedDays.toFixed(1)}d</span>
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
                <strong>{t.alsoDeleteFiles}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t.keepFilesHint}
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
                  <span>{t.unfinishedWarn}</span>
                </label>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button class="btn" disabled={actionBusy} onClick={() => setDeleteTargets(null)}>{t.cancel}</button>
              <button
                class="btn btn-danger"
                disabled={actionBusy || (hasUnfinishedInDelete && !confirmUnfinished)}
                onClick={confirmDelete}
              >
                {actionBusy ? t.removing : deleteFiles ? t.btnDeleteFiles : t.btnKeepFiles}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
