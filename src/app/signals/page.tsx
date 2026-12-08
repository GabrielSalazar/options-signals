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
import { LifecycleStatus } from '@/types/signals';
import { getTickerSector, SECTORS } from '@/lib/tickers';
import { getDemoSignals, getNormalizedScore } from '@/lib/demo-signals';
import { fmtSignalDate } from '@/lib/format';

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

export default function SignalsPage() {
  const [selectedSector, setSelectedSector] = useState('Todos');
  const [selectedTicker, setSelectedTicker] = useState('');
  const [tipoSinal, setTipoSinal] = useState<'Todos' | 'CALL' | 'PUT'>('Todos');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('TODOS');
  const [minScore, setMinScore] = useState(0);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');

  const { signals: backendSignals, isLoading, isError } = useSignals(true);

  const isDemo = !isLoading && (!backendSignals || backendSignals.length === 0);
  const demoSignals = useMemo(() => getDemoSignals(), []);
  const activeSignals = useMemo(
    () => (isDemo ? demoSignals : (backendSignals ?? [])),
    [isDemo, demoSignals, backendSignals]
  );

  const sectorStocks = useMemo(() => {
    if (selectedSector === 'Todos' || selectedSector === 'Outros') return [];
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

  const sectorList = useMemo(() => {
    const base = Object.keys(SECTORS);
    if ((sectorCounts['Outros'] ?? 0) > 0 && !base.includes('Outros')) {
      return [...base, 'Outros'];
    }
    return base;
  }, [sectorCounts]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = activeSignals.filter((s) => {
      if (selectedTicker && s.ticker !== selectedTicker) return false;
      if (tipoSinal !== 'Todos' && s.tipo_sinal !== tipoSinal) return false;
      if (statusFilter !== 'TODOS' && (s.lifecycle_status ?? 'ACTIVE') !== statusFilter) return false;
      if (minScore > 0 && getNormalizedScore(s) < minScore) return false;
      if (selectedSector !== 'Todos' && getTickerSector(s.ticker) !== selectedSector) return false;
      if (q) {
        const hay = `${s.ticker} ${s.nome ?? ''} ${s.ticker_opcao ?? ''}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'score') return getNormalizedScore(b) - getNormalizedScore(a);
      if (sortBy === 'dte') return (a.dte ?? 999) - (b.dte ?? 999);
      if (sortBy === 'rr') return (b.rr_alvo2 ?? 0) - (a.rr_alvo2 ?? 0);
      return (a.preco_tela ?? a.premio_est ?? 999) - (b.preco_tela ?? b.premio_est ?? 999);
    });
  }, [activeSignals, selectedSector, selectedTicker, tipoSinal, statusFilter, minScore, query, sortBy]);

  const calls = filtered.filter((s) => s.tipo_sinal === 'CALL').length;
  const puts = filtered.filter((s) => s.tipo_sinal === 'PUT').length;
  const avgScore = filtered.length
    ? Math.round(filtered.reduce((a, s) => a + getNormalizedScore(s), 0) / filtered.length)
    : 0;
  const avgRr = filtered.length
    ? (filtered.reduce((a, s) => a + (s.rr_alvo2 ?? 0), 0) / filtered.length).toFixed(2)
    : '—';

  const hasActiveFilters =
    selectedSector !== 'Todos' ||
    Boolean(selectedTicker) ||
    tipoSinal !== 'Todos' ||
    statusFilter !== 'TODOS' ||
    minScore > 0 ||
    query.trim() !== '';

  const clearFilters = () => {
    setSelectedSector('Todos');
    setSelectedTicker('');
    setTipoSinal('Todos');
    setStatusFilter('TODOS');
    setMinScore(0);
    setQuery('');
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Header */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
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
          <div className="col-span-2 lg:col-span-1 rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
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
                <Search className="w-3.5 h-3.5 text-dw-ink absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Buscar ticker ou série"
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
            {sectorList.map((sector) => {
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
                Score mín: <span className="font-mono text-blue-800">{minScore}/100</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  aria-label="Score mínimo (0 a 100)"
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
              <SignalCard
                key={`${s.ticker}-${s.tipo_sinal}-${s.ticker_opcao ?? 'est'}-${s.strike_ref ?? 0}-${idx}`}
                signal={s}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-3 px-3">Ativo</th>
                    <th className="py-3 px-3">Gerado em</th>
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
                    <tr
                      key={`${s.ticker}-${s.tipo_sinal}-${s.ticker_opcao ?? 'est'}-${s.strike_ref ?? 0}-${idx}`}
                      className="hover:bg-slate-50"
                    >
                      <td className="py-2.5 px-3 font-extrabold">{s.ticker}</td>
                      <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                        {fmtSignalDate(s.timestamp ?? s.created_at) ?? '—'}
                      </td>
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
                        {getNormalizedScore(s)}/100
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
