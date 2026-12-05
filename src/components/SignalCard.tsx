'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Moneyness, NivelQualidade, NivelVolatilidade, Signal } from '@/types/signals'
import { FILTRO_LABEL, PERFIS, descreverAvaliacao } from '@/lib/risk-profile'
import { classificarVolatilidade } from '@/lib/volatility-filter'

const fmtNum = (v: number | null | undefined, digits = 2): string =>
    v != null && Number.isFinite(v) ? v.toFixed(digits) : '—'

/** Remove emojis iniciais que viram quadrados (□) em algumas fontes do navegador. */
const cleanTriggerText = (text: string): string =>
    text.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim() || text

const LIQUIDEZ_BADGE: Record<'normal' | 'atencao' | 'bloquear', { label: string; bg: string; color: string; border: string }> = {
    normal: { label: 'Liquidez normal', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
    atencao: { label: 'Liquidez: atenção', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
    bloquear: { label: 'Liquidez: bloqueado (shadow)', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
}

const CLASSE_BADGE: Record<'A' | 'B' | 'C', { bg: string; color: string; border: string }> = {
    A: { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
    B: { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
    C: { bg: '#F8FAFC', color: '#475569', border: '#E2E8F0' },
}

const MONEYNESS_BADGE: Record<Moneyness, { bg: string; color: string; border: string; title: string }> = {
    ITM: { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE', title: 'Série dentro do dinheiro (ITM)' },
    ATM: { bg: '#FFFBEB', color: '#92400E', border: '#FDE68A', title: 'Série no dinheiro (ATM)' },
    OTM: { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', title: 'Série fora do dinheiro (OTM)' },
}

const VOL_BADGE: Record<NivelVolatilidade, { bg: string; color: string; border: string }> = {
    BAIXISSIMA: { bg: '#ECFEFF', color: '#0E7490', border: '#A5F3FC' },
    BAIXA: { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
    ALTA: { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
    ALTISSIMA: { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
}

const QUALIDADE_BADGE: Record<NivelQualidade, { label: string; bg: string; color: string; border: string }> = {
    ALTA: { label: 'Sinal limpo', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
    MEDIA: { label: 'Atenção', bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
    BAIXA: { label: 'Ruidoso', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function formatVencimentoCurto(signal: Signal): string {
    if (signal.vencimento_data && /^\d{4}-\d{2}-\d{2}$/.test(signal.vencimento_data)) {
        const [, mStr, dStr] = signal.vencimento_data.split('-')
        const mesIdx = parseInt(mStr, 10) - 1
        const mesLabel = MESES[mesIdx] ?? mStr
        return `${dStr}/${mesLabel}`
    }
    return `${signal.mes_venc ? MESES[signal.mes_venc - 1] : '—'}/${signal.ano_venc ? String(signal.ano_venc).slice(-2) : '—'}`
}

function formatStrikeLabel(signal: Signal): string {
    const dist = signal.dist_otm_pct
    if (signal.moneyness === 'ATM' || (dist != null && Math.abs(dist) < 0.5)) {
        return 'Strike (ATM)'
    }
    if (signal.moneyness === 'ITM' || (dist != null && dist < 0)) {
        return `Strike (${Math.abs(dist ?? 0).toFixed(0)}% ITM)`
    }
    return `Strike (${dist?.toFixed(0)}% OTM)`
}

function PerfilStrip({ signal }: { signal: Signal }) {
    return (
        <div
            className="grid grid-cols-3 divide-x divide-dw-rule-soft rounded-md border border-dw-rule-soft overflow-hidden"
            aria-label="Perfis de risco"
        >
            {PERFIS.map((perfil) => {
                const elegivel = signal.perfis_risco?.[perfil]?.elegivel === true
                const texto = `${FILTRO_LABEL[perfil]} ${elegivel ? '✓' : '✗'}`
                return (
                    <span
                        key={perfil}
                        className="text-[10px] font-semibold py-1 px-1.5 text-center uppercase tracking-wide truncate"
                        style={
                            elegivel
                                ? { background: '#ECFDF5', color: '#047857' }
                                : { background: '#F8FAFC', color: '#94A3B8' }
                        }
                        title={descreverAvaliacao(signal, perfil)}
                    >
                        {texto}
                    </span>
                )
            })}
        </div>
    )
}

export default function SignalCard({ signal }: { signal: Signal }) {
    const [expanded, setExpanded] = useState(false)
    const isCall = signal.tipo_sinal === 'CALL'
    const accentColor = isCall ? 'var(--dw-green)' : 'var(--dw-red)'

    const temDadosLiquidez = signal.oi != null || signal.spread_pct != null
    const liquidez = signal.filtro_liquidez_decisao && (signal.filtro_liquidez_decisao !== 'normal' || temDadosLiquidez)
        ? LIQUIDEZ_BADGE[signal.filtro_liquidez_decisao]
        : null
    const classe = signal.classe_v2 ? CLASSE_BADGE[signal.classe_v2] : null
    const volInfo = classificarVolatilidade(signal)
    const qualidade = signal.qualidade_sinal
    const vetos = signal.vetos_v2 ?? []
    const beImprovavel = signal.breakeven_em_sigmas != null && signal.breakeven_em_sigmas > 1.5
    const vxbrColor = signal.vxbr == null
        ? 'var(--dw-ink-mid)'
        : signal.vxbr > 30 ? 'var(--dw-red)' : signal.vxbr > 25 ? 'var(--dw-yellow)' : 'var(--dw-ink-mid)'
    const divergAlta = signal.divergencia_premio_pct != null && signal.divergencia_premio_pct > 15

    const confidenceScore = signal.score_ponderado ?? (signal.score * 10 || 0)
    const scorePct = Math.max(0, Math.min(100, confidenceScore))
    const scoreColor = scorePct >= 75 ? '#047857' : scorePct >= 55 ? 'var(--dw-blue)' : '#64748B'

    const hasRealOptionTicker = Boolean(signal.ticker_opcao && !signal.ticker_opcao.startsWith('N/A'))
    const hasBadges = Boolean(
        qualidade || signal.tipo_vencimento || signal.vencimento_data
        || signal.mtf_alinhado != null || signal.rs_ibov_20d != null || signal.squeeze_release || signal.squeeze_on
        || vetos.length > 0 || signal.setup_operacional_label || signal.alerta_rolagem
        || signal.evento_label || volInfo || classe || liquidez || signal.absorcao
    )
    const hasPuckFlow = signal.cmf_z != null || signal.cmf_norm != null || signal.fluxo_persistencia_dias != null
    const hasExec = signal.oi != null || signal.bid != null || signal.ask != null || signal.spread_pct != null || signal.vxbr != null

    return (
        <article
            className="group relative flex flex-col rounded-xl bg-white border border-dw-rule shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_8px_24px_rgba(15,23,42,0.07)] hover:border-slate-300 transition-all duration-200 overflow-hidden cursor-pointer"
            onClick={() => setExpanded(!expanded)}
        >
            {/* Faixa superior direcional */}
            <div className="h-[3px] w-full" style={{ background: accentColor }} />

            <div className="p-4 flex flex-col gap-3 flex-1">
                {/* ── 1. HEADER: Ativo + Direção + Série + Contrato | Score ── */}
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-serif text-xl font-bold tracking-tight text-dw-ink leading-none">
                                {signal.ticker}
                            </span>
                            <span
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider leading-none"
                                style={{
                                    background: isCall ? '#ECFDF5' : '#FEF2F2',
                                    color: isCall ? '#047857' : '#B91C1C',
                                    border: `1px solid ${isCall ? '#A7F3D0' : '#FECACA'}`,
                                }}
                            >
                                {signal.tipo_sinal}
                            </span>
                            {signal.moneyness && MONEYNESS_BADGE[signal.moneyness] && (
                                <span
                                    className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider leading-none"
                                    style={{
                                        background: MONEYNESS_BADGE[signal.moneyness].bg,
                                        color: MONEYNESS_BADGE[signal.moneyness].color,
                                        border: `1px solid ${MONEYNESS_BADGE[signal.moneyness].border}`,
                                    }}
                                    title={MONEYNESS_BADGE[signal.moneyness].title}
                                >
                                    {signal.moneyness}
                                </span>
                            )}
                            {hasRealOptionTicker && (
                                <span
                                    className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 leading-none"
                                    title="Código da série na B3"
                                >
                                    {signal.ticker_opcao}
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-dw-ink-light mt-1 truncate">{signal.nome}</p>
                    </div>

                    <div className="text-right shrink-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted block leading-none">
                            Score
                        </span>
                        <div className="font-mono font-bold text-lg leading-tight mt-0.5" style={{ color: scoreColor }}>
                            {confidenceScore}
                            <span className="text-dw-ink-muted text-xs font-normal">/100</span>
                        </div>
                        <div className="w-14 h-1 rounded-full bg-slate-100 mt-1 ml-auto overflow-hidden">
                            <div
                                className="h-full rounded-full"
                                style={{ width: `${scorePct}%`, background: scoreColor }}
                            />
                        </div>
                    </div>
                </div>

                {/* ── 2. SINAIS & CONTEXTO (pills refinados com borda sutil) ── */}
                {hasBadges && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(signal.tipo_vencimento || signal.vencimento_data) && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={
                                    signal.tipo_vencimento === 'SEMANAL'
                                        ? { background: '#F5F3FF', color: '#6D28D9', border: '1px solid #DDD6FE' }
                                        : { background: '#F0F9FF', color: '#0369A1', border: '1px solid #BAE6FD' }
                                }
                                title={`Vencimento ${signal.tipo_vencimento === 'SEMANAL' ? `semanal${signal.codigo_semana ? ` (${signal.codigo_semana})` : ''}` : 'mensal (3ª sexta B3)'}: ${formatVencimentoCurto(signal)} · ${signal.dte} pregões`}
                            >
                                {signal.tipo_vencimento === 'SEMANAL'
                                    ? `Semanal${signal.codigo_semana ? ` ${signal.codigo_semana}` : ''} · ${formatVencimentoCurto(signal)}`
                                    : `Mensal · ${formatVencimentoCurto(signal)}`}
                            </span>
                        )}
                        {qualidade && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{
                                    background: QUALIDADE_BADGE[qualidade.nivel].bg,
                                    color: QUALIDADE_BADGE[qualidade.nivel].color,
                                    border: `1px solid ${QUALIDADE_BADGE[qualidade.nivel].border}`,
                                }}
                                title={[
                                    qualidade.alertas.length > 0 ? `Alertas: ${qualidade.alertas.join('; ')}` : 'Sem alertas de ruído',
                                    qualidade.confirmacoes.length > 0 ? `Confirmações: ${qualidade.confirmacoes.join('; ')}` : '',
                                ].filter(Boolean).join(' · ')}
                            >
                                {QUALIDADE_BADGE[qualidade.nivel].label}
                                {qualidade.alertas.length > 0 ? ` (${qualidade.alertas.length})` : ''}
                            </span>
                        )}
                        {signal.setup_operacional_label && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide bg-slate-50 text-slate-700 border border-slate-200"
                                title={`Racional do sinal: ${signal.setup_operacional_label}`}
                            >
                                {signal.setup_operacional_label}
                            </span>
                        )}
                        {signal.mtf_alinhado != null && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={
                                    signal.mtf_alinhado
                                        ? { background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0' }
                                        : { background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA' }
                                }
                                title={`Tendência semanal (MTF): ${signal.mtf_tendencia ?? '—'} — ${signal.mtf_alinhado ? 'a favor do sinal' : 'contra o sinal'}`}
                            >
                                Semanal {signal.mtf_alinhado ? '✓' : '✗'}
                            </span>
                        )}
                        {signal.rs_ibov_20d != null && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={
                                    signal.rs_ibov_alinhado === true
                                        ? { background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0' }
                                        : signal.rs_ibov_alinhado === false
                                            ? { background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA' }
                                            : { background: '#F8FAFC', color: '#475569', border: '1px solid #E2E8F0' }
                                }
                                title={`Força Relativa 20 pregões vs IBOV (BOVA11): ${signal.rs_ibov_20d > 0 ? '+' : ''}${signal.rs_ibov_20d.toFixed(1)} p.p.${signal.rs_ibov_alinhado === true ? ' — a favor do sinal' : signal.rs_ibov_alinhado === false ? ' — contra o sinal' : ' — neutro'}`}
                            >
                                RS {signal.rs_ibov_20d > 0 ? '+' : ''}{signal.rs_ibov_20d.toFixed(1)}% IBOV
                            </span>
                        )}
                        {(signal.squeeze_release || signal.squeeze_on) && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}
                                title={
                                    signal.squeeze_release
                                        ? 'TTM Squeeze disparado: Bollinger rompeu para fora do Keltner após compressão'
                                        : 'TTM Squeeze ativo: bandas de Bollinger comprimidas dentro do Keltner'
                                }
                            >
                                {signal.squeeze_release ? '⚡ Squeeze' : 'Squeeze ON'}
                            </span>
                        )}
                        {volInfo && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{
                                    background: VOL_BADGE[volInfo.nivel].bg,
                                    color: VOL_BADGE[volInfo.nivel].color,
                                    border: `1px solid ${VOL_BADGE[volInfo.nivel].border}`,
                                }}
                                title={volInfo.tooltip}
                            >
                                Vol: {volInfo.label}{volInfo.volPct != null ? ` (${volInfo.volPct.toFixed(0)}%)` : ''}
                            </span>
                        )}
                        {classe && signal.classe_v2 && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: classe.bg, color: classe.color, border: `1px solid ${classe.border}` }}
                                title={signal.razoes_downgrade_classe?.length
                                    ? `Notas de classe: ${signal.razoes_downgrade_classe.join('; ')}`
                                    : 'Classe de emissão v2 (shadow)'}
                            >
                                Classe {signal.classe_v2}
                            </span>
                        )}
                        {liquidez && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: liquidez.bg, color: liquidez.color, border: `1px solid ${liquidez.border}` }}
                                title={signal.filtro_liquidez_motivo ?? 'Filtro informativo (shadow) — não bloqueia o sinal'}
                            >
                                {liquidez.label}
                            </span>
                        )}
                        {vetos.length > 0 && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA' }}
                                title={`Vetos técnicos: ${vetos.map((v) => v.motivo).join('; ')}`}
                            >
                                ⚠ {vetos.length} {vetos.length === 1 ? 'veto' : 'vetos'}
                            </span>
                        )}
                        {signal.alerta_rolagem && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}
                                title="DTE abaixo de 12 pregões — aceleração de Theta; avaliar rolagem para o próximo vencimento mensal"
                            >
                                ⏳ Rolar (DTE &lt; 12)
                            </span>
                        )}
                        {signal.evento_label && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}
                                title={`Evento no dia: ${signal.evento_label}`}
                            >
                                ⚠ {signal.evento_label}
                            </span>
                        )}
                        {signal.absorcao && (
                            <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide"
                                style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}
                                title="Rompimento do HC testado e rejeitado com fluxo neutro (telemetria shadow)"
                            >
                                Absorção HC
                            </span>
                        )}
                    </div>
                )}

                {/* ── 3. PERFIS DE RISCO (barra segmentada limpa) ── */}
                {signal.perfis_risco && <PerfilStrip signal={signal} />}

                {/* ── 4. HERO: ESTRUTURA DO TRADE (Spot · Strike · Entrada · Alvos · Stop) ── */}
                <div className="rounded-lg border border-dw-rule-soft bg-[#F8FAFC] p-3 space-y-2.5">
                    {/* Linha 1: Preço Ação | Strike | Prêmio % */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-dw-rule-soft">
                        <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">Preço Ação</p>
                            <p className="font-mono text-sm font-bold text-dw-ink">R$ {signal.preco_acao?.toFixed(2)}</p>
                        </div>
                        <div className={signal.premio_pct_spot != null ? 'text-center' : 'text-right'}>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                                {formatStrikeLabel(signal)}
                            </p>
                            <p className="font-mono text-sm font-bold text-dw-ink">R$ {signal.strike_ref?.toFixed(2)}</p>
                        </div>
                        {signal.premio_pct_spot != null && (
                            <div className="text-right" title="Custo do prêmio em relação ao preço da ação (ATM/ITM costuma ficar entre 6% e 12%)">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">Prêmio / Ação</p>
                                <p className="font-mono text-sm font-bold text-dw-blue">{signal.premio_pct_spot.toFixed(1)}%</p>
                            </div>
                        )}
                    </div>

                    {/* Linha 2: Zona de Entrada (Opção) em destaque */}
                    <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                            Zona de Entrada (Opção)
                        </span>
                        <span className="font-mono text-base font-bold text-dw-ink">
                            R$ {signal.entrada_min?.toFixed(2)} – {signal.entrada_max?.toFixed(2)}
                        </span>
                    </div>

                    {/* Linha 3: Alvo 1 · Alvo 2 · Stop com acento superior */}
                    <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-emerald-500 px-2 py-1.5">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Alvo 1</p>
                            <p className="font-mono text-xs font-bold text-emerald-700 mt-0.5">R$ {signal.alvo1?.toFixed(2)}</p>
                            <p className="text-[10px] font-mono text-dw-ink-muted">R/R {signal.rr_alvo1?.toFixed(1)}x</p>
                        </div>
                        <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-emerald-600 px-2 py-1.5">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Alvo 2</p>
                            <p className="font-mono text-xs font-bold text-emerald-700 mt-0.5">R$ {signal.alvo2?.toFixed(2)}</p>
                            <p className="text-[10px] font-mono text-dw-ink-muted">R/R {signal.rr_alvo2?.toFixed(1)}x</p>
                        </div>
                        <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-rose-500 px-2 py-1.5">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Stop</p>
                            <p className="font-mono text-xs font-bold text-rose-600 mt-0.5">R$ {signal.stop?.toFixed(2)}</p>
                            <p className="text-[10px] font-mono text-dw-ink-muted">
                                {signal.stop_pct != null ? `${signal.stop_pct.toFixed(0)}%` : '-43%'}
                            </p>
                        </div>
                    </div>

                    {/* Linha 4: Breakeven & Expected Move (quando disponível) */}
                    {signal.breakeven_preco != null && (
                        <div
                            className="flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-dw-rule-soft text-[11px]"
                            title="Preço de equilíbrio no vencimento comparado ao movimento esperado de 1 desvio-padrão implícito pela IV"
                        >
                            <span className="text-dw-ink-light">
                                Breakeven:{' '}
                                <span className="font-mono font-bold text-dw-ink">R$ {fmtNum(signal.breakeven_preco)}</span>
                                {signal.breakeven_dist_pct != null && (
                                    <span className="font-mono text-dw-ink-muted">
                                        {' '}({signal.breakeven_dist_pct > 0 ? '+' : ''}{signal.breakeven_dist_pct.toFixed(1)}%)
                                    </span>
                                )}
                            </span>
                            {signal.expected_move_pct != null && (
                                <span
                                    className={`font-mono ${beImprovavel ? 'font-bold text-rose-600' : 'text-dw-ink-mid'}`}
                                >
                                    EM ±{signal.expected_move_pct.toFixed(1)}%
                                    {signal.breakeven_em_sigmas != null && ` · ${signal.breakeven_em_sigmas.toFixed(1)}σ`}
                                    {beImprovavel && ' ⚠'}
                                </span>
                            )}
                        </div>
                    )}

                    {/* Linha 5: Plano de gestão sugerido */}
                    {signal.plano_gestao && (
                        <p className="text-[10px] text-dw-ink-light pt-1.5 border-t border-dw-rule-soft leading-relaxed">
                            {signal.plano_gestao}
                        </p>
                    )}
                </div>

                {/* ── 5. NÍVEIS NO ATIVO SUBJACENTE (ATR) — mesma ordem e linguagem visual: Alvo 1 · Alvo 2 · Stop ── */}
                {signal.ativo_stop != null && (
                    <div
                        className="rounded-lg border border-dw-rule-soft bg-[#F8FAFC] p-3 space-y-2"
                        title={`Gestão pelo ativo: no TP1 realizar 50% e mover o stop para a entrada (R$ ${fmtNum(signal.ativo_entrada)}); zerar se o ativo fechar além do stop.`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                                Níveis no Ativo (ATR)
                            </span>
                            <span className="text-[10px] text-dw-ink-muted">gestão pela tese</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                            <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-emerald-500 px-2 py-1.5">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Alvo 1 (TP1)</p>
                                <p className="font-mono text-xs font-bold text-emerald-700 mt-0.5">R$ {fmtNum(signal.ativo_tp1)}</p>
                                <p className="text-[10px] text-dw-ink-muted">realizar 50%</p>
                            </div>
                            <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-emerald-600 px-2 py-1.5">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Alvo 2 (TP2)</p>
                                <p className="font-mono text-xs font-bold text-emerald-700 mt-0.5">R$ {fmtNum(signal.ativo_tp2)}</p>
                                <p className="text-[10px] text-dw-ink-muted">realizar 100%</p>
                            </div>
                            <div className="rounded-md bg-white border border-dw-rule-soft border-t-2 border-t-rose-500 px-2 py-1.5">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Stop</p>
                                <p className="font-mono text-xs font-bold text-rose-600 mt-0.5">R$ {fmtNum(signal.ativo_stop)}</p>
                                <p className="text-[10px] text-dw-ink-muted">invalidação</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── 6. TELEMETRIA COMPACTA (Indicadores · Vencimento · Fluxo · Executabilidade) ── */}
                <div className="rounded-lg border border-dw-rule-soft divide-y divide-dw-rule-soft text-xs">
                    {/* Indicadores + DTE/Vencimento */}
                    <div className="grid grid-cols-5 divide-x divide-dw-rule-soft text-center py-2">
                        <div className="px-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Stoch %K</p>
                            <p className="font-mono font-bold text-dw-ink-mid mt-0.5">{signal.stoch_k?.toFixed(1) ?? '—'}</p>
                        </div>
                        <div className="px-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">RSI</p>
                            <p className="font-mono font-bold text-dw-ink-mid mt-0.5">{signal.rsi?.toFixed(1) ?? '—'}</p>
                        </div>
                        <div className="px-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Vol Ratio</p>
                            <p className="font-mono font-bold text-dw-ink-mid mt-0.5">
                                {signal.vol_ratio != null ? `${signal.vol_ratio.toFixed(1)}x` : '—'}
                            </p>
                        </div>
                        <div className="px-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">DTE</p>
                            <p className="font-mono font-bold text-dw-ink-mid mt-0.5">{signal.dte}d</p>
                        </div>
                        <div className="px-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Venc.</p>
                            <p className="font-mono font-bold text-dw-ink-mid mt-0.5">
                                {formatVencimentoCurto(signal)}
                            </p>
                        </div>
                    </div>

                    {/* Fluxo institucional (PUCK) */}
                    {hasPuckFlow && (
                        <div className="grid grid-cols-3 divide-x divide-dw-rule-soft text-center py-1.5 bg-[#FAFBFD]">
                            <div className="px-1" title="Z-score do fluxo (CMF) vs. média histórica do ativo">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Z-Fluxo</p>
                                <p
                                    className="font-mono font-bold mt-0.5"
                                    style={{
                                        color: signal.cmf_z != null && Math.abs(signal.cmf_z) >= 1.5
                                            ? '#047857'
                                            : 'var(--dw-ink-mid)',
                                    }}
                                >
                                    {signal.cmf_z != null ? (signal.cmf_z > 0 ? '+' : '') + fmtNum(signal.cmf_z, 1) : '—'}
                                </p>
                            </div>
                            <div className="px-1" title="Intensidade do fluxo vs. média do próprio ativo (cmf_norm)">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Intensidade</p>
                                <p className="font-mono font-bold text-dw-ink-mid mt-0.5">{fmtNum(signal.cmf_norm, 1)}</p>
                            </div>
                            <div className="px-1" title="Dias consecutivos de fluxo direcional (persistência)">
                                <p className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">Persistência</p>
                                <p className="font-mono font-bold text-dw-ink-mid mt-0.5">
                                    {signal.fluxo_persistencia_dias != null ? `${signal.fluxo_persistencia_dias}d` : '—'}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Executabilidade D-1 */}
                    {hasExec && (
                        <div className="px-2.5 py-2 space-y-1.5 bg-[#FAFBFD]">
                            <div className="flex items-center justify-between">
                                <span className="text-[9px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                                    Executabilidade
                                </span>
                                <span className="text-[9px] text-dw-ink-muted" title="Dados do fechamento do pregão anterior (D-1)">
                                    fech. anterior
                                </span>
                            </div>
                            <div className="grid grid-cols-4 gap-2 text-center">
                                <div>
                                    <p className="text-[9px] uppercase text-dw-ink-muted">OI</p>
                                    <p className="font-mono font-bold text-dw-ink-mid">
                                        {signal.oi != null ? signal.oi.toLocaleString('pt-BR') : '—'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[9px] uppercase text-dw-ink-muted">Bid/Ask</p>
                                    <p className="font-mono font-bold text-dw-ink-mid">
                                        {signal.bid != null || signal.ask != null
                                            ? `${fmtNum(signal.bid)} / ${fmtNum(signal.ask)}`
                                            : '—'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[9px] uppercase text-dw-ink-muted">Spread</p>
                                    <p className="font-mono font-bold text-dw-ink-mid">
                                        {signal.spread_pct != null ? `${fmtNum(signal.spread_pct, 1)}%` : '—'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[9px] uppercase text-dw-ink-muted">VXBR</p>
                                    <p className="font-mono font-bold" style={{ color: vxbrColor }}>
                                        {fmtNum(signal.vxbr, 1)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Sizing & divergência (linha discreta quando presentes) */}
                {(signal.sizing_sugerido_pct != null || signal.divergencia_premio_pct != null) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-0.5">
                        {signal.sizing_sugerido_pct != null && (
                            <span className="text-dw-ink-light">
                                Sizing sugerido:{' '}
                                <span className="font-mono font-bold text-dw-ink-mid">
                                    {signal.sizing_sugerido_pct.toFixed(1)}% do capital
                                </span>
                            </span>
                        )}
                        {signal.divergencia_premio_pct != null && (
                            <span
                                className={divergAlta ? 'font-semibold' : 'text-dw-ink-light'}
                                style={divergAlta ? { color: '#B45309' } : undefined}
                                title="Divergência entre prêmio real (D-1) e prêmio modelado (Black-Scholes)"
                            >
                                Divergência de prêmio:{' '}
                                <span className="font-mono font-bold">{signal.divergencia_premio_pct.toFixed(1)}%</span>
                                {divergAlta && ' ⚠'}
                            </span>
                        )}
                    </div>
                )}

                {/* ── 7. DETALHES EXPANDIDOS (Greeks + Anti-Ruído + Gatilhos) ── */}
                {expanded && signal.greeks && (
                    <div className="rounded-lg border border-dw-rule-soft bg-[#F8FAFC] p-3 space-y-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                            Detalhes Técnicos (Black-Scholes)
                        </p>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">Delta</p>
                                <p className="font-mono font-bold text-dw-ink">{signal.greeks.delta?.toFixed(3)}</p>
                            </div>
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">Theta/dia</p>
                                <p className="font-mono font-bold text-dw-ink">{signal.greeks.theta?.toFixed(4)}</p>
                            </div>
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">Vega</p>
                                <p className="font-mono font-bold text-dw-ink">{signal.greeks.vega?.toFixed(4)}</p>
                            </div>
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">Gamma</p>
                                <p className="font-mono font-bold text-dw-ink">{signal.greeks.gamma?.toFixed(4)}</p>
                            </div>
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">POP</p>
                                <p className="font-mono font-bold text-dw-ink">{(signal.greeks.prob_profit * 100)?.toFixed(0)}%</p>
                            </div>
                            <div>
                                <p className="text-[9px] uppercase text-dw-ink-muted">HV 20d</p>
                                <p className="font-mono font-bold text-dw-ink">{signal.hv_20d?.toFixed(1)}%</p>
                            </div>
                        </div>

                        {(signal.ker != null || signal.chop != null || signal.atr_stretch != null || signal.roc_10 != null) && (
                            <div className="pt-2 border-t border-dw-rule-soft grid grid-cols-4 gap-2 text-xs">
                                <div title="Kaufman Efficiency Ratio (0-1): <0.25 ruidoso, >0.50 direcional limpo">
                                    <p className="text-[9px] uppercase text-dw-ink-muted">KER</p>
                                    <p className="font-mono font-bold text-dw-ink">{fmtNum(signal.ker, 2)}</p>
                                </div>
                                <div title="Choppiness Index (0-100): >61.8 lateral/serrote, <38.2 tendência">
                                    <p className="text-[9px] uppercase text-dw-ink-muted">CHOP</p>
                                    <p className="font-mono font-bold text-dw-ink">{fmtNum(signal.chop, 1)}</p>
                                </div>
                                <div title="Distância da EMA21 em múltiplos de ATR (>2.5× = esticado)">
                                    <p className="text-[9px] uppercase text-dw-ink-muted">Estic. ATR</p>
                                    <p className="font-mono font-bold text-dw-ink">
                                        {signal.atr_stretch != null
                                            ? `${signal.atr_stretch > 0 ? '+' : ''}${fmtNum(signal.atr_stretch, 1)}×`
                                            : '—'}
                                    </p>
                                </div>
                                <div title="Rate of Change: variação percentual acumulada nos últimos 10 pregões">
                                    <p className="text-[9px] uppercase text-dw-ink-muted">ROC 10d</p>
                                    <p className="font-mono font-bold text-dw-ink">
                                        {signal.roc_10 != null
                                            ? `${signal.roc_10 > 0 ? '+' : ''}${fmtNum(signal.roc_10, 1)}%`
                                            : '—'}
                                    </p>
                                </div>
                            </div>
                        )}

                        {signal.score_ponderado != null && (
                            <div className="pt-2 border-t border-dw-rule-soft flex items-center justify-between text-xs">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted">
                                    Score ponderado (shadow)
                                </span>
                                <span className={`font-mono font-bold ${signal.ponderado_passou ? 'text-emerald-700' : 'text-dw-ink-muted'}`}>
                                    {signal.score_ponderado}/100 {signal.ponderado_passou ? '✓' : '—'}
                                </span>
                            </div>
                        )}
                        {signal.book_until && (
                            <p className="text-[11px] text-dw-ink-muted">Book válido até {signal.book_until}</p>
                        )}
                    </div>
                )}

                {expanded && signal.gatilhos?.length > 0 && (
                    <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 space-y-1.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-dw-blue">
                            Gatilhos Ativados ({signal.gatilhos.length})
                        </p>
                        <ul className="space-y-1">
                            {signal.gatilhos.map((g, i) => (
                                <li key={i} className="text-xs text-dw-ink-mid flex items-start gap-2">
                                    <span
                                        className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                                        style={{ background: accentColor }}
                                    />
                                    <span>{cleanTriggerText(g)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {expanded && signal.gatilhos_v2 && signal.gatilhos_v2.length > 0 && (
                    <div className="rounded-lg border border-dw-rule-soft bg-[#F8FAFC] p-3 space-y-1.5">
                        <p
                            className="text-[10px] font-semibold uppercase tracking-wider text-dw-ink-muted"
                            title="Gatilhos da matriz v2 e da Camada PUCK — em telemetria (não pontuam ainda)"
                        >
                            Gatilhos v2 / PUCK — shadow ({signal.gatilhos_v2.length})
                        </p>
                        <ul className="space-y-1">
                            {signal.gatilhos_v2.map((g, i) => (
                                <li key={i} className="text-xs text-dw-ink-light flex items-start gap-2">
                                    <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 bg-slate-400" />
                                    <span>{cleanTriggerText(g)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* ── 8. FOOTER TOGGLE ── */}
                <button
                    type="button"
                    className="mt-auto w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-dw-rule bg-white hover:bg-slate-50 text-xs font-semibold text-dw-ink-mid transition-colors"
                    onClick={(e) => {
                        e.stopPropagation()
                        setExpanded(!expanded)
                    }}
                >
                    {expanded ? (
                        <>
                            <ChevronUp className="w-3.5 h-3.5" /> Ocultar Detalhes
                        </>
                    ) : (
                        <>
                            <ChevronDown className="w-3.5 h-3.5" /> Ver Detalhes &amp; Greeks
                        </>
                    )}
                </button>
            </div>
        </article>
    )
}
