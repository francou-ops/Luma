interface Props {
  values?: number[];
  color?: string;
  height?: number;
  max?: number;
}

export function Sparkline({ values = [], color = '#818cf8', height = 34, max }: Props) {
  if (values.length < 2) {
    return (
      <svg viewBox={`0 0 120 ${height}`} style={{ width: '100%', height }} aria-hidden="true">
        <line
          x1="0"
          y1={height - 4}
          x2="120"
          y2={height - 4}
          stroke="rgba(255,255,255,0.12)"
          stroke-width="1.5"
          stroke-dasharray="3 3"
        />
      </svg>
    );
  }

  const hi = max ?? Math.max(...values, 1);
  const lo = 0;
  const span = Math.max(hi - lo, 1);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 120;
    const y = height - 3 - ((Math.min(v, hi) - lo) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M ${pts.join(' L ')}`;
  const areaPath = `${linePath} L 120,${height} L 0,${height} Z`;

  return (
    <svg viewBox={`0 0 120 ${height}`} preserveAspectRatio="none" style={{ width: '100%', height }} aria-hidden="true">
      <path d={areaPath} fill={color} opacity="0.16" />
      <path d={linePath} fill="none" stroke={color} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}
