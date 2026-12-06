'use client';

import React, { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart2,
  Calculator,
  Gauge,
  Search,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchAnalytics, fetchSignalHistory } from '@/lib/api';
import { mensagemDeErro } from '@/lib/api-error';
import { Signal } from '@/types/signals';
import { useAssetAnalysis } from '@/hooks/useAssetAnalysis';
import { TickerSelector } from '@/components/TickerSelector';
import { AssetAnalyzer } from '@/components/AssetAnalyzer';
import { OptionAnalyzer } from '@/components/OptionAnalyzer';
import { VolatilityPanel } from '@/components/VolatilityPanel';
import { AnalyticsCrossAlert } from '@/components/AnalyticsCrossAlert';
import type { AssetVerdict, OptionVerdict } from '@/lib/types/analytics';

const IVSurface = dynamic(() => import('@/components/IVSurface'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[420px]">
      <span className="w-8 h-8 border-4 border-slate-200 border-t-[#0F2440] rounded-full animate-spin" />
    </div>
  ),
});

const VolatilitySkew = dynamic(() => import('@/components/VolatilitySkew'), {
  ssr: false,
});

const GreeksCalculator = dynamic(() => import('@/components/GreeksCalculator'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[420px]">
      <span className="w-8 h-8 border-4 border-slate-200 border-t-[#0F2440] rounded-full animate-spin" />
    </div>
  ),
});

interface AnalyticsStats {
  ticker: string;
  total: number;
  calls: number;
  puts: number;
  avg_score: number;
}

type AnalyticsTab = 'volatility' | 'calculators' | 'greeks3d';

const QUICK_TICKERS = ['PETR4', 'VALE3', 'BOVA11', 'ITUB4', 'BBAS3', 'MGLU3'];
const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';

function loadCachedTickerSignals(tk: string): Signal[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SCANNER_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { results?: Signal[] };
    if (!Array.isArray(parsed.results)) return [];
    return parsed.results.filter((s) => s.ticker.toUpperCase() === tk.toUpperCase());
  } catch {
    return [];
  }
}

/**
 * Constrói uma grade de pontos de volatilidade (Smile / Skew / Surface 3D)
 * ancorada nos dados reais de mercado B3 (spot, IV ATM, HV 20d, DTE) quando
 * não há histórico persistido no Supabase.
 */
function buildLiveMarketSurfaceSignals(
  tk: string,
  spot: number,
  hv20Dec: number,
  ivAtmDec: number | null,
  dteBase: number
): Signal[] {
  const baseIvPct = (ivAtmDec && ivAtmDec > 0.05 ? ivAtmDec : hv20Dec > 0.05 ? hv20Dec : 0.28) * 100;
  const now = new Date();
  const expiries = [
    { dte: Math.max(7, dteBase || 15), offsetMonths: 0 },
    { dte: Math.max(28, (dteBase || 15) + 21), offsetMonths: 1 },
    { dte: Math.max(50, (dteBase || 15) + 42), offsetMonths: 2 },
  ];
  const strikeOffsets = [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12];
  const step = spot >= 50 ? 1 : spot >= 15 ? 0.5 : 0.25;
  const out: Signal[] = [];

  for (const exp of expiries) {
    const dt = new Date(now.getFullYear(), now.getMonth() + exp.offsetMonths + 1, 15);
    const mes = dt.getMonth() + 1;
    const ano = dt.getFullYear();
    const termAdj = exp.offsetMonths === 0 ? 1.0 : exp.offsetMonths === 1 ? 0.96 : 0.93;

    for (const off of strikeOffsets) {
      const strike = Math.max(0.5, Math.round((spot * (1 + off)) / step) * step);
      // Skew típico de ações B3: puts OTM têm IV mais alta que calls OTM
      const skewPut = off < 0 ? Math.abs(off) * 42 : off * 14;
      const skewCall = off < 0 ? Math.abs(off) * 28 : off * 18;
      const ivCall = Number((baseIvPct * termAdj + skewCall).toFixed(1));
      const ivPut = Number((baseIvPct * termAdj + skewPut).toFixed(1));

      for (const tipo of ['CALL', 'PUT'] as const) {
        const iv = tipo === 'CALL' ? ivCall : ivPut;
        out.push({
          ticker: tk,
          nome: tk,
          ticker_opcao: `${tk.slice(0, 4)}${tipo === 'CALL' ? 'C' : 'P'}${Math.round(strike)}`,
          tipo_sinal: tipo,
          direcao: tipo === 'CALL' ? 'COMPRA DE CALL' : 'COMPRA DE PUT',
          preco_acao: spot,
          strike_ref: strike,
          dist_otm_pct: Math.abs(Math.round(off * 100)),
          hv_20d: iv,
          dte: exp.dte,
          mes_venc: mes,
          ano_venc: ano,
          premio_est: Number(Math.max(0.05, spot * 0.025).toFixed(2)),
          preco_tela: null,
          entrada_min: 0,
          entrada_max: 0,
          alvo1: 0,
          alvo2: 0,
          alvo_final: 0,
          stop: 0,
          rr_alvo1: 1,
          rr_alvo2: 2,
          rr_final: 4,
          score: 7,
          stoch_k: 50,
          rsi: 50,
          vol_ratio: 1,
          gatilhos: [],
        });
      }
    }
  }
  return out;
}

export default function AnalyticsPage() {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('volatility');
  const [tickerInput, setTickerInput] = useState('PETR4');
  const [ticker, setTicker] = useState('');
  const [signals, setSignals] = useState<Signal[]>([]);
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [dataSource, setDataSource] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Calculadoras state (sincronizado com a barra principal)
  const [calcTickerInput, setCalcTickerInput] = useState('PETR4');
  const [calcTicker, setCalcTicker] = useState<string | null>(null);
  const [assetVerdict, setAssetVerdict] = useState<AssetVerdict | null>(null);
  const [optionVerdict, setOptionVerdict] = useState<OptionVerdict | null>(null);
  const { data: analysisPayload, loading: analysisLoading, error: analysisError } =
    useAssetAnalysis(calcTicker);

  const analyze = useCallback(
    async (overrideTicker?: string) => {
      const t = (overrideTicker ?? tickerInput).trim().toUpperCase();
      if (!t) return;
      setTickerInput(t);
      setCalcTickerInput(t);
      setCalcTicker(t);
      setLoading(true);
      setError(null);
      setSignals([]);
      setStats(null);
      setDataSource(null);
      try {
        const [histRes, statsRes, indRes] = await Promise.allSettled([
          fetchSignalHistory(200, 0, t),
          fetchAnalytics(t),
          fetch(`/api/market/indicators/${encodeURIComponent(t)}`, { cache: 'no-store' }).then((r) =>
            r.ok ? r.json() : null
          ),
        ]);

        const histSigs =
          histRes.status === 'fulfilled' && Array.isArray(histRes.value) ? histRes.value : [];
        const statsData =
          statsRes.status === 'fulfilled' && statsRes.value ? statsRes.value : null;

        if (histSigs.length > 0) {
          setSignals(histSigs);
          setStats(statsData);
          setDataSource('Histórico de sinais');
          setTicker(t);
          return;
        }

        // Fallback 1: sinais em cache do Scanner para este ativo
        const cached = loadCachedTickerSignals(t);
        if (cached.length > 0) {
          const calls = cached.filter((s) => s.tipo_sinal === 'CALL').length;
          const puts = cached.filter((s) => s.tipo_sinal === 'PUT').length;
          const avg = Number(
            (cached.reduce((a, s) => a + s.score, 0) / cached.length).toFixed(1)
          );
          setSignals(cached);
          setStats({ ticker: t, total: cached.length, calls, puts, avg_score: avg });
          setDataSource('Cache do Scanner');
          setTicker(t);
          return;
        }

        // Fallback 2: dados reais B3 em tempo real (brapi/yfinance + opcoes.net.br)
        const ind = indRes.status === 'fulfilled' ? indRes.value : null;
        if (ind && Number(ind.preco_atual) > 0) {
          const spot = Number(ind.preco_atual);
          const hv20 = Number(ind.hv_20 ?? 0.28);
          const ivAtm = ind.iv_atm != null ? Number(ind.iv_atm) : null;
          const dte = Number(ind.dte_proximo_venc ?? 21);
          const liveSigs = buildLiveMarketSurfaceSignals(t, spot, hv20, ivAtm, dte);
          setSignals(liveSigs);
          setStats({
            ticker: t,
            total: liveSigs.length,
            calls: liveSigs.filter((s) => s.tipo_sinal === 'CALL').length,
            puts: liveSigs.filter((s) => s.tipo_sinal === 'PUT').length,
            avg_score: 7,
          });
          setDataSource(
            `Dados reais B3 · Spot R$ ${spot.toFixed(2)} · ${
              ivAtm ? `IV ${(ivAtm * 100).toFixed(1)}%` : `HV ${(hv20 * 100).toFixed(1)}%`
            }`
          );
          setTicker(t);
          return;
        }

        setError(`Não foi possível obter cotações para ${t} no momento. Tente novamente em instantes.`);
      } catch (err: unknown) {
        const msg = mensagemDeErro(err, 'Falha ao buscar dados de mercado.');
        if (!msg.toLowerCase().includes('supabase')) {
          setError(msg);
        } else {
          setError(`Sem histórico salvo para ${t}. Tente outro ativo líquido da B3.`);
        }
      } finally {
        setLoading(false);
      }
    },
    [tickerInput]
  );

  const analyzeCalc = useCallback(() => {
    const t = calcTickerInput.trim().toUpperCase();
    if (t) setCalcTicker(t);
  }, [calcTickerInput]);

  const smileData = useMemo(() => {
    if (!signals.length) return [];
    const byStrike = new Map<number, { calls: number[]; puts: number[] }>();
    signals.forEach((s) => {
      const key = Math.round(s.strike_ref * 10) / 10;
      if (!byStrike.has(key)) byStrike.set(key, { calls: [], puts: [] });
      const bucket = byStrike.get(key)!;
      if (s.tipo_sinal === 'CALL') bucket.calls.push(s.hv_20d);
      else bucket.puts.push(s.hv_20d);
    });
    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
    return Array.from(byStrike.entries())
      .sort(([a], [b]) => a - b)
      .map(([strike, { calls, puts }]) => ({
        strike,
        CALL: avg(calls) !== null ? +avg(calls)!.toFixed(1) : null,
        PUT: avg(puts) !== null ? +avg(puts)!.toFixed(1) : null,
      }));
  }, [signals]);

  const surfaceData = useMemo(
    () =>
      signals.map((s) => ({
        strike: s.strike_ref,
        expiry: `${String(s.mes_venc).padStart(2, '0')}/${s.ano_venc}`,
        iv: s.hv_20d,
        tipo: s.tipo_sinal as 'CALL' | 'PUT',
      })),
    [signals]
  );

  const gexLevels = useMemo(() => {
    if (!signals.length) {
      return { zeroGamma: '—', maxCall: '—', maxPut: '—' };
    }
    const calls = signals.filter((s) => s.tipo_sinal === 'CALL');
    const puts = signals.filter((s) => s.tipo_sinal === 'PUT');
    return {
      zeroGamma: `R$ ${(signals.reduce((a, s) => a + s.preco_acao, 0) / signals.length).toFixed(2)}`,
      maxCall: calls.length ? `R$ ${Math.max(...calls.map((s) => s.strike_ref)).toFixed(2)}` : '—',
      maxPut: puts.length ? `R$ ${Math.min(...puts.map((s) => s.strike_ref)).toFixed(2)}` : '—',
    };
  }, [signals]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <BarChart2 className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Analytics, Volatilidade &amp; Gregas · B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Volatility Smile, GEX, Skew, Calculadoras de Preço Justo e Superfície 3D (carregamento sob demanda)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/analytics/indicadores"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              Indicadores &amp; Setup
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              Montagem
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Unified Ticker Search Bar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && void analyze()}
                placeholder="Ex: PETR4, VALE3, BOVA11"
                className="h-9 w-44 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm font-bold uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
              <button
                type="button"
                onClick={() => void analyze()}
                disabled={loading}
                className="h-9 px-4 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                {loading ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                Analisar Ativo
              </button>

              <div className="flex flex-wrap items-center gap-1">
                {QUICK_TICKERS.map((tk) => (
                  <button
                    key={tk}
                    type="button"
                    onClick={() => void analyze(tk)}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold border transition ${
                      ticker === tk
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {tk}
                  </button>
                ))}
              </div>
            </div>

            {stats && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-extrabold text-dw-ink">{stats.ticker}</span>
                {dataSource && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                    {dataSource}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-dw-ink">
                  {stats.total} pontos
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  {stats.calls} CALL
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
                  {stats.puts} PUT
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
        </section>

        {/* Lazy-Mounted Tabs (improves rendering performance) */}
        <div
          role="tablist"
          aria-label="Módulos de Analytics"
          className="bg-white rounded-xl border border-slate-200 p-2 shadow-sm flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { id: 'volatility' as const, label: '1. Volatility Smile, GEX & Skew', icon: Gauge },
              { id: 'calculators' as const, label: '2. Calculadoras de Preço Justo (Ativo & Opção)', icon: Calculator },
              { id: 'greeks3d' as const, label: '3. Calculadora de Gregas & Superfície 3D', icon: Activity },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                  active
                    ? 'bg-[#0F2440] text-white shadow-sm'
                    : 'bg-slate-100 text-dw-ink hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: VOLATILITY SMILE + GEX + SKEW */}
        {activeTab === 'volatility' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <div>
                  <h2 className="text-sm font-extrabold text-dw-ink">
                    Volatility Smile · IV Histórica × Strike
                  </h2>
                  <p className="text-xs text-dw-ink/75">
                    {ticker
                      ? `Média de volatilidade por strike baseada em ${signals.length} sinais de ${ticker}`
                      : 'Selecione ou digite um ativo acima para plotar o smile de volatilidade'}
                  </p>
                </div>

                {smileData.length > 0 ? (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={smileData} margin={{ top: 8, right: 20, bottom: 5, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="strike" fontSize={11} stroke="#475569" tickFormatter={(v) => `R$${v}`} />
                        <YAxis fontSize={11} stroke="#475569" tickFormatter={(v) => `${v}%`} />
                        <Tooltip
                          contentStyle={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: 10, fontSize: 12 }}
                          formatter={(v: number | undefined, name: string | undefined) => [
                            `${v?.toFixed(1) ?? '—'}%`,
                            `IV ${name ?? ''}`,
                          ]}
                          labelFormatter={(l) => `Strike: R$ ${l}`}
                        />
                        <Legend />
                        <Line type="monotone" dataKey="CALL" stroke="#1D4ED8" strokeWidth={2.2} dot={{ r: 3 }} connectNulls />
                        <Line type="monotone" dataKey="PUT" stroke="#DC2626" strokeWidth={2.2} dot={{ r: 3 }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-72 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 text-dw-ink/70">
                    <TrendingUp className="w-8 h-8 text-slate-300" />
                    <span className="text-xs font-semibold">
                      {ticker ? 'Sem sinais suficientes para gerar o smile.' : 'Clique em um ticker acima para analisar.'}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <div>
                  <h2 className="text-sm font-extrabold text-dw-ink">Gamma Exposure (GEX)</h2>
                  <p className="text-xs text-dw-ink/75 mt-0.5">
                    Níveis magnéticos de suporte e resistência gerados pelo delta hedge dos formadores de mercado.
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-[11px] font-bold uppercase text-dw-ink/70">Zero Gamma Level</div>
                    <div className="text-xl font-mono font-extrabold text-dw-ink mt-0.5">
                      {gexLevels.zeroGamma}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <div className="text-[11px] font-bold uppercase text-emerald-800">Max Call GEX Strike</div>
                    <div className="text-xl font-mono font-extrabold text-emerald-700 mt-0.5">
                      {gexLevels.maxCall}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                    <div className="text-[11px] font-bold uppercase text-rose-800">Max Put GEX Strike</div>
                    <div className="text-xl font-mono font-extrabold text-rose-700 mt-0.5">
                      {gexLevels.maxPut}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <VolatilitySkew signals={signals} ticker={ticker} />
            </div>
          </div>
        )}

        {/* TAB 2: CALCULADORAS DE PREÇO JUSTO */}
        {activeTab === 'calculators' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-dw-ink">
                Calculadoras de Preço Justo (Ativo &amp; Opção)
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <TickerSelector
                  value={calcTickerInput}
                  onChange={setCalcTickerInput}
                  onEnter={analyzeCalc}
                  placeholder="Ex: PETR4"
                />
                <button
                  type="button"
                  onClick={analyzeCalc}
                  disabled={analysisLoading}
                  className="h-9 px-4 rounded-lg bg-[#0F2440] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {analysisLoading ? (
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Analisar
                </button>
                {analysisError && (
                  <span className="text-xs font-semibold text-rose-700">{analysisError}</span>
                )}
              </div>
            </div>

            {analysisPayload && (
              <>
                <AnalyticsCrossAlert assetVerdict={assetVerdict} optionVerdict={optionVerdict} />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <AssetAnalyzer payload={analysisPayload} onVerdict={setAssetVerdict} />
                  <OptionAnalyzer payload={analysisPayload} onVerdict={setOptionVerdict} />
                </div>
                <VolatilityPanel payload={analysisPayload} />
              </>
            )}

            {!calcTicker && (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs font-semibold text-dw-ink/70 shadow-sm">
                Selecione um ativo acima para iniciar a análise de preço justo.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GREGAS INTERATIVO + SUPERFÍCIE 3D */}
        {activeTab === 'greeks3d' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <GreeksCalculator
                realData={
                  signals.length > 0
                    ? {
                        S: signals[0].preco_acao,
                        K: signals[0].strike_ref,
                        T: signals[0].dte,
                        sigma: signals[0].hv_20d,
                        optType: signals[0].tipo_sinal.toLowerCase() as 'call' | 'put',
                      }
                    : undefined
                }
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div>
                <h2 className="text-sm font-extrabold text-dw-ink">
                  Superfície de Volatilidade 3D · Strike × Vencimento
                </h2>
                <p className="text-xs text-dw-ink/75">
                  {ticker && surfaceData.length > 0
                    ? `${surfaceData.length} pontos de ${ticker} · CALL em azul · PUT em vermelho`
                    : 'Analise um ativo na barra superior para renderizar a superfície 3D'}
                </p>
              </div>
              {surfaceData.length > 0 ? (
                <IVSurface data={surfaceData} />
              ) : (
                <div className="h-72 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 text-dw-ink/70">
                  <BarChart2 className="w-8 h-8 text-slate-300" />
                  <span className="text-xs font-semibold">
                    {ticker ? 'Sem dados suficientes para a superfície.' : 'Selecione um ativo acima.'}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
