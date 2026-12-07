'use client';

import React, { useEffect, useState } from 'react';
import {
  type GreeksAggregate,
  type PositionAnalysis,
  type SimAsset,
  type SimConfig,
  type SimOperation,
  type SimPositionView,
  fmtBrl,
  fmtDateBr,
  fmtN,
  fmtPct,
  fmtSigned,
  makeGrid,
  modelLeg,
  optionSeriesCode,
  pnlAt,
  xRangeFor,
} from '@/lib/montagem-engine';
import { type ChartMark, type ChartSeries, PayoffChart } from './MontagemCharts';

export const valTone = (v: number): string =>
  v > 0.004 ? 'text-emerald-700' : v < -0.004 ? 'text-rose-600' : 'text-dw-ink';

export function KpiCard({
  icon,
  label,
  value,
  sub,
  tone = 'default',
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: 'default' | 'pos' | 'neg';
}) {
  const toneCls =
    tone === 'pos'
      ? 'bg-emerald-50 border-emerald-200'
      : tone === 'neg'
        ? 'bg-rose-50 border-rose-200'
        : 'bg-white border-slate-200';
  const icCls =
    tone === 'pos'
      ? 'bg-white text-emerald-700'
      : tone === 'neg'
        ? 'bg-white text-rose-600'
        : 'bg-slate-100 text-blue-700';
  return (
    <div className={`rounded-xl border p-3.5 flex items-center gap-3 min-w-0 ${toneCls}`}>
      <div className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${icCls}`}>{icon}</div>
      <div className="min-w-0">
        <small className="block text-xs font-semibold text-dw-ink">{label}</small>
        <b className="block text-lg font-extrabold tabular-nums leading-tight text-dw-ink truncate">{value}</b>
        {sub && <span className="block text-[11px] font-medium text-dw-ink truncate">{sub}</span>}
      </div>
    </div>
  );
}

export function GreeksGrid({ greeks, cols = 4 }: { greeks: GreeksAggregate; cols?: 2 | 4 }) {
  return (
    <div
      className={`grid gap-3 ${
        cols === 2 ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4 md:divide-x md:divide-slate-200'
      }`}
    >
      <div className={cols === 4 ? 'md:pr-3' : ''}>
        <small className="block text-xs font-semibold text-dw-ink">Delta</small>
        <b className="block text-lg font-extrabold font-mono text-dw-ink">{fmtSigned(greeks.de, 0)}</b>
        <span className="text-[11px] text-dw-ink">
          {greeks.de >= 0 ? 'Ganha com alta' : 'Ganha com queda'} (ações equiv.)
        </span>
      </div>
      <div className={cols === 4 ? 'md:px-3' : ''}>
        <small className="block text-xs font-semibold text-dw-ink">Theta (por dia)</small>
        <b className={`block text-lg font-extrabold font-mono ${valTone(greeks.th)}`}>
          {fmtBrl(greeks.th, { sign: true })}
        </b>
        <span className="text-[11px] text-dw-ink">
          {greeks.th < 0 ? 'Custo do tempo' : 'Ganha com o tempo'}
        </span>
      </div>
      <div className={cols === 4 ? 'md:px-3' : ''}>
        <small className="block text-xs font-semibold text-dw-ink">Gamma</small>
        <b className="block text-lg font-extrabold font-mono text-dw-ink">{fmtSigned(greeks.ga, 1)}</b>
        <span className="text-[11px] text-dw-ink">Variação do delta por R$ 1</span>
      </div>
      <div className={cols === 4 ? 'md:pl-3' : ''}>
        <small className="block text-xs font-semibold text-dw-ink">Vega (por 1 p.p.)</small>
        <b className={`block text-lg font-extrabold font-mono ${valTone(greeks.ve)}`}>
          {fmtBrl(greeks.ve, { sign: true })}
        </b>
        <span className="text-[11px] text-dw-ink">
          {greeks.ve >= 0 ? 'Ganha com alta da vol.' : 'Ganha com queda da vol.'}
        </span>
      </div>
    </div>
  );
}

export function LegsTable({
  op,
  asset,
  cfg,
  simDate,
  showClosed,
  onToggleClosed,
}: {
  op: SimOperation;
  asset: SimAsset;
  cfg: SimConfig;
  simDate: number;
  showClosed: boolean;
  onToggleClosed?: () => void;
}) {
  const openLegs = op.legs.filter((l) => l.qty > 0);
  const closedLegs = op.legs.filter((l) => l.qty <= 0);
  const openRows = openLegs.map((l) => {
    const o = modelLeg(l, asset, cfg, simDate);
    const res = l.side * l.qty * (o.p - l.entry);
    const ch = l.entry ? o.p / l.entry - 1 : 0;
    return { l, o, res, ch };
  });
  const tc = openRows.reduce((acc, r) => acc + r.l.qty * r.l.entry, 0);
  const tm = openRows.reduce((acc, r) => acc + r.l.qty * r.o.p, 0);
  const tr = openRows.reduce((acc, r) => acc + r.res, 0);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-dw-ink font-bold">
              <th className="py-2 px-2 text-left">Perna</th>
              <th className="py-2 px-2 text-left">Lado</th>
              <th className="py-2 px-2 text-left">Tipo</th>
              <th className="py-2 px-2 text-left">Série</th>
              <th className="py-2 px-2 text-right">Strike</th>
              <th className="py-2 px-2 text-right">Qtd</th>
              <th className="py-2 px-2 text-left">Vencimento</th>
              <th className="py-2 px-2 text-right">Preço médio</th>
              <th className="py-2 px-2 text-right">Preço atual</th>
              <th className="py-2 px-2 text-right">Variação</th>
              <th className="py-2 px-2 text-right">Delta</th>
              <th className="py-2 px-2 text-right">Resultado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
            {openRows.map(({ l, o, res, ch }, i) => {
              return (
                <tr key={l.id}>
                  <td className="py-2 px-2">{i + 1}</td>
                  <td className="py-2 px-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        l.side > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {l.side > 0 ? 'Compra' : 'Venda'}
                    </span>
                  </td>
                  <td className="py-2 px-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        l.type === 'C' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {l.type === 'C' ? 'Call' : 'Put'}
                    </span>
                  </td>
                  <td className="py-2 px-2 font-mono font-bold text-blue-700">
                    {optionSeriesCode(op.tk, l.type, l.exp, l.K)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono">{fmtN(l.K)}</td>
                  <td className="py-2 px-2 text-right font-mono">{l.qty.toLocaleString('pt-BR')}</td>
                  <td className="py-2 px-2 whitespace-nowrap">{fmtDateBr(l.exp)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmtN(l.entry)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmtN(o.p)}</td>
                  <td className={`py-2 px-2 text-right font-mono font-semibold ${valTone(ch * l.side)}`}>
                    {fmtPct(ch)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono">{fmtSigned(o.d * l.side, 2)}</td>
                  <td className={`py-2 px-2 text-right font-mono font-bold ${valTone(res)}`}>
                    {fmtBrl(res, { sign: true, compact: false })}
                  </td>
                </tr>
              );
            })}
            {showClosed &&
              closedLegs.map((l) => (
                <tr key={l.id} className="bg-slate-50/70 opacity-70">
                  <td className="py-2 px-2">–</td>
                  <td className="py-2 px-2">{l.side > 0 ? 'Compra' : 'Venda'}</td>
                  <td className="py-2 px-2">{l.type === 'C' ? 'Call' : 'Put'}</td>
                  <td className="py-2 px-2 font-mono">{optionSeriesCode(op.tk, l.type, l.exp, l.K)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmtN(l.K)}</td>
                  <td className="py-2 px-2 text-right font-mono">{l.qty0.toLocaleString('pt-BR')}</td>
                  <td className="py-2 px-2">{fmtDateBr(l.exp)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmtN(l.entry)}</td>
                  <td className="py-2 px-2 text-right italic" colSpan={4}>
                    encerrada
                  </td>
                </tr>
              ))}
            {openRows.length > 0 && (
              <tr className="font-bold bg-slate-50/50">
                <td className="py-2 px-2" colSpan={7}>
                  Total das pernas abertas (sem custos)
                </td>
                <td className="py-2 px-2 text-right font-mono">{fmtBrl(tc)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmtBrl(tm)}</td>
                <td />
                <td />
                <td className={`py-2 px-2 text-right font-mono ${valTone(tr)}`}>
                  {fmtBrl(tr, { sign: true })}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {closedLegs.length > 0 && onToggleClosed && (
        <button
          type="button"
          onClick={onToggleClosed}
          className="mt-2.5 px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-dw-ink"
        >
          {showClosed ? 'Ocultar' : 'Mostrar'} {closedLegs.length} perna(s) encerrada(s)
        </button>
      )}
    </div>
  );
}

export function PositionPayoffChart({
  pos,
  an,
  asset,
  cfg,
  simDate,
  mode = 'both',
  height = 280,
}: {
  pos: SimPositionView;
  an: PositionAnalysis;
  asset: SimAsset;
  cfg: SimConfig;
  simDate: number;
  mode?: 'exp' | 'today' | 'both';
  height?: number;
}) {
  const [lo, hi] = xRangeFor(asset.spot, pos);
  const xs = makeGrid(lo, hi);
  const series: ChartSeries[] = [];
  if (mode !== 'today') {
    series.push({
      name: `No vencimento (${fmtDateBr(an.E)})`,
      color: 'pos',
      ys: xs.map((x) => pnlAt(pos, asset, cfg, x, an.E)),
      fill: true,
      width: 2.4,
    });
  }
  if (mode !== 'exp') {
    series.push({
      name: `Hoje (${fmtDateBr(simDate).slice(0, 5)})`,
      color: 'acc',
      dash: true,
      ys: xs.map((x) => pnlAt(pos, asset, cfg, x, simDate)),
    });
  }
  const marks: ChartMark[] = an.bes
    .filter((b) => b > lo && b < hi)
    .map((b) => ({
      x: b,
      color: b < asset.spot ? 'neg' : 'pos',
      label: `${fmtN(b)} (${fmtPct(b / asset.spot - 1)})`,
    }));

  return (
    <PayoffChart
      xs={xs}
      series={series}
      spot={asset.spot}
      marks={marks}
      height={height}
      xDecimals={0}
      xLabel={`Preço do ${pos.tk} (R$)`}
      tipX={(x) => `${pos.tk} R$ ${fmtN(x)} (${fmtPct(x / asset.spot - 1)})`}
      ariaLabel="Gráfico de payoff da operação"
    />
  );
}

export interface ExecModalSpec {
  title: string;
  rows: [string, string][];
  summary: string;
  summaryPositive?: boolean;
}

export function ExecModal({ spec, onClose }: { spec: ExecModalSpec; onClose: () => void }) {
  const [shown, setShown] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    spec.rows.forEach((_, i) => {
      timers.push(setTimeout(() => setShown(i + 1), 160 * (i + 1)));
    });
    timers.push(setTimeout(() => setDone(true), 160 * (spec.rows.length + 1) + 80));
    timers.push(setTimeout(onClose, 160 * (spec.rows.length + 1) + 1200));
    return () => timers.forEach(clearTimeout);
  }, [spec, onClose]);

  const pct = spec.rows.length > 0 ? Math.min(100, (shown / spec.rows.length) * 100) : 100;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 grid place-items-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={spec.title}
    >
      <div
        className="bg-white rounded-2xl p-5 w-full max-w-md shadow-2xl border border-slate-200 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h4 className="text-base font-extrabold text-dw-ink">{spec.title}</h4>
          <p className="text-xs text-dw-ink">Enviando ordens à B3 (simulado)</p>
        </div>
        <div className="space-y-1.5">
          {spec.rows.map(([label, price], idx) => (
            <div
              key={`${label}-${idx}`}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs transition-all duration-200 ${
                idx < shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
              }`}
            >
              <span className="font-medium text-dw-ink">{label}</span>
              <b className="font-mono text-dw-ink">{price}</b>
            </div>
          ))}
        </div>
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        {done && (
          <p className={`text-sm font-bold ${spec.summaryPositive === false ? 'text-rose-600' : 'text-emerald-700'}`}>
            {spec.summary}
          </p>
        )}
      </div>
    </div>
  );
}
