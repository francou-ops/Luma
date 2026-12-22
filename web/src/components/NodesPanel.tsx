import { formatSpeed } from '../api';
import type { Dict } from '../i18n';
import type { Service, StatusResponse } from '../types';
import { Sparkline } from './Sparkline';

interface Props {
  nodes: Service[];
  status: StatusResponse | null;
  t: Dict;
}

function stats(values?: number[]) {
  if (!values || values.length === 0) return { avg: 0, peak: 0 };
  const sum = values.reduce((a, b) => a + b, 0);
  return { avg: sum / values.length, peak: Math.max(...values) };
}

function loadColor(pct: number): string {
  if (pct >= 85) return 'var(--red)';
  if (pct >= 65) return 'var(--amber)';
  return 'var(--accent-a)';
}

function tempColor(c: number): string {
  if (c >= 80) return 'var(--red)';
  if (c >= 65) return 'var(--amber)';
  return 'var(--green)';
}

function fmtSize(gb: number): string {
  return gb >= 1000 ? `${(gb / 1024).toFixed(1)} TB` : `${Math.round(gb)} GB`;
}

export function NodesPanel({ nodes, status, t }: Props) {
  if (nodes.length === 0) return null;
  return (
    <>
      {nodes.map((node) => {
        const entry = status?.services[node.id];
        const g = entry?.glances;
        const online = entry?.ping?.online;
        const running = g?.containers?.filter((c) => /^(run|health|up)/i.test(c.status)).length ?? 0;
        const totalCt = g?.containers?.length ?? 0;
        const cpu = stats(g?.cpuHistory);
        const mem = stats(g?.memHistory);
        const tmp = stats(g?.tempHistory);

        return (
          <section class="group-section node-section" key={node.id}>
            <div class="node-head">
              <h2 class="group-title" style={{ margin: 0 }}>{node.name}</h2>
              <div class="node-head-meta">
                {node.description && <span class="node-desc">{node.description}</span>}
                {g?.uptime && <span class="cmd-pill mono-num">{t.up} {g.uptime}</span>}
                {g && !g.error && totalCt > 0 && (
                  <span class="cmd-pill">{running}/{totalCt} Docker</span>
                )}
                <span class={`cmd-pill ${online ? 'ok' : 'warn'}`}>{online ? 'Online' : 'Offline'}</span>
              </div>
            </div>

            {!g || g.error ? (
              <div class="card-err">{g?.error || t.loading}</div>
            ) : (
              <>
                <div class="node-charts">
                  <div class="node-chart">
                    <div class="node-chart-top">
                      <span>CPU</span>
                      <strong class="mono-num" style={{ color: loadColor(g.cpuPercent) }}>{Math.round(g.cpuPercent)}%</strong>
                    </div>
                    <Sparkline values={g.cpuHistory} color={loadColor(g.cpuPercent)} height={72} max={100} />
                    <div class="node-chart-foot mono-num">
                      <span>{t.avg} {cpu.avg.toFixed(0)}%</span>
                      <span>{t.peak} {cpu.peak.toFixed(0)}%</span>
                    </div>
                  </div>

                  <div class="node-chart">
                    <div class="node-chart-top">
                      <span>RAM</span>
                      <strong class="mono-num" style={{ color: loadColor(g.memPercent) }}>{Math.round(g.memPercent)}%</strong>
                    </div>
                    <Sparkline values={g.memHistory} color={loadColor(g.memPercent)} height={72} max={100} />
                    <div class="node-chart-foot mono-num">
                      <span>{g.memUsedGB} / {g.memTotalGB} GB</span>
                      <span>{t.peak} {mem.peak.toFixed(0)}%</span>
                    </div>
                  </div>

                  <div class="node-chart">
                    <div class="node-chart-top">
                      <span>{t.temperature}</span>
                      <strong class="mono-num" style={{ color: g.tempC ? tempColor(g.tempC) : undefined }}>
                        {g.tempC ? `${Math.round(g.tempC)}°C` : '—'}
                      </strong>
                    </div>
                    <Sparkline values={g.tempHistory} color={g.tempC ? tempColor(g.tempC) : 'var(--text-muted)'} height={72} max={100} />
                    <div class="node-chart-foot mono-num">
                      <span>{g.tempLabel || ''}</span>
                      <span>{t.peak} {tmp.peak ? `${tmp.peak.toFixed(0)}°C` : '—'}</span>
                    </div>
                  </div>

                  <div class="node-chart">
                    <div class="node-chart-top">
                      <span>{t.network} {g.netIface || ''}</span>
                    </div>
                    <div class="node-net-vals mono-num">
                      <span class="node-net-down">↓ {formatSpeed(g.netRxBps)}</span>
                      <span class="node-net-up">↑ {formatSpeed(g.netTxBps)}</span>
                    </div>
                    <Sparkline values={g.netRxHistory} color="var(--accent-a)" height={36} />
                    <Sparkline values={g.netTxHistory} color="var(--accent-b)" height={36} />
                  </div>
                </div>

                {g.disks && g.disks.length > 0 && (
                  <div class="node-disks">
                    {g.disks.map((d) => (
                      <div class="node-disk" key={d.mount}>
                        <div class="node-disk-top">
                          <span class="node-disk-mount">{d.mount}</span>
                          <strong class="mono-num" style={{ color: loadColor(d.percent) }}>{Math.round(d.percent)}%</strong>
                        </div>
                        <div class="cmd-bar node-disk-bar">
                          <div
                            class={`cmd-bar-fill${d.percent >= 85 ? ' err' : d.percent >= 65 ? ' warn' : ' brand'}`}
                            style={{ width: `${Math.min(100, d.percent)}%` }}
                          />
                        </div>
                        <div class="node-disk-foot mono-num">
                          {fmtSize(d.usedGB)} / {fmtSize(d.sizeGB)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}
