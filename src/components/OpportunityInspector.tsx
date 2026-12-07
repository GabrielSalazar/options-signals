'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
    Activity,
    BarChart3,
    Bookmark,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Copy,
    Info,
    Layers,
    Sigma,
    Target,
    X,
} from 'lucide-react';
import type { Signal } from '@/types/signals';
import { formatVencimentoCurto } from '@/components/SignalCard';
import { PayoffChart } from '@/components/montagem/MontagemCharts';
import { FILTRO_LABEL, PERFIS, descreverAvaliacao } from '@/lib/risk-profile';
import { buildMontagemUrl } from '@/lib/montagem-link';
import { recommendStrategyForSignal } from '@/lib/strategy-recommender';

const fmtNum = (v: number | null | undefined, digits = 2): string =>
    v != null && Number.isFinite(v) ? v.toFixed(digits) : '—';

const cleanTriggerText = (text: string): string =>
    text.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim() || text;

function pctChange(base: number | null | undefined, target: number | null | undefined): string | null {
    if (!base || base <= 0 || target == null) return null;
    const pct = ((target - base) / base) * 100;
    return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

interface CollapsibleBlockProps {
    icon: React.ReactNode;
    title: string;
    defaultOpen?: boolean;
    children: React.ReactNode;
}

function CollapsibleBlock({ icon, title, defaultOpen = true, children }: CollapsibleBlockProps) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <div className="border-t border-slate-200 pt-3">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-left mb-2.5"
            >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-dw-ink">
                    <span className="text-blue-600">{icon}</span>
                    {title}
                </span>
                {open ? (
                    <ChevronUp className="w-3.5 h-3.5 text-dw-ink" />
                ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-dw-ink" />
                )}
            </button>
            {open && children}
        </div>
    );
}

interface Props {
    signal: Signal | null;
    onClose?: () => void;
}

export default function OpportunityInspector({ signal, onClose }: Props) {
    const [copiedCode, setCopiedCode] = useState<string | null>(null);

    if (!signal) {
        return (
            <aside
                aria-label="Análise da oportunidade"
                className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-5 text-center space-y-2"
            >
                <BarChart3 className="w-6 h-6 text-blue-600 mx-auto" />
                <p className="text-sm font-bold text-dw-ink">Análise da oportunidade</p>
                <p className="text-xs text-dw-ink">
                    Selecione qualquer série na lista ao lado para inspecionar indicadores, gregas, gatilhos e gestão.
                </p>
            </aside>
        );
    }

    const isCall = signal.tipo_sinal === 'CALL';
    const rawScore = signal.score_ponderado ?? ((signal.score ?? 0) * 10);
    const score = Math.max(0, Math.min(100, Number.isFinite(rawScore) ? Math.round(rawScore) : 0));
    const premioBase = signal.preco_tela ?? signal.premio_est;
    const alvo1Pct = pctChange(premioBase, signal.alvo1);
    const alvo2Pct = pctChange(premioBase, signal.alvo2);
    const stopPctStr =
        signal.stop_pct != null
            ? `${signal.stop_pct.toFixed(1)}%`
            : pctChange(premioBase, signal.stop);
    const hasRealCode = Boolean(signal.ticker_opcao && !signal.ticker_opcao.startsWith('N/A'));
    const strategyRec = recommendStrategyForSignal(signal);

    const copied = Boolean(hasRealCode && copiedCode === signal.ticker_opcao);

    const handleCopy = async () => {
        if (!hasRealCode) return;
        const code = signal.ticker_opcao;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(code);
                setCopiedCode(code);
                setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1600);
            }
        } catch {
            // ignore clipboard errors
        }
    };

    return (
        <aside
            aria-label="Análise da oportunidade"
            className="rounded-2xl bg-white border border-slate-200 shadow-[0_2px_10px_rgba(15,23,42,0.06)] p-4 space-y-3.5"
        >
            {/* ── Cabeçalho do inspetor ── */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <span className="inline-flex items-center gap-2 text-sm font-extrabold text-dw-ink">
                    <BarChart3 className="w-4 h-4 text-blue-600" />
                    Análise da oportunidade
                </span>
                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fechar painel de análise"
                        className="p-1 rounded-md hover:bg-slate-100 text-dw-ink transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                )}
            </div>

            {/* ── Identidade da oportunidade selecionada ── */}
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-lg font-extrabold text-dw-ink leading-none">
                            {signal.ticker}
                        </span>
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md uppercase"
                            style={{
                                background: isCall ? '#DCFCE7' : '#FEE2E2',
                                color: isCall ? '#047857' : '#B91C1C',
                            }}
                        >
                            {signal.tipo_sinal}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md uppercase bg-slate-100 text-dw-ink border border-slate-200">
                            {signal.moneyness ?? 'OTM'}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-dw-ink">
                        {hasRealCode && (
                            <span className="font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                                {signal.ticker_opcao}
                            </span>
                        )}
                        <span>Venc: {formatVencimentoCurto(signal)} ({signal.dte}d)</span>
                    </div>
                </div>
                <div className="text-right shrink-0">
                    <span className="text-[10px] font-semibold text-dw-ink block leading-none">Score</span>
                    <span className="font-mono text-lg font-extrabold text-blue-700 leading-tight">
                        {score}
                        <span className="text-xs font-medium text-dw-ink">/100</span>
                    </span>
                </div>
            </div>

            {/* ── 0. Sugestão de estratégia para esta oportunidade ── */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-800">
                        Sugestão de estratégia
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-800">
                        {strategyRec.riskProfile}
                    </span>
                </div>
                <div>
                    <p className="text-sm font-extrabold text-[#0F2440] leading-tight">
                        {strategyRec.name}{' '}
                        <span className="text-xs font-semibold text-dw-ink/75">
                            ({strategyRec.subtitle})
                        </span>
                    </p>
                    <p className="text-[11px] font-medium text-dw-ink mt-0.5 leading-snug">
                        {strategyRec.headline}
                    </p>
                </div>
                <ul className="space-y-1">
                    {strategyRec.reasons.map((r, idx) => (
                        <li key={idx} className="text-[11px] text-dw-ink/85 flex items-start gap-1.5">
                            <CheckCircle2 className="w-3 h-3 text-blue-600 shrink-0 mt-0.5" />
                            <span>{r}</span>
                        </li>
                    ))}
                </ul>
                <div className="pt-2 border-t border-blue-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-dw-ink/80">
                        Alternativa:{' '}
                        <strong className="text-dw-ink">{strategyRec.alternative.name}</strong>
                    </span>
                    <Link
                        href={buildMontagemUrl(signal, strategyRec.alternative.templateKey)}
                        className="font-bold text-blue-700 hover:underline"
                        title={strategyRec.alternative.note}
                    >
                        Simular alternativa →
                    </Link>
                </div>
            </div>

            {/* ── 1. Indicadores técnicos ── */}
            <CollapsibleBlock icon={<Activity className="w-3.5 h-3.5" />} title="Indicadores técnicos">
                <div className="grid grid-cols-4 gap-1.5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-center">
                        <p className="text-[9px] font-bold uppercase text-dw-ink">RSI</p>
                        <p className="font-mono text-xs font-extrabold text-dw-ink mt-0.5">
                            {fmtNum(signal.rsi, 1)}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-center">
                        <p className="text-[9px] font-bold uppercase text-dw-ink">Vol. Ratio</p>
                        <p className="font-mono text-xs font-extrabold text-dw-ink mt-0.5">
                            {signal.vol_ratio != null ? `${signal.vol_ratio.toFixed(1)}x` : '—'}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-center">
                        <p className="text-[9px] font-bold uppercase text-dw-ink">
                            {signal.roc_10 != null ? 'ROC 10d' : 'Estic. ATR'}
                        </p>
                        <p className="font-mono text-xs font-extrabold text-dw-ink mt-0.5">
                            {signal.roc_10 != null
                                ? `${signal.roc_10 > 0 ? '+' : ''}${signal.roc_10.toFixed(1)}%`
                                : signal.atr_stretch != null
                                    ? `${signal.atr_stretch.toFixed(1)}x`
                                    : '—'}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-center">
                        <p className="text-[9px] font-bold uppercase text-dw-ink">Z-Fluxo</p>
                        <p
                            className="font-mono text-xs font-extrabold mt-0.5"
                            style={{
                                color:
                                    signal.cmf_z != null &&
                                    ((isCall && signal.cmf_z > 0) || (!isCall && signal.cmf_z < 0))
                                        ? '#047857'
                                        : '#111218',
                            }}
                        >
                            {signal.cmf_z != null
                                ? `${signal.cmf_z > 0 ? '+' : ''}${signal.cmf_z.toFixed(1)}`
                                : '—'}
                        </p>
                    </div>
                </div>
                {(signal.ker != null || signal.chop != null || signal.rs_ibov_20d != null) && (
                    <div className="grid grid-cols-3 gap-1.5 mt-1.5 text-center">
                        <div className="rounded-md bg-white border border-slate-200 px-2 py-1">
                            <span className="text-[9px] font-semibold text-dw-ink block">KER</span>
                            <span className="font-mono text-[11px] font-bold text-dw-ink">{fmtNum(signal.ker, 2)}</span>
                        </div>
                        <div className="rounded-md bg-white border border-slate-200 px-2 py-1">
                            <span className="text-[9px] font-semibold text-dw-ink block">CHOP</span>
                            <span className="font-mono text-[11px] font-bold text-dw-ink">{fmtNum(signal.chop, 1)}</span>
                        </div>
                        <div className="rounded-md bg-white border border-slate-200 px-2 py-1">
                            <span className="text-[9px] font-semibold text-dw-ink block">RS IBOV</span>
                            <span className="font-mono text-[11px] font-bold text-dw-ink">
                                {signal.rs_ibov_20d != null
                                    ? `${signal.rs_ibov_20d > 0 ? '+' : ''}${signal.rs_ibov_20d.toFixed(1)}%`
                                    : '—'}
                            </span>
                        </div>
                    </div>
                )}
            </CollapsibleBlock>

            {/* ── 1B. Confluência Técnica (5 Engines 0-100) + 4 Métricas de Opções ── */}
            {(signal.confluencia || signal.metricas_opcoes) && (
                <CollapsibleBlock icon={<Target className="w-3.5 h-3.5" />} title="Confluência técnica & métricas">
                    <div className="space-y-2.5">
                        {signal.confluencia && (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-[11px]">
                                    <span className="font-bold text-dw-ink">
                                        Perfil: <span className="text-blue-700">{signal.confluencia.estrategia}</span>
                                    </span>
                                    <span className="font-mono font-extrabold text-dw-ink">
                                        {signal.confluencia.score_confluencia}/100
                                    </span>
                                </div>
                                <div className="space-y-1.5">
                                    {(
                                        [
                                            ['Tendência', signal.confluencia.engines.tendencia],
                                            ['Momentum', signal.confluencia.engines.momentum],
                                            ['Reversão', signal.confluencia.engines.reversao],
                                            ['Fluxo', signal.confluencia.engines.fluxo],
                                            ['Volatilidade', signal.confluencia.engines.volatilidade],
                                        ] as const
                                    ).map(([label, val]) => (
                                        <div key={label} className="space-y-0.5">
                                            <div className="flex justify-between text-[10px] font-semibold text-dw-ink">
                                                <span>{label}</span>
                                                <span className="font-mono font-bold">{val}</span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full transition-all"
                                                    style={{
                                                        width: `${Math.max(0, Math.min(100, val))}%`,
                                                        backgroundColor:
                                                            val >= 70 ? '#059669' : val >= 50 ? '#2563EB' : '#D97706',
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {signal.confluencia.confirmadores.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-1">
                                        {signal.confluencia.confirmadores.map((c, idx) => (
                                            <span
                                                key={idx}
                                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            >
                                                ✓ {c}
                                            </span>
                                        ))}
                                    </div>
                                )}
                                {signal.confluencia.pontos_atencao.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                        {signal.confluencia.pontos_atencao.map((a, idx) => (
                                            <span
                                                key={idx}
                                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200"
                                            >
                                                ⚠ {a}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {signal.metricas_opcoes && (
                            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 text-[11px]">
                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5">
                                    <span className="text-[9px] font-bold uppercase text-dw-ink/70 block">Valor Esperado (EV)</span>
                                    <span
                                        className={`font-mono font-extrabold ${
                                            (signal.metricas_opcoes.ev_brl ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                        }`}
                                    >
                                        {signal.metricas_opcoes.ev_brl != null
                                            ? `R$ ${signal.metricas_opcoes.ev_brl >= 0 ? '+' : ''}${signal.metricas_opcoes.ev_brl.toFixed(2)}`
                                            : '—'}
                                        {signal.metricas_opcoes.ev_pct != null
                                            ? ` (${signal.metricas_opcoes.ev_pct >= 0 ? '+' : ''}${signal.metricas_opcoes.ev_pct.toFixed(0)}%)`
                                            : ''}
                                    </span>
                                </div>
                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5">
                                    <span className="text-[9px] font-bold uppercase text-dw-ink/70 block">Liquidez Score</span>
                                    <span className="font-mono font-extrabold text-dw-ink">
                                        {signal.metricas_opcoes.liquidity_score}/100
                                    </span>
                                </div>
                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5">
                                    <span className="text-[9px] font-bold uppercase text-dw-ink/70 block">IV − HV Spread</span>
                                    <span className="font-mono font-extrabold text-dw-ink">
                                        {signal.metricas_opcoes.iv_hv_spread_pp != null
                                            ? `${signal.metricas_opcoes.iv_hv_spread_pp >= 0 ? '+' : ''}${signal.metricas_opcoes.iv_hv_spread_pp.toFixed(1)}pp`
                                            : '—'}
                                    </span>
                                </div>
                                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5">
                                    <span className="text-[9px] font-bold uppercase text-dw-ink/70 block">Estrutura IV</span>
                                    <span className="font-mono font-extrabold text-dw-ink">
                                        {signal.metricas_opcoes.iv_term_structure}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </CollapsibleBlock>
            )}

            {/* ── 2. Gregas e Black-Scholes ── */}
            {signal.greeks && (
                <CollapsibleBlock icon={<Sigma className="w-3.5 h-3.5" />} title="Gregas e Black-Scholes">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 space-y-1.5">
                            <div className="flex justify-between">
                                <span className="text-dw-ink">Delta</span>
                                <span className="font-mono font-bold text-dw-ink">{fmtNum(signal.greeks.delta, 3)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-dw-ink">Gamma</span>
                                <span className="font-mono font-bold text-dw-ink">{fmtNum(signal.greeks.gamma, 4)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-dw-ink">Theta / dia</span>
                                <span className="font-mono font-bold text-rose-600">{fmtNum(signal.greeks.theta, 4)}</span>
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 space-y-1.5">
                            <div className="flex justify-between">
                                <span className="text-dw-ink">Vega</span>
                                <span className="font-mono font-bold text-dw-ink">{fmtNum(signal.greeks.vega, 4)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-dw-ink">POP (est.)</span>
                                <span className="font-mono font-bold text-dw-ink">
                                    {signal.greeks.prob_profit != null && Number.isFinite(signal.greeks.prob_profit)
                                        ? `${(signal.greeks.prob_profit * 100).toFixed(0)}%`
                                        : '—'}
                                </span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-dw-ink">HV 20D</span>
                                <span className="font-mono font-bold text-dw-ink">{fmtNum(signal.hv_20d, 1)}%</span>
                            </div>
                        </div>
                    </div>
                </CollapsibleBlock>
            )}

            {/* ── 3. Gatilhos identificados ── */}
            {signal.gatilhos?.length > 0 && (
                <CollapsibleBlock icon={<Target className="w-3.5 h-3.5" />} title="Gatilhos identificados">
                    <ul className="space-y-1.5">
                        {signal.gatilhos.map((g, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs text-dw-ink">
                                <CheckCircle2
                                    className="w-3.5 h-3.5 mt-0.5 shrink-0"
                                    style={{ color: isCall ? '#047857' : '#DC2626' }}
                                />
                                <span>{cleanTriggerText(g)}</span>
                            </li>
                        ))}
                    </ul>
                </CollapsibleBlock>
            )}

            {/* ── 3B. Mini-Payoff no Vencimento (100 opções = 1 lote B3) ── */}
            {signal.preco_acao > 0 && signal.strike_ref > 0 && premioBase > 0 && (() => {
                const spot = signal.preco_acao;
                const strike = signal.strike_ref;
                const premio = premioBase;
                const qty = 100;
                const lo = Math.max(0.01, Math.min(spot, strike) * 0.8);
                const hi = Math.max(lo + 0.5, Math.max(spot, strike) * 1.2);
                const steps = 40;
                const xs: number[] = [];
                const ys: number[] = [];
                for (let i = 0; i <= steps; i++) {
                    const s = +(lo + ((hi - lo) * i) / steps).toFixed(2);
                    const intrinsic = isCall ? Math.max(0, s - strike) : Math.max(0, strike - s);
                    xs.push(s);
                    ys.push(+((intrinsic - premio) * qty).toFixed(2));
                }
                const be = isCall ? strike + premio : Math.max(0, strike - premio);
                return (
                    <CollapsibleBlock icon={<BarChart3 className="w-3.5 h-3.5" />} title="Payoff no vencimento (100 opções)">
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold text-dw-ink">
                                <span>
                                    Risco máx.:{' '}
                                    <span className="font-mono font-bold text-rose-700">
                                        -R$ {(premio * qty).toFixed(2)}
                                    </span>
                                </span>
                                <span>
                                    Breakeven:{' '}
                                    <span className="font-mono font-bold text-blue-700">R$ {be.toFixed(2)}</span>
                                </span>
                            </div>
                            <PayoffChart
                                xs={xs}
                                series={[{ name: 'Payoff Venc.', color: isCall ? 'pos' : 'acc', ys, fill: true }]}
                                spot={spot}
                                marks={[{ x: be, color: 'warn', label: `BE ${be.toFixed(2)}` }]}
                                height={165}
                                xDecimals={2}
                                ariaLabel={`Curva de payoff no vencimento para ${signal.ticker} ${signal.tipo_sinal}`}
                            />
                        </div>
                    </CollapsibleBlock>
                );
            })()}

            {/* ── 4. Gestão da operação ── */}
            <CollapsibleBlock icon={<Layers className="w-3.5 h-3.5" />} title="Gestão da operação">
                <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                        <span className="font-medium text-dw-ink">Entrada sugerida</span>
                        <span className="font-mono font-bold text-dw-ink">
                            R$ {fmtNum(signal.entrada_min)} – {fmtNum(signal.entrada_max)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                        <span className="font-semibold text-emerald-900">Alvo 1 (parcial 50%)</span>
                        <span className="font-mono font-bold text-emerald-800">
                            R$ {fmtNum(signal.alvo1)}{alvo1Pct ? ` (${alvo1Pct})` : ''}
                        </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                        <span className="font-semibold text-emerald-900">Alvo 2 (restante)</span>
                        <span className="font-mono font-bold text-emerald-800">
                            R$ {fmtNum(signal.alvo2)}{alvo2Pct ? ` (${alvo2Pct})` : ''}
                        </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-rose-50 border border-rose-200 px-3 py-2">
                        <span className="font-semibold text-rose-900">Stop</span>
                        <span className="font-mono font-bold text-rose-700">
                            R$ {fmtNum(signal.stop)}{stopPctStr ? ` (${stopPctStr})` : ''}
                        </span>
                    </div>

                    {signal.ativo_stop != null && (
                        <div className="rounded-lg bg-blue-50/70 border border-blue-200 px-3 py-2 flex items-start gap-2 text-[11px] text-dw-ink">
                            <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                            <span>
                                <strong>Tese no ativo:</strong> Alvo 1{' '}
                                <span className="font-mono font-bold text-emerald-700">R$ {fmtNum(signal.ativo_tp1)}</span>
                                {' · '}Alvo 2{' '}
                                <span className="font-mono font-bold text-emerald-700">R$ {fmtNum(signal.ativo_tp2)}</span>
                                {' · '}Stop{' '}
                                <span className="font-mono font-bold text-rose-600">R$ {fmtNum(signal.ativo_stop)}</span>.
                            </span>
                        </div>
                    )}

                    {signal.perfis_risco && (
                        <div className="grid grid-cols-3 gap-1 pt-1">
                            {PERFIS.map((p) => {
                                const ok = signal.perfis_risco?.[p]?.elegivel === true;
                                return (
                                    <span
                                        key={p}
                                        title={descreverAvaliacao(signal, p)}
                                        className="text-[10px] font-bold text-center py-1 rounded-md border"
                                        style={
                                            ok
                                                ? { background: '#ECFDF5', color: '#047857', borderColor: '#A7F3D0' }
                                                : { background: '#F8FAFC', color: '#111218', borderColor: '#E2E8F0' }
                                        }
                                    >
                                        {FILTRO_LABEL[p]} {ok ? '✓' : '✗'}
                                    </span>
                                );
                            })}
                        </div>
                    )}
                </div>
            </CollapsibleBlock>

            {/* ── Ações do rodapé ── */}
            <div className="space-y-2 pt-2 border-t border-slate-200">
                <Link
                    href={buildMontagemUrl(signal, strategyRec.templateKey)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold transition-colors"
                >
                    <Layers className="w-3.5 h-3.5" />
                    Montar {strategyRec.name}
                </Link>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        disabled={!hasRealCode}
                        onClick={handleCopy}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                    >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copiado!' : hasRealCode ? `Copiar ${signal.ticker_opcao}` : 'Série estimada'}
                    </button>
                    <Link
                        href="/portfolio"
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-dw-ink text-xs font-bold transition-colors"
                    >
                        <Bookmark className="w-3.5 h-3.5" />
                        Portfólio
                    </Link>
                </div>
            </div>
        </aside>
    );
}
