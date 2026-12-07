'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Filter,
  Gauge,
  Layers,
  Search,
  ShieldAlert,
  Sliders,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  type IndicatorSpec,
  type TriggerDirection,
  type TriggerFamily,
  type TriggerLayer,
  FAMILY_CAPS,
  INDICATORS_CATALOG,
  MONEYNESS_TABLE,
  PIPELINE_STAGES,
  RISK_PROFILES_TABLE,
  SCORE_WEIGHTS,
  TECHNICAL_VETOS,
  TRIGGERS_CATALOG,
} from '@/lib/metodologia-data';
import SignalArchitectureDiagram from '@/components/metodologia/SignalArchitectureDiagram';

type TabId = 'pipeline' | 'indicators' | 'triggers' | 'scoring' | 'card';

const LAYER_LABELS: Record<TriggerLayer, { label: string; cls: string }> = {
  principal: { label: 'Principal (Ativo)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  v2: { label: 'Matriz v2 (Shadow/Ativo)', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  puck: { label: 'PUCK Institucional', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
  v3: { label: 'Cobertura v3 (Shadow/Ativo)', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
};

const FAMILY_BADGE: Record<TriggerFamily, string> = {
  OSCILADOR: 'bg-blue-50 text-blue-800 border-blue-200',
  MOMENTUM: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  TENDENCIA: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  ESTRUTURA: 'bg-amber-50 text-amber-800 border-amber-200',
  LIQUIDEZ: 'bg-cyan-50 text-cyan-800 border-cyan-200',
};

export default function MetodologiaPage() {
  const [tab, setTab] = useState<TabId>('pipeline');

  // Filtros de indicadores
  const [indFamily, setIndFamily] = useState<'Todos' | IndicatorSpec['family']>('Todos');

  // Filtros de gatilhos
  const [dirFilter, setDirFilter] = useState<'ALL' | TriggerDirection>('ALL');
  const [famFilter, setFamFilter] = useState<'ALL' | TriggerFamily>('ALL');
  const [layerFilter, setLayerFilter] = useState<'ALL' | TriggerLayer>('ALL');
  const [query, setQuery] = useState('');

  const filteredIndicators = useMemo(
    () =>
      indFamily === 'Todos'
        ? INDICATORS_CATALOG
        : INDICATORS_CATALOG.filter((i) => i.family === indFamily),
    [indFamily]
  );

  const filteredTriggers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TRIGGERS_CATALOG.filter((t) => {
      if (dirFilter !== 'ALL' && t.direction !== dirFilter) return false;
      if (famFilter !== 'ALL' && t.family !== famFilter) return false;
      if (layerFilter !== 'ALL' && t.layer !== layerFilter) return false;
      if (q) {
        const hay = `${t.id} ${t.label} ${t.condition} ${t.rationale} ${t.family}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dirFilter, famFilter, layerFilter, query]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Top Bar */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Metodologia &amp; Arquitetura do Motor B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Lógica completa em produção: dos dados brutos OHLCV e grade real B3 até o Card do Scanner
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              Abrir Scanner
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              Simular na Montagem
            </Link>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MAIN CONTAINER
          ===================================================================== */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* SUMMARY KPI STRIP */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Motor Quantitativo B3
            </div>
            <div className="text-xl font-extrabold mt-1">8 Etapas Integradas</div>
            <div className="text-[11px] font-medium text-blue-100/90 mt-1.5">
              OHLCV + opcoes.net.br + Black-Scholes 252 DU
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Indicadores Ativos
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {INDICATORS_CATALOG.length}
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              5 famílias independentes (Tendência → Volatilidade)
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Gatilhos Técnicos
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {TRIGGERS_CATALOG.length}
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              27 CALL (<code className="font-mono font-bold">G1–G28</code>) · 27 PUT (
              <code className="font-mono font-bold">B1–B28</code>)
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Score Ponderado
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
              0 – 100
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              12 critérios (118 bruto → cap 100) · mín. 60
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Proteções &amp; Moneyness
            </div>
            <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
              ITM · ATM · OTM
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              4 vetos técnicos + IV Rank + 3 perfis de risco
            </div>
          </div>
        </section>

        {/* NAVIGATION TABS */}
        <div
          role="tablist"
          aria-label="Seções da metodologia"
          className="bg-white rounded-xl border border-slate-200 p-2 shadow-sm flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { id: 'pipeline' as const, label: '1. Fluxo Completo (Do Dado ao Card)', icon: Activity },
              { id: 'indicators' as const, label: `2. Indicadores (${INDICATORS_CATALOG.length})`, icon: Sliders },
              { id: 'triggers' as const, label: `3. Gatilhos G1–G28 / B1–B28 (${TRIGGERS_CATALOG.length})`, icon: Sparkles },
              { id: 'scoring' as const, label: '4. Score, Tetos, Vetos & IV', icon: Gauge },
              { id: 'card' as const, label: '5. Opções, Perfis & Anatomia do Card', icon: Target },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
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

        {/* ===================================================================
            TAB 1: PIPELINE COMPLETO
            =================================================================== */}
        {tab === 'pipeline' && (
          <div className="space-y-4">
            <SignalArchitectureDiagram />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {PIPELINE_STAGES.map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-[#0F2440] text-white text-xs font-extrabold grid place-items-center tabular-nums">
                          {s.step}
                        </span>
                        <h2 className="text-sm font-extrabold text-dw-ink">{s.title}</h2>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-800 whitespace-nowrap">
                        {s.tag}
                      </span>
                    </div>

                    <p className="text-xs font-medium text-dw-ink leading-relaxed">{s.summary}</p>

                    <ul className="space-y-1.5 pt-1">
                      {s.details.map((d, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-xs text-dw-ink/85 leading-relaxed">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-dw-ink/60">Saída da etapa</span>
                    <span className="font-bold text-blue-800 bg-slate-100 px-2.5 py-1 rounded-md">
                      {s.output}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 2: INDICADORES TÉCNICOS
            =================================================================== */}
        {tab === 'indicators' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-dw-ink">
                <Filter className="w-4 h-4 text-blue-700" />
                Filtrar por família de indicador:
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    'Todos',
                    'Tendência',
                    'Osciladores',
                    'Momentum & Fluxo',
                    'Estrutura & Preço',
                    'Volatilidade & Opções',
                  ] as const
                ).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setIndFamily(f)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                      indFamily === f
                        ? 'bg-[#0F2440] text-white border-[#0F2440]'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-dw-ink font-extrabold">
                      <th className="py-3 px-4">Indicador</th>
                      <th className="py-3 px-4">Família</th>
                      <th className="py-3 px-4">Parâmetros</th>
                      <th className="py-3 px-4">O que mede na prática</th>
                      <th className="py-3 px-4">Alimenta os gatilhos / módulos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-dw-ink">
                    {filteredIndicators.map((ind) => (
                      <tr key={ind.name} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-extrabold whitespace-nowrap">{ind.name}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-dw-ink">
                            {ind.family}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] font-semibold text-blue-800 whitespace-nowrap">
                          {ind.params}
                        </td>
                        <td className="py-3 px-4 leading-relaxed">{ind.measures}</td>
                        <td className="py-3 px-4 font-mono text-[11px] font-bold text-dw-ink/85">
                          {ind.feeds}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 3: GATILHOS G1–G28 / B1–B28
            =================================================================== */}
        {tab === 'triggers' && (
          <div className="space-y-4">
            {/* Filter Panel */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-extrabold text-dw-ink mr-1">Direção:</span>
                  {(
                    [
                      { id: 'ALL' as const, label: 'Todos (54)' },
                      { id: 'CALL' as const, label: 'CALL · Alta (27)' },
                      { id: 'PUT' as const, label: 'PUT · Baixa (27)' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDirFilter(d.id)}
                      className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                        dirFilter === d.id
                          ? d.id === 'CALL'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : d.id === 'PUT'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {d.label}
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
                      aria-label="Buscar gatilho por ID ou texto"
                      placeholder="Buscar ID (ex: G9, B24, VWAP)..."
                      className="h-8 pl-8 pr-3 w-full sm:w-64 rounded-lg border border-slate-300 bg-white text-xs font-medium text-dw-ink"
                    />
                  </div>
                  {(dirFilter !== 'ALL' || famFilter !== 'ALL' || layerFilter !== 'ALL' || query.trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirFilter('ALL');
                        setFamFilter('ALL');
                        setLayerFilter('ALL');
                        setQuery('');
                      }}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-blue-700"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">Família:</span>
                  {(['ALL', 'OSCILADOR', 'MOMENTUM', 'TENDENCIA', 'ESTRUTURA', 'LIQUIDEZ'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFamFilter(f)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                        famFilter === f
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f === 'ALL' ? 'Todas' : f}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">Camada:</span>
                  {(
                    [
                      { id: 'ALL' as const, label: 'Todas' },
                      { id: 'principal' as const, label: 'Principal (1–11)' },
                      { id: 'v2' as const, label: 'Matriz v2 (12–19)' },
                      { id: 'puck' as const, label: 'PUCK (20–22)' },
                      { id: 'v3' as const, label: 'Cobertura v3 (24–28)' },
                    ] as const
                  ).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setLayerFilter(l.id)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                        layerFilter === l.id
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="text-xs font-bold text-dw-ink/75">
              Exibindo {filteredTriggers.length} de {TRIGGERS_CATALOG.length} gatilhos
            </div>

            {/* Trigger Cards Grid */}
            {filteredTriggers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2.5">
                <p className="text-sm font-extrabold text-dw-ink">Nenhum gatilho encontrado para essa combinação</p>
                <p className="text-xs text-dw-ink/75">
                  Tente remover um dos filtros de direção, família ou camada para visualizar os gatilhos disponíveis.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDirFilter('ALL');
                    setFamFilter('ALL');
                    setLayerFilter('ALL');
                    setQuery('');
                  }}
                  className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d]"
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredTriggers.map((t) => {
                const layerInfo = LAYER_LABELS[t.layer];
                const isCall = t.direction === 'CALL';
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-extrabold font-mono ${
                              isCall
                                ? 'bg-emerald-700 text-white'
                                : 'bg-rose-700 text-white'
                            }`}
                          >
                            {isCall ? (
                              <TrendingUp className="w-3 h-3" />
                            ) : (
                              <TrendingDown className="w-3 h-3" />
                            )}
                            {t.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-xs font-extrabold text-dw-ink tabular-nums">
                            +{t.points} pts
                          </span>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${FAMILY_BADGE[t.family]}`}
                        >
                          {t.family}
                        </span>
                      </div>

                      <h3 className="text-sm font-extrabold text-dw-ink leading-snug">{t.label}</h3>

                      <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] font-bold text-blue-900">
                        Ativa quando: {t.condition}
                      </div>

                      <p className="text-xs text-dw-ink/85 leading-relaxed">{t.rationale}</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                        Camada
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${layerInfo.cls}`}
                      >
                        {layerInfo.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 4: SCORE, TETOS, VETOS & FILTRO DE IV
            =================================================================== */}
        {tab === 'scoring' && (
          <div className="space-y-5">
            {/* Score Ponderado 0-100 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-dw-ink">
                    Score Ponderado 0–100 (Emissão do Sinal)
                  </h2>
                  <p className="text-xs text-dw-ink/75 mt-0.5">
                    Soma bruta máxima de 118 pontos (com bônus oportunistas), capada em 100. Emite sinal a partir de 60 pts.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-800">
                  Limiar de emissão: ≥ 60 / 100
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {SCORE_WEIGHTS.map((w) => (
                  <div
                    key={w.criterion}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-dw-ink">{w.criterion}</span>
                      <span className="text-xs font-extrabold text-blue-800 tabular-nums">
                        até {w.maxPoints} pts
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F2440]"
                        style={{ width: `${Math.min(100, (w.maxPoints / 20) * 100)}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-medium text-dw-ink/80">{w.rule}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tetos por Família + Classificação de Setup */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-sm font-extrabold text-dw-ink">
                  Teto de Contribuição por Família (Camada 2.1)
                </h2>
                <p className="text-xs text-dw-ink/80">
                  Evita que 3 osciladores correlacionados inflem o score sozinhos, exigindo confluência real entre famílias distintas.
                </p>
                <div className="space-y-2">
                  {FAMILY_CAPS.map((f) => (
                    <div
                      key={f.family}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5"
                    >
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${FAMILY_BADGE[f.family]}`}
                        >
                          {f.family}
                        </span>
                        <p className="text-xs text-dw-ink/85 mt-1">{f.role}</p>
                      </div>
                      <span className="shrink-0 px-2.5 py-1 rounded-lg bg-[#0F2440] text-white text-xs font-extrabold tabular-nums">
                        Máx. {f.cap} pts
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Classificação + Filtro de IV */}
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h2 className="text-sm font-extrabold text-dw-ink">
                    Classificação do Setup (Camada 2.2)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3">
                      <div className="font-extrabold text-purple-900">REVERSÃO</div>
                      <p className="text-[11px] text-dw-ink/85 mt-1">
                        OSCILADOR + MOMENTUM + ESTRUTURA &gt; TENDÊNCIA
                      </p>
                    </div>
                    <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                      <div className="font-extrabold text-blue-900">CONTINUAÇÃO</div>
                      <p className="text-[11px] text-dw-ink/85 mt-1">
                        TENDÊNCIA &gt; OSCILADOR + MOMENTUM + ESTRUTURA
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="font-extrabold text-dw-ink">HÍBRIDO</div>
                      <p className="text-[11px] text-dw-ink/85 mt-1">
                        Equilíbrio exato entre forças de reversão e tendência
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h2 className="text-sm font-extrabold text-dw-ink">
                    Filtro de Volatilidade — IV Rank (Camada 1.3)
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                      <div className="font-extrabold text-amber-900">IV Rank &lt; 10</div>
                      <div className="text-[11px] text-dw-ink/85 mt-0.5">Exige score ≥ 7 (ativo lento)</div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                      <div className="font-extrabold text-emerald-900">10 a 70</div>
                      <div className="text-[11px] text-dw-ink/85 mt-0.5">Faixa ideal de operação</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                      <div className="font-extrabold text-amber-900">70 a 80</div>
                      <div className="text-[11px] text-dw-ink/85 mt-0.5">Atenção: exige score ≥ 7</div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5">
                      <div className="font-extrabold text-rose-900">&gt; 80</div>
                      <div className="text-[11px] text-dw-ink/85 mt-0.5">Bloqueio anti-IV crush</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Vetos Técnicos */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-700" />
                4 Vetos Técnicos de Qualidade
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {TECHNICAL_VETOS.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-1.5"
                  >
                    <div className="font-mono text-xs font-extrabold text-rose-800">{v.id}</div>
                    <div className="text-xs font-bold text-dw-ink">{v.condition}</div>
                    <div className="text-[11px] font-bold text-rose-700">{v.effect}</div>
                    <p className="text-[11px] text-dw-ink/80 leading-relaxed">{v.rationale}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 5: OPÇÕES, MONEYNESS, PERFIS & ANATOMIA DO CARD
            =================================================================== */}
        {tab === 'card' && (
          <div className="space-y-5">
            {/* Moneyness Table */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-extrabold text-dw-ink">
                Calibração por Moneyness (ITM · ATM · OTM)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                      <th className="py-2.5 px-3">Modo</th>
                      <th className="py-2.5 px-3">Delta Alvo (Faixa)</th>
                      <th className="py-2.5 px-3">Dist. Spot</th>
                      <th className="py-2.5 px-3">Alvo 1 (50%)</th>
                      <th className="py-2.5 px-3">Alvo 2</th>
                      <th className="py-2.5 px-3">Alvo Final</th>
                      <th className="py-2.5 px-3">Stop</th>
                      <th className="py-2.5 px-3">Perfil Operacional</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                    {MONEYNESS_TABLE.map((m) => (
                      <tr key={m.mode}>
                        <td className="py-2.5 px-3 font-extrabold">
                          <span className="px-2 py-0.5 rounded bg-[#0F2440] text-white font-mono text-[11px] mr-1.5">
                            {m.mode}
                          </span>
                          {m.label}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          {m.deltaTarget} <span className="text-dw-ink/70">({m.deltaRange})</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{m.spotDist}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">{m.alvo1}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">{m.alvo2}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">{m.alvoFinal}</td>
                        <td className="py-2.5 px-3 font-bold text-rose-700">{m.stop}</td>
                        <td className="py-2.5 px-3 text-dw-ink/85">{m.profile}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Risk Profiles Table */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-extrabold text-dw-ink">
                Perfis de Risco do Scanner (Camada Informativa)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                      <th className="py-2.5 px-3">Perfil</th>
                      <th className="py-2.5 px-3">Spread Máx.</th>
                      <th className="py-2.5 px-3">Open Interest Mín.</th>
                      <th className="py-2.5 px-3">Janela DTE</th>
                      <th className="py-2.5 px-3">|Delta| OTM</th>
                      <th className="py-2.5 px-3">Regras Adicionais</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                    {RISK_PROFILES_TABLE.map((r) => (
                      <tr key={r.name}>
                        <td className="py-2.5 px-3 font-extrabold">{r.name}</td>
                        <td className="py-2.5 px-3 font-mono font-bold">{r.spreadMax}</td>
                        <td className="py-2.5 px-3 font-mono font-bold">{r.oiMin}</td>
                        <td className="py-2.5 px-3 font-mono">{r.dte}</td>
                        <td className="py-2.5 px-3 font-mono">{r.deltaOtm}</td>
                        <td className="py-2.5 px-3 text-dw-ink/85">{r.extra}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Anatomia Visual do Card no Scanner */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-dw-ink">
                  Como tudo se transforma no Card do Scanner
                </h2>
                <p className="text-xs text-dw-ink/75 mt-0.5">
                  Exemplo ilustrativo mostrando a origem de cada elemento exibido ao trader após a execução das 8 etapas.
                </p>
              </div>

              <div className="rounded-2xl border-2 border-blue-200 bg-[#F8FAFC] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xl font-extrabold text-dw-ink">PETR4</span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                      CALL
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-200 text-dw-ink text-xs font-extrabold">
                      OTM
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-[#0F2440] text-white font-mono text-xs font-extrabold">
                      PETRA390
                    </span>
                    <span className="text-xs font-semibold text-dw-ink/75">
                      Série real B3 · Venc. 15/Jan (22 DU)
                    </span>
                  </div>

                  <div className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-right">
                    <div className="text-[10px] font-bold uppercase text-emerald-800">Score</div>
                    <div className="text-lg font-extrabold text-emerald-700 tabular-nums leading-none">
                      74<span className="text-xs text-dw-ink/70">/100</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  {[
                    { k: 'Preço da ação', v: 'R$ 36,80', src: 'Etapa 02 (OHLCV)' },
                    { k: 'Strike real', v: 'R$ 39,00', src: 'Etapa 06 (opcoes.net)' },
                    { k: 'Prêmio', v: 'R$ 0,85', src: 'Etapa 07 (Tela / BS)' },
                    { k: 'Breakeven', v: 'R$ 39,85', src: 'Strike + Prêmio' },
                    { k: 'DTE / Delta', v: '22 DU · 0,34', src: 'Etapa 07 (Gregas)' },
                    { k: 'R/R Alvo 2', v: '5,8×', src: 'Etapa 08 (Gestão)' },
                  ].map((item) => (
                    <div
                      key={item.k}
                      className="rounded-xl border border-slate-200 bg-white p-2.5"
                    >
                      <div className="text-[10px] font-bold text-dw-ink/65">{item.k}</div>
                      <div className="text-sm font-extrabold text-dw-ink tabular-nums mt-0.5">
                        {item.v}
                      </div>
                      <div className="text-[10px] font-semibold text-blue-700 mt-0.5">{item.src}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase text-dw-ink/65">Zona de Entrada (±3,5%)</div>
                    <div className="text-sm font-extrabold text-dw-ink tabular-nums mt-0.5">
                      R$ 0,82 – R$ 0,88
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="text-[10px] font-bold uppercase text-emerald-800">Alvo 1 (Parcial 50%)</div>
                    <div className="text-sm font-extrabold text-emerald-700 tabular-nums mt-0.5">
                      R$ 1,06 (+25%)
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="text-[10px] font-bold uppercase text-emerald-800">Alvo 2 (Principal)</div>
                    <div className="text-sm font-extrabold text-emerald-700 tabular-nums mt-0.5">
                      R$ 2,98 (+250%)
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                    <div className="text-[10px] font-bold uppercase text-rose-800">Stop Técnico</div>
                    <div className="text-sm font-extrabold text-rose-700 tabular-nums mt-0.5">
                      R$ 0,48 (−43%)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
