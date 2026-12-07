'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fmtBrl, fmtN } from '@/lib/montagem-engine';

export const CHART_COLORS = {
  pos: '#12884f',
  acc: '#2563eb',
  neg: '#cc3535',
  mut: '#5a6a80',
  warn: '#a96a0b',
} as const;

export type ChartColor = keyof typeof CHART_COLORS;

export interface ChartSeries {
  name: string;
  color: ChartColor;
  ys: number[];
  dash?: boolean;
  fill?: boolean;
  width?: number;
}

export interface ChartMark {
  x: number;
  color: ChartColor;
  label: string;
}

interface PayoffChartProps {
  xs: number[];
  series: ChartSeries[];
  spot?: number | null;
  marks?: ChartMark[];
  height?: number;
  xLabel?: string;
  xDecimals?: number;
  xReverse?: boolean;
  tipX?: (x: number) => string;
  ariaLabel?: string;
}

function niceTicks(a: number, b: number, n: number): number[] {
  const span = b - a;
  if (!(span > 0)) return [a];
  const raw = span / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const st = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(a / st) * st; v <= b + st * 1e-6; v += st) out.push(+v.toFixed(8));
  return out;
}

export function PayoffChart({
  xs,
  series,
  spot = null,
  marks = [],
  height = 270,
  xLabel = '',
  xDecimals = 0,
  xReverse = false,
  tipX,
  ariaLabel = 'Gráfico',
}: PayoffChartProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(260, el.clientWidth || 640));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (xs.length < 2 || series.length === 0) return null;

  const all = series.flatMap((s) => s.ys);
  let lo = Math.min(0, ...all);
  let hi = Math.max(0, ...all);
  if (hi - lo < 1) {
    hi += 1;
    lo -= 1;
  }
  const pd = (hi - lo) * 0.1;
  const yMin = lo - pd;
  const yMax = hi + pd;
  const div = Math.max(Math.abs(yMin), Math.abs(yMax)) >= 10_000 ? 1000 : 1;

  const W = width;
  const H = height;
  const pl = 58;
  const pr = 14;
  const pt = 30;
  const pb = 26;
  const w = W - pl - pr;
  const h = H - pt - pb;
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const xSpan = xMax - xMin || 1;
  const X = (x: number) => (xReverse ? pl + ((xMax - x) / xSpan) * w : pl + ((x - xMin) / xSpan) * w);
  const Y = (y: number) => pt + ((yMax - y) / (yMax - yMin)) * h;
  const y0 = Math.max(pt, Math.min(pt + h, Y(0)));

  const allMarks: ChartMark[] = [...marks];
  if (spot != null) allMarks.push({ x: spot, color: 'mut', label: `R$ ${fmtN(spot)}` });
  allMarks.sort((a, b) => a.x - b.x);

  let lastX = -1e9;
  let row = 0;
  const markEls = allMarks
    .filter((m) => m.x >= xMin && m.x <= xMax)
    .map((m, idx) => {
      const px = X(m.x);
      row = px - lastX < 74 ? row + 1 : 0;
      lastX = px;
      const tw = m.label.length * 6.2 + 12;
      const bx = Math.max(pl, Math.min(W - pr - tw, px - tw / 2));
      const yy = row % 2 ? pt + 4 : 4;
      const col = CHART_COLORS[m.color];
      return (
        <g key={`mk-${idx}`}>
          <line x1={px} x2={px} y1={yy + 18} y2={pt + h} stroke={col} strokeWidth={1.2} strokeDasharray="3 4" />
          <rect x={bx} y={yy} width={tw} height={18} rx={5} fill="#ffffff" stroke="#c9d4e2" />
          <text x={bx + tw / 2} y={yy + 12.5} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={m.color === 'mut' ? '#12223a' : col}>
            {m.label}
          </text>
        </g>
      );
    });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let bi = 0;
    let bd = 1e9;
    xs.forEach((x, i) => {
      const d = Math.abs(X(x) - px);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    setHover(bi);
  };

  const hoverX = hover != null ? X(xs[hover]) : null;

  return (
    <div>
      <div
        ref={boxRef}
        className="relative w-full"
        style={{ height: H }}
        role="img"
        aria-label={ariaLabel}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block overflow-visible">
          <defs>
            <clipPath id={`${uid}u`}>
              <rect x={pl} y={pt} width={w} height={Math.max(0, y0 - pt)} />
            </clipPath>
            <clipPath id={`${uid}d`}>
              <rect x={pl} y={y0} width={w} height={Math.max(0, pt + h - y0)} />
            </clipPath>
            <clipPath id={`${uid}p`}>
              <rect x={pl} y={pt - 2} width={w} height={h + 4} />
            </clipPath>
          </defs>

          {niceTicks(yMin, yMax, 5).map((v) => (
            <g key={`y-${v}`}>
              <line x1={pl} x2={W - pr} y1={Y(v)} y2={Y(v)} stroke="#dfe6ef" strokeWidth={1} />
              <text x={pl - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="#12223a">
                {fmtN(v / div, 0)}
              </text>
            </g>
          ))}
          {niceTicks(xMin, xMax, Math.max(3, Math.floor(w / 90))).map((v) => (
            <text key={`x-${v}`} x={X(v)} y={H - 6} textAnchor="middle" fontSize={11} fill="#12223a">
              {fmtN(v, xDecimals)}
            </text>
          ))}

          {series
            .filter((se) => se.fill)
            .map((se, si) => {
              let d = `M${X(xs[0])},${y0}`;
              xs.forEach((x, i) => {
                d += `L${X(x).toFixed(1)},${Y(se.ys[i]).toFixed(1)}`;
              });
              d += `L${X(xs[xs.length - 1])},${y0}Z`;
              return (
                <g key={`fill-${si}`}>
                  <path d={d} fill={CHART_COLORS.pos} opacity={0.14} clipPath={`url(#${uid}u)`} />
                  <path d={d} fill={CHART_COLORS.neg} opacity={0.16} clipPath={`url(#${uid}d)`} />
                </g>
              );
            })}

          <line x1={pl} x2={W - pr} y1={Y(0)} y2={Y(0)} stroke="#12223a" strokeWidth={1} strokeDasharray="4 4" opacity={0.55} />

          {series.map((se, si) => {
            const d = xs.map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(se.ys[i]).toFixed(1)}`).join('');
            return (
              <path
                key={`s-${si}`}
                d={d}
                fill="none"
                stroke={CHART_COLORS[se.color]}
                strokeWidth={se.width ?? 2}
                strokeDasharray={se.dash ? '6 5' : undefined}
                strokeLinejoin="round"
                clipPath={`url(#${uid}p)`}
              />
            );
          })}

          {markEls}

          {hoverX != null && <line x1={hoverX} x2={hoverX} y1={pt} y2={pt + h} stroke="#5a6a80" strokeWidth={1} />}
        </svg>

        {hover != null && hoverX != null && (
          <div
            className="absolute pointer-events-none bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs shadow-md whitespace-nowrap max-w-[calc(100%-16px)] z-10 tabular-nums"
            style={
              hoverX > W / 2
                ? { right: Math.max(8, W - hoverX + 12), top: 34 }
                : { left: Math.max(8, hoverX + 12), top: 34 }
            }
          >
            <b className="text-dw-ink">{tipX ? tipX(xs[hover]) : fmtN(xs[hover])}</b>
            {series.map((s) => {
              const v = s.ys[hover];
              return (
                <div key={s.name} className="flex items-center gap-1.5 text-dw-ink">
                  <i className="inline-block w-2.5 h-[3px] rounded" style={{ background: CHART_COLORS[s.color] }} />
                  {s.name}:{' '}
                  <span className={v > 0.004 ? 'text-emerald-700 font-semibold' : v < -0.004 ? 'text-rose-600 font-semibold' : ''}>
                    {fmtBrl(v, { sign: true })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dw-ink mt-1.5">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center">
            <i
              className="inline-block w-[18px] mr-1.5"
              style={{ borderTop: `2px ${s.dash ? 'dashed' : 'solid'} ${CHART_COLORS[s.color]}` }}
            />
            {s.name}
          </span>
        ))}
        {spot != null && (
          <span className="inline-flex items-center">
            <i className="inline-block w-[18px] mr-1.5" style={{ borderTop: `2px dashed ${CHART_COLORS.mut}` }} />
            Preço atual
          </span>
        )}
        <span className="ml-auto">
          {xLabel} · Lucro/Prejuízo ({div === 1000 ? 'R$ mil' : 'R$'})
        </span>
      </div>
    </div>
  );
}

export function Donut({ value }: { value: number }) {
  const safeVal = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg width={64} height={64} viewBox="0 0 64 64" className="shrink-0" aria-hidden="true">
      <circle cx={32} cy={32} r={r} fill="none" stroke="#dfe6ef" strokeWidth={7} />
      <circle
        cx={32}
        cy={32}
        r={r}
        fill="none"
        stroke={CHART_COLORS.acc}
        strokeWidth={7}
        strokeLinecap="round"
        strokeDasharray={`${(c * safeVal).toFixed(1)} ${c.toFixed(1)}`}
        transform="rotate(-90 32 32)"
        style={{ transition: 'stroke-dasharray .4s' }}
      />
      <text x={32} y={36.5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#12223a">
        {Math.round(safeVal * 100)}%
      </text>
    </svg>
  );
}

export function Sparkline({ values, width = 70, height = 26 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values, 0);
  const hi = Math.max(...values, 0);
  const sp = hi - lo || 1;
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - lo) / sp) * (height - 4)).toFixed(1)}`)
    .join(' ');
  const last = values[values.length - 1];
  const zy = (height - 2 - ((0 - lo) / sp) * (height - 4)).toFixed(1);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <line x1={0} x2={width} y1={zy} y2={zy} stroke="#c9d4e2" strokeDasharray="2 3" />
      <polyline points={pts} fill="none" stroke={last >= 0 ? CHART_COLORS.pos : CHART_COLORS.neg} strokeWidth={1.6} />
    </svg>
  );
}
