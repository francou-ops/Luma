import { useEffect, useMemo, useState } from 'preact/hooks';
import { api, formatBytes } from '../api';
import type { Dict } from '../i18n';
import type { CleanupProposalItem, CleanupProposalsResponse, CleanupRule } from '../types';

interface Props {
  t: Dict;
  onOpenRules: () => void;
}

type SortKey = 'sizeBytes' | 'daysSinceLastView' | 'daysSinceAdded' | 'title';
type StatusFilter = 'proposed' | 'never_watched' | 'stale_view' | 'excluded' | 'all';

function itemKey(it: CleanupProposalItem): string {
  return `${it.ruleId}:${it.mediaServerId}`;
}

function statusGroupFor(it: CleanupProposalItem): 'early' | 'progress' | 'paused' {
  if (it.excluded) return 'paused';
  if (it.matchReasonCode === 'never_watched') return 'early';
  return 'progress';
}

function statusBadgeLabel(it: CleanupProposalItem, t: Dict): string {
  if (it.excluded) return t.cleanupIgnored;
  if (it.matchReasonCode === 'never_watched') return t.cleanupNeverWatched;
  return t.cleanupStaleView;
}

export function CleanupView({ t, onOpenRules }: Props) {
  const SIZE_PRESETS = [
    { label: t.anySize, min: '' },
    { label: '≥ 5 GB', min: '5' },
    { label: '≥ 10 GB', min: '10' },
    { label: '≥ 20 GB', min: '20' },
    { label: '≥ 50 GB', min: '50' },
  ];

  const [data, setData] = useState<CleanupProposalsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('proposed');
  const [ruleFilter, setRuleFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [minGB, setMinGB] = useState('');
  const [maxGB, setMaxGB] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('sizeBytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteTargets, setDeleteTargets] = useState<CleanupProposalItem[] | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(true);
  const [addImportExclusion, setAddImportExclusion] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const activeFilterCount =
    (ruleFilter !== 'all' ? 1 : 0) +
    (mediaTypeFilter !== 'all' ? 1 : 0) +
    (minGB !== '' ? 1 : 0) +
    (maxGB !== '' ? 1 : 0);

  const load = async (refresh = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.cleanupProposals(refresh);
      setData(res);
      setSelected((prev) => {
        const alive = new Set(res.items.map(itemKey));
        const next = new Set<string>();
        prev.forEach((k) => {
          if (alive.has(k)) next.add(k);
        });
        return next;
      });
    } catch (e) {
      setError((e as Error).message || 'Failed to load cleanup proposals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, []);

  const rulesById = useMemo(() => {
    const m = new Map<string, CleanupRule>();
    for (const r of data?.rules || []) {
      m.set(r.id, r);
    }
    return m;
  }, [data]);

  const ruleOptions = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, string>();
    for (const r of data.rules || []) {
      if (r.enabled) seen.set(r.id, r.name || r.libraryId);
    }
    for (const it of data.items) {
      if (!seen.has(it.ruleId)) seen.set(it.ruleId, it.ruleName || it.ruleId);
    }
    return Array.from(seen.entries());
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const min = minGB !== '' ? parseFloat(minGB) : NaN;
    const max = maxGB !== '' ? parseFloat(maxGB) : NaN;

    const list = data.items.filter((it) => {
      if (ruleFilter !== 'all' && it.ruleId !== ruleFilter) return false;
      if (mediaTypeFilter !== 'all' && it.mediaType !== mediaTypeFilter) return false;
      if (statusFilter === 'proposed' && !it.matched) return false;
      if (statusFilter === 'never_watched' && (!it.matched || it.matchReasonCode !== 'never_watched')) return false;
      if (statusFilter === 'stale_view' && (!it.matched || (it.matchReasonCode !== 'stale_view' && it.matchReasonCode !== 'both'))) return false;
      if (statusFilter === 'excluded' && !it.excluded) return false;
      if (!Number.isNaN(min) && it.sizeGB < min) return false;
      if (!Number.isNaN(max) && it.sizeGB > max) return false;
      if (q && !it.title.toLowerCase().includes(q) && !it.ruleName.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortBy === 'sizeBytes') cmp = a.sizeBytes - b.sizeBytes;
      else if (sortBy === 'daysSinceLastView') cmp = a.daysSinceLastView - b.daysSinceLastView;
      else if (sortBy === 'daysSinceAdded') cmp = a.daysSinceAdded - b.daysSinceAdded;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [data, ruleFilter, mediaTypeFilter, statusFilter, search, minGB, maxGB, sortBy, sortDir]);

  const selectedItems = useMemo(
    () => (data ? data.items.filter((it) => selected.has(itemKey(it))) : []),
    [data, selected],
  );

  const toggleSelect = (it: CleanupProposalItem) => {
    const k = itemKey(it);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected(new Set(filtered.filter((it) => !it.excluded).map(itemKey)));
  };

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir(key === 'title' ? 'asc' : 'desc');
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

  const handleIgnore = async (items: CleanupProposalItem[]) => {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      for (const it of items) {
        await api.cleanupExclude({
          action: 'add',
          mediaServerId: it.mediaServerId,
          mediaType: it.mediaType,
          title: it.title,
          ruleId: it.ruleId,
        });
      }
      setSelected(new Set());
      setNotice(t.cleanupIgnoredNotice(items.length));
      await load(true);
    } catch (e) {
      setError((e as Error).message || 'Failed to ignore item(s)');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestore = async (it: CleanupProposalItem) => {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      await api.cleanupExclude({
        action: 'remove',
        mediaServerId: it.mediaServerId,
        mediaType: it.mediaType,
        title: it.title,
        ruleId: it.exclusionRuleId || it.ruleId,
      });
      setNotice(t.cleanupRestoredNotice(it.title));
      await load(true);
    } catch (e) {
      setError((e as Error).message || 'Failed to restore item');
    } finally {
      setActionBusy(false);
    }
  };

  const openDeleteModal = (items: CleanupProposalItem[]) => {
    const deletable = items.filter((it) => it.canDelete && it.arrServiceId && it.arrId);
    if (deletable.length === 0) {
      setError(t.cleanupNoArrLink);
      return;
    }
    setDeleteFiles(true);
    setAddImportExclusion(false);
    setDeleteTargets(deletable);
  };

  const confirmDelete = async () => {
    if (!deleteTargets || deleteTargets.length === 0) return;
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = deleteTargets.map((it) => ({
        mediaServerId: it.mediaServerId,
        mediaType: it.mediaType,
        arrServiceId: it.arrServiceId!,
        arrId: it.arrId!,
        title: it.title,
      }));
      const res = await api.cleanupDelete(payload, deleteFiles, addImportExclusion);
      setDeleteTargets(null);
      setSelected(new Set());
      if (res.failed && res.failed.length > 0) {
        setError(res.failed.join(' · '));
      }
      if (res.deleted > 0) {
        setNotice(t.cleanupDeletedNotice(res.deleted));
      }
      await load(true);
    } catch (e) {
      setError((e as Error).message || 'Delete failed');
    } finally {
      setActionBusy(false);
    }
  };

  const sum = data?.summary;
  const deleteTotalBytes = useMemo(
    () => (deleteTargets ? deleteTargets.reduce((acc, it) => acc + it.sizeBytes, 0) : 0),
    [deleteTargets],
  );
  const evalLabel = sum?.evaluatedAt
    ? `${t.cleanupEvaluatedAt}: ${new Date(sum.evaluatedAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${sum.cached ? ` (${t.cleanupCached})` : ''}`
    : '';

  const pct = (val: number, max: number) => (max > 0 ? Math.min(100, Math.max(0, (val / max) * 100)) : 0);

  return (
    <div class="qbit-panel">
      {/* Top toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {t.cleanupTitle} · {t.cleanupManualOnly}{evalLabel ? ` · ${evalLabel}` : ''}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button class="btn btn-sm" onClick={onOpenRules}>{t.cleanupEditRules}</button>
          <button class="btn btn-sm btn-primary" onClick={() => load(true)} disabled={loading}>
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
      {data?.warnings && data.warnings.length > 0 && (
        <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)', fontSize: 12.5, color: 'var(--amber)' }}>
          {data.warnings.join(' · ')}
        </div>
      )}

      {/* Summary status chips */}
      {sum && (
        <div class="chips-row">
          <button class={`stat-chip${statusFilter === 'proposed' ? ' active' : ''}`} onClick={() => setStatusFilter('proposed')}>
            <span class="chip-dot chip-ready" /> {t.all} <strong>{sum.totalProposals}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'never_watched' ? ' active' : ''}`} onClick={() => setStatusFilter('never_watched')}>
            <span class="chip-dot chip-early" /> {t.cleanupNeverWatched} <strong>{sum.neverWatched}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'stale_view' ? ' active' : ''}`} onClick={() => setStatusFilter('stale_view')}>
            <span class="chip-dot chip-progress" /> {t.cleanupStaleView} <strong>{sum.staleView}</strong>
          </button>
          <button class={`stat-chip${statusFilter === 'excluded' ? ' active' : ''}`} onClick={() => setStatusFilter('excluded')}>
            <span class="chip-dot chip-paused" /> {t.cleanupIgnored} <strong>{sum.excluded}</strong>
          </button>
          <span class="reclaim-badge" title={t.reclaimTip}>
            {t.reclaimable}: {formatBytes(sum.totalSizeBytes)}
          </span>
        </div>
      )}

      {/* Filters including GB size filter */}
      <div class={`filters-bar${mobileFiltersOpen ? ' open' : ''}`}>
        <div class="search-row">
          <input
            class="input search-input"
            type="search"
            placeholder={t.cleanupSearchPh}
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
          <select class="select" value={ruleFilter} onChange={(e) => setRuleFilter((e.target as HTMLSelectElement).value)}>
            <option value="all">{t.all}</option>
            {ruleOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <select class="select" value={mediaTypeFilter} onChange={(e) => setMediaTypeFilter((e.target as HTMLSelectElement).value)}>
            <option value="all">{t.cleanupMediaTypeLbl}: {t.all}</option>
            <option value="movie">{t.cleanupTypeMovie}</option>
            <option value="show">{t.cleanupTypeShow}</option>
          </select>
          <div class="gb-pair">
            <input
              class="input"
              type="number"
              min="0"
              step="1"
              placeholder={t.minGB}
              value={minGB}
              onInput={(e) => setMinGB((e.target as HTMLInputElement).value)}
            />
            <input
              class="input"
              type="number"
              min="0"
              step="1"
              placeholder={t.maxGB}
              value={maxGB}
              onInput={(e) => setMaxGB((e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="mobile-sort-only">
            <select class="select" style={{ flex: 1 }} value={sortBy} onChange={(e) => handleSort((e.target as HTMLSelectElement).value as SortKey)}>
              <option value="sizeBytes">{t.sortSize}</option>
              <option value="daysSinceLastView">{t.cleanupStaleDaysLbl}</option>
              <option value="daysSinceAdded">{t.sortAdded}</option>
              <option value="title">{t.sortName}</option>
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
              <button class="btn btn-sm" onClick={selectAllVisible}>{t.selectVisible} ({filtered.filter((it) => !it.excluded).length})</button>
              {selected.size > 0 && (
                <button class="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>{t.clear}</button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedItems.length > 0 && (
        <div class="bulk-bar">
          <span>
            <strong>{selectedItems.length}</strong> {t.selected} ·{' '}
            {formatBytes(selectedItems.reduce((acc, x) => acc + x.sizeBytes, 0))}
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button class="btn btn-sm" disabled={actionBusy} onClick={() => handleIgnore(selectedItems)}>
              {t.cleanupIgnoreSelected}
            </button>
            <button class="btn btn-sm btn-danger" disabled={actionBusy} onClick={() => openDeleteModal(selectedItems)}>
              {t.deleteSelected}
            </button>
            <button class="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>{t.clear}</button>
          </div>
        </div>
      )}

      {data && (!data.rules || data.rules.filter((r) => r.enabled).length === 0) ? (
        <div class="empty-state">
          <p style={{ margin: 0, maxWidth: 420, fontSize: 13.5, color: 'var(--text-muted)' }}>{t.cleanupNoRules}</p>
          <button class="btn btn-primary" onClick={onOpenRules}>{t.cleanupEditRules}</button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div class="table-card">
            <table class="qbit-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      checked={filtered.some((it) => !it.excluded) && filtered.filter((it) => !it.excluded).every((it) => selected.has(itemKey(it)))}
                      onChange={(e) => {
                        if ((e.target as HTMLInputElement).checked) selectAllVisible();
                        else setSelected(new Set());
                      }}
                    />
                  </th>
                  {sortTh('title', t.colTitle)}
                  <th>{t.colStatus}</th>
                  {sortTh('sizeBytes', t.colSize)}
                  {sortTh('daysSinceAdded', t.colAdded)}
                  {sortTh('daysSinceLastView', t.colLastView)}
                  <th style={{ textAlign: 'right' }}>{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((it) => {
                  const k = itemKey(it);
                  const sg = statusGroupFor(it);
                  const rule = rulesById.get(it.ruleId);
                  const maxAdded = rule?.minUnwatchedAddedDays || 90;
                  const maxStale = rule?.minDaysSinceLastView || 90;
                  const addedPct = pct(it.daysSinceAdded, maxAdded);
                  const stalePct = it.daysSinceLastView >= 0 ? pct(it.daysSinceLastView, maxStale) : 0;
                  return (
                    <tr key={k} class={`b-${sg}`}>
                      <td>
                        {!it.excluded && (
                          <input type="checkbox" checked={selected.has(k)} onChange={() => toggleSelect(it)} />
                        )}
                      </td>
                      <td>
                        <div class="torrent-name" title={it.title}>
                          {it.title}{it.year ? ` (${it.year})` : ''}
                        </div>
                        <div class="torrent-meta">
                          <span class="mini-tag">{it.ruleName}</span>
                          {it.mediaType === 'show'
                            ? <span class="mini-tag">{it.viewedEpisodeCount ?? 0}/{it.episodeCount ?? 0} eps</span>
                            : <span class="mini-tag">{t.cleanupTypeMovie}</span>}
                          <span class="mini-tag">{it.arrType ? it.arrType : t.cleanupNoArrLink}</span>
                        </div>
                      </td>
                      <td>
                        <span class={`status-pill sp-${sg}`} title={it.matchReason}>{statusBadgeLabel(it, t)}</span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatBytes(it.sizeBytes)}</td>
                      <td>
                        <div class="prog-stack" style={{ minWidth: 88 }}>
                          <div class="prog-line">
                            <strong>{it.daysSinceAdded}d</strong>
                            <span style={{ color: 'var(--text-muted)' }}>/ {maxAdded}d</span>
                          </div>
                          <div class="prog-track">
                            <div class={`prog-fill ${it.daysSinceAdded > maxAdded ? 'ok' : 'warn'}`} style={{ width: `${addedPct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        {it.daysSinceLastView >= 0 ? (
                          <div class="prog-stack" style={{ minWidth: 88 }}>
                            <div class="prog-line">
                              <strong>{it.daysSinceLastView}d</strong>
                              <span style={{ color: 'var(--text-muted)' }}>/ {maxStale}d</span>
                            </div>
                            <div class="prog-track">
                              <div class={`prog-fill ${it.daysSinceLastView > maxStale ? 'ok' : 'warn'}`} style={{ width: `${stalePct}%` }} />
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {it.excluded ? (
                            <button class="btn btn-sm" disabled={actionBusy} onClick={() => handleRestore(it)}>{t.cleanupRestoreBtn}</button>
                          ) : (
                            <>
                              <button class="btn btn-sm" disabled={actionBusy} onClick={() => handleIgnore([it])}>{t.cleanupIgnoreBtn}</button>
                              <button
                                class="btn btn-sm btn-danger"
                                disabled={actionBusy || !it.canDelete}
                                title={!it.canDelete ? t.cleanupNoArrLink : ''}
                                onClick={() => openDeleteModal([it])}
                              >
                                {t.delete}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && !loading && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      {t.cleanupEmpty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div class={`qbit-cards-mobile${selectedItems.length > 0 ? ' has-bulk' : ''}`}>
            {filtered.map((it) => {
              const k = itemKey(it);
              const sg = statusGroupFor(it);
              const rule = rulesById.get(it.ruleId);
              const maxAdded = rule?.minUnwatchedAddedDays || 90;
              const maxStale = rule?.minDaysSinceLastView || 90;
              const addedPct = pct(it.daysSinceAdded, maxAdded);
              const stalePct = it.daysSinceLastView >= 0 ? pct(it.daysSinceLastView, maxStale) : 0;
              return (
                <div key={k} class={`t-card b-${sg}`}>
                  <div class="t-card-top">
                    {!it.excluded && (
                      <label class="t-check-wrap">
                        <input type="checkbox" checked={selected.has(k)} onChange={() => toggleSelect(it)} />
                      </label>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div class="t-card-title" title={it.title}>{it.title}{it.year ? ` (${it.year})` : ''}</div>
                      <div class="torrent-meta">
                        <span class={`status-pill sp-${sg}`}>{statusBadgeLabel(it, t)}</span>
                        <span class="mini-tag mono-num"><strong>{formatBytes(it.sizeBytes)}</strong></span>
                        <span class="mini-tag">{it.ruleName}</span>
                      </div>
                    </div>
                  </div>
                  <div class="t-stats-grid">
                    <div class="t-stat-cell">
                      <div class="prog-line">
                        <span style={{ color: 'var(--text-muted)' }}>{t.colAdded}</span>
                        <strong class="mono-num">{it.daysSinceAdded} / {maxAdded}d</strong>
                      </div>
                      <div class="prog-track">
                        <div class={`prog-fill ${it.daysSinceAdded > maxAdded ? 'ok' : 'warn'}`} style={{ width: `${addedPct}%` }} />
                      </div>
                    </div>
                    <div class="t-stat-cell">
                      <div class="prog-line">
                        <span style={{ color: 'var(--text-muted)' }}>{t.colLastView}</span>
                        <strong class="mono-num">{it.daysSinceLastView >= 0 ? `${it.daysSinceLastView} / ${maxStale}d` : '—'}</strong>
                      </div>
                      <div class="prog-track">
                        <div class={`prog-fill ${it.daysSinceLastView > maxStale ? 'ok' : 'low'}`} style={{ width: `${stalePct}%` }} />
                      </div>
                    </div>
                  </div>
                  <div class="t-card-actions">
                    {it.excluded ? (
                      <button class="btn" disabled={actionBusy} onClick={() => handleRestore(it)}>{t.cleanupRestoreBtn}</button>
                    ) : (
                      <>
                        <button class="btn" disabled={actionBusy} onClick={() => handleIgnore([it])}>{t.cleanupIgnoreBtn}</button>
                        <button class="btn btn-danger" disabled={actionBusy || !it.canDelete} onClick={() => openDeleteModal([it])}>{t.delete}…</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && !loading && (
              <div class="empty-state">{t.cleanupEmpty}</div>
            )}
          </div>
        </>
      )}

      {/* Explicit Delete Confirmation Modal */}
      {deleteTargets && (
        <div class="modal-backdrop" onClick={() => !actionBusy && setDeleteTargets(null)}>
          <div class="modal-box narrow" onClick={(e) => e.stopPropagation()}>
            <div class="modal-head">
              <h2>{t.cleanupDeleteTitle(deleteTargets.length)}</h2>
              <button class="btn btn-ghost btn-sm" onClick={() => setDeleteTargets(null)}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {t.totalSize} <strong style={{ color: 'var(--text)' }}>{formatBytes(deleteTotalBytes)}</strong>
            </div>
            <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {deleteTargets.map((it) => (
                <div key={itemKey(it)} class="settings-row" style={{ padding: '7px 10px', fontSize: 12 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                  <span class={`status-pill sp-${statusGroupFor(it)}`}>{formatBytes(it.sizeBytes)}</span>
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
                <strong>{t.cleanupDeleteFilesLbl}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t.cleanupDeleteWarn}</div>
              </span>
            </label>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={addImportExclusion}
                onChange={(e) => setAddImportExclusion((e.target as HTMLInputElement).checked)}
                style={{ marginTop: 2 }}
              />
              <span>{t.cleanupExcludeArrLbl}</span>
            </label>
            <div class="modal-footer">
              <button class="btn" disabled={actionBusy} onClick={() => setDeleteTargets(null)}>{t.cancel}</button>
              <button class="btn btn-danger" disabled={actionBusy} onClick={confirmDelete}>
                {actionBusy ? t.removing : t.cleanupBtnDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
