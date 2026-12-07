import React from 'react';
import type { ChartData } from '../types/document';

const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const W = 640;
const H = 300;
const PAD = { l: 52, r: 16, t: 14, b: 38 };

/** Round axis ticks (0, 25, 50, 75, 100 rather than 0, 23.7, 47.4...). */
function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) max = min + 1;
  const raw = (max - min) / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const fmt = (n: number) =>
  Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : String(+n.toFixed(2));

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const Legend: React.FC<{ items: Array<{ name: string; color: string }> }> = ({ items }) => (
  <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] text-mute">
    {items.map((it, i) => (
      <span key={i} className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} />
        {it.name || `Series ${i + 1}`}
      </span>
    ))}
  </div>
);

/** A small dependency-free SVG chart. Colours come from CSS variables so it follows light / dark. */
export const ChartGraphic: React.FC<{ data: ChartData }> = ({ data }) => {
  const labels = data.labels ?? [];
  const series = (data.series ?? []).filter((s) => s && Array.isArray(s.values));
  const title = data.title ? <div className="mb-1 text-center text-[14px] font-semibold text-ink">{data.title}</div> : null;

  if (!labels.length || !series.length) {
    return (
      <div>
        {title}
        <p className="py-8 text-center text-[13px] text-mute">This chart has no data yet.</p>
      </div>
    );
  }

  if (data.chartType === 'pie') return <Pie title={title} labels={labels} values={series[0].values} />;

  const all = series.flatMap((s) => s.values.map((v) => (Number.isFinite(v) ? v : 0)));
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const y = (v: number) => PAD.t + innerH - ((v - lo) / (hi - lo || 1)) * innerH;
  const slot = innerW / labels.length;
  const zero = y(0);
  const every = Math.ceil(labels.length / 12);

  return (
    <div>
      {title}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={data.title || 'Chart'} className="block w-full" style={{ height: 'auto' }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={t === 0 ? 1.4 : 1} />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--mute)">
              {fmt(t)}
            </text>
          </g>
        ))}

        {data.chartType === 'line'
          ? series.map((s, si) => {
              const pts = labels.map((_, i) => [PAD.l + slot * (i + 0.5), y(Number(s.values[i]) || 0)] as const);
              return (
                <g key={si}>
                  <polyline
                    points={pts.map((p) => p.join(',')).join(' ')}
                    fill="none"
                    stroke={COLORS[si % COLORS.length]}
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {pts.map((p, i) => (
                    <circle key={i} cx={p[0]} cy={p[1]} r="3.6" fill="var(--main)" stroke={COLORS[si % COLORS.length]} strokeWidth="2.2" />
                  ))}
                </g>
              );
            })
          : labels.map((_, i) => {
              const group = slot * 0.72;
              const bw = group / series.length;
              return series.map((s, si) => {
                const v = Number(s.values[i]) || 0;
                const top = y(Math.max(v, 0));
                const h = Math.max(1, Math.abs(y(v) - zero));
                return (
                  <rect
                    key={`${i}-${si}`}
                    x={PAD.l + slot * i + (slot - group) / 2 + bw * si + 1}
                    y={v >= 0 ? top : zero}
                    width={Math.max(2, bw - 2)}
                    height={h}
                    rx="3"
                    fill={COLORS[si % COLORS.length]}
                  >
                    <title>{`${s.name || `Series ${si + 1}`} · ${labels[i]}: ${v}`}</title>
                  </rect>
                );
              });
            })}

        {labels.map((l, i) =>
          i % every === 0 ? (
            <text key={i} x={PAD.l + slot * (i + 0.5)} y={H - PAD.b + 18} textAnchor="middle" fontSize="11.5" fill="var(--mute)">
              {clip(l, Math.max(6, Math.floor(slot / 6.5)))}
            </text>
          ) : null
        )}
      </svg>
      {series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: COLORS[i % COLORS.length] }))} />}
    </div>
  );
};

const Pie: React.FC<{ title: React.ReactNode; labels: string[]; values: number[] }> = ({ title, labels, values }) => {
  const vals = labels.map((_, i) => Math.max(0, Number(values[i]) || 0));
  const total = vals.reduce((a, b) => a + b, 0);
  const cx = 120;
  const cy = 120;
  const r = 104;
  let angle = -Math.PI / 2;

  const slices = vals.map((v, i) => {
    const sweep = total ? (v / total) * Math.PI * 2 : 0;
    const a0 = angle;
    angle += sweep;
    const large = sweep > Math.PI ? 1 : 0;
    const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
    const d =
      sweep >= Math.PI * 2 - 1e-6
        ? `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`
        : `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(angle)} Z`;
    return { d, v, color: COLORS[i % COLORS.length], label: labels[i] };
  });

  return (
    <div>
      {title}
      <div className="flex flex-wrap items-center justify-center gap-6 py-2">
        <svg viewBox="0 0 240 240" role="img" className="h-[190px] w-[190px] shrink-0">
          {total === 0 ? (
            <circle cx={cx} cy={cy} r={r} fill="var(--card-hover)" />
          ) : (
            slices.map((s, i) => (
              <path key={i} d={s.d} fill={s.color} stroke="var(--main)" strokeWidth="2">
                <title>{`${s.label}: ${s.v}`}</title>
              </path>
            ))
          )}
        </svg>
        <ul className="space-y-1 text-[12.5px] text-mute">
          {slices.map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
              <span className="text-ink">{s.label}</span>
              <span>{total ? `${Math.round((s.v / total) * 100)}%` : '—'}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
