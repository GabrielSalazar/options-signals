'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Signal } from '@/types/signals';
import {
  buildSessionStrategySummary,
  type StrategyScenarioTag,
} from '@/lib/strategy-recommender';
import { buildMontagemUrl } from '@/lib/montagem-link';

const SCENARIO_STYLE: Record<
  StrategyScenarioTag,
  { label: string; bg: string; color: string; border: string }
> = {
  COMPRA_SECA: {
    label: 'Compra Seca',
    bg: '#ECFDF5',
    color: '#047857',
    border: '#A7F3D0',
  },
  TRAVA_DEBITO: {
    label: 'Trava no Débito',
    bg: '#EFF6FF',
    color: '#1D4ED8',
    border: '#BFDBFE',
  },
  CREDITO_IV: {
    label: 'Proteção IV Crush',
    bg: '#FFFBEB',
    color: '#B45309',
    border: '#FDE68A',
  },
  EXPLOSAO_VOL: {
    label: 'Explosão de Vol',
    bg: '#F5F3FF',
    color: '#6D28D9',
    border: '#DDD6FE',
  },
  LATERAL_RENDA: {
    label: 'Renda / Lateral',
    bg: '#ECFEFF',
    color: '#0E7490',
    border: '#A5F3FC',
  },
};

interface Props {
  signals: Signal[];
  onSelectSignal?: (signal: Signal) => void;
  contextLabel?: string;
}

export default function StrategySuggestionBanner({
  signals,
  onSelectSignal,
  contextLabel = 'oportunidades filtradas',
}: Props) {
  const [expanded, setExpanded] = useState(true);
  const summary = useMemo(() => buildSessionStrategySummary(signals), [signals]);

  if (!summary) return null;

  return (
    <section
      aria-label="Sugestão de estratégia do momento"
      className="rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden"
    >
      {/* Cabeçalho tático */}
      <div className="bg-gradient-to-r from-[#0F2440] to-[#1B3A66] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/15 grid place-items-center shrink-0">
            <Compass className="w-4 h-4 text-blue-200" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold tracking-tight">
                Sugestão de Estratégia do Momento
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-blue-100">
                {summary.marketBias === 'Altista' ? (
                  <TrendingUp className="w-3 h-3 text-emerald-300" />
                ) : summary.marketBias === 'Baixista' ? (
                  <TrendingDown className="w-3 h-3 text-rose-300" />
                ) : (
                  <Sparkles className="w-3 h-3 text-amber-300" />
                )}
                Viés {summary.marketBias} ({summary.calls} CALL · {summary.puts} PUT)
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-blue-100">
                Vol predominante: {summary.dominantVolLabel}
              </span>
            </div>
            <p className="text-xs text-blue-100/90 mt-0.5 leading-snug">
              {summary.sessionHeadline}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition shrink-0"
        >
          {expanded ? 'Recolher' : 'Ver Top 3'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Corpo com Top 3 recomendações prontas */}
      {expanded && (
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dw-ink">
            <span className="font-medium">
              <strong className="font-bold text-blue-800">Leitura tática:</strong>{' '}
              {summary.tacticalHint}
            </span>
            <span className="text-[11px] font-semibold text-dw-ink/70">
              Base: {summary.total} {contextLabel} · Score médio {summary.avgScore}/100
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {summary.topPicks.map(({ signal, suggestion, score }) => {
              const isCall = signal.tipo_sinal === 'CALL';
              const tag = SCENARIO_STYLE[suggestion.scenarioTag];
              const premio = signal.preco_tela ?? signal.premio_est;

              return (
                <div
                  key={`${signal.ticker}-${signal.ticker_opcao}-${suggestion.templateKey}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-blue-300 transition p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    {/* Linha 1: Ticker + Direção + Score */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-extrabold text-dw-ink">{signal.ticker}</span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase"
                          style={{
                            background: isCall ? '#DCFCE7' : '#FEE2E2',
                            color: isCall ? '#047857' : '#B91C1C',
                          }}
                        >
                          {signal.tipo_sinal}
                        </span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap"
                          style={{
                            background: tag.bg,
                            color: tag.color,
                            borderColor: tag.border,
                          }}
                        >
                          {tag.label}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-extrabold text-blue-700 shrink-0">
                        {score}/100
                      </span>
                    </div>

                    {/* Linha 2: Nome da estratégia sugerida */}
                    <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2">
                      <div className="text-xs font-extrabold text-[#0F2440] leading-tight">
                        {suggestion.name}
                      </div>
                      <div className="text-[11px] font-medium text-dw-ink/80 mt-0.5">
                        {suggestion.subtitle} · K R$ {signal.strike_ref?.toFixed(2)} · Prêmio R${' '}
                        {premio != null ? premio.toFixed(2) : '—'}
                      </div>
                    </div>

                    {/* Linha 3: Racional objetivo */}
                    <p className="text-[11px] text-dw-ink/85 leading-snug">
                      {suggestion.headline}.
                    </p>
                  </div>

                  {/* Ações */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                    {onSelectSignal ? (
                      <button
                        type="button"
                        onClick={() => onSelectSignal(signal)}
                        className="text-[11px] font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                      >
                        Inspecionar
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold text-dw-ink/65">
                        Alt.: {suggestion.alternative.name}
                      </span>
                    )}

                    <Link
                      href={buildMontagemUrl(signal, suggestion.templateKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-[11px] font-bold transition"
                    >
                      <Layers className="w-3 h-3" />
                      Montar
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
