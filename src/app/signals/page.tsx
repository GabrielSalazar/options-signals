'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Filter,
  LayoutGrid,
  Radar,
  Search,
  Table2,
  TrendingDown,
  TrendingUp,
  Wifi,
  X,
} from 'lucide-react';
import SignalCard, { LIFECYCLE_BADGE } from '@/components/SignalCard';
import StrategySuggestionBanner from '@/components/StrategySuggestionBanner';
import { useSignals } from '@/hooks/useSignals';
import { LifecycleStatus, Signal } from '@/types/signals';
import { getTickerSector, SECTORS } from '@/lib/tickers';

type SortKey = 'score' | 'dte' | 'rr' | 'premio';
type ViewMode = 'cards' | 'table';
type StatusFilter = 'TODOS' | LifecycleStatus;

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'TODOS', label: 'Todos status' },
  { key: 'ACTIVE', label: 'Ativo' },
  { key: 'TARGET_1', label: 'Alvo 1 ✓' },
  { key: 'TARGET_2', label: 'Alvo 2 ✓' },
  { key: 'STOPPED', label: 'Stop' },
  { key: 'EXPIRED', label: 'Expirado' },
];

const ALL_STOCKS = Object.entries(SECTORS)
  .filter(([s]) => s !== 'Todos')
  .flatMap(([setor, stocks]) => stocks.map((s) => ({ ...s, setor })));

const DEMO_SIGNALS: Signal[] = [
  {
    ticker: 'PETR4', nome: 'Petrobras PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
    preco_acao: 37.50, ticker_opcao: 'PETRF380', strike_ref: 39.38, dist_otm_pct: 5, hv_20d: 32.5, dte: 21,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.45, preco_tela: 0.43, entrada_min: 0.40, entrada_max: 0.50,
    alvo1: 0.56, alvo2: 1.13, alvo_final: 2.25, stop: 0.26, rr_alvo1: 0.8, rr_alvo2: 1.51,
    rr_final: 3.96, score: 8, stoch_k: 22.5, rsi: 32.1, vol_ratio: 1.8,
    gatilhos: ['📈 Estocástico: cruzamento altista em sobrevenda', '📈 RSI sobrevenda: 32.1', '📈 Preço em suporte 20D', '📈 EMA9 cruzou acima EMA21'],
  },
  {
    ticker: 'VALE3', nome: 'Vale', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
    preco_acao: 68.20, ticker_opcao: 'VALEP645', strike_ref: 64.59, dist_otm_pct: 5, hv_20d: 28.2, dte: 21,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.38, preco_tela: null, entrada_min: 0.34, entrada_max: 0.42,
    alvo1: 0.47, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.68, rr_alvo2: 1.92,
    rr_final: 3.93, score: 7, stoch_k: 78.5, rsi: 68.3, vol_ratio: 1.6,
    gatilhos: ['📉 Estocástico: cruzamento baixista em sobrecompra', '📉 RSI sobrecompra: 68.3', '📉 Preço em resistência 20D'],
  },
  {
    ticker: 'MGLU3', nome: 'Magazine Luiza', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
    preco_acao: 9.85, ticker_opcao: 'MGLUF109', strike_ref: 10.95, dist_otm_pct: 11, hv_20d: 42.1, dte: 21,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.32, preco_tela: null, entrada_min: 0.29, entrada_max: 0.35,
    alvo1: 0.40, alvo2: 0.80, alvo_final: 1.60, stop: 0.19, rr_alvo1: 0.91, rr_alvo2: 2.27,
    rr_final: 4.82, score: 9, stoch_k: 18.2, rsi: 28.9, vol_ratio: 2.1,
    gatilhos: ['📈 Estocástico: cruzamento altista em sobrevenda', '📈 RSI sobrevenda: 28.9', '📈 Volume 2.1x acima da média', '📈 Divergência altista RSI'],
  },
  {
    ticker: 'ITUB4', nome: 'Itaú Unibanco PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
    preco_acao: 33.45, ticker_opcao: 'ITUBF350', strike_ref: 35.10, dist_otm_pct: 5, hv_20d: 22.8, dte: 28,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.38, preco_tela: null, entrada_min: 0.34, entrada_max: 0.42,
    alvo1: 0.48, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.71, rr_alvo2: 1.68,
    rr_final: 4.18, score: 7, stoch_k: 25.4, rsi: 34.2, vol_ratio: 1.5,
    gatilhos: ['📈 Estocástico sobrevenda', '📈 RSI sobrevenda: 34.2', '📈 Suporte em R$32.80'],
  },
  {
    ticker: 'WEGE3', nome: 'Weg', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
    preco_acao: 52.70, ticker_opcao: 'WEGEP499', strike_ref: 49.90, dist_otm_pct: 5, hv_20d: 19.4, dte: 21,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.55, preco_tela: null, entrada_min: 0.50, entrada_max: 0.60,
    alvo1: 0.69, alvo2: 1.38, alvo_final: 2.75, stop: 0.32, rr_alvo1: 0.76, rr_alvo2: 1.53,
    rr_final: 3.84, score: 6, stoch_k: 72.1, rsi: 66.8, vol_ratio: 1.4,
    gatilhos: ['📉 RSI sobrecompra: 66.8', '📉 Resistência histórica R$53.50', '📉 Volume declinante'],
  },
  {
    ticker: 'ABEV3', nome: 'Ambev', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
    preco_acao: 11.94, ticker_opcao: 'ABEVF125', strike_ref: 12.53, dist_otm_pct: 5, hv_20d: 24.6, dte: 14,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.18, preco_tela: null, entrada_min: 0.16, entrada_max: 0.20,
    alvo1: 0.22, alvo2: 0.45, alvo_final: 0.90, stop: 0.10, rr_alvo1: 0.75, rr_alvo2: 1.81,
    rr_final: 4.50, score: 8, stoch_k: 19.3, rsi: 30.5, vol_ratio: 1.9,
    gatilhos: ['📈 Estocástico sobrevenda', '📈 RSI sobrevenda: 30.5', '📈 Suporte forte R$11.60', '📈 Candle de reversão'],
  },
  {
    ticker: 'BBAS3', nome: 'Banco do Brasil', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
    preco_acao: 28.72, ticker_opcao: 'BBASF301', strike_ref: 30.15, dist_otm_pct: 5, hv_20d: 26.3, dte: 21,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.29, preco_tela: null, entrada_min: 0.26, entrada_max: 0.32,
    alvo1: 0.36, alvo2: 0.72, alvo_final: 1.45, stop: 0.17, rr_alvo1: 0.67, rr_alvo2: 1.53,
    rr_final: 3.94, score: 7, stoch_k: 28.1, rsi: 35.7, vol_ratio: 1.7,
    gatilhos: ['📈 RSI sobrevenda', '📈 Cruzamento de médias EMA21/EMA50', '📈 Suporte em R$27.90'],
  },
  {
    ticker: 'EGIE3', nome: 'Engie Brasil', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
    preco_acao: 47.20, ticker_opcao: 'EGIEP448', strike_ref: 44.80, dist_otm_pct: 5, hv_20d: 16.2, dte: 28,
    mes_venc: 6, ano_venc: 2026, premio_est: 0.42, preco_tela: null, entrada_min: 0.38, entrada_max: 0.46,
    alvo1: 0.52, alvo2: 1.05, alvo_final: 2.10, stop: 0.25, rr_alvo1: 0.71, rr_alvo2: 1.68,
    rr_final: 4.20, score: 6, stoch_k: 75.8, rsi: 70.2, vol_ratio: 1.3,
    gatilhos: ['📉 RSI sobrecompra: 70.2', '📉 Topo duplo no gráfico diário', '📉 Divergência baixista MACD'],
  },
];

function signalScore(s: Signal): number {
  return s.score_ponderado ?? (s.score ? s.score * 10 : 0);
}

export default function SignalsPage() {
  const [selectedSector, setSelectedSector] = useState('Todos');
  const [selectedTicker, setSelectedTicker] = useState('');
  const [tipoSinal, setTipoSinal] = useState<'Todos' | 'CALL' | 'PUT'>('Todos');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('TODOS');
  const [minScore, setMinScore] = useState(5);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');

  const { signals: backendSignals, isLoading, isError } = useSignals(true);

  const isDemo = !isLoading && (!backendSignals || backendSignals.length === 0);
  const activeSignals = useMemo(
    () => (isDemo ? DEMO_SIGNALS : (backendSignals ?? [])),
    [isDemo, backendSignals]
  );

  const sectorStocks = useMemo(() => {
    if (selectedSector === 'Todos') return ALL_STOCKS;
    return SECTORS[selectedSector] ?? [];
  }, [selectedSector]);

  const sectorCounts = useMemo(() => {
    const counts: Record<string, number> = { Todos: activeSignals.length };
    for (const s of activeSignals) {
      const sec = getTickerSector(s.ticker);
      counts[sec] = (counts[sec] ?? 0) + 1;
    }
    return counts;
  }, [activeSignals]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = activeSignals.filter((s) => {
      if (selectedTicker && s.ticker !== selectedTicker) return false;
      if (tipoSinal !== 'Todos' && s.tipo_sinal !== tipoSinal) return false;
      if (statusFilter !== 'TODOS' && (s.lifecycle_status ?? 'ACTIVE') !== statusFilter) return false;
      if (s.score < minScore) return false;
      if (selectedSector !== 'Todos' && getTickerSector(s.ticker) !== selectedSector) return false;
      if (q) {
        const hay = `${s.ticker} ${s.nome ?? ''} ${s.ticker_opcao ?? ''}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'score') return signalScore(b) - signalScore(a);
      if (sortBy === 'dte') return (a.dte ?? 999) - (b.dte ?? 999);
      if (sortBy === 'rr') return (b.rr_alvo2 ?? 0) - (a.rr_alvo2 ?? 0);
      return (a.preco_tela ?? a.premio_est ?? 999) - (b.preco_tela ?? b.premio_est ?? 999);
    });
  }, [activeSignals, selectedSector, selectedTicker, tipoSinal, statusFilter, minScore, query, sortBy]);

  const calls = filtered.filter((s) => s.tipo_sinal === 'CALL').length;
  const puts = filtered.filter((s) => s.tipo_sinal === 'PUT').length;
  const avgScore = filtered.length
    ? Math.round(filtered.reduce((a, s) => a + signalScore(s), 0) / filtered.length)
    : 0;
  const avgRr = filtered.length
    ? (filtered.reduce((a, s) => a + (s.rr_alvo2 ?? 0), 0) / filtered.length).toFixed(2)
    : '—';

  const hasActiveFilters =
    selectedSector !== 'Todos' ||
    Boolean(selectedTicker) ||
    tipoSinal !== 'Todos' ||
    statusFilter !== 'TODOS' ||
    minScore !== 5 ||
    query.trim() !== '';

  const clearFilters = () => {
    setSelectedSector('Todos');
    setSelectedTicker('');
    setTipoSinal('Todos');
    setStatusFilter('TODOS');
    setMinScore(5);
    setQuery('');
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                  Sinais Gerados · B3
                </h1>
                {isLoading ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    <Activity className="w-3 h-3 animate-spin" />
                    Carregando…
                  </span>
                ) : !isDemo ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    Dados ao vivo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    <Wifi className="w-3 h-3" />
                    Exemplos (sem sinais ao vivo)
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Oportunidades de CALL e PUT filtradas por setor, papel, score e risco/retorno
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Radar className="w-3.5 h-3.5" />
              Executar Novo Scan
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/signals/sobre"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              Metodologia
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {isError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Não foi possível consultar o histórico ao vivo — exibindo sinais de exemplo para referência.
          </div>
        )}

        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Sinais Filtrados
            </div>
            <div className="text-2xl font-extrabold tabular-nums mt-1">{filtered.length}</div>
            <div className="text-[11px] text-blue-100/90 mt-1">de {activeSignals.length} no feed</div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">CALL · Alta</div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 flex items-center gap-1.5">
              <TrendingUp className="w-5 h-5" />
              {calls}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">PUT · Baixa</div>
            <div className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1 flex items-center gap-1.5">
              <TrendingDown className="w-5 h-5" />
              {puts}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">Score Médio</div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {avgScore > 0 ? `${avgScore}/100` : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">R/R Médio (Alvo 2)</div>
            <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
              {avgRr !== '—' ? `${avgRr}×` : '—'}
            </div>
          </div>
        </section>

        {/* Sector & Paper Filter Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-dw-ink">
              <Filter className="w-4 h-4 text-blue-600" />
              Filtrar por setor e papel
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-dw-ink absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar ticker ou série..."
                  className="h-8 w-48 sm:w-56 rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-2.5 text-xs font-medium text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-blue-700 hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpar
                </button>
              )}
            </div>
          </div>

          {/* Sector Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {Object.keys(SECTORS).map((sector) => {
              const active = selectedSector === sector;
              const cnt = sectorCounts[sector] ?? 0;
              return (
                <button
                  key={sector}
                  type="button"
                  onClick={() => {
                    setSelectedSector(sector);
                    setSelectedTicker('');
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition ${
                    active
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : cnt > 0
                        ? 'bg-white text-dw-ink border-slate-300 hover:border-blue-500'
                        : 'bg-slate-50 text-dw-ink/60 border-slate-200 hover:text-dw-ink'
                  }`}
                >
                  <span>{sector}</span>
                  {cnt > 0 && (
                    <span
                      className={`px-1.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-800'
                      }`}
                    >
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Stock Pills when a sector is selected */}
          {selectedSector !== 'Todos' && sectorStocks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-bold text-dw-ink/70 mr-1">Papéis:</span>
              {sectorStocks.map((stock) => {
                const active = selectedTicker === stock.ticker;
                return (
                  <button
                    key={stock.ticker}
                    type="button"
                    onClick={() => setSelectedTicker((prev) => (prev === stock.ticker ? '' : stock.ticker))}
                    className={`px-2.5 py-0.5 rounded-md text-xs font-mono font-bold border transition ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {stock.ticker}
                  </button>
                );
              })}
            </div>
          )}

          {/* Direction + Score + Sort + View Mode */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1">
                {(['Todos', 'CALL', 'PUT'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setTipoSinal(d)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                      tipoSinal === d
                        ? d === 'CALL'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : d === 'PUT'
                            ? 'bg-rose-700 text-white border-rose-700'
                            : 'bg-[#0F2440] text-white border-[#0F2440]'
                        : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-dw-ink">
                Score mín: <span className="font-mono text-blue-800">{minScore}</span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="w-24 accent-[#0F2440]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1">
                {STATUS_FILTERS.map((st) => {
                  const active = statusFilter === st.key;
                  const tone = st.key !== 'TODOS' ? LIFECYCLE_BADGE[st.key] : null;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStatusFilter(st.key)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition ${
                        active
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                      }`}
                      style={
                        !active && tone
                          ? { borderColor: tone.border, color: tone.color, background: tone.bg }
                          : undefined
                      }
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Ordenar sinais"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
              >
                <option value="score">Ordenar: Maior Score</option>
                <option value="rr">Ordenar: Maior R/R</option>
                <option value="dte">Ordenar: Menor DTE</option>
                <option value="premio">Ordenar: Menor Prêmio</option>
              </select>

              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition ${
                    viewMode === 'cards' ? 'bg-[#0F2440] text-white' : 'text-dw-ink'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition ${
                    viewMode === 'table' ? 'bg-[#0F2440] text-white' : 'text-dw-ink'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Tabela
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Sugestão de Estratégia do Momento */}
        {filtered.length > 0 && (
          <StrategySuggestionBanner signals={filtered} contextLabel="sinais filtrados" />
        )}

        {/* Results */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2 shadow-sm">
            <div className="text-sm font-extrabold text-dw-ink">
              Nenhum sinal encontrado para os filtros selecionados
            </div>
            <p className="text-xs text-dw-ink/75">
              Tente alterar o setor, reduzir o score mínimo ou executar uma nova varredura no Scanner.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-2 px-4 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold"
            >
              Limpar filtros
            </button>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {filtered.map((s, idx) => (
              <SignalCard key={`${s.ticker}-${s.ticker_opcao ?? idx}`} signal={s} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-3 px-3">Ativo</th>
                    <th className="py-3 px-3">Setor</th>
                    <th className="py-3 px-3">Dir.</th>
                    <th className="py-3 px-3">Série</th>
                    <th className="py-3 px-3 text-right">Spot</th>
                    <th className="py-3 px-3 text-right">Strike</th>
                    <th className="py-3 px-3 text-right">Prêmio</th>
                    <th className="py-3 px-3 text-right">DTE</th>
                    <th className="py-3 px-3 text-right">R/R Alvo 2</th>
                    <th className="py-3 px-3 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                  {filtered.map((s, idx) => (
                    <tr key={`${s.ticker}-${s.ticker_opcao ?? idx}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-extrabold">{s.ticker}</td>
                      <td className="py-2.5 px-3 text-dw-ink/80">{getTickerSector(s.ticker)}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            s.tipo_sinal === 'CALL'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {s.tipo_sinal}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-800">
                        {s.ticker_opcao ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        R$ {s.preco_acao?.toFixed(2) ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        R$ {s.strike_ref?.toFixed(2) ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        R$ {(s.preco_tela ?? s.premio_est ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{s.dte}d</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        {s.rr_alvo2 ? `${s.rr_alvo2.toFixed(2)}×` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold">
                        {signalScore(s)}/100
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
