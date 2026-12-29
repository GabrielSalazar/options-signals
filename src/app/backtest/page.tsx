'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart2,
  Calendar,
  DollarSign,
  FlaskConical,
  Layers,
  Play,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BacktestMetrics, runBacktest } from '@/lib/api';
import { mensagemDeErro } from '@/lib/api-error';

interface SavedRun {
  id: number;
  ticker: string;
  startDate: string;
  endDate: string;
  metrics: BacktestMetrics;
  equityCurve: number[];
}

const QUICK_TICKERS = ['PETR4', 'VALE3', 'BOVA11', 'ITUB4', 'BBAS3', 'MGLU3'];

function isoOffsetDays(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function fmtBrl(valor: number): string {
  const sinal = valor > 0 ? '+' : valor < 0 ? '-' : '';
  return `${sinal}R$ ${Math.abs(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function BacktestPage() {
  const [ticker, setTicker] = useState('PETR4');
  const [startDate, setStartDate] = useState(() => isoOffsetDays(365));
  const [endDate, setEndDate] = useState(() => isoOffsetDays(0));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<SavedRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null,
    [runs, activeRunId]
  );

  const applyRange = (days: number | 'ytd') => {
    const today = isoOffsetDays(0);
    setEndDate(today);
    if (days === 'ytd') {
      setStartDate(`${new Date().getFullYear()}-01-01`);
    } else {
      setStartDate(isoOffsetDays(days));
    }
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ticker.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const result = await runBacktest({ ticker: clean, start_date: startDate, end_date: endDate });
      if (!result.metrics) {
        setError(
          'Nenhum sinal encontrado para este ticker e período. Tente um intervalo maior ou outro ativo.'
        );
        return;
      }
      const id = Date.now();
      const saved: SavedRun = {
        id,
        ticker: clean,
        startDate,
        endDate,
        metrics: result.metrics,
        equityCurve: result.equity_curve ?? [],
      };
      setRuns((prev) => [saved, ...prev].slice(0, 8));
      setActiveRunId(id);
    } catch (err: unknown) {
      const msg = mensagemDeErro(err, 'Erro de conexão.');
      setError(
        `Falha ao executar backtest: ${msg}. Se o backend estiver em cold start, aguarde alguns segundos e tente novamente.`
      );
    } finally {
      setLoading(false);
    }
  };

  const chartData = useMemo(
    () => (activeRun?.equityCurve ?? []).map((equity, i) => ({ trade: i, equity: Number(equity.toFixed(2)) })),
    [activeRun]
  );

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Header Bar */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Backtest de Sinais de Opções · B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Simulação histórica do motor de sinais OTM (retorno efetivo no encerramento, taxa de acerto e drawdown)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/laboratorio"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              Laboratório de Ações (COTAHIST)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              Simular em /montagem
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Aviso visível de prêmio teórico */}
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 max-w-4xl">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-extrabold">
                Aviso: simulação de opções com prêmio teórico (Black-Scholes)
              </p>
              <p className="text-amber-900/90 leading-relaxed">
                Os prêmios históricos desta tela são estimados por Black-Scholes usando volatilidade histórica do papel — não refletem spread real de book, superfície de IV nem custos de rolagem. Alocação fixa de 10% do patrimônio por sinal. Para backtest rigoroso em ações da B3 com cotações reais do COTAHIST, custos e validação fora da amostra, acesse o{' '}
                <Link href="/laboratorio" className="underline font-bold hover:text-amber-950">
                  Laboratório de Ações
                </Link>
                .
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Form Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="text-xs font-extrabold uppercase tracking-wider text-dw-ink border-b border-slate-100 pb-2.5">
              Parâmetros da Simulação
            </div>

            <form onSubmit={handleRun} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-dw-ink mb-1">Ativo (Ticker B3)</label>
                <input
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                  placeholder="Ex: PETR4"
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm font-bold uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                />
                <div className="flex flex-wrap gap-1 mt-2">
                  {QUICK_TICKERS.map((tk) => (
                    <button
                      key={tk}
                      type="button"
                      onClick={() => setTicker(tk)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition ${
                        ticker === tk
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {tk}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-dw-ink/80">
                <span className="font-bold text-dw-ink">Motor avaliado:</span> Sinais direcionais OTM (CALL/PUT) com saída em Alvo 1, Stop ou vencimento do horizonte de 15 pregões.
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-dw-ink flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-700" />
                    Período
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      { label: '6M', val: 180 as const },
                      { label: '1A', val: 365 as const },
                      { label: '2A', val: 730 as const },
                      { label: 'YTD', val: 'ytd' as const },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => applyRange(p.val)}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-extrabold text-dw-ink"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Início</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Fim</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 rounded-xl bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition shadow-sm"
              >
                {loading ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                {loading ? 'Executando simulação…' : 'Executar Backtest'}
              </button>
            </form>
          </div>

          {/* Results Area */}
          <div className="lg:col-span-2 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {!activeRun ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm space-y-2">
                <BarChart2 className="w-10 h-10 text-slate-300 mx-auto" />
                <div className="text-sm font-extrabold text-dw-ink">
                  Configure um ativo e período para rodar o backtest
                </div>
                <p className="text-xs text-dw-ink/75 max-w-md mx-auto">
                  Cada execução fica salva no comparativo da sessão abaixo para você comparar retorno efetivo, taxa de acerto e drawdown entre papéis.
                </p>
              </div>
            ) : (
              <>
                {/* Metrics KPI Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                      Retorno Total
                    </div>
                    <div
                      className={`text-2xl font-extrabold tabular-nums mt-1 flex items-center gap-1 ${
                        activeRun.metrics.total_return >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {activeRun.metrics.total_return >= 0 ? (
                        <TrendingUp className="w-5 h-5" />
                      ) : (
                        <TrendingDown className="w-5 h-5" />
                      )}
                      {activeRun.metrics.total_return >= 0 ? '+' : ''}
                      {activeRun.metrics.total_return.toFixed(1)}%
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                      Taxa de Acerto
                    </div>
                    <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 flex items-center gap-1.5">
                      <Award className="w-5 h-5" />
                      {activeRun.metrics.win_rate.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-dw-ink/75 mt-0.5">{activeRun.metrics.trades} operações</div>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                      Drawdown Máximo
                    </div>
                    <div className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1">
                      -{Math.abs(activeRun.metrics.max_drawdown).toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-dw-ink/75 mt-0.5">pico ao fundo</div>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                      Expectância / Op.
                    </div>
                    <div
                      className={`text-xl font-extrabold tabular-nums mt-1 flex items-center gap-1 ${
                        (activeRun.metrics.expectancy ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      <DollarSign className="w-4 h-4 shrink-0" />
                      {fmtBrl(activeRun.metrics.expectancy ?? 0)}
                    </div>
                    <div className="text-[11px] text-dw-ink/75 mt-0.5">base R$ 10 mil</div>
                  </div>
                </div>

                {/* Equity Curve Chart */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-extrabold text-dw-ink">
                        Curva de Patrimônio · {activeRun.ticker}
                      </h2>
                      <p className="text-xs text-dw-ink/70">
                        Período: {activeRun.startDate} até {activeRun.endDate} · {activeRun.metrics.trades} operações simuladas
                      </p>
                    </div>
                  </div>

                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                        <defs>
                          <linearGradient id="btEqGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="trade" fontSize={11} stroke="#475569" />
                        <YAxis fontSize={11} stroke="#475569" />
                        <Tooltip
                          contentStyle={{
                            background: '#fff',
                            border: '1px solid #CBD5E1',
                            borderRadius: 10,
                            fontSize: 12,
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="equity"
                          stroke="#0F2440"
                          strokeWidth={2.2}
                          fill="url(#btEqGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            )}

            {/* Session Comparison Table */}
            {runs.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-extrabold text-dw-ink">
                  Comparativo das Execuções desta Sessão ({runs.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                        <th className="py-2.5 px-3">Ativo</th>
                        <th className="py-2.5 px-3">Período</th>
                        <th className="py-2.5 px-3 text-right">Operações</th>
                        <th className="py-2.5 px-3 text-right">Acerto</th>
                        <th className="py-2.5 px-3 text-right">Retorno</th>
                        <th className="py-2.5 px-3 text-right">Expectância</th>
                        <th className="py-2.5 px-3 text-right">Drawdown</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                      {runs.map((r) => {
                        const selected = r.id === activeRun?.id;
                        return (
                          <tr
                            key={r.id}
                            onClick={() => setActiveRunId(r.id)}
                            className={`cursor-pointer transition ${
                              selected ? 'bg-blue-50/70 font-bold' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 font-extrabold">{r.ticker}</td>
                            <td className="py-2.5 px-3 text-dw-ink/80">
                              {r.startDate} → {r.endDate}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">{r.metrics.trades}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-bold">
                              {r.metrics.win_rate.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono font-bold ${
                                r.metrics.total_return >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {r.metrics.total_return >= 0 ? '+' : ''}
                              {r.metrics.total_return.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {fmtBrl(r.metrics.expectancy ?? 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                              -{Math.abs(r.metrics.max_drawdown).toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
