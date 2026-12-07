'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Layers,
  Network,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { StrategyExampleChart } from '@/components/StrategyExampleChart';
import {
  type GuideBias,
  type GuideCategoryId,
  GUIDE_CATEGORIES,
  STRATEGY_GUIDE_ITEMS,
} from '@/lib/estrategias-guide-data';

const StrategiesBuilder = dynamic(() => import('@/components/StrategiesBuilder'), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-slate-200 bg-white flex items-center justify-center shadow-sm h-[540px]">
      <div className="flex flex-col items-center gap-3">
        <span className="w-8 h-8 border-4 border-slate-200 border-t-[#0F2440] rounded-full animate-spin" />
        <span className="text-xs font-bold text-dw-ink/75">Carregando construtor de estratégias…</span>
      </div>
    </div>
  ),
});

const BIAS_BADGE: Record<GuideBias, string> = {
  alta: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  baixa: 'bg-rose-50 text-rose-700 border-rose-200',
  neutro: 'bg-blue-50 text-blue-700 border-blue-200',
  renda: 'bg-amber-50 text-amber-800 border-amber-200',
  hedge: 'bg-purple-50 text-purple-700 border-purple-200',
};

const FLOW_BADGE: Record<string, string> = {
  'Débito (Pagando)': 'bg-rose-50 text-rose-800 border-rose-200',
  'Crédito (Recebendo)': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Misto: 'bg-slate-100 text-dw-ink border-slate-200',
  Travado: 'bg-indigo-50 text-indigo-800 border-indigo-200',
};

export default function EstrategiasPage() {
  const [activeTab, setActiveTab] = useState<'builder' | 'guide'>('builder');
  const [catFilter, setCatFilter] = useState<'all' | GuideCategoryId>('all');
  const [biasFilter, setBiasFilter] = useState<'all' | GuideBias>('all');
  const [query, setQuery] = useState('');

  const filteredGuide = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STRATEGY_GUIDE_ITEMS.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (biasFilter !== 'all' && item.bias !== biasFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.subtitle} ${item.description} ${item.example} ${item.bias}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catFilter, biasFilter, query]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Top Header */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Estratégias Estruturadas de Opções B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Construtor multi-pernas com curva de payoff, gregas agregadas e guia visual de {STRATEGY_GUIDE_ITEMS.length} estruturas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Layers className="w-3.5 h-3.5" />
              Abrir Simulador / Montagem
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              Ir para Scanner
            </Link>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MAIN CONTAINER
          ===================================================================== */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* KPI STRIP */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Biblioteca Estruturada
            </div>
            <div className="text-xl font-extrabold mt-1">
              {STRATEGY_GUIDE_ITEMS.length} Estratégias B3
            </div>
            <div className="text-[11px] font-medium text-blue-100/90 mt-1">
              De Posições Puras a Borboleta Asa Quebrada &amp; Arbitragem
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Categorias
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {GUIDE_CATEGORIES.length}
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              Spreads, Volatilidade, Condores, Razão, Híbridas e Sintéticas
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Precificação &amp; Gregas
            </div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1">Black-Scholes</div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              Payoff no vencimento, Delta, Gamma, Theta e Vega agregados
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Simulação Completa
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">Carteira &amp; Rolagem</div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              Use <Link href="/montagem" className="underline font-bold text-blue-700">/montagem</Link> para simular tempo, desmontagem e rolagem
            </div>
          </div>
        </section>

        {/* TABS */}
        <div
          role="tablist"
          aria-label="Modo de visualização de estratégias"
          className="bg-white rounded-xl border border-slate-200 p-2 shadow-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'builder'}
              onClick={() => setActiveTab('builder')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                activeTab === 'builder'
                  ? 'bg-[#0F2440] text-white shadow-sm'
                  : 'bg-slate-100 text-dw-ink hover:bg-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Construtor &amp; Payoff Interativo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'guide'}
              onClick={() => setActiveTab('guide')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                activeTab === 'guide'
                  ? 'bg-[#0F2440] text-white shadow-sm'
                  : 'bg-slate-100 text-dw-ink hover:bg-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Guia Visual de Estratégias ({STRATEGY_GUIDE_ITEMS.length})
            </button>
          </div>

          <span className="text-[11px] font-semibold text-dw-ink/70 px-2">
            Alternância rápida entre simulação ao vivo e catálogo ilustrado com exemplos B3
          </span>
        </div>

        {/* ===================================================================
            TAB 1: BUILDER
            =================================================================== */}
        {activeTab === 'builder' && <StrategiesBuilder />}

        {/* ===================================================================
            TAB 2: GUIA VISUAL FILTRÁVEL
            =================================================================== */}
        {activeTab === 'guide' && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-extrabold text-dw-ink mr-1">Viés:</span>
                  {(
                    [
                      { id: 'all' as const, label: 'Todos' },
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
                      onClick={() => setBiasFilter(b.id)}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border transition ${
                        biasFilter === b.id
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-initial">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      aria-label="Buscar estratégia no guia visual"
                      placeholder="Buscar estratégia (ex: borboleta, collar)..."
                      className="h-8 pl-8 pr-3 w-full sm:w-64 rounded-lg border border-slate-300 bg-white text-xs font-medium text-dw-ink"
                    />
                  </div>
                  {(catFilter !== 'all' || biasFilter !== 'all' || query.trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => {
                        setCatFilter('all');
                        setBiasFilter('all');
                        setQuery('');
                      }}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-blue-700"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCatFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    catFilter === 'all'
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Todas ({STRATEGY_GUIDE_ITEMS.length})
                </button>
                {GUIDE_CATEGORIES.map((c) => {
                  const cnt = STRATEGY_GUIDE_ITEMS.filter((i) => i.category === c.id).length;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCatFilter(c.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        catFilter === c.id
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {c.label} ({cnt})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="text-xs font-bold text-dw-ink/75">
              Exibindo {filteredGuide.length} de {STRATEGY_GUIDE_ITEMS.length} estratégias
            </div>

            {/* Cards Grid */}
            {filteredGuide.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2.5">
                <p className="text-sm font-extrabold text-dw-ink">Nenhuma estratégia encontrada</p>
                <p className="text-xs text-dw-ink/75">
                  Tente alterar o filtro de categoria, viés ou o termo buscado.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCatFilter('all');
                    setBiasFilter('all');
                    setQuery('');
                  }}
                  className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d]"
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredGuide.map((item) => {
                const catLabel =
                  GUIDE_CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category;
                return (
                  <div
                    key={item.chartId}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-800">
                            {catLabel}
                          </div>
                          <h2 className="text-base font-extrabold text-dw-ink leading-tight">
                            {item.name}{' '}
                            <span className="text-xs font-semibold text-dw-ink/70">
                              ({item.subtitle})
                            </span>
                          </h2>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${BIAS_BADGE[item.bias]}`}
                          >
                            {item.bias}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${FLOW_BADGE[item.flow]}`}
                          >
                            {item.flow}
                          </span>
                          {item.risk && (
                            <span
                              title="Estrutura com risco elevado ou descoberto"
                              className="inline-flex items-center justify-center w-5 h-5 rounded border bg-rose-50 text-rose-700 border-rose-200"
                            >
                              <AlertTriangle className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-dw-ink leading-relaxed">{item.description}</p>

                      <div className="rounded-lg bg-slate-50 border-l-2 border-[#0F2440] px-3 py-2 text-xs text-dw-ink/85">
                        <strong className="text-dw-ink">Exemplo B3:</strong> {item.example}
                      </div>
                    </div>

                    <div className="pt-1">
                      <StrategyExampleChart
                        id={item.chartId}
                        s0={item.s0}
                        strikes={item.strikes}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
