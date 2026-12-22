import { useEffect, useMemo, useState } from 'preact/hooks';
import { api, formatBytes } from '../api';
import type { Dict } from '../i18n';
import type { CleanupProposalItem, CleanupProposalsResponse } from '../types';

interface Props {
  t: Dict;
  onOpenRules: () => void;
}

type SortKey = 'sizeBytes' | 'daysSinceLastView' | 'daysSinceAdded' | 'title';
type StatusFilter = 'proposed' | 'never_watched' | 'stale_view' | 'excluded' | 'all';

function itemKey(it: CleanupProposalItem): string {
  return `${it.ruleId}:${it.mediaServerId}`;
}

export function CleanupView({ t, onOpenRules }: Props) {
  const [data, setData] = useState<CleanupProposalsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('proposed');
  const [ruleFilter, setRuleFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [minGB, setMinGB] = useState('');
  const [maxGB, setMaxGB] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('sizeBytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteTargets, setDeleteTargets] = useState<CleanupProposalItem[] | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(true);
  const [addImportExclusion, setAddImportExclusion] = useState(false);
  const [busy, setBusy] = useState(false);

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
  }, [data, ruleFilter, statusFilter, search, minGB, maxGB, sortBy, sortDir]);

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

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(key);
      setSortDir(key === 'title' ? 'asc' : 'desc');
    }
  };

  const handleIgnore = async (items: CleanupProposalItem[]) => {
    setBusy(true);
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
      setBusy(false);
    }
  };

  const handleRestore = async (it: CleanupProposalItem) => {
    setBusy(true);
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
      setBusy(false);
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
    setBusy(true);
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
      setBusy(false);
    }
  };

  const sum = data?.summary;
  const totalDeleteBytes = (deleteTargets || []).reduce((acc, it) => acc + it.sizeBytes, 0);
  const evalLabel = sum?.evaluatedAt
    ? `${t.cleanupEvaluatedAt}: ${new Date(sum.evaluatedAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${sum.cached ? ` (${t.cleanupCached})` : ''}`
    : '';

  const SIZE_PRESETS = [
    { label: t.anySize, min: '' },
    { label: '≥ 5 GB', min: '5' },
    { label: '≥ 10 GB', min: '10' },
    { label: '≥ 20 GB', min: '20' },
  ];

  return (
    <div class="qbit-panel">
      <div class="brand-row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>{t.cleanupTitle}</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {t.cleanupManualOnly}{evalLabel ? ` · ${evalLabel}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button class="btn btn-sm" onClick={onOpenRules}>{t.cleanupEditRules}</button>
          <button class="btn btn-sm btn-primary" disabled={loading} onClick={() => load(true)}>
            {loading ? t.loading : `↻ ${t.refresh}`}
          </button>
        </div>
      </div>

      {error && <div class="card-err" style={{ marginBottom: 10 }}>{error}</div>}
      {notice && (
        <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 10, background: 'rgba(52,211,153,0.12)', color: 'var(--green)', fontSize: 13 }}>
          {notice}
        </div>
      )}
      {data?.warnings && data.warnings.length > 0 && (
        <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 10, background: 'rgba(245,158,11,0.12)', color: 'var(--amber)', fontSize: 12 }}>
          {data.warnings.join(' · ')}
        </div>
      )}

      {sum && (
        <div class="chips-row" style={{ marginBottom: 12 }}>
          <button class={`chip${statusFilter === 'proposed' ? ' active' : ''}`} onClick={() => setStatusFilter('proposed')}>
            <span class="chip-dot chip-ready" /> {t.all}: {sum.totalProposals}
          </button>
          <button class={`chip${statusFilter === 'never_watched' ? ' active' : ''}`} onClick={() => setStatusFilter('never_watched')}>
            <span class="chip-dot chip-early" /> {t.cleanupNeverWatched}: {sum.neverWatched}
          </button>
          <button class={`chip${statusFilter === 'stale_view' ? ' active' : ''}`} onClick={() => setStatusFilter('stale_view')}>
            <span class="chip-dot chip-progress" /> {t.cleanupStaleView}: {sum.staleView}
          </button>
          <button class={`chip${statusFilter === 'excluded' ? ' active' : ''}`} onClick={() => setStatusFilter('excluded')}>
            <span class="chip-dot chip-paused" /> {t.cleanupIgnored}: {sum.excluded}
          </button>
          <span class="chip" style={{ marginLeft: 'auto', cursor: 'default' }} title={t.reclaimTip}>
            {t.reclaimable}: <strong style={{ marginLeft: 4 }}>{formatBytes(sum.totalSizeBytes)}</strong>
          </span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
        <input
          class="input"
          style={{ flex: '1 1 200px' }}
          placeholder={t.cleanupSearchPh}
          value={search}
          onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
        />
        {ruleOptions.length > 0 && (
          <select class="select" value={ruleFilter} onChange={(e) => setRuleFilter((e.target as HTMLSelectElement).value)}>
            <option value="all">{t.all}</option>
            {ruleOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}
        <select class="select" value={sortBy} onChange={(e) => setSortBy((e.target as HTMLSelectElement).value as SortKey)}>
          <option value="sizeBytes">{t.sortSize}</option>
          <option value="daysSinceLastView">{t.cleanupStaleDaysLbl}</option>
          <option value="daysSinceAdded">{t.sortAdded}</option>
          <option value="title">{t.sortName}</option>
        </select>
        <button class="btn btn-sm" onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
          {sortDir === 'asc' ? t.asc : t.desc}
        </button>
      </div>

      <div class="chips-row" style={{ marginBottom: 12, alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.sizeLabel}</span>
        {SIZE_PRESETS.map((p) => (
          <button
            key={p.label}
            class={`chip${minGB === p.min && maxGB === '' ? ' active' : ''}`}
            onClick={() => { setMinGB(p.min); setMaxGB(''); }}
          >
            {p.label}
          </button>
        ))}
        <input class="input" type="number" min="0" placeholder={t.minGB} style={{ width: 82 }} value={minGB} onInput={(e) => setMinGB((e.target as HTMLInputElement).value)} />
        <input class="input" type="number" min="0" placeholder={t.maxGB} style={{ width: 82 }} value={maxGB} onInput={(e) => setMaxGB((e.target as HTMLInputElement).value)} />
      </div>

      {selectedItems.length > 0 && (
        <div class="settings-row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <strong>{selectedItems.length} {t.selected}</strong>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <button class="btn btn-sm" disabled={busy} onClick={() => handleIgnore(selectedItems)}>
              {t.cleanupIgnoreSelected}
            </button>
            <button class="btn btn-sm btn-danger" disabled={busy} onClick={() => openDeleteModal(selectedItems)}>
              {t.deleteSelected}
            </button>
            <button class="btn btn-sm btn-ghost" onClick={() => setSelected(new Set())}>{t.clear}</button>
          </div>
        </div>
      )}

      {data && (!data.rules || data.rules.filter((r) => r.enabled).length === 0) ? (
        <div class="empty-state" style={{ padding: 28 }}>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13.5 }}>{t.cleanupNoRules}</p>
          <button class="btn btn-primary" onClick={onOpenRules}>{t.cleanupEditRules}</button>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          {loading ? t.loading : t.cleanupEmpty}
        </div>
      ) : (
        <>
          <div class="qbit-table-wrap" style={{ overflowX: 'auto' }}>
            <table class="qbit-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('title')}>Título</th>
                  <th>Regla</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('sizeBytes')}>{t.colSize}</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('daysSinceAdded')}>Agregado</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('daysSinceLastView')}>Últ. vista</th>
                  <th>Motivo</th>
                  <th style={{ textAlign: 'right' }}>{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((it) => {
                  const k = itemKey(it);
                  const pillCls = it.excluded
                    ? 'paused'
                    : it.matchReasonCode === 'never_watched'
                      ? 'early'
                      : 'progress';
                  return (
                    <tr key={k}>
                      <td>
                        {!it.excluded && (
                          <input type="checkbox" checked={selected.has(k)} onChange={() => toggleSelect(it)} />
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{it.title}{it.year ? ` (${it.year})` : ''}</div>
                        <div class="cleanup-meta">
                          {it.mediaType === 'show'
                            ? `${it.viewedEpisodeCount ?? 0}/${it.episodeCount ?? 0} eps`
                            : 'Movie'}
                          {it.arrType ? ` · ${it.arrType}` : ` · ${t.cleanupNoArrLink}`}
                        </div>
                      </td>
                      <td>{it.ruleName}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatBytes(it.sizeBytes)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{it.daysSinceAdded}d</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{it.daysSinceLastView >= 0 ? `${it.daysSinceLastView}d` : '—'}</td>
                      <td>
                        <span class={`status-pill ${pillCls}`}>{it.matchReason}</span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {it.excluded ? (
                            <button class="btn btn-sm" disabled={busy} onClick={() => handleRestore(it)}>{t.cleanupRestoreBtn}</button>
                          ) : (
                            <>
                              <button class="btn btn-sm" disabled={busy} onClick={() => handleIgnore([it])}>{t.cleanupIgnoreBtn}</button>
                              <button class="btn btn-sm btn-danger" disabled={busy || !it.canDelete} title={!it.canDelete ? t.cleanupNoArrLink : ''} onClick={() => openDeleteModal([it])}>
                                {t.cleanupDeleteBtn}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div class="qbit-cards-mobile">
            {filtered.map((it) => {
              const k = itemKey(it);
              const pillCls = it.excluded
                ? 'paused'
                : it.matchReasonCode === 'never_watched'
                  ? 'early'
                  : 'progress';
              return (
                <div key={k} class="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    {!it.excluded && (
                      <input type="checkbox" style={{ marginTop: 4 }} checked={selected.has(k)} onChange={() => toggleSelect(it)} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{it.title}{it.year ? ` (${it.year})` : ''}</div>
                      <div class="cleanup-meta">{it.ruleName} · {formatBytes(it.sizeBytes)} · {it.daysSinceAdded}d</div>
                    </div>
                  </div>
                  <div class="cleanup-reason">
                    <span class={`status-pill ${pillCls}`}>{it.matchReason}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {it.excluded ? (
                      <button class="btn btn-sm" disabled={busy} onClick={() => handleRestore(it)}>{t.cleanupRestoreBtn}</button>
                    ) : (
                      <>
                        <button class="btn btn-sm" disabled={busy} onClick={() => handleIgnore([it])}>{t.cleanupIgnoreBtn}</button>
                        <button class="btn btn-sm btn-danger" disabled={busy || !it.canDelete} onClick={() => openDeleteModal([it])}>
                          {t.cleanupDeleteBtn}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {deleteTargets && (
        <div class="modal-backdrop" onClick={() => !busy && setDeleteTargets(null)}>
          <div class="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div class="modal-head">
              <h2>{t.cleanupDeleteTitle(deleteTargets.length)}</h2>
              <button class="btn btn-ghost btn-sm" disabled={busy} onClick={() => setDeleteTargets(null)}>✕</button>
            </div>
            <div class="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t.cleanupDeleteWarn}</div>
              <div style={{ maxHeight: 160, overflowY: 'auto', fontSize: 13, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
                {deleteTargets.map((it) => (
                  <div key={itemKey(it)} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', gap: 8 }}>
                    <span>{it.title}</span>
                    <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatBytes(it.sizeBytes)}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13.5 }}>
                {t.totalSize} <strong>{formatBytes(totalDeleteBytes)}</strong>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={deleteFiles} onChange={(e) => setDeleteFiles((e.target as HTMLInputElement).checked)} />
                <span>{t.cleanupDeleteFilesLbl}</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={addImportExclusion} onChange={(e) => setAddImportExclusion((e.target as HTMLInputElement).checked)} />
                <span>{t.cleanupExcludeArrLbl}</span>
              </label>
            </div>
            <div class="modal-footer">
              <button class="btn" disabled={busy} onClick={() => setDeleteTargets(null)}>{t.cancel}</button>
              <button class="btn btn-danger" disabled={busy} onClick={confirmDelete}>
                {busy ? t.removing : t.cleanupBtnDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
