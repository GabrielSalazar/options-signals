'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  DollarSign,
  Plus,
  RefreshCw,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  type DraftLeg,
  type OptionSide,
  type OptionType,
  type RollOptions,
  type SimAsset,
  type SimConfig,
  type SimEvent,
  type SimOperation,
  type StrategyBias,
  type StrategyCategory,
  type TemplateKey,
  type UnwindOptions,
  STRATEGY_CATEGORIES,
  STRATEGY_TEMPLATES,
  addBizDays,
  analyzePosition,
  bizDays,
  buildRollPlan,
  buildUnwindPlan,
  OPTION_LOT,
  describeProfitRegions,
  feesSplit,
  fillOpen,
  fmtBrl,
  fmtDateBr,
  fmtN,
  fmtPct,
  fmtSigned,
  listExpiries,
  makeGrid,
  modelLeg,
  opToPos,
  optionSeriesCode,
  pnlAt,
  r2,
  roundStep,
  xRangeFor,
} from '@/lib/montagem-engine';
import {
  type B3LiquidityTier,
  B3_CATALOG_MAP,
  B3_TIER_LABELS,
  B3_TIER_SHORT,
} from '@/lib/montagem-b3-catalog';
import { Donut, PayoffChart } from './MontagemCharts';
import { GreeksGrid, KpiCard, LegsTable, PositionPayoffChart, valTone } from './MontagemShared';

/* ============================================================================
 * 1. VISÃO GERAL (OverviewTab)
 * ============================================================================ */
export function OverviewTab({
  op,
  asset,
  cfg,
  simDate,
  ovMode,
  onOvMode,
  showClosed,
  onToggleClosed,
}: {
  op: SimOperation;
  asset: SimAsset;
  cfg: SimConfig;
  simDate: number;
  ovMode: 'exp' | 'today' | 'both';
  onOvMode: (m: 'exp' | 'today' | 'both') => void;
  showClosed: boolean;
  onToggleClosed: () => void;
}) {
  const pos = opToPos(op);
  const an = analyzePosition(pos, asset, cfg, simDate);
  const sp = asset.spot;
  const g = an.greeks;
  const debit = op.legs.reduce((s, l) => s + l.side * l.qty0 * l.entry, 0) > 0;
  const mv = an.bes.length ? Math.min(...an.bes.map((b) => Math.abs(b / sp - 1))) : null;
  const ratio = asset.iv / asset.hv;
  const volStatus =
    ratio > 1.2
      ? { label: 'Cara', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
      : ratio < 0.85
        ? { label: 'Barata', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
        : { label: 'Neutra', cls: 'bg-blue-50 text-blue-700 border-blue-200' };

  const scen = [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2]
    .map((d) => sp * (1 + d))
    .concat(an.bes)
    .sort((x, y) => x - y);

  const n = an.dte;
  const k = Math.max(1, Math.min(n, 40));
  const days = Array.from({ length: k + 1 }, (_, i) => Math.round((i * n) / k));
  const evoSeries = ([-0.05, 0, 0.05] as const).map((d, j) => ({
    name: d === 0 ? `Preço atual (${fmtN(sp)})` : `${d > 0 ? '+' : '−'}5% (${fmtN(sp * (1 + d))})`,
    color: (['neg', 'acc', 'pos'] as const)[j],
    dash: d !== 0,
    ys: days.map((dd) => pnlAt(pos, asset, cfg, sp * (1 + d), addBizDays(simDate, dd))),
  }));

  const isLongVol = g.ve > 0;
  const favItems = [
    g.ga > 0 ? 'Movimento forte do ativo' : 'Ativo parado perto dos strikes vendidos',
    isLongVol ? 'Alta da volatilidade' : 'Queda da volatilidade',
    ...(g.th > 0 ? ['Passagem do tempo'] : []),
    ...(Math.abs(g.de * sp) > op.basis * 0.3 ? [g.de > 0 ? 'Alta do ativo' : 'Queda do ativo'] : []),
  ];
  const desfavItems = [
    g.ga > 0 ? 'Ativo parado perto do strike' : 'Movimento forte do ativo',
    isLongVol ? 'Queda da volatilidade' : 'Alta da volatilidade',
    ...(g.th < 0 ? ['Passagem do tempo (theta)'] : []),
  ];

  return (
    <div className="space-y-4">
      {/* 5 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Resultado atual"
          value={<span className={valTone(an.pnl)}>{fmtBrl(an.pnl, { sign: true })}</span>}
          sub={
            <span className={valTone(an.pnl)}>
              {fmtPct(an.pnl / op.basis)} sobre {debit ? 'o débito' : 'o crédito'}
            </span>
          }
          tone={an.pnl >= 0 ? 'pos' : 'neg'}
        />
        <KpiCard
          icon={<DollarSign className="w-5 h-5" />}
          label={debit ? 'Capital em risco' : 'Crédito recebido'}
          value={fmtBrl(op.basis)}
          sub={debit ? 'débito da montagem' : 'prêmio líquido recebido'}
        />
        <KpiCard
          icon={<TrendingDown className="w-5 h-5" />}
          label="Perda máxima"
          value={<span className="text-rose-600">{an.unlimL ? 'Ilimitada' : fmtBrl(an.maxL)}</span>}
          sub={an.unlimL ? 'risco aberto' : 'no vencimento'}
        />
        <KpiCard
          icon={<TrendingUp className="w-5 h-5" />}
          label="Potencial de ganho"
          value={<span className="text-emerald-700">{an.unlimG ? 'Ilimitado' : fmtBrl(an.maxG, { sign: true })}</span>}
          sub={an.unlimG ? 'alta convexidade' : 'no vencimento'}
        />
        <div className="rounded-xl border border-slate-200 bg-white p-3 flex items-center gap-3">
          <Donut value={an.pop} />
          <div className="min-w-0">
            <small className="block text-xs font-semibold text-dw-ink">Chance de lucro</small>
            <b className="block text-lg font-extrabold text-dw-ink">{fmtN(an.pop * 100, 0)}%</b>
            <span className="text-[11px] text-dw-ink">no venc. · IV {fmtN(asset.iv * 100, 1)}%</span>
          </div>
        </div>
      </div>

      {/* Banner Para lucrar no vencimento */}
      <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Target className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div className="text-sm text-dw-ink">
            <b className="block">Para lucrar no vencimento</b>
            {op.tk} precisa estar <b>{describeProfitRegions(an)}</b>.
          </div>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <div>
            <small className="block text-[11px] font-semibold text-dw-ink">Movimento necessário</small>
            <b className="font-mono text-dw-ink">
              {mv == null
                ? '—'
                : pnlAt(pos, asset, cfg, sp, an.E) > 0
                  ? 'já na faixa de lucro'
                  : `± ${fmtN(mv * 100, 1)}%`}
            </b>
          </div>
          <div>
            <small className="block text-[11px] font-semibold text-dw-ink">Preço atual do ativo</small>
            <b className="font-mono text-dw-ink">R$ {fmtN(sp)}</b>
          </div>
        </div>
      </div>

      {/* Payoff + Leitura rápida */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-dw-ink">Gráfico de payoff</h3>
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
              {(
                [
                  ['exp', 'No vencimento'],
                  ['today', 'Hoje'],
                  ['both', 'Ambos'],
                ] as const
              ).map(([k2, label]) => (
                <button
                  key={k2}
                  type="button"
                  onClick={() => onOvMode(k2)}
                  className={`px-2.5 py-1 font-semibold transition-colors ${
                    ovMode === k2 ? 'bg-blue-600 text-white' : 'bg-white text-dw-ink hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <PositionPayoffChart pos={pos} an={an} asset={asset} cfg={cfg} simDate={simDate} mode={ovMode} height={290} />
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-dw-ink">Leitura rápida</h3>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100 text-dw-ink">
              <tr>
                <td className="py-1.5">Preço atual</td>
                <td className="py-1.5 text-right font-mono font-bold">R$ {fmtN(sp)}</td>
              </tr>
              {an.bes.length > 0 ? (
                an.bes.map((b, i) => (
                  <tr key={b}>
                    <td className="py-1.5">Ponto de equilíbrio {an.bes.length > 1 ? i + 1 : ''}</td>
                    <td className="py-1.5 text-right font-mono font-bold">
                      R$ {fmtN(b)} ({fmtPct(b / sp - 1)})
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="py-1.5">Ponto de equilíbrio</td>
                  <td className="py-1.5 text-right">—</td>
                </tr>
              )}
              <tr>
                <td className="py-1.5">Perda máxima</td>
                <td className="py-1.5 text-right font-mono font-bold text-rose-600">
                  {an.unlimL ? 'Ilimitada' : fmtBrl(an.maxL)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5">Ganho máximo</td>
                <td className="py-1.5 text-right font-mono font-bold text-emerald-700">
                  {an.unlimG ? 'Ilimitado' : fmtBrl(an.maxG, { sign: true })}
                </td>
              </tr>
              <tr>
                <td className="py-1.5">Valor de mercado</td>
                <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(an.mv, { sign: true })}</td>
              </tr>
              <tr>
                <td className="py-1.5">Custos pagos</td>
                <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(op.fees)}</td>
              </tr>
              <tr>
                <td className="py-1.5">Dias úteis até o vencimento</td>
                <td className="py-1.5 text-right font-mono font-bold">{an.dte}</td>
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
              <b className="text-emerald-800 block mb-1">Favorável se</b>
              <ul className="list-disc pl-4 space-y-0.5 text-dw-ink">
                {favItems.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5">
              <b className="text-rose-700 block mb-1">Desfavorável se</b>
              <ul className="list-disc pl-4 space-y-0.5 text-dw-ink">
                {desfavItems.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Gregas + Volatilidade */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-dw-ink">Gregas da estrutura</h3>
          <GreeksGrid greeks={g} />
        </div>
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-dw-ink">Volatilidade</h3>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${volStatus.cls}`}>
              {volStatus.label}
            </span>
          </div>
          <table className="w-full text-xs text-dw-ink">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-1">Vol. implícita (IV)</td>
                <td className="py-1 text-right font-mono font-bold">{fmtN(asset.iv * 100, 1)}%</td>
              </tr>
              <tr>
                <td className="py-1">Vol. histórica (VH)</td>
                <td className="py-1 text-right font-mono font-bold">{fmtN(asset.hv * 100, 1)}%</td>
              </tr>
              <tr>
                <td className="py-1">IV / VH</td>
                <td className="py-1 text-right font-mono font-bold">{fmtN(ratio, 2)}×</td>
              </tr>
              <tr>
                <td className="py-1">Prêmio de vol.</td>
                <td className="py-1 text-right font-mono font-bold">{fmtSigned((asset.iv - asset.hv) * 100, 1)} p.p.</td>
              </tr>
            </tbody>
          </table>
          <p className="text-[11px] text-dw-ink">
            {volStatus.label === 'Cara'
              ? 'Opções acima da volatilidade histórica: favorece quem vende vol.'
              : volStatus.label === 'Barata'
                ? 'Opções abaixo da volatilidade histórica: favorece quem compra vol.'
                : 'IV próxima da volatilidade histórica.'}
          </p>
        </div>
      </div>

      {/* Pernas da operação */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-dw-ink">Pernas da operação</h3>
        <LegsTable
          op={op}
          asset={asset}
          cfg={cfg}
          simDate={simDate}
          showClosed={showClosed}
          onToggleClosed={onToggleClosed}
        />
      </div>

      {/* Cenários de preço + Evolução até o vencimento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-dw-ink">Cenários de preço</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs tabular-nums text-dw-ink">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                  <th className="py-1.5 px-2 text-left">Preço do {op.tk}</th>
                  <th className="py-1.5 px-2 text-right">Variação</th>
                  <th className="py-1.5 px-2 text-right">Hoje</th>
                  <th className="py-1.5 px-2 text-right">No vencimento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scen.map((x, idx) => {
                  const e = pnlAt(pos, asset, cfg, x, an.E);
                  const t = pnlAt(pos, asset, cfg, x, simDate);
                  const isBE = an.bes.includes(x);
                  const isCur = Math.abs(x - sp) < 1e-9;
                  return (
                    <tr key={`${x}-${idx}`} className={isCur ? 'bg-blue-50 font-bold' : ''}>
                      <td className="py-1.5 px-2 font-mono">
                        {fmtN(x)}
                        {isBE && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-sans font-semibold">
                            equilíbrio
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtPct(x / sp - 1)}</td>
                      <td className={`py-1.5 px-2 text-right font-mono font-semibold ${valTone(t)}`}>
                        {fmtBrl(t, { sign: true })}
                      </td>
                      <td className={`py-1.5 px-2 text-right font-mono font-semibold ${valTone(e)}`}>
                        {fmtBrl(e, { sign: true })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-dw-ink">Evolução até o vencimento</h3>
          <PayoffChart
            xs={days.map((d) => n - d)}
            xReverse
            series={evoSeries}
            xLabel="Dias úteis até o vencimento"
            tipX={(x) => `${Math.round(x)} DU até o vencimento`}
            ariaLabel="Evolução do resultado com a passagem do tempo"
            height={250}
          />
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. MONTAGEM (BuildTab)
 * ============================================================================ */
export interface BuildDraft {
  tk: string;
  tpl: TemplateKey;
  exp: number;
  K: number;
  w: number;
  qty: number;
  legs: DraftLeg[];
}

export function createDraft(tk: string, asset: SimAsset, simDate: number): BuildDraft {
  const exps = listExpiries(simDate, 8);
  const exp = exps[2] ?? exps[0];
  const K = roundStep(asset.spot, asset.step);
  const w = asset.step * 2;
  const qty = 1000;
  const tpl: TemplateKey = 'long_straddle';
  const legs: DraftLeg[] = STRATEGY_TEMPLATES[tpl].f(K, w).map(([side, type, kVal, mult]) => ({
    side,
    type,
    K: r2(kVal),
    qty: qty * mult,
    exp,
  }));
  return { tk, tpl, exp, K, w, qty, legs };
}

export function BuildTab({
  draft,
  assets,
  cfg,
  simDate,
  hasOps,
  onChangeDraft,
  onAddAsset,
  onCancel,
  onConfirmBuild,
}: {
  draft: BuildDraft;
  assets: Record<string, SimAsset>;
  cfg: SimConfig;
  simDate: number;
  hasOps: boolean;
  onChangeDraft: (next: BuildDraft) => void;
  onAddAsset: (tk: string, spot: number, ivPct: number, hvPct: number) => void;
  onCancel: () => void;
  onConfirmBuild: () => void;
}) {
  const [showNewAsset, setShowNewAsset] = React.useState(false);
  const [naTk, setNaTk] = React.useState('');
  const [naSpot, setNaSpot] = React.useState('60.00');
  const [naIv, setNaIv] = React.useState('28');
  const [naHv, setNaHv] = React.useState('25');
  const [tierFilter, setTierFilter] = React.useState<'all' | B3LiquidityTier>('all');
  const [assetQuery, setAssetQuery] = React.useState('');
  const [stratCat, setStratCat] = React.useState<'all' | StrategyCategory>('all');
  const [stratBias, setStratBias] = React.useState<'all' | StrategyBias>('all');
  const [stratQuery, setStratQuery] = React.useState('');

  const exps = listExpiries(simDate, 8);
  const asset = assets[draft.tk];
  const ok = draft.legs.length > 0 && draft.legs.every((l) => l.qty > 0 && l.K > 0);

  const rebuildFromTpl = (next: BuildDraft): BuildDraft => ({
    ...next,
    legs: STRATEGY_TEMPLATES[next.tpl].f(next.K, next.w).map(([side, type, kVal, mult]) => ({
      side,
      type,
      K: r2(kVal),
      qty: next.qty * mult,
      exp: next.exp,
    })),
  });

  const draftPosition = React.useMemo(() => {
    if (!ok) return null;
    const legs = draft.legs.map((l, i) => {
      const p = modelLeg(l, asset, cfg, simDate).p;
      return {
        ...l,
        id: `d${i}`,
        entry: fillOpen(p, l.side, cfg.slip),
        qty0: l.qty,
      };
    });
    const cash = -legs.reduce((s, l) => s + l.side * l.qty * l.entry, 0);
    const fs = feesSplit(legs.map((l) => ({ q: l.qty, p: l.entry })), cfg);
    return {
      pos: { tk: draft.tk, legs, cash, fees: fs.total, basis: Math.abs(cash) || 1 },
      fs,
    };
  }, [draft, asset, cfg, simDate, ok]);

  const an = draftPosition ? analyzePosition(draftPosition.pos, asset, cfg, simDate) : null;
  const net = draftPosition ? -draftPosition.pos.cash : 0;

  const groupedAssets = React.useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    const tiers: Record<B3LiquidityTier, string[]> = { tier1: [], tier2: [], tier3: [] };
    const custom: string[] = [];
    for (const tk of Object.keys(assets)) {
      const meta = B3_CATALOG_MAP[tk];
      if (tierFilter !== 'all' && meta?.tier !== tierFilter) continue;
      if (q) {
        const hay = `${tk} ${meta?.name ?? ''} ${meta?.sector ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (meta) tiers[meta.tier].push(tk);
      else custom.push(tk);
    }
    // Always keep the currently selected ticker visible so the <select> never looks out-of-sync
    const allFiltered = [...tiers.tier1, ...tiers.tier2, ...tiers.tier3, ...custom];
    if (!allFiltered.includes(draft.tk) && assets[draft.tk]) {
      const meta = B3_CATALOG_MAP[draft.tk];
      if (meta) tiers[meta.tier].unshift(draft.tk);
      else custom.unshift(draft.tk);
    }
    return { tiers, custom, total: allFiltered.length };
  }, [assets, assetQuery, tierFilter, draft.tk]);

  const tierCounts = React.useMemo(() => {
    const c = { all: 0, tier1: 0, tier2: 0, tier3: 0 };
    for (const tk of Object.keys(assets)) {
      c.all += 1;
      const t = B3_CATALOG_MAP[tk]?.tier;
      if (t) c[t] += 1;
    }
    return c;
  }, [assets]);

  return (
    <div className="space-y-4">
      {/* Passo 1: Ativo e estrutura */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">
              1
            </span>
            Ativo e estrutura
          </h3>

          {/* Filtro por liquidez histórica em opções B3 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all' as const, label: `Todos (${tierCounts.all})` },
                { id: 'tier1' as const, label: `${B3_TIER_SHORT.tier1} (${tierCounts.tier1})` },
                { id: 'tier2' as const, label: `${B3_TIER_SHORT.tier2} (${tierCounts.tier2})` },
                { id: 'tier3' as const, label: `${B3_TIER_SHORT.tier3} (${tierCounts.tier3})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTierFilter(f.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  tierFilter === f.id
                    ? 'bg-[#0F2440] text-white border-[#0F2440]'
                    : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
            <input
              type="text"
              value={assetQuery}
              onChange={(e) => setAssetQuery(e.target.value)}
              placeholder="Buscar ticker/setor..."
              aria-label="Filtrar ativo B3 por código ou setor"
              className="h-7 w-40 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-dw-ink placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label htmlFor="d-tk" className="text-xs font-semibold text-dw-ink block">
              Ativo-objeto ({groupedAssets.total})
            </label>
            <select
              id="d-tk"
              value={draft.tk}
              onChange={(e) => {
                const tk = e.target.value;
                const a = assets[tk];
                onChangeDraft(
                  rebuildFromTpl({
                    ...draft,
                    tk,
                    K: roundStep(a.spot, a.step),
                    w: a.step * 2,
                  })
                );
              }}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
            >
              {(['tier1', 'tier2', 'tier3'] as const).map((tier) =>
                groupedAssets.tiers[tier].length > 0 ? (
                  <optgroup key={tier} label={B3_TIER_LABELS[tier]}>
                    {groupedAssets.tiers[tier].map((k) => {
                      const meta = B3_CATALOG_MAP[k];
                      return (
                        <option key={k} value={k}>
                          {k} · {meta?.name ?? k}
                        </option>
                      );
                    })}
                  </optgroup>
                ) : null
              )}
              {groupedAssets.custom.length > 0 && (
                <optgroup label="Cadastrados manualmente">
                  {groupedAssets.custom.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="d-exp" className="text-xs font-semibold text-dw-ink block">
              Vencimento
            </label>
            <select
              id="d-exp"
              value={draft.exp}
              onChange={(e) => onChangeDraft(rebuildFromTpl({ ...draft, exp: Number(e.target.value) }))}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
            >
              {exps.map((e) => (
                <option key={e} value={e}>
                  {fmtDateBr(e)} ({bizDays(simDate, e)} DU)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="d-K" className="text-xs font-semibold text-dw-ink block">
              Strike central (R$)
            </label>
            <input
              id="d-K"
              type="number"
              step={0.01}
              value={draft.K}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val > 0) onChangeDraft(rebuildFromTpl({ ...draft, K: val }));
              }}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
            />
          </div>

          {STRATEGY_TEMPLATES[draft.tpl].w === 1 && (
            <div className="space-y-1">
              <label htmlFor="d-w" className="text-xs font-semibold text-dw-ink block">
                Distância entre strikes (R$)
              </label>
              <input
                id="d-w"
                type="number"
                step={0.01}
                min={0.01}
                value={draft.w}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0) onChangeDraft(rebuildFromTpl({ ...draft, w: val }));
                }}
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
              />
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="d-qty" className="text-xs font-semibold text-dw-ink block">
              Quantidade por perna
            </label>
            <input
              id="d-qty"
              type="number"
              step={100}
              min={100}
              value={draft.qty}
              onChange={(e) => {
                const q = Math.max(100, Math.round(Number(e.target.value) / 100) * 100 || 100);
                onChangeDraft(rebuildFromTpl({ ...draft, qty: q }));
              }}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
            />
          </div>
        </div>

        {/* Cadastrar novo ativo */}
        <div>
          <button
            type="button"
            onClick={() => setShowNewAsset((v) => !v)}
            className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-dw-ink"
          >
            {showNewAsset ? 'Cancelar novo ativo' : '+ Cadastrar outro ativo'}
          </button>

          {showNewAsset && (
            <div className="mt-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label htmlFor="na-tk" className="text-xs font-semibold text-dw-ink block mb-1">
                  Código
                </label>
                <input
                  id="na-tk"
                  value={naTk}
                  onChange={(e) => setNaTk(e.target.value.toUpperCase())}
                  placeholder="VALE3"
                  maxLength={6}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm uppercase text-dw-ink"
                />
              </div>
              <div>
                <label htmlFor="na-spot" className="text-xs font-semibold text-dw-ink block mb-1">
                  Preço à vista (R$)
                </label>
                <input
                  id="na-spot"
                  type="number"
                  step={0.01}
                  value={naSpot}
                  onChange={(e) => setNaSpot(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
                />
              </div>
              <div>
                <label htmlFor="na-iv" className="text-xs font-semibold text-dw-ink block mb-1">
                  Vol. implícita (%)
                </label>
                <input
                  id="na-iv"
                  type="number"
                  step={0.1}
                  value={naIv}
                  onChange={(e) => setNaIv(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
                />
              </div>
              <div>
                <label htmlFor="na-hv" className="text-xs font-semibold text-dw-ink block mb-1">
                  Vol. histórica (%)
                </label>
                <input
                  id="na-hv"
                  type="number"
                  step={0.1}
                  value={naHv}
                  onChange={(e) => setNaHv(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onAddAsset(naTk, Number(naSpot), Number(naIv), Number(naHv));
                  setShowNewAsset(false);
                  setNaTk('');
                }}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                Adicionar ativo
              </button>
            </div>
          )}
        </div>

        {/* Estratégias categorizadas com filtro por categoria, viés e busca */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-dw-ink">
                Estratégia ({Object.keys(STRATEGY_TEMPLATES).length})
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-800">
                Selecionada: {STRATEGY_TEMPLATES[draft.tpl].n}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all' as const, label: 'Todos viéses' },
                  { id: 'alta' as const, label: 'Alta' },
                  { id: 'baixa' as const, label: 'Baixa' },
                  { id: 'neutro' as const, label: 'Neutro' },
                  { id: 'renda' as const, label: 'Renda' },
                  { id: 'hedge' as const, label: 'Hedge' },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setStratBias(b.id)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border transition ${
                    stratBias === b.id
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {b.label}
                </button>
              ))}
              <input
                type="text"
                value={stratQuery}
                onChange={(e) => setStratQuery(e.target.value)}
                placeholder="Buscar (ex: borboleta, asa)..."
                aria-label="Filtrar estratégia por nome"
                className="h-7 w-44 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-dw-ink placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Abas de categoria */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStratCat('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                stratCat === 'all'
                  ? 'bg-[#0F2440] text-white border-[#0F2440]'
                  : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
              }`}
            >
              Todas ({Object.keys(STRATEGY_TEMPLATES).length})
            </button>
            {STRATEGY_CATEGORIES.map((c) => {
              const cnt = Object.values(STRATEGY_TEMPLATES).filter((t) => t.cat === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setStratCat(c.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    stratCat === c.id
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {c.label} ({cnt})
                </button>
              );
            })}
          </div>

          {/* Cards agrupados por categoria */}
          <div className="space-y-3">
            {STRATEGY_CATEGORIES.filter((c) => stratCat === 'all' || stratCat === c.id).map((c) => {
              const q = stratQuery.trim().toLowerCase();
              const items = (
                Object.entries(STRATEGY_TEMPLATES) as [TemplateKey, (typeof STRATEGY_TEMPLATES)[TemplateKey]][]
              ).filter(([, t]) => {
                if (t.cat !== c.id) return false;
                if (stratBias !== 'all' && t.bias !== stratBias) return false;
                if (q && !`${t.n} ${t.sub} ${t.bias}`.toLowerCase().includes(q)) return false;
                return true;
              });
              if (!items.length) return null;

              const biasBadge: Record<StrategyBias, string> = {
                alta: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                baixa: 'bg-rose-50 text-rose-700 border-rose-200',
                neutro: 'bg-blue-50 text-blue-700 border-blue-200',
                renda: 'bg-amber-50 text-amber-800 border-amber-200',
                hedge: 'bg-purple-50 text-purple-700 border-purple-200',
              };

              return (
                <div key={c.id} className="space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                    {c.label}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {items.map(([k, t]) => {
                      const on = draft.tpl === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() =>
                            onChangeDraft(
                              rebuildFromTpl({
                                ...draft,
                                tpl: k,
                                w: t.w && !draft.w ? asset.step * 2 : draft.w,
                              })
                            )
                          }
                          className={`text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                            on
                              ? 'bg-[#0F2440] text-white border-[#0F2440] shadow-sm'
                              : 'bg-white text-dw-ink border-slate-200 hover:border-blue-500 hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">{t.n}</div>
                            <div
                              className={`text-[11px] truncate ${
                                on ? 'text-blue-100' : 'text-dw-ink/70'
                              }`}
                            >
                              {t.sub}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                on
                                  ? 'bg-white/15 text-white border-white/25'
                                  : biasBadge[t.bias]
                              }`}
                            >
                              {t.bias}
                            </span>
                            {t.risk && (
                              <span
                                title="Estrutura com risco descoberto / elevado"
                                className={`inline-flex items-center justify-center w-5 h-5 rounded border ${
                                  on
                                    ? 'bg-amber-400/20 text-amber-200 border-amber-300/40'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Passo 2: Pernas editáveis */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">
              2
            </span>
            Pernas
          </h3>
          <button
            type="button"
            onClick={() =>
              onChangeDraft({
                ...draft,
                tpl: 'custom',
                legs: [
                  ...draft.legs,
                  { side: 1, type: 'C', K: roundStep(asset.spot, asset.step), qty: draft.qty, exp: draft.exp },
                ],
              })
            }
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar perna
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs text-dw-ink">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                <th className="py-2 px-2 text-left">Lado</th>
                <th className="py-2 px-2 text-left">Tipo</th>
                <th className="py-2 px-2 text-left">Strike</th>
                <th className="py-2 px-2 text-left">Qtd</th>
                <th className="py-2 px-2 text-left">Vencimento</th>
                <th className="py-2 px-2 text-left">Série</th>
                <th className="py-2 px-2 text-right">Teórico</th>
                <th className="py-2 px-2 text-right">Execução est.</th>
                <th className="py-2 px-2 text-right">Delta</th>
                <th className="py-2 px-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {draft.legs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-4 text-center text-dw-ink">
                    Adicione ao menos uma perna.
                  </td>
                </tr>
              ) : (
                draft.legs.map((l, i) => {
                  const mod = modelLeg(l, asset, cfg, simDate);
                  const updateLeg = (patch: Partial<DraftLeg>) => {
                    const nextLegs = draft.legs.map((x, idx) => (idx === i ? { ...x, ...patch } : x));
                    onChangeDraft({ ...draft, tpl: 'custom', legs: nextLegs });
                  };
                  return (
                    <tr key={i}>
                      <td className="py-1.5 px-2">
                        <select
                          value={l.side}
                          onChange={(e) => updateLeg({ side: Number(e.target.value) as OptionSide })}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-dw-ink"
                        >
                          <option value={1}>Compra</option>
                          <option value={-1}>Venda</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={l.type}
                          onChange={(e) => updateLeg({ type: e.target.value as OptionType })}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-dw-ink"
                        >
                          <option value="C">Call</option>
                          <option value="P">Put</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          step={0.01}
                          value={l.K}
                          onChange={(e) => updateLeg({ K: r2(Math.max(0.01, Number(e.target.value) || 0.01)) })}
                          className="w-24 h-8 rounded border border-slate-300 bg-white px-2 font-mono text-xs text-dw-ink"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          step={100}
                          min={100}
                          value={l.qty}
                          onChange={(e) =>
                            updateLeg({ qty: Math.max(100, Math.round(Number(e.target.value) / 100) * 100 || 100) })
                          }
                          className="w-24 h-8 rounded border border-slate-300 bg-white px-2 font-mono text-xs text-dw-ink"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={l.exp}
                          onChange={(e) => updateLeg({ exp: Number(e.target.value) })}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-dw-ink"
                        >
                          {exps.map((e) => (
                            <option key={e} value={e}>
                              {fmtDateBr(e)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 font-mono font-bold text-blue-700">
                        {optionSeriesCode(draft.tk, l.type, l.exp, l.K)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtN(mod.p)}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold">
                        {fmtN(fillOpen(mod.p, l.side, cfg.slip))}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{fmtSigned(mod.d * l.side, 2)}</td>
                      <td className="py-1.5 px-2 text-right">
                        <button
                          type="button"
                          aria-label={`Remover perna ${i + 1}`}
                          onClick={() =>
                            onChangeDraft({
                              ...draft,
                              tpl: 'custom',
                              legs: draft.legs.filter((_, idx) => idx !== i),
                            })
                          }
                          className="p-1 rounded border border-slate-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-dw-ink">
          Lote padrão de 100 opções. Execução estimada inclui metade do spread configurado.
        </p>
      </div>

      {/* Prévia KPIs + Payoff + Gregas e Custos */}
      {ok && draftPosition && an && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              icon={<DollarSign className="w-5 h-5" />}
              label={net >= 0 ? 'Débito da montagem' : 'Crédito da montagem'}
              value={fmtBrl(Math.abs(net))}
              sub={`custos estimados ${fmtBrl(draftPosition.pos.fees)}`}
            />
            <KpiCard
              icon={<TrendingDown className="w-5 h-5" />}
              label="Perda máxima"
              value={<span className="text-rose-600">{an.unlimL ? 'Ilimitada' : fmtBrl(an.maxL)}</span>}
              sub="no vencimento"
            />
            <KpiCard
              icon={<TrendingUp className="w-5 h-5" />}
              label="Ganho máximo"
              value={<span className="text-emerald-700">{an.unlimG ? 'Ilimitado' : fmtBrl(an.maxG, { sign: true })}</span>}
              sub="no vencimento"
            />
            <div className="rounded-xl border border-slate-200 bg-white p-3 flex items-center gap-3">
              <Donut value={an.pop} />
              <div className="min-w-0">
                <small className="block text-xs font-semibold text-dw-ink">Chance de lucro</small>
                <b className="block text-lg font-extrabold text-dw-ink">{fmtN(an.pop * 100, 0)}%</b>
                <span className="text-[11px] text-dw-ink truncate block">
                  equilíbrio {an.bes.map((b) => fmtN(b)).join(' / ') || '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">
                  3
                </span>
                Prévia do payoff
              </h3>
              <PositionPayoffChart
                pos={draftPosition.pos}
                an={an}
                asset={asset}
                cfg={cfg}
                simDate={simDate}
                mode="both"
                height={270}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
              <h3 className="text-sm font-extrabold text-dw-ink">Gregas e custos</h3>
              <GreeksGrid greeks={an.greeks} cols={2} />
              <table className="w-full text-xs text-dw-ink border-t border-slate-200 pt-2">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-1.5">Prêmio líquido</td>
                    <td className="py-1.5 text-right font-mono font-bold">
                      {net >= 0 ? '−' : '+'}
                      {fmtBrl(Math.abs(net))}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5">Emolumentos B3</td>
                    <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(draftPosition.fs.em)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5">Corretagem</td>
                    <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(draftPosition.fs.brok)}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="py-1.5">Fluxo de caixa total</td>
                    <td className={`py-1.5 text-right font-mono ${valTone(draftPosition.pos.cash - draftPosition.pos.fees)}`}>
                      {fmtBrl(draftPosition.pos.cash - draftPosition.pos.fees, { sign: true })}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="text-xs text-dw-ink">
                Para lucrar no vencimento, {draft.tk} precisa estar <b>{describeProfitRegions(an)}</b>.
              </p>
            </div>
          </div>
        </>
      )}

      <div className="flex items-center justify-end gap-2.5">
        {hasOps && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-dw-ink"
          >
            Cancelar
          </button>
        )}
        <button
          type="button"
          disabled={!ok}
          onClick={onConfirmBuild}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16345f] hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          Montar operação
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. DESMONTAGEM (UnwindTab)
 * ============================================================================ */
export function UnwindTab({
  op,
  asset,
  cfg,
  simDate,
  opts,
  onChangeOpts,
  showClosed,
  onToggleClosed,
  onBack,
  onExecuteUnwind,
  onArmTrigger,
  onDisarmTrigger,
}: {
  op: SimOperation;
  asset: SimAsset;
  cfg: SimConfig;
  simDate: number;
  opts: UnwindOptions;
  onChangeOpts: (patch: Partial<UnwindOptions>) => void;
  showClosed: boolean;
  onToggleClosed: () => void;
  onBack: () => void;
  onExecuteUnwind: () => void;
  onArmTrigger: () => void;
  onDisarmTrigger: () => void;
}) {
  const pos = opToPos(op);
  const an = analyzePosition(pos, asset, cfg, simDate);
  const sp = asset.spot;
  const plan = buildUnwindPlan(op, asset, cfg, simDate, opts);
  const hasAfter = plan.after.legs.length > 0;
  const [lo, hi] = xRangeFor(sp, pos);
  const xs = makeGrid(lo, hi);
  const flat = plan.after.cash - plan.after.fees;
  const afterYs = xs.map((x) => (hasAfter ? pnlAt(plan.after, asset, cfg, x, an.E) : flat));
  const sc = [-0.2, -0.1, 0, 0.1, 0.2]
    .map((d) => sp * (1 + d))
    .concat(an.bes)
    .sort((a, b) => a - b);
  const totalVal = pos.legs.reduce((s, l) => s + l.side * l.qty * modelLeg(l, asset, cfg, simDate).p, 0);

  const methods: [UnwindOptions['method'], string, string][] = [
    ['total', 'Desmontagem total', 'Zera a posição inteira'],
    ['parcial', 'Desmontagem parcial', 'Fecha pernas escolhidas ou parte da quantidade'],
    ['alvo', 'Desmontagem por alvo', 'Fecha sozinha ao atingir meta de lucro ou perda'],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Resultado atual"
          value={<span className={valTone(an.pnl)}>{fmtBrl(an.pnl, { sign: true })}</span>}
          sub={fmtPct(an.pnl / op.basis)}
          tone={an.pnl >= 0 ? 'pos' : 'neg'}
        />
        <KpiCard icon={<DollarSign className="w-5 h-5" />} label="Investido" value={fmtBrl(op.basis)} sub="prêmio líquido na montagem" />
        <KpiCard icon={<TrendingUp className="w-5 h-5" />} label="Valor de mercado" value={fmtBrl(totalVal, { sign: true })} sub="teórico, sem spread" />
        <KpiCard icon={<Calendar className="w-5 h-5" />} label="Vencimento" value={`${an.dte} DU`} sub={fmtDateBr(an.E)} />
      </div>

      {/* Passo 1: Método */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">1</span>
          Método de desmontagem
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {methods.map(([k, title, desc]) => {
            const on = opts.method === k;
            return (
              <label
                key={k}
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                  on ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="unwind-method"
                  checked={on}
                  onChange={() => onChangeOpts({ method: k })}
                  className="mt-1 accent-blue-600"
                />
                <div className="text-xs">
                  <b className={`block text-sm ${on ? 'text-blue-700' : 'text-dw-ink'}`}>
                    {title}
                    {k === 'total' && (
                      <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-700">
                        Recomendado
                      </span>
                    )}
                  </b>
                  <span className="text-dw-ink">{desc}</span>
                </div>
              </label>
            );
          })}
        </div>

        {opts.method === 'parcial' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div>
              <span className="text-xs font-semibold text-dw-ink block mb-1.5">Pernas a fechar</span>
              <div className="flex flex-wrap gap-1.5">
                {pos.legs.map((l) => {
                  const checked = opts.selectedLegs[l.id] !== false;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() =>
                        onChangeOpts({
                          selectedLegs: { ...opts.selectedLegs, [l.id]: !checked },
                        })
                      }
                      className={`px-3 py-1 rounded-full border text-xs font-semibold ${
                        checked ? 'bg-[#16345f] text-white border-[#16345f]' : 'bg-white text-dw-ink border-slate-300'
                      }`}
                    >
                      {l.side > 0 ? 'C' : 'V'} {l.type === 'C' ? 'Call' : 'Put'} {fmtN(l.K)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label htmlFor="u-pct" className="text-xs font-semibold text-dw-ink block mb-1.5">
                Percentual da quantidade
              </label>
              <select
                id="u-pct"
                value={opts.pct}
                onChange={(e) => onChangeOpts({ pct: Number(e.target.value) })}
                className="w-40 h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
              >
                {[25, 50, 75, 100].map((p) => (
                  <option key={p} value={p}>
                    {p}%
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {opts.method === 'alvo' && (
          <div className="space-y-2 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label htmlFor="u-tp" className="text-xs font-semibold text-dw-ink block mb-1">
                  Meta de lucro (% sobre o investido)
                </label>
                <input
                  id="u-tp"
                  type="number"
                  min={1}
                  value={opts.tp}
                  onChange={(e) => onChangeOpts({ tp: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
                />
              </div>
              <div>
                <label htmlFor="u-sl" className="text-xs font-semibold text-dw-ink block mb-1">
                  Stop de perda (%)
                </label>
                <input
                  id="u-sl"
                  type="number"
                  min={1}
                  value={opts.sl}
                  onChange={(e) => onChangeOpts({ sl: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
                />
              </div>
              <div className="text-sm font-mono font-bold pb-1.5">
                <span className="text-emerald-700">{fmtBrl((op.basis * opts.tp) / 100, { sign: true })}</span>
                {' / '}
                <span className="text-rose-600">−{fmtBrl((op.basis * opts.sl) / 100)}</span>
              </div>
            </div>
            <p className="text-xs text-dw-ink">
              {op.trigger
                ? `Alvo armado: +${op.trigger.tp}% / −${op.trigger.sl}%. Use "Simular mercado" para ver o disparo.`
                : 'Arme o alvo e rode a simulação. A operação é desmontada a mercado quando o resultado cruzar a meta ou o stop.'}
            </p>
          </div>
        )}
      </div>

      {/* Passo 2: Posição atual */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">2</span>
          Sua posição atual
        </h3>
        <LegsTable
          op={op}
          asset={asset}
          cfg={cfg}
          simDate={simDate}
          showClosed={showClosed}
          onToggleClosed={onToggleClosed}
        />
      </div>

      {opts.method !== 'alvo' && (
        <>
          {/* Passo 3: Impacto */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">3</span>
                Impacto da desmontagem (estimado)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <KpiCard icon={<DollarSign className="w-4 h-4" />} label="Valor de saída" value={fmtBrl(plan.proceeds, { sign: true })} sub={`${plan.trades.length} ordem(ns)`} />
                <KpiCard icon={<AlertTriangle className="w-4 h-4" />} label="Custos de fechamento" value={fmtBrl(plan.fs.total)} sub={`spread ${fmtN(plan.slip * 100, 1)}% incluso`} />
                <KpiCard
                  icon={<CheckCircle2 className="w-4 h-4" />}
                  label="Resultado realizado"
                  value={<span className={valTone(plan.closedPnl)}>{fmtBrl(plan.closedPnl, { sign: true })}</span>}
                  sub="líquido das pernas fechadas"
                  tone={plan.closedPnl >= 0 ? 'pos' : 'neg'}
                />
              </div>
              <div>
                <label htmlFor="u-order" className="text-xs font-semibold text-dw-ink block mb-1">
                  Tipo de ordem
                </label>
                <select
                  id="u-order"
                  value={opts.order}
                  onChange={(e) => onChangeOpts({ order: e.target.value as 'mkt' | 'lim' })}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
                >
                  <option value="mkt">A mercado (execução imediata)</option>
                  <option value="lim">Limitada no preço teórico</option>
                </select>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h3 className="text-sm font-extrabold text-dw-ink">Ordens e custos</h3>
              <table className="w-full text-xs text-dw-ink">
                <tbody className="divide-y divide-slate-100">
                  {plan.trades.map((t) => (
                    <tr key={t.l.id}>
                      <td className="py-1.5">
                        {t.l.side > 0 ? 'Venda' : 'Compra'} {t.q.toLocaleString('pt-BR')}{' '}
                        <span className="font-mono font-bold text-blue-700">
                          {optionSeriesCode(op.tk, t.l.type, t.l.exp, t.l.K)}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-mono font-bold">{fmtN(t.fill)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-1.5">Emolumentos B3</td>
                    <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(plan.fs.em)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5">Corretagem</td>
                    <td className="py-1.5 text-right font-mono font-bold">{fmtBrl(plan.fs.brok)}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="py-1.5">Resultado total após</td>
                    <td className={`py-1.5 text-right font-mono ${valTone(hasAfter ? pnlAt(plan.after, asset, cfg, sp, simDate) : flat)}`}>
                      {fmtBrl(hasAfter ? pnlAt(plan.after, asset, cfg, sp, simDate) : flat, { sign: true })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Passo 4: Payoff comparativo + Cenários */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">4</span>
                Payoff: posição atual × após desmontagem
              </h3>
              <PayoffChart
                xs={xs}
                series={[
                  { name: 'Posição atual (vencimento)', color: 'pos', ys: xs.map((x) => pnlAt(pos, asset, cfg, x, an.E)), fill: true, width: 2.4 },
                  { name: hasAfter ? 'Após desmontagem (vencimento)' : 'Após desmontagem (travado)', color: 'neg', dash: true, ys: afterYs },
                ]}
                spot={sp}
                xLabel={`Preço do ${op.tk} (R$)`}
                tipX={(x) => `${op.tk} R$ ${fmtN(x)}`}
                ariaLabel="Comparação do payoff antes e depois da desmontagem"
                height={265}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink">Resultado por cenário no vencimento</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums text-dw-ink">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                      <th className="py-1.5 px-2 text-left">Preço</th>
                      <th className="py-1.5 px-2 text-right">Posição atual</th>
                      <th className="py-1.5 px-2 text-right">Após desmontagem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sc.map((x, idx) => {
                      const a1 = pnlAt(pos, asset, cfg, x, an.E);
                      const b1 = hasAfter ? pnlAt(plan.after, asset, cfg, x, an.E) : flat;
                      return (
                        <tr key={`${x}-${idx}`} className={Math.abs(x - sp) < 1e-9 ? 'bg-blue-50 font-bold' : ''}>
                          <td className="py-1.5 px-2 font-mono">{fmtN(x)}</td>
                          <td className={`py-1.5 px-2 text-right font-mono font-semibold ${valTone(a1)}`}>{fmtBrl(a1, { sign: true })}</td>
                          <td className={`py-1.5 px-2 text-right font-mono font-semibold ${valTone(b1)}`}>{fmtBrl(b1, { sign: true })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 text-sm text-dw-ink">
            <b className="block">Resumo</b>
            {plan.trades.length > 0 ? (
              <>
                Você {hasAfter ? 'fecha parte da posição' : 'encerra a operação'} e realiza{' '}
                <b className={valTone(plan.closedPnl)}>{fmtBrl(plan.closedPnl, { sign: true })}</b> líquidos, com custo
                estimado de {fmtBrl(plan.fs.total)}.
              </>
            ) : opts.method === 'parcial' && op.legs.some((l) => l.qty > 0 && opts.selectedLegs[l.id] !== false) ? (
              `${opts.pct}% da quantidade não chega a 1 lote (${OPTION_LOT}) nas pernas selecionadas — escolha um percentual maior.`
            ) : (
              'Selecione ao menos uma perna.'
            )}
          </div>
        </>
      )}

      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-dw-ink"
        >
          Voltar
        </button>
        {opts.method === 'alvo' ? (
          <>
            {op.trigger && (
              <button
                type="button"
                onClick={onDisarmTrigger}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-dw-ink"
              >
                Desarmar alvo
              </button>
            )}
            <button
              type="button"
              onClick={onArmTrigger}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16345f] hover:bg-blue-800 text-white text-sm font-bold"
            >
              <Target className="w-4 h-4" />
              {op.trigger ? 'Atualizar alvo' : 'Armar alvo'}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={plan.trades.length === 0}
            onClick={onExecuteUnwind}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16345f] hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold"
          >
            <RefreshCw className="w-4 h-4" />
            Desmontar operação
          </button>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. ROLAGEM (RollTab)
 * ============================================================================ */
export function RollTab({
  op,
  asset,
  cfg,
  simDate,
  opts,
  onChangeOpts,
  onBack,
  onExecuteRoll,
}: {
  op: SimOperation;
  asset: SimAsset;
  cfg: SimConfig;
  simDate: number;
  opts: RollOptions;
  onChangeOpts: (patch: Partial<RollOptions>) => void;
  onBack: () => void;
  onExecuteRoll: () => void;
}) {
  const pos = opToPos(op);
  const an = analyzePosition(pos, asset, cfg, simDate);
  const sp = asset.spot;
  const plan = buildRollPlan(op, asset, cfg, simDate, opts);
  const an2 = plan.sel.length > 0 ? analyzePosition(plan.after, asset, cfg, simDate) : null;
  const thChg = an2 && an.greeks.th ? an2.greeks.th / an.greeks.th - 1 : 0;

  const strats: [RollOptions['strat'], string, string][] = [
    ['trad', 'Rolagem tradicional', 'Fecha a posição e abre igual no próximo vencimento'],
    ['ajuste', 'Rolagem com ajuste de strike', 'Recentraliza os strikes no preço atual'],
    ['parcial', 'Rolagem parcial', 'Rola apenas as pernas escolhidas'],
  ];

  const mvCur = plan.sel.reduce((s, l) => s + l.side * l.qty * modelLeg(l, asset, cfg, simDate).p, 0);
  const mvNew = plan.opens.reduce((s, l) => s + l.side * l.qty * l.modelPrice, 0);

  const xs = an2 ? makeGrid(...xRangeFor(sp, pos, plan.after)) : [];
  const impRows: [string, string, string, string, string][] = an2
    ? [
        ['Vencimento', fmtDateBr(an.E), fmtDateBr(an2.E), `+${bizDays(an.E, an2.E)} DU`, 'text-emerald-700'],
        ['Valor das pernas roladas', fmtBrl(mvCur, { sign: true }), fmtBrl(mvNew, { sign: true }), mvCur ? fmtPct(mvNew / mvCur - 1) : '—', ''],
        ['Theta (por dia)', fmtBrl(an.greeks.th, { sign: true }), fmtBrl(an2.greeks.th, { sign: true }), fmtPct(thChg), thChg < 0 && an.greeks.th < 0 ? 'text-emerald-700' : ''],
        ['Delta', fmtSigned(an.greeks.de, 0), fmtSigned(an2.greeks.de, 0), fmtSigned(an2.greeks.de - an.greeks.de, 0), ''],
        ['Vega', fmtBrl(an.greeks.ve, { sign: true }), fmtBrl(an2.greeks.ve, { sign: true }), fmtSigned(an2.greeks.ve - an.greeks.ve, 0), ''],
        ['Pontos de equilíbrio', an.bes.map((b) => fmtN(b)).join(' / ') || '—', an2.bes.map((b) => fmtN(b)).join(' / ') || '—', '', ''],
        ['Chance de lucro', `${fmtN(an.pop * 100, 0)}%`, `${fmtN(an2.pop * 100, 0)}%`, `${fmtSigned((an2.pop - an.pop) * 100, 0)} p.p.`, an2.pop > an.pop ? 'text-emerald-700' : 'text-rose-600'],
        ['Perda máxima', an.unlimL ? 'Ilimitada' : fmtBrl(an.maxL), an2.unlimL ? 'Ilimitada' : fmtBrl(an2.maxL), '', ''],
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Resultado atual"
          value={<span className={valTone(an.pnl)}>{fmtBrl(an.pnl, { sign: true })}</span>}
          sub={fmtPct(an.pnl / op.basis)}
          tone={an.pnl >= 0 ? 'pos' : 'neg'}
        />
        <KpiCard
          icon={<Target className="w-5 h-5" />}
          label={plan.net >= 0 ? 'Custo da rolagem (est.)' : 'Crédito da rolagem (est.)'}
          value={<span className={plan.net > 0 ? 'text-rose-600' : 'text-emerald-700'}>{fmtBrl(Math.abs(plan.net))}</span>}
          sub={`inclui ${fmtBrl(plan.fs.total)} de custos`}
          tone={plan.net > 0 ? 'neg' : 'pos'}
        />
        <KpiCard icon={<Calendar className="w-5 h-5" />} label="Novo vencimento" value={fmtDateBr(plan.targetExp)} sub={`${bizDays(simDate, plan.targetExp)} DU`} />
        <KpiCard
          icon={<AlertTriangle className="w-5 h-5" />}
          label="Impacto no theta"
          value={an2 ? fmtPct(thChg) : '—'}
          sub="custo diário estimado"
        />
      </div>

      {/* Passo 1: Estratégia de rolagem */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">1</span>
          Estratégia de rolagem
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {strats.map(([k, title, desc]) => {
            const on = opts.strat === k;
            return (
              <label
                key={k}
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                  on ? 'border-blue-500 bg-blue-50/70' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="roll-strat"
                  checked={on}
                  onChange={() => {
                    if (k === 'ajuste') {
                      const ks = pos.legs.map((l) => l.K);
                      const c = (Math.min(...ks) + Math.max(...ks)) / 2;
                      onChangeOpts({ strat: k, shift: r2(roundStep(asset.spot, asset.step) - c) });
                    } else {
                      onChangeOpts({ strat: k });
                    }
                  }}
                  className="mt-1 accent-blue-600"
                />
                <div className="text-xs">
                  <b className={`block text-sm ${on ? 'text-blue-700' : 'text-dw-ink'}`}>{title}</b>
                  <span className="text-dw-ink">{desc}</span>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Passo 2: Parâmetros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">2</span>
          Parâmetros da nova posição
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="r-exp" className="text-xs font-semibold text-dw-ink block mb-1">Novo vencimento</label>
            <select
              id="r-exp"
              value={plan.targetExp}
              onChange={(e) => onChangeOpts({ exp: Number(e.target.value) })}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
            >
              {plan.exps.map((e) => (
                <option key={e} value={e}>
                  {fmtDateBr(e)} ({bizDays(simDate, e)} DU)
                </option>
              ))}
            </select>
          </div>
          {opts.strat === 'ajuste' ? (
            <div>
              <label htmlFor="r-shift" className="text-xs font-semibold text-dw-ink block mb-1">Deslocamento dos strikes (R$)</label>
              <input
                id="r-shift"
                type="number"
                step={0.01}
                value={opts.shift}
                onChange={(e) => onChangeOpts({ shift: Number(e.target.value) || 0 })}
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-dw-ink"
              />
            </div>
          ) : (
            <div>
              <span className="text-xs font-semibold text-dw-ink block mb-1">Strikes</span>
              <div className="h-9 flex items-center text-xs font-mono font-semibold text-dw-ink">
                Mantidos ({Array.from(new Set(plan.sel.map((l) => fmtN(l.K)))).join(' / ') || '—'})
              </div>
            </div>
          )}
          <div>
            <label htmlFor="r-mult" className="text-xs font-semibold text-dw-ink block mb-1">Ajuste de quantidade</label>
            <select
              id="r-mult"
              value={opts.mult}
              onChange={(e) => onChangeOpts({ mult: Number(e.target.value) })}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
            >
              <option value={0.5}>Reduzir para 50%</option>
              <option value={1}>Manter quantidade</option>
              <option value={1.5}>Aumentar para 150%</option>
              <option value={2}>Dobrar</option>
            </select>
          </div>
          <div>
            <label htmlFor="r-order" className="text-xs font-semibold text-dw-ink block mb-1">Tipo de ordem</label>
            <select
              id="r-order"
              value={opts.order}
              onChange={(e) => onChangeOpts({ order: e.target.value as 'mkt' | 'lim' })}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-dw-ink"
            >
              <option value="mkt">A mercado</option>
              <option value="lim">Limitada no teórico</option>
            </select>
          </div>
        </div>

        {opts.strat === 'parcial' && (
          <div className="pt-1">
            <span className="text-xs font-semibold text-dw-ink block mb-1.5">Pernas a rolar</span>
            <div className="flex flex-wrap gap-1.5">
              {pos.legs.map((l) => {
                const checked = opts.selectedLegs[l.id] !== false;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() =>
                      onChangeOpts({
                        selectedLegs: { ...opts.selectedLegs, [l.id]: !checked },
                      })
                    }
                    className={`px-3 py-1 rounded-full border text-xs font-semibold ${
                      checked ? 'bg-[#16345f] text-white border-[#16345f]' : 'bg-white text-dw-ink border-slate-300'
                    }`}
                  >
                    {l.side > 0 ? 'C' : 'V'} {l.type === 'C' ? 'Call' : 'Put'} {fmtN(l.K)} · {fmtDateBr(l.exp).slice(0, 5)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {plan.sel.length > 0 && an2 ? (
        <>
          {/* Passo 3: Fechar -> Abrir */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">3</span>
              Posição atual × nova posição
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-11 gap-3 items-center">
              <div className="lg:col-span-5 overflow-x-auto">
                <p className="text-xs font-bold text-dw-ink mb-1.5">Fechar · {fmtDateBr(an.E)}</p>
                <table className="w-full text-xs tabular-nums text-dw-ink">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                      <th className="py-1.5 px-1.5 text-left">Tipo</th>
                      <th className="py-1.5 px-1.5 text-left">Série</th>
                      <th className="py-1.5 px-1.5 text-right">Strike</th>
                      <th className="py-1.5 px-1.5 text-right">Qtd</th>
                      <th className="py-1.5 px-1.5 text-right">Preço</th>
                      <th className="py-1.5 px-1.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plan.sel.map((l) => {
                      const p = modelLeg(l, asset, cfg, simDate).p;
                      return (
                        <tr key={l.id}>
                          <td className="py-1.5 px-1.5">{l.type === 'C' ? 'Call' : 'Put'}</td>
                          <td className="py-1.5 px-1.5 font-mono font-bold text-blue-700">{optionSeriesCode(op.tk, l.type, l.exp, l.K)}</td>
                          <td className="py-1.5 px-1.5 text-right font-mono">{fmtN(l.K)}</td>
                          <td className="py-1.5 px-1.5 text-right font-mono">{(l.side * l.qty).toLocaleString('pt-BR')}</td>
                          <td className="py-1.5 px-1.5 text-right font-mono">{fmtN(p)}</td>
                          <td className="py-1.5 px-1.5 text-right font-mono font-bold">{fmtBrl(l.side * l.qty * p, { sign: true })}</td>
                        </tr>
                      );
                    })}
                    <tr className="font-bold bg-slate-50/70">
                      <td className="py-1.5 px-1.5" colSpan={5}>Total</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{fmtBrl(mvCur, { sign: true })}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="lg:col-span-1 grid place-items-center text-blue-600">
                <ArrowRight className="w-5 h-5" />
              </div>
              <div className="lg:col-span-5 overflow-x-auto">
                <p className="text-xs font-bold text-dw-ink mb-1.5">Abrir · {fmtDateBr(plan.targetExp)}</p>
                <table className="w-full text-xs tabular-nums text-dw-ink">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                      <th className="py-1.5 px-1.5 text-left">Tipo</th>
                      <th className="py-1.5 px-1.5 text-left">Série</th>
                      <th className="py-1.5 px-1.5 text-right">Strike</th>
                      <th className="py-1.5 px-1.5 text-right">Qtd</th>
                      <th className="py-1.5 px-1.5 text-right">Preço est.</th>
                      <th className="py-1.5 px-1.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plan.opens.map((l) => (
                      <tr key={l.id}>
                        <td className="py-1.5 px-1.5">{l.type === 'C' ? 'Call' : 'Put'}</td>
                        <td className="py-1.5 px-1.5 font-mono font-bold text-blue-700">{optionSeriesCode(op.tk, l.type, l.exp, l.K)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{fmtN(l.K)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{(l.side * l.qty).toLocaleString('pt-BR')}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{fmtN(l.modelPrice)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-bold">{fmtBrl(l.side * l.qty * l.modelPrice, { sign: true })}</td>
                      </tr>
                    ))}
                    <tr className="font-bold bg-slate-50/70">
                      <td className="py-1.5 px-1.5" colSpan={5}>Total</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{fmtBrl(mvNew, { sign: true })}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Passo 4: Payoff comparativo + Impacto */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#16345f] text-white text-xs font-bold grid place-items-center">4</span>
                Payoff comparativo
              </h3>
              <PayoffChart
                xs={xs}
                series={[
                  { name: `Posição atual (${fmtDateBr(an.E)})`, color: 'pos', ys: xs.map((x) => pnlAt(pos, asset, cfg, x, an.E)), width: 2.4, fill: true },
                  { name: `Nova posição (${fmtDateBr(an2.E)})`, color: 'acc', dash: true, ys: xs.map((x) => pnlAt(plan.after, asset, cfg, x, an2.E)), width: 2.2 },
                  { name: 'Nova posição hoje', color: 'mut', dash: true, ys: xs.map((x) => pnlAt(plan.after, asset, cfg, x, simDate)), width: 1.4 },
                ]}
                spot={sp}
                marks={an2.bes.filter((b) => b > xs[0] && b < xs[xs.length - 1]).map((b) => ({ x: b, color: 'acc', label: fmtN(b) }))}
                xLabel={`Preço do ${op.tk} (R$)`}
                tipX={(x) => `${op.tk} R$ ${fmtN(x)}`}
                ariaLabel="Payoff comparado antes e depois da rolagem"
                height={275}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-dw-ink">Impacto da rolagem</h3>
              <table className="w-full text-xs tabular-nums text-dw-ink">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-bold">
                    <th className="py-1.5 px-1.5 text-left">Métrica</th>
                    <th className="py-1.5 px-1.5 text-right">Atual</th>
                    <th className="py-1.5 px-1.5 text-right">Após</th>
                    <th className="py-1.5 px-1.5 text-right">Variação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {impRows.map(([m, b, c, d, cls]) => (
                    <tr key={m}>
                      <td className="py-1.5 px-1.5">{m}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{b}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono font-bold">{c}</td>
                      <td className={`py-1.5 px-1.5 text-right font-mono font-bold ${cls}`}>{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-dw-ink">
            <b className="block">Resultado esperado da rolagem</b>
            {plan.net >= 0 ? (
              <>Você paga cerca de <b>{fmtBrl(plan.net)}</b></>
            ) : (
              <>Você recebe cerca de <b>{fmtBrl(-plan.net)}</b></>
            )}{' '}
            para levar {plan.sel.length === pos.legs.length ? 'a posição' : 'as pernas escolhidas'} até{' '}
            {fmtDateBr(plan.targetExp)} (+{bizDays(an.E, plan.targetExp)} DU), com theta {fmtPct(thChg)} e chance de
            lucro de {fmtN(an2.pop * 100, 0)}%.
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-dw-ink">
          Selecione ao menos uma perna para rolar.
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-dw-ink"
        >
          Voltar
        </button>
        <button
          type="button"
          disabled={plan.sel.length === 0}
          onClick={onExecuteRoll}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16345f] hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-bold"
        >
          <RefreshCw className="w-4 h-4" />
          Executar rolagem
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. HISTÓRICO (HistoryTab)
 * ============================================================================ */
export function HistoryTab({
  events,
  opId,
  histAll,
  onToggleHistAll,
}: {
  events: SimEvent[];
  opId: string;
  histAll: boolean;
  onToggleHistAll: (all: boolean) => void;
}) {
  const filtered = events.filter((e) => histAll || e.op === opId).slice().reverse();
  const badgeStyle: Record<SimEvent['type'], string> = {
    Montagem: 'bg-blue-50 text-blue-700',
    Desmontagem: 'bg-emerald-50 text-emerald-700',
    Rolagem: 'bg-amber-50 text-amber-800',
    Vencimento: 'bg-slate-100 text-dw-ink',
    Alvo: 'bg-amber-50 text-amber-800',
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-dw-ink">Histórico de eventos</h3>
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
          <button
            type="button"
            onClick={() => onToggleHistAll(true)}
            className={`px-3 py-1 font-semibold ${histAll ? 'bg-blue-600 text-white' : 'bg-white text-dw-ink'}`}
          >
            Toda a carteira
          </button>
          <button
            type="button"
            onClick={() => onToggleHistAll(false)}
            className={`px-3 py-1 font-semibold ${!histAll ? 'bg-blue-600 text-white' : 'bg-white text-dw-ink'}`}
          >
            Esta operação
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs text-dw-ink">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 font-bold">
              <th className="py-2 px-2 text-left">Data</th>
              <th className="py-2 px-2 text-left">Operação</th>
              <th className="py-2 px-2 text-left">Evento</th>
              <th className="py-2 px-2 text-left">Detalhes</th>
              <th className="py-2 px-2 text-right">Caixa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-dw-ink">
                  Sem eventos registrados.
                </td>
              </tr>
            ) : (
              filtered.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 px-2 whitespace-nowrap font-mono">{fmtDateBr(e.t)}</td>
                  <td className="py-2 px-2 font-semibold whitespace-nowrap">{e.opName}</td>
                  <td className="py-2 px-2">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${badgeStyle[e.type]}`}>
                      {e.type}
                    </span>
                  </td>
                  <td className="py-2 px-2 min-w-[260px]">{e.text}</td>
                  <td className={`py-2 px-2 text-right font-mono font-bold whitespace-nowrap ${e.cash != null ? valTone(e.cash) : ''}`}>
                    {e.cash == null ? '—' : fmtBrl(e.cash, { sign: true })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
