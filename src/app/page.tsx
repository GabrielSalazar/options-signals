'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Briefcase,
  Calendar,
  Layers,
  LayoutDashboard,
  Network,
  Radar,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import LiveFeed from '@/components/LiveFeed';
import DashboardEventsWidget from '@/components/DashboardEventsWidget';
import { useSignals } from '@/hooks/useSignals';
import type { Signal } from '@/types/signals';

const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';

function loadCachedSignals(): Signal[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SCANNER_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { results?: Signal[] };
    return Array.isArray(parsed.results) ? parsed.results : [];
  } catch {
    return [];
  }
}

function getNormalizedScore(s: Signal): number {
  const raw = s.score_ponderado ?? ((s.score ?? 0) * 10);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

const QUICK_MODULES = [
  {
    href: '/scanner',
    title: 'Scanner Multi-Vencimentos',
    badge: 'Tempo real',
    desc: 'Varredura em 84+ ativos B3 com séries reais, filtros por setor, ITM/ATM/OTM e painel inspetor.',
    icon: Radar,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    href: '/montagem',
    title: 'Montagem & Simulador B3',
    badge: '33 estratégias',
    desc: 'Simule estruturas com Black-Scholes 252 DU, 65 ativos B3, desmontagem, alvos e rolagem.',
    icon: Layers,
    accent: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    href: '/estrategias',
    title: 'Construtor de Estratégias',
    badge: 'Payoff & Gregas',
    desc: 'Analise curvas de vencimento e guia visual com 35 estruturas documentadas.',
    icon: Network,
    accent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    href: '/portfolio',
    title: 'Portfólio & Risco',
    badge: 'Gregas & Estresse',
    desc: 'Acompanhe Delta, Gamma, Theta, Vega e matriz de estresse Black-Scholes da sua carteira.',
    icon: Briefcase,
    accent: 'bg-amber-50 text-amber-800 border-amber-200',
  },
] as const;

export default function Dashboard() {
  const { signals, isLoading, isError, mutate } = useSignals(true);
  const [cachedSignals, setCachedSignals] = useState<Signal[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setCachedSignals(loadCachedSignals());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const liveList = useMemo(
    () => (signals && signals.length > 0 ? signals : []),
    [signals]
  );
  const usingCache = liveList.length === 0 && cachedSignals.length > 0;

  const summary = useMemo(() => {
    const list = liveList.length > 0 ? liveList : cachedSignals;
    const calls = list.filter((s) => s.tipo_sinal === 'CALL').length;
    const puts = list.filter((s) => s.tipo_sinal === 'PUT').length;
    const scores = list.map(getNormalizedScore);
    const avgScore = scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : 0;
    const topSignal = [...list].sort(
      (a, b) => getNormalizedScore(b) - getNormalizedScore(a)
    )[0];
    return { total: list.length, calls, puts, avgScore, topSignal };
  }, [liveList, cachedSignals]);

  const statusLabel = isLoading
    ? 'Atualizando'
    : usingCache
      ? 'Cache Scanner'
      : isError
        ? 'Offline'
        : 'Online';

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Top Header */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm shrink-0">
              <LayoutDashboard className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                B3 Options Intelligence · Cockpit Principal
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Visão executiva de oportunidades, volatilidade, montagem de estruturas e monitoramento em tempo real
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Radar className="w-3.5 h-3.5" />
              Abrir Scanner
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              Montagem B3
            </Link>
            <Link
              href="/calendario"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-700" />
              Calendário
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Executive KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Sinais Detectados
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isError && !usingCache
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                <Activity className="w-3 h-3" />
                {statusLabel}
              </span>
            </div>
            <div className="text-2xl font-extrabold tabular-nums mt-1">
              {isLoading && summary.total === 0 ? '…' : summary.total}
            </div>
            <div className="text-[11px] font-medium text-blue-100/90 mt-1">
              Monitoramento contínuo de 84+ ativos líquidos B3
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Distribuição Direcional
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="inline-flex items-center gap-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                <TrendingUp className="w-4 h-4" />
                {summary.calls} CALL
              </span>
              <span className="inline-flex items-center gap-1 text-xl font-extrabold text-rose-700 tabular-nums">
                <TrendingDown className="w-4 h-4" />
                {summary.puts} PUT
              </span>
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              Sinais ativos na janela mais recente
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Score Médio do Feed
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {summary.avgScore > 0 ? `${summary.avgScore}/100` : '—'}
            </div>
            <div className="text-xs font-medium text-dw-ink/75 mt-1">
              Confluência técnica + Gregas + Black-Scholes
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Destaque do Momento
            </div>
            {summary.topSignal ? (
              <>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-lg font-extrabold text-dw-ink">{summary.topSignal.ticker}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                      summary.topSignal.tipo_sinal === 'CALL'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {summary.topSignal.tipo_sinal}
                  </span>
                  <span className="text-xs font-extrabold text-blue-800 tabular-nums ml-auto">
                    {getNormalizedScore(summary.topSignal)}/100
                  </span>
                </div>
                <div className="text-xs font-medium text-dw-ink/75 mt-1 truncate">
                  {summary.topSignal.ticker_opcao ?? 'Série estimada'} · DTE {summary.topSignal.dte}d
                </div>
              </>
            ) : (
              <div className="text-xs font-medium text-dw-ink/70 mt-2">
                Execute o Scanner para mapear novas oportunidades agora.
              </div>
            )}
          </div>
        </section>

        {/* Quick Modules Grid */}
        <section aria-label="Módulos da plataforma" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {QUICK_MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                href={m.href}
                className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-blue-500 hover:shadow-md transition flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${m.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-dw-ink group-hover:text-blue-800 transition">
                        {m.title}
                      </h2>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink/65">
                        {m.badge}
                      </span>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
                </div>
                <p className="text-xs text-dw-ink/80 leading-relaxed">{m.desc}</p>
              </Link>
            );
          })}
        </section>

        {/* Main Workspace: Live Feed + Events Widget */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-extrabold text-dw-ink">Sinais Recentes do Motor</h2>
                <p className="text-xs text-dw-ink/70">
                  Últimas oportunidades registradas com score, série B3 e plano operacional
                </p>
              </div>
              <Link
                href={usingCache ? '/scanner' : '/signals'}
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900"
              >
                {usingCache ? 'Abrir Scanner' : 'Ver todos'}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <LiveFeed
              externalSignals={liveList}
              externalLoading={isLoading}
              externalError={isError}
              externalCached={cachedSignals}
              onRefresh={() => mutate()}
            />
          </div>

          <div className="space-y-4">
            <DashboardEventsWidget />
          </div>
        </div>
      </div>
    </div>
  );
}
