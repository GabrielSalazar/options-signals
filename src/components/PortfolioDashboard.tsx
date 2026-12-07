'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Gauge,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { calcAll } from '@/lib/black-scholes';
import { fmtCcy, fmtNum } from '@/lib/format';
import { B3_CATALOG_MAP } from '@/lib/montagem-b3-catalog';
import {
  clearPortfolioPositions,
  loadPortfolioPositions,
  savePortfolioPositions,
} from '@/lib/montagem-link';

type PosType = 'call' | 'put' | 'stock';

interface Position {
  id: string;
  ticker: string;
  type: PosType;
  quantity: number; // positivo = comprado, negativo = vendido
  strike?: number;
  T?: number; // dias até vencimento
  sigma?: number; // volatilidade implícita (%)
  S0: number; // preço à vista
}

const INITIAL_POSITIONS: Position[] = [
  { id: '1', ticker: 'PETR4', type: 'call', quantity: 1000, strike: 37, T: 30, sigma: 31, S0: 36.8 },
  { id: '2', ticker: 'PETR4', type: 'stock', quantity: -500, S0: 36.8 },
  { id: '3', ticker: 'VALE3', type: 'put', quantity: 2000, strike: 58, T: 45, sigma: 29, S0: 58.1 },
];

const QUICK_TICKERS = ['PETR4', 'VALE3', 'BOVA11', 'ITUB4', 'BBAS3', 'MGLU3'];
const B3_TICKER_RE = /^[A-Z]{4}\d{1,2}$/;

function fmtGamma(v: number): string {
  const clean = Math.abs(v) < 0.005 ? 0 : v;
  return `${clean >= 0 ? '+' : ''}${clean.toFixed(2).replace('.', ',')}`;
}

function cleanZero(v: number): number {
  return Math.abs(v) < 0.005 ? 0 : v;
}

export default function PortfolioDashboard() {
  const [positions, setPositions] = useState<Position[]>(INITIAL_POSITIONS);
  const [newTicker, setNewTicker] = useState('BOVA11');
  const [newType, setNewType] = useState<PosType>('call');
  const [tickerError, setTickerError] = useState<string | null>(null);
  const [stressDays, setStressDays] = useState<0 | 1 | 5 | 10>(0);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = loadPortfolioPositions<Position>();
      if (saved !== null) {
        const valid = saved.filter(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            typeof p.ticker === 'string' &&
            (p.type === 'call' || p.type === 'put' || p.type === 'stock') &&
            typeof p.quantity === 'number' &&
            Number.isFinite(p.quantity) &&
            typeof p.S0 === 'number' &&
            Number.isFinite(p.S0) &&
            p.S0 > 0
        );
        setPositions(valid);
      }
      hydratedRef.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    savePortfolioPositions(positions);
  }, [positions]);

  const r = 14.25 / 100;
  const q = 0;

  const evaluatedPositions = useMemo(() => {
    return positions.map((pos) => {
      let delta = 0;
      let gamma = 0;
      let theta = 0;
      let vega = 0;
      let value = 0;

      if (pos.type === 'stock') {
        if (pos.S0 > 0) {
          value = pos.S0 * pos.quantity;
          delta = pos.quantity;
        }
      } else if (
        pos.T != null &&
        pos.T > 0 &&
        pos.sigma != null &&
        pos.sigma > 0 &&
        pos.strike != null &&
        pos.strike > 0 &&
        pos.S0 > 0
      ) {
        const sigmaEff = Math.max(0.05, pos.sigma / 100);
        const bs = calcAll(pos.S0, pos.strike, pos.T / 365, sigmaEff, r, q, pos.type);
        value = bs.price * pos.quantity;
        delta = bs.delta * pos.quantity;
        gamma = bs.gamma * pos.quantity;
        theta = bs.theta * pos.quantity;
        vega = bs.vega * pos.quantity;
      }

      return { ...pos, value, delta, gamma, theta, vega };
    });
  }, [positions, r, q]);

  const totalValue = evaluatedPositions.reduce((acc, p) => acc + p.value, 0);
  const totalDelta = evaluatedPositions.reduce((acc, p) => acc + p.delta, 0);
  const totalGamma = evaluatedPositions.reduce((acc, p) => acc + p.gamma, 0);
  const totalTheta = evaluatedPositions.reduce((acc, p) => acc + p.theta, 0);
  const totalVega = evaluatedPositions.reduce((acc, p) => acc + p.vega, 0);

  // Matriz de Cenários de Estresse (Spot -5% / Atual / +5% × IV -10pp / Atual / +10pp + passagem de dias)
  const stressMatrix = useMemo(() => {
    const spotShocks = [
      { label: 'Spot -5%', mult: 0.95 },
      { label: 'Spot Atual', mult: 1.0 },
      { label: 'Spot +5%', mult: 1.05 },
    ];
    const ivShocks = [
      { label: 'IV -10pp', deltaPp: -10 },
      { label: 'IV Atual', deltaPp: 0 },
      { label: 'IV +10pp', deltaPp: 10 },
    ];

    return spotShocks.map((sp) => ({
      spotLabel: sp.label,
      cells: ivShocks.map((iv) => {
        let scenarioVal = 0;
        for (const pos of positions) {
          const sShock = pos.S0 * sp.mult;
          if (pos.type === 'stock') {
            if (sShock > 0) scenarioVal += sShock * pos.quantity;
          } else if (
            pos.strike != null &&
            pos.strike > 0 &&
            pos.T != null &&
            pos.T > 0 &&
            pos.sigma != null &&
            pos.sigma > 0 &&
            sShock > 0
          ) {
            const remDays = pos.T - stressDays;
            if (remDays <= 0) {
              const intr =
                pos.type === 'call'
                  ? Math.max(0, sShock - pos.strike)
                  : Math.max(0, pos.strike - sShock);
              scenarioVal += intr * pos.quantity;
            } else {
              const sigmaShock = Math.max(0.05, (pos.sigma + iv.deltaPp) / 100);
              const bs = calcAll(sShock, pos.strike, remDays / 365, sigmaShock, r, q, pos.type);
              scenarioVal += bs.price * pos.quantity;
            }
          }
        }
        return {
          ivLabel: iv.label,
          pnl: cleanZero(scenarioVal - totalValue),
          value: scenarioVal,
        };
      }),
    }));
  }, [positions, stressDays, totalValue, r, q]);

  // Exposição agrupada por faixa de vencimento (DTE)
  const expiryBreakdown = useMemo(() => {
    const buckets = [
      { key: 'curto', label: 'Curto prazo (≤ 15d)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
      { key: 'medio', label: 'Médio prazo (16–45d)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
      { key: 'longo', label: 'Longo prazo (> 45d)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
      { key: 'acoes', label: 'Ações à vista (Hedge)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
    ];
    for (const p of evaluatedPositions) {
      const idx =
        p.type === 'stock'
          ? 3
          : (p.T ?? 30) <= 15
            ? 0
            : (p.T ?? 30) <= 45
              ? 1
              : 2;
      const b = buckets[idx];
      b.count += 1;
      b.value += p.value;
      b.delta += p.delta;
      b.theta += p.theta;
      b.vega += p.vega;
    }
    return buckets.filter((b) => b.count > 0);
  }, [evaluatedPositions]);

  const greeksByTicker = useMemo(() => {
    const map = new Map<
      string,
      { delta: number; gamma: number; vega: number; theta: number; spot: number; value: number }
    >();
    for (const p of evaluatedPositions) {
      const cur = map.get(p.ticker) ?? {
        delta: 0,
        gamma: 0,
        vega: 0,
        theta: 0,
        spot: p.S0,
        value: 0,
      };
      cur.delta += p.delta;
      cur.gamma += p.gamma;
      cur.vega += p.vega;
      cur.theta += p.theta;
      cur.value += p.value;
      map.set(p.ticker, cur);
    }
    return Array.from(map.entries()).map(([ticker, g]) => ({
      ticker,
      delta: Number(g.delta.toFixed(0)),
      gamma: Number(g.gamma.toFixed(1)),
      theta: Number(g.theta.toFixed(2)),
      vega: Number(g.vega.toFixed(2)),
      spot: g.spot,
      value: g.value,
    }));
  }, [evaluatedPositions]);

  const addPosition = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const tk = newTicker.trim().toUpperCase();
    if (!B3_TICKER_RE.test(tk)) {
      setTickerError('Use um código B3 válido (ex.: PETR4, BOVA11, VALE3).');
      return;
    }
    setTickerError(null);
    const existingSpot = positions.find((p) => p.ticker === tk)?.S0;
    const ref = B3_CATALOG_MAP[tk];
    const spot = existingSpot ?? ref?.spot ?? 50;
    const ivPct = ref ? Math.round(ref.iv * 100) : 28;
    const p: Position = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticker: tk,
      type: newType,
      quantity: 100,
      S0: spot,
      ...(newType !== 'stock' ? { strike: Math.max(1, Math.round(spot)), T: 30, sigma: ivPct } : {}),
    };
    setPositions((prev) => [...prev, p]);
  };

  const applyDeltaHedge = (ticker: string, delta: number, spot: number) => {
    const hedgeQty = -Math.round(delta);
    if (hedgeQty === 0) return;
    setPositions((prev) => [
      ...prev,
      {
        id: `hedge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ticker,
        type: 'stock',
        quantity: hedgeQty,
        S0: spot,
      },
    ]);
  };

  const removePosition = (id: string) => {
    setPositions((prev) => prev.filter((p) => p.id !== id));
  };

  const updatePosition = (id: string, field: keyof Position, val: string | number) => {
    setPositions((prev) => {
      const target = prev.find((p) => p.id === id);
      if (!target) return prev;
      if (field === 'ticker' || field === 'type') {
        return prev.map((p) => (p.id === id ? { ...p, [field]: val } : p));
      }
      const num = Number(val);
      if (!Number.isFinite(num)) return prev;
      if (field === 'S0') {
        if (num <= 0) return prev;
        // Sincroniza o Spot em todas as pernas do mesmo ativo-objeto
        return prev.map((p) => (p.ticker === target.ticker ? { ...p, S0: num } : p));
      }
      if (field === 'strike' && num <= 0) return prev;
      if (field === 'T' && num < 1) return prev;
      if (field === 'sigma' && num < 5) return prev;
      return prev.map((p) => (p.id === id ? { ...p, [field]: num } : p));
    });
  };

  return (
    <div className="space-y-5">
      {/* ── 1. FAIXA DE KPIs INSTITUCIONAIS ── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
            Valor Líquido do Book
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">
            {fmtCcy(totalValue)}
          </div>
          <div className="text-[11px] font-medium text-blue-100/90 mt-1">
            {positions.length} perna(s) · {greeksByTicker.length} ativo(s)
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Delta Líquido
            </span>
            {totalDelta >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              totalDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {totalDelta >= 0 ? '+' : ''}
            {fmtNum(totalDelta)}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            Exposição direcional equivalente em ações
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Gamma Total
            </span>
            <Activity className="w-4 h-4 text-blue-700" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              cleanZero(totalGamma) >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {fmtGamma(totalGamma)}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            {totalGamma >= 0 ? 'Acelera ganhos em movimentos fortes' : 'Acelera perdas em movimentos fortes'}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Theta (Tempo / Dia)
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              totalTheta >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {fmtCcy(totalTheta)}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            {totalTheta >= 0 ? 'Recebe com a passagem do tempo' : 'Custo diário de carregamento'}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Vega (+1% IV)
            </span>
            <Gauge className="w-4 h-4 text-indigo-600" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              totalVega >= 0 ? 'text-blue-700' : 'text-rose-700'
            }`}
          >
            {fmtCcy(totalVega)}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            Impacto para cada +1 pp na volatilidade
          </div>
        </div>
      </section>

      {/* ── 2. LIVRO DE POSIÇÕES + GESTÃO DE RISCO POR ATIVO ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Livro de Posições */}
        <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-dw-ink">Livro de Posições</h2>
              <p className="text-xs text-dw-ink/75">
                Edite quantidades (negativo = vendido), strikes, DTE e volatilidade para simular o impacto no book
              </p>
            </div>

            <form onSubmit={addPosition} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newTicker}
                onChange={(e) => {
                  setNewTicker(e.target.value.toUpperCase());
                  if (tickerError) setTickerError(null);
                }}
                placeholder="Ticker"
                aria-label="Novo ativo"
                className="h-8 w-24 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as PosType)}
                aria-label="Tipo de ativo"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-dw-ink"
              >
                <option value="call">Call</option>
                <option value="put">Put</option>
                <option value="stock">Ação</option>
              </select>
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold inline-flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPortfolioPositions();
                  setPositions(INITIAL_POSITIONS);
                  setTickerError(null);
                }}
                title="Restaurar book exemplo"
                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar exemplo
              </button>
            </form>
          </div>
          {tickerError && (
            <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
              {tickerError}
            </p>
          )}

          {/* Atalhos rápidos de tickers */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-dw-ink/70 mr-1">Atalhos B3:</span>
            {QUICK_TICKERS.map((tk) => (
              <button
                key={tk}
                type="button"
                onClick={() => setNewTicker(tk)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition ${
                  newTicker === tk
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                }`}
              >
                {tk}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                  <th className="py-2.5 px-2.5">Ativo</th>
                  <th className="py-2.5 px-2">Qtd</th>
                  <th className="py-2.5 px-2">Spot (R$)</th>
                  <th className="py-2.5 px-2">Strike</th>
                  <th className="py-2.5 px-2">DTE</th>
                  <th className="py-2.5 px-2">IV (%)</th>
                  <th className="py-2.5 px-2 text-right">Delta</th>
                  <th className="py-2.5 px-2 text-right">Valor</th>
                  <th className="py-2.5 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                {evaluatedPositions.map((pos) => (
                  <tr key={pos.id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-extrabold text-dw-ink">{pos.ticker}</span>
                        <span
                          className={`text-[10px] uppercase px-1.5 py-0.5 rounded font-extrabold ${
                            pos.type === 'call'
                              ? 'bg-emerald-100 text-emerald-800'
                              : pos.type === 'put'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {pos.type === 'stock' ? 'AÇÃO' : pos.type}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step={100}
                        value={pos.quantity}
                        onChange={(e) => updatePosition(pos.id, 'quantity', e.target.value)}
                        className="w-20 h-7 rounded-md border border-slate-300 bg-white px-2 font-mono text-xs font-bold text-dw-ink"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step={0.1}
                        value={pos.S0}
                        onChange={(e) => updatePosition(pos.id, 'S0', e.target.value)}
                        className="w-16 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                      />
                    </td>
                    <td className="py-2 px-2">
                      {pos.type !== 'stock' ? (
                        <input
                          type="number"
                          step={0.5}
                          value={pos.strike ?? ''}
                          onChange={(e) => updatePosition(pos.id, 'strike', e.target.value)}
                          className="w-16 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                        />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2">
                      {pos.type !== 'stock' ? (
                        <input
                          type="number"
                          min={1}
                          value={pos.T ?? ''}
                          onChange={(e) => updatePosition(pos.id, 'T', e.target.value)}
                          className="w-14 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                        />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2">
                      {pos.type !== 'stock' ? (
                        <input
                          type="number"
                          min={1}
                          value={pos.sigma ?? ''}
                          onChange={(e) => updatePosition(pos.id, 'sigma', e.target.value)}
                          className="w-14 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                        />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-mono font-bold whitespace-nowrap ${
                        pos.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {pos.delta >= 0 ? '+' : ''}
                      {fmtNum(pos.delta)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right font-mono font-extrabold whitespace-nowrap ${
                        pos.value >= 0 ? 'text-dw-ink' : 'text-rose-700'
                      }`}
                    >
                      {fmtCcy(pos.value)}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        aria-label={`Remover posição ${pos.ticker}`}
                        onClick={() => removePosition(pos.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Gestão de Risco & Sugestão de Hedge */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Diagnóstico de Risco &amp; Delta Hedge
            </h2>
            <p className="text-xs text-dw-ink/75 mt-0.5">
              Concentração por ativo-objeto com sugestão automática de neutralização de Delta
            </p>
          </div>

          <div className="space-y-3">
            {greeksByTicker.map((g) => {
              const needsHedge = Math.abs(g.delta) > 300;
              return (
                <div
                  key={g.ticker}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-extrabold text-dw-ink">{g.ticker}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        needsHedge
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {needsHedge ? 'Delta concentrado' : 'Equilibrado'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                      <span className="text-[10px] font-bold text-dw-ink/65 block">Delta</span>
                      <span
                        className={`font-mono font-extrabold ${
                          g.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {g.delta >= 0 ? '+' : ''}
                        {fmtNum(g.delta)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                      <span className="text-[10px] font-bold text-dw-ink/65 block">Gamma</span>
                      <span
                        className={`font-mono font-extrabold ${
                          cleanZero(g.gamma) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {fmtGamma(g.gamma)}
                      </span>
                    </div>
                  </div>

                  {needsHedge && (
                    <button
                      type="button"
                      onClick={() => applyDeltaHedge(g.ticker, g.delta, g.spot)}
                      className="w-full py-1.5 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-800 inline-flex items-center justify-between transition"
                    >
                      <span>
                        {g.delta > 0
                          ? `Vender ${fmtNum(g.delta)} ações`
                          : `Comprar ${fmtNum(Math.abs(g.delta))} ações`}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px]">
                        Simular hedge
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── 3. GRÁFICOS DE EXPOSIÇÃO NO PADRÃO SCANNER ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">Exposição Direcional (Delta) por Ativo</h3>
              <p className="text-xs text-dw-ink/75">
                Verde = exposição comprada (lucra na alta) · Vermelho = exposição vendida (lucra na queda)
              </p>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={greeksByTicker}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis type="number" fontSize={11} stroke="#475569" tickLine={false} />
                <YAxis
                  dataKey="ticker"
                  type="category"
                  fontSize={12}
                  fontWeight={700}
                  stroke="#111218"
                  width={64}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number | undefined) => [
                    `${(v ?? 0) >= 0 ? '+' : ''}${fmtNum(v ?? 0)} ações`,
                    'Delta',
                  ]}
                  contentStyle={{
                    background: '#fff',
                    border: '1px solid #CBD5E1',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <ReferenceLine x={0} stroke="#0F2440" strokeWidth={1.5} />
                <Bar dataKey="delta" barSize={32} radius={[6, 6, 6, 6]}>
                  {greeksByTicker.map((entry, idx) => (
                    <Cell key={`delta-${idx}`} fill={entry.delta >= 0 ? '#059669' : '#DC2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div>
            <h3 className="text-sm font-extrabold text-dw-ink">
              Carregamento Diário (Theta) vs Volatilidade (Vega)
            </h3>
            <p className="text-xs text-dw-ink/75">
              Compare quanto cada ativo perde/ganha por dia (Theta) frente ao impacto de +1% na IV (Vega)
            </p>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={greeksByTicker} margin={{ top: 8, right: 20, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="ticker"
                  fontSize={12}
                  fontWeight={700}
                  stroke="#111218"
                  tickLine={false}
                />
                <YAxis fontSize={11} stroke="#475569" tickLine={false} tickFormatter={(v) => `R$${v}`} />
                <Tooltip
                  formatter={(v: number | undefined) => fmtCcy(v ?? 0)}
                  contentStyle={{
                    background: '#fff',
                    border: '1px solid #CBD5E1',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <ReferenceLine y={0} stroke="#0F2440" strokeWidth={1.5} />
                <Legend wrapperStyle={{ fontSize: 12, fontWeight: 600 }} />
                <Bar dataKey="theta" name="Theta (R$/dia)" fill="#E11D48" radius={[6, 6, 6, 6]} maxBarSize={44} />
                <Bar dataKey="vega" name="Vega (R$ por +1% IV)" fill="#1D4ED8" radius={[6, 6, 6, 6]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ── 4. MATRIZ DE CENÁRIOS DE ESTRESSE + EXPOSIÇÃO POR VENCIMENTO ── */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Matriz de Estresse Black-Scholes */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">Matriz de Cenários de Estresse (P&amp;L)</h3>
              <p className="text-xs text-dw-ink/75">
                Impacto estimado no book variando Spot (±5%), IV (±10pp) e passagem do tempo (Black-Scholes)
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
              {([0, 1, 5, 10] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setStressDays(d)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                    stressDays === d ? 'bg-[#0F2440] text-white' : 'text-dw-ink hover:bg-white'
                  }`}
                >
                  {d === 0 ? 'Hoje' : `+${d}d`}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                  <th className="py-2 px-2.5">Cenário Spot</th>
                  <th className="py-2 px-2.5 text-right">IV −10pp</th>
                  <th className="py-2 px-2.5 text-right">IV Atual</th>
                  <th className="py-2 px-2.5 text-right">IV +10pp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                {stressMatrix.map((row) => (
                  <tr key={row.spotLabel}>
                    <td className="py-2.5 px-2.5 font-sans font-bold text-dw-ink">{row.spotLabel}</td>
                    {row.cells.map((cell) => {
                      const isZero = Math.abs(cell.pnl) < 0.005;
                      const pos = cell.pnl >= 0;
                      return (
                        <td
                          key={cell.ivLabel}
                          className={`py-2.5 px-2.5 text-right font-extrabold ${
                            isZero
                              ? 'text-dw-ink bg-slate-50/70'
                              : pos
                                ? 'text-emerald-700 bg-emerald-50/40'
                                : 'text-rose-700 bg-rose-50/40'
                          }`}
                          title={`Valor projetado do book: ${fmtCcy(cell.value)}`}
                        >
                          {isZero ? fmtCcy(0) : `${pos ? '+' : ''}${fmtCcy(cell.pnl)}`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Exposição por Faixa de Vencimento (DTE) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-dw-ink">Exposição por Faixa de Vencimento (DTE)</h3>
            <p className="text-xs text-dw-ink/75">
              Distribuição de risco direcional, carregamento diário e volatilidade por horizonte temporal
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                  <th className="py-2 px-2.5">Faixa</th>
                  <th className="py-2 px-2 text-right">Pernas</th>
                  <th className="py-2 px-2 text-right">Delta</th>
                  <th className="py-2 px-2 text-right">Theta/dia</th>
                  <th className="py-2 px-2 text-right">Vega</th>
                  <th className="py-2 px-2 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono tabular-nums text-dw-ink">
                {expiryBreakdown.map((b) => (
                  <tr key={b.key} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-2.5 font-sans font-bold">{b.label}</td>
                    <td className="py-2.5 px-2 text-right">{b.count}</td>
                    <td
                      className={`py-2.5 px-2 text-right font-bold ${
                        b.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {b.delta >= 0 ? '+' : ''}
                      {fmtNum(b.delta)}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-bold ${
                        b.theta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {fmtCcy(b.theta)}
                    </td>
                    <td className="py-2.5 px-2 text-right">{fmtCcy(b.vega)}</td>
                    <td className="py-2.5 px-2 text-right font-extrabold">{fmtCcy(b.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
