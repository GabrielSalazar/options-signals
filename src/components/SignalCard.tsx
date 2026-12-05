'use client'

import { useState } from 'react'
import { Moneyness, NivelQualidade, NivelVolatilidade, Signal } from '@/types/signals'
import { FILTRO_LABEL, PERFIS, descreverAvaliacao } from '@/lib/risk-profile'
import { classificarVolatilidade } from '@/lib/volatility-filter'

const fmtNum = (v: number | null | undefined, digits = 2): string =>
    v != null && Number.isFinite(v) ? v.toFixed(digits) : '—'

const LIQUIDEZ_BADGE: Record<'normal' | 'atencao' | 'bloquear', { label: string; bg: string; color: string }> = {
    normal: { label: 'Liquidez normal', bg: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    atencao: { label: 'Liquidez: atenção', bg: '#FFFBEB', color: 'var(--dw-yellow)' },
    bloquear: { label: 'Liquidez: bloqueado (shadow)', bg: 'var(--dw-red-soft)', color: 'var(--dw-red)' },
}

const CLASSE_BADGE: Record<'A' | 'B' | 'C', { bg: string; color: string }> = {
    A: { bg: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    B: { bg: 'var(--dw-blue-soft)', color: 'var(--dw-blue)' },
    C: { bg: 'var(--dw-bg-soft)', color: 'var(--dw-ink-muted)' },
}

const PERFIL_CHIP = {
    dentro: { background: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    fora: { background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-muted)' },
}

const MONEYNESS_BADGE: Record<Moneyness, { bg: string; color: string; title: string }> = {
    ITM: { bg: 'var(--dw-blue-soft)', color: 'var(--dw-blue)', title: 'Série dentro do dinheiro (ITM)' },
    ATM: { bg: '#FFFBEB', color: '#92400E', title: 'Série no dinheiro (ATM)' },
    OTM: { bg: 'var(--dw-bg-soft)', color: 'var(--dw-ink-muted)', title: 'Série fora do dinheiro (OTM)' },
}

const VOL_BADGE: Record<NivelVolatilidade, { bg: string; color: string }> = {
    BAIXISSIMA: { bg: '#ECFEFF', color: '#0E7490' },
    BAIXA: { bg: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    ALTA: { bg: '#FFFBEB', color: '#B45309' },
    ALTISSIMA: { bg: 'var(--dw-red-soft)', color: 'var(--dw-red)' },
}

const QUALIDADE_BADGE: Record<NivelQualidade, { label: string; bg: string; color: string }> = {
    ALTA: { label: 'Sinal limpo', bg: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    MEDIA: { label: 'Atenção', bg: '#FFFBEB', color: '#B45309' },
    BAIXA: { label: 'Ruidoso', bg: 'var(--dw-red-soft)', color: 'var(--dw-red)' },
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

function PerfilChips({ signal }: { signal: Signal }) {
    return (
        <>
            {PERFIS.map((perfil) => {
                const elegivel = signal.perfis_risco?.[perfil]?.elegivel === true
                const texto = `${FILTRO_LABEL[perfil]} ${elegivel ? '✓' : '✗'}`
                return (
                    <span
                        key={perfil}
                        className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                        style={elegivel ? PERFIL_CHIP.dentro : PERFIL_CHIP.fora}
                        title={descreverAvaliacao(signal, perfil)}
                    >
                        {texto}
                    </span>
                )
            })}
        </>
    )
}

export default function SignalCard({ signal }: { signal: Signal }) {
    const [expanded, setExpanded] = useState(false)
    const isCall = signal.tipo_sinal === 'CALL'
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
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    
    // Fallback: se score_ponderado não existir, escala o score técnico antigo (que era de ~0 a 10)
    const confidenceScore = signal.score_ponderado ?? (signal.score * 10 || 0);

    return (
        <div
            className="card cursor-pointer"
            style={{
                borderLeft: `3px solid ${isCall ? 'var(--dw-green)' : 'var(--dw-red)'}`,
                gap: '12px',
            }}
            onClick={() => setExpanded(!expanded)}
        >
            {/* Header */}
            <div className="flex items-start justify-between">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <span className="font-serif text-lg font-bold text-dw-ink">{signal.ticker}</span>
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{
                                background: isCall ? 'var(--dw-green-soft)' : 'var(--dw-red-soft)',
                                color: isCall ? 'var(--dw-green)' : 'var(--dw-red)',
                            }}
                        >
                            {signal.tipo_sinal}
                        </span>
                        {signal.moneyness && MONEYNESS_BADGE[signal.moneyness] && (
                            <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                                style={{
                                    background: MONEYNESS_BADGE[signal.moneyness].bg,
                                    color: MONEYNESS_BADGE[signal.moneyness].color,
                                }}
                                title={MONEYNESS_BADGE[signal.moneyness].title}
                            >
                                {signal.moneyness}
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-dw-ink-muted">{signal.nome}</p>
                </div>
                <div className="text-right">
                    <span className="label">Score</span>
                    <div className="font-mono font-bold text-dw-ink text-lg">{confidenceScore}<span className="text-dw-ink-muted text-sm">/100</span></div>
                </div>
            </div>

            {/* Badges: evento, qualidade anti-ruído, MTF, squeeze, volatilidade, classe, liquidez, vetos, perfis */}
            {(signal.evento_label || qualidade || signal.mtf_alinhado != null || signal.squeeze_on || signal.squeeze_release || vetos.length > 0 || classe || volInfo || liquidez || signal.absorcao || signal.perfis_risco) && (
                <div className="flex flex-wrap items-center gap-2">
                    {qualidade && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: QUALIDADE_BADGE[qualidade.nivel].bg, color: QUALIDADE_BADGE[qualidade.nivel].color }}
                            title={[
                                qualidade.alertas.length > 0 ? `Alertas: ${qualidade.alertas.join('; ')}` : 'Sem alertas de ruído',
                                qualidade.confirmacoes.length > 0 ? `Confirmações: ${qualidade.confirmacoes.join('; ')}` : '',
                            ].filter(Boolean).join(' · ')}
                        >
                            {QUALIDADE_BADGE[qualidade.nivel].label}
                            {qualidade.alertas.length > 0 ? ` (${qualidade.alertas.length})` : ''}
                        </span>
                    )}
                    {signal.mtf_alinhado != null && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={
                                signal.mtf_alinhado
                                    ? { background: 'var(--dw-green-soft)', color: 'var(--dw-green)' }
                                    : { background: 'var(--dw-red-soft)', color: 'var(--dw-red)' }
                            }
                            title={`Tendência semanal (MTF): ${signal.mtf_tendencia ?? '—'} — ${signal.mtf_alinhado ? 'a favor do sinal' : 'contra o sinal'}`}
                        >
                            Semanal {signal.mtf_alinhado ? '✓' : '✗'}
                        </span>
                    )}
                    {(signal.squeeze_release || signal.squeeze_on) && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: '#EEF2FF', color: '#4338CA' }}
                            title={
                                signal.squeeze_release
                                    ? 'TTM Squeeze disparado: Bollinger rompeu para fora do Keltner após compressão'
                                    : 'TTM Squeeze ativo: bandas de Bollinger comprimidas dentro do Keltner'
                            }
                        >
                            {signal.squeeze_release ? '⚡ Squeeze' : 'Squeeze ON'}
                        </span>
                    )}
                    {vetos.length > 0 && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: 'var(--dw-red-soft)', color: 'var(--dw-red)' }}
                            title={`Vetos técnicos: ${vetos.map((v) => v.motivo).join('; ')}`}
                        >
                            ⚠ {vetos.length} {vetos.length === 1 ? 'veto' : 'vetos'}
                        </span>
                    )}
                    {signal.setup_operacional_label && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-mid)', border: '1px solid var(--dw-rule)' }}
                            title={`Racional do sinal: ${signal.setup_operacional_label}`}
                        >
                            {signal.setup_operacional_label}
                        </span>
                    )}
                    {signal.alerta_rolagem && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid var(--dw-yellow)' }}
                            title="DTE abaixo de 12 pregões — aceleração de Theta; avaliar rolagem para o próximo vencimento mensal"
                        >
                            ⏳ Rolar (DTE &lt; 12)
                        </span>
                    )}
                    {signal.evento_label && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid var(--dw-yellow)' }}
                            title={`Evento no dia: ${signal.evento_label}`}
                        >
                            ⚠ {signal.evento_label}
                        </span>
                    )}
                    {volInfo && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: VOL_BADGE[volInfo.nivel].bg, color: VOL_BADGE[volInfo.nivel].color }}
                            title={volInfo.tooltip}
                        >
                            Vol: {volInfo.label}{volInfo.volPct != null ? ` (${volInfo.volPct.toFixed(0)}%)` : ''}
                        </span>
                    )}
                    {classe && signal.classe_v2 && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: classe.bg, color: classe.color }}
                            title={signal.razoes_downgrade_classe?.length
                                ? `Notas de classe: ${signal.razoes_downgrade_classe.join('; ')}`
                                : 'Classe de emissão v2 (shadow)'}
                        >
                            Classe {signal.classe_v2}
                        </span>
                    )}
                    {liquidez && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: liquidez.bg, color: liquidez.color }}
                            title={signal.filtro_liquidez_motivo ?? 'Filtro informativo (shadow) — não bloqueia o sinal'}
                        >
                            {liquidez.label}
                        </span>
                    )}
                    {signal.absorcao && (
                        <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                            style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid var(--dw-yellow)' }}
                            title="Rompimento do HC testado e rejeitado com fluxo neutro (telemetria shadow)"
                        >
                            Absorção HC
                        </span>
                    )}
                    {signal.perfis_risco && <PerfilChips signal={signal} />}
                </div>
            )}

            {/* Preços */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-dw-rule-soft">
                <div>
                    <p className="label">Preço Ação</p>
                    <p className="font-mono font-bold text-dw-ink-mid">R$ {signal.preco_acao?.toFixed(2)}</p>
                </div>
                <div>
                    <p className="label">{formatStrikeLabel(signal)}</p>
                    <p className="font-mono font-bold text-dw-ink-mid">R$ {signal.strike_ref?.toFixed(2)}</p>
                </div>
            </div>

            {/* Entrada / Alvos */}
            <div className="bg-dw-bg-soft rounded-lg p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <p className="label">Zona de Entrada</p>
                        <p className="font-mono font-semibold text-dw-ink">
                            R$ {signal.entrada_min?.toFixed(2)} – {signal.entrada_max?.toFixed(2)}
                        </p>
                    </div>
                    {signal.premio_pct_spot != null && (
                        <div className="text-right" title="Custo do prêmio em relação ao preço da ação (ATM/ITM costuma ficar entre 6% e 12%)">
                            <p className="label">Prêmio / Ação</p>
                            <p className="font-mono text-xs font-bold text-dw-ink-mid">{signal.premio_pct_spot.toFixed(1)}%</p>
                        </div>
                    )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-dw-rule-soft">
                    <div>
                        <p className="label">Alvo 1</p>
                        <p className="font-mono font-bold text-dw-green">R$ {signal.alvo1?.toFixed(2)}</p>
                        <p className="text-dw-ink-muted mt-0.5">R/R {signal.rr_alvo1?.toFixed(1)}x</p>
                    </div>
                    <div>
                        <p className="label">Alvo 2</p>
                        <p className="font-mono font-bold text-dw-green">R$ {signal.alvo2?.toFixed(2)}</p>
                        <p className="text-dw-ink-muted mt-0.5">R/R {signal.rr_alvo2?.toFixed(1)}x</p>
                    </div>
                    <div>
                        <p className="label">Stop</p>
                        <p className="font-mono font-bold text-dw-red">R$ {signal.stop?.toFixed(2)}</p>
                        <p className="text-dw-ink-muted mt-0.5">
                            {signal.stop_pct != null ? `${signal.stop_pct.toFixed(0)}%` : '-43%'}
                        </p>
                    </div>
                </div>
                {signal.plano_gestao && (
                    <p className="text-[10px] text-dw-ink-muted pt-1 border-t border-dw-rule-soft">
                        {signal.plano_gestao}
                    </p>
                )}
            </div>

            {/* Níveis no ativo subjacente (PUCK — gestão pela tese, não pela opção) */}
            {signal.ativo_stop != null && (
                <div className="bg-dw-bg-soft rounded-lg p-3 space-y-1">
                    <p className="label">Níveis no ativo (ATR)</p>
                    <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                        <div>
                            <span className="text-dw-ink-muted">Stop</span>
                            <p className="font-semibold" style={{ color: 'var(--dw-red)' }}>R$ {fmtNum(signal.ativo_stop)}</p>
                        </div>
                        <div>
                            <span className="text-dw-ink-muted">TP1 (50%)</span>
                            <p className="font-semibold text-dw-ink">R$ {fmtNum(signal.ativo_tp1)}</p>
                        </div>
                        <div>
                            <span className="text-dw-ink-muted">TP2 (100%)</span>
                            <p className="font-semibold text-dw-ink">R$ {fmtNum(signal.ativo_tp2)}</p>
                        </div>
                    </div>
                    <p className="text-[10px] text-dw-ink-muted">
                        Gestão pelo ativo: no TP1 realizar 50% e mover o stop para a entrada
                        (R$ {fmtNum(signal.ativo_entrada)}); zerar se o ativo fechar além do stop.
                    </p>
                </div>
            )}

            {/* Fluxo institucional (PUCK — shadow) */}
            {(signal.cmf_z != null || signal.cmf_norm != null || signal.fluxo_persistencia_dias != null) && (
                <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-dw-bg-soft rounded p-2 text-center" title="Z-score do fluxo (CMF) vs. média histórica do ativo — quão institucional é o fluxo atual">
                        <p className="label">Z-Fluxo</p>
                        <p className="font-mono font-bold" style={{ color: signal.cmf_z != null && Math.abs(signal.cmf_z) >= 1.5 ? 'var(--dw-green)' : 'var(--dw-ink-mid)' }}>
                            {signal.cmf_z != null ? (signal.cmf_z > 0 ? '+' : '') + fmtNum(signal.cmf_z, 1) : '—'}
                        </p>
                    </div>
                    <div className="bg-dw-bg-soft rounded p-2 text-center" title="Intensidade do fluxo vs. média do próprio ativo (cmf_norm)">
                        <p className="label">Intensidade</p>
                        <p className="font-mono font-bold text-dw-ink-mid">{fmtNum(signal.cmf_norm, 1)}</p>
                    </div>
                    <div className="bg-dw-bg-soft rounded p-2 text-center" title="Dias consecutivos de fluxo direcional (persistência)">
                        <p className="label">Persistência</p>
                        <p className="font-mono font-bold text-dw-ink-mid">
                            {signal.fluxo_persistencia_dias != null ? `${signal.fluxo_persistencia_dias}d` : '—'}
                        </p>
                    </div>
                </div>
            )}

            {/* Indicadores */}
            <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                    { label: 'Stoch %K', value: signal.stoch_k?.toFixed(1) ?? '—' },
                    { label: 'RSI', value: signal.rsi?.toFixed(1) ?? '—' },
                    { label: 'Vol Ratio', value: signal.vol_ratio != null ? `${signal.vol_ratio.toFixed(1)}x` : '—' },
                ].map(({ label, value }) => (
                    <div key={label} className="bg-dw-bg-soft rounded p-2 text-center">
                        <p className="label">{label}</p>
                        <p className="font-mono font-bold text-dw-ink-mid">{value}</p>
                    </div>
                ))}
            </div>

            {/* Executabilidade (dados D-1 da B3) */}
            {(signal.oi != null || signal.bid != null || signal.ask != null || signal.spread_pct != null || signal.vxbr != null) && (
                <div className="bg-dw-bg-soft rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="label">Executabilidade</p>
                        <span className="text-[10px] text-dw-ink-muted" title="Dados do fechamento do pregão anterior (D-1)">fech. anterior</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-xs">
                        <div>
                            <p className="label">OI</p>
                            <p className="font-mono font-bold text-dw-ink-mid">
                                {signal.oi != null ? signal.oi.toLocaleString('pt-BR') : '—'}
                            </p>
                        </div>
                        <div>
                            <p className="label">Bid/Ask</p>
                            <p className="font-mono font-bold text-dw-ink-mid">
                                {signal.bid != null || signal.ask != null
                                    ? `${fmtNum(signal.bid)} / ${fmtNum(signal.ask)}`
                                    : '—'}
                            </p>
                        </div>
                        <div>
                            <p className="label">Spread</p>
                            <p className="font-mono font-bold text-dw-ink-mid">
                                {signal.spread_pct != null ? `${fmtNum(signal.spread_pct, 1)}%` : '—'}
                            </p>
                        </div>
                        <div>
                            <p className="label">VXBR</p>
                            <p className="font-mono font-bold" style={{ color: vxbrColor }}>
                                {fmtNum(signal.vxbr, 1)}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Sizing sugerido & divergência de prêmio (informativos) */}
            {(signal.sizing_sugerido_pct != null || signal.divergencia_premio_pct != null) && (
                <div className="text-xs space-y-1">
                    {signal.sizing_sugerido_pct != null && (
                        <p className="text-dw-ink-mid">
                            Sizing sugerido: <span className="font-mono font-bold">{signal.sizing_sugerido_pct.toFixed(1)}% do capital</span>
                            <span className="text-dw-ink-muted"> (informativo)</span>
                        </p>
                    )}
                    {signal.divergencia_premio_pct != null && (
                        <p
                            className={divergAlta ? 'font-semibold' : 'text-dw-ink-mid'}
                            style={divergAlta ? { color: 'var(--dw-yellow)' } : undefined}
                            title="Divergência entre prêmio real (D-1) e prêmio modelado (Black-Scholes)"
                        >
                            Divergência de prêmio: <span className="font-mono font-bold">{signal.divergencia_premio_pct.toFixed(1)}%</span>
                            {divergAlta && ' ⚠'}
                        </p>
                    )}
                </div>
            )}

            {/* Breakeven & Expected Move (viabilidade estatística até o vencimento) */}
            {signal.breakeven_preco != null && (
                <div
                    className="bg-dw-bg-soft rounded-lg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                    title="Preço de equilíbrio no vencimento comparado ao movimento esperado de 1 desvio-padrão implícito pela IV"
                >
                    <span className="text-dw-ink-muted">
                        Breakeven: <span className="font-mono font-bold text-dw-ink">R$ {fmtNum(signal.breakeven_preco)}</span>
                        {signal.breakeven_dist_pct != null && (
                            <span className="font-mono"> ({signal.breakeven_dist_pct > 0 ? '+' : ''}{signal.breakeven_dist_pct.toFixed(1)}%)</span>
                        )}
                    </span>
                    {signal.expected_move_pct != null && (
                        <span
                            className={`font-mono ${beImprovavel ? 'font-bold' : 'text-dw-ink-mid'}`}
                            style={beImprovavel ? { color: 'var(--dw-red)' } : undefined}
                        >
                            EM ±{signal.expected_move_pct.toFixed(1)}%
                            {signal.breakeven_em_sigmas != null && ` · ${signal.breakeven_em_sigmas.toFixed(1)}σ`}
                            {beImprovavel && ' ⚠'}
                        </span>
                    )}
                </div>
            )}

            {/* DTE & Vencimento */}
            <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-dw-bg-soft rounded p-2">
                    <p className="label">DTE</p>
                    <p className="font-mono font-bold text-dw-ink-mid">{signal.dte} dias úteis</p>
                </div>
                <div className="bg-dw-bg-soft rounded p-2">
                    <p className="label">Vencimento</p>
                    <p className="font-mono font-bold text-dw-ink-mid">
                        {signal.mes_venc ? meses[signal.mes_venc - 1] : '—'}/{signal.ano_venc ? String(signal.ano_venc).slice(-2) : '—'}
                    </p>
                </div>
            </div>

            {/* Greeks (expandido) */}
            {expanded && signal.greeks && (
                <div className="bg-dw-bg-soft border border-dw-rule-soft rounded-lg p-3 space-y-2">
                    <p className="label">Detalhes Técnicos (Black-Scholes)</p>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                            <p className="label">Delta</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{signal.greeks.delta?.toFixed(3)}</p>
                        </div>
                        <div>
                            <p className="label">Theta/dia</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{signal.greeks.theta?.toFixed(4)}</p>
                        </div>
                        <div>
                            <p className="label">Vega</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{signal.greeks.vega?.toFixed(4)}</p>
                        </div>
                        <div>
                            <p className="label">Gamma</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{signal.greeks.gamma?.toFixed(4)}</p>
                        </div>
                        <div>
                            <p className="label">POP</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{(signal.greeks.prob_profit * 100)?.toFixed(0)}%</p>
                        </div>
                        <div>
                            <p className="label">HV 20d</p>
                            <p className="font-mono font-bold text-dw-ink-mid">{signal.hv_20d?.toFixed(1)}%</p>
                        </div>
                    </div>
                    {signal.score_ponderado != null && (
                        <div className="pt-2 border-t border-dw-rule-soft flex items-center justify-between text-xs">
                            <span className="label">Score ponderado (shadow)</span>
                            <span className={`font-mono font-bold ${signal.ponderado_passou ? 'text-dw-green' : 'text-dw-ink-muted'}`}>
                                {signal.score_ponderado}/100 {signal.ponderado_passou ? '✓' : '—'}
                            </span>
                        </div>
                    )}
                    {(signal.ker != null || signal.chop != null || signal.atr_stretch != null) && (
                        <div className="pt-2 border-t border-dw-rule-soft grid grid-cols-3 gap-2 text-xs">
                            <div title="Kaufman Efficiency Ratio (0-1): <0.25 ruidoso, >0.50 direcional limpo">
                                <p className="label">KER</p>
                                <p className="font-mono font-bold text-dw-ink-mid">{fmtNum(signal.ker, 2)}</p>
                            </div>
                            <div title="Choppiness Index (0-100): >61.8 lateral/serrote, <38.2 tendência">
                                <p className="label">CHOP</p>
                                <p className="font-mono font-bold text-dw-ink-mid">{fmtNum(signal.chop, 1)}</p>
                            </div>
                            <div title="Distância da EMA21 em múltiplos de ATR (>2.5× = esticado)">
                                <p className="label">Estic. ATR</p>
                                <p className="font-mono font-bold text-dw-ink-mid">
                                    {signal.atr_stretch != null ? `${signal.atr_stretch > 0 ? '+' : ''}${fmtNum(signal.atr_stretch, 1)}×` : '—'}
                                </p>
                            </div>
                        </div>
                    )}
                    {signal.book_until && (
                        <p className="text-xs text-dw-ink-muted">Book válido até {signal.book_until}</p>
                    )}
                </div>
            )}

            {/* Gatilhos (expandido) */}
            {expanded && signal.gatilhos?.length > 0 && (
                <div className="bg-dw-blue-soft border border-dw-rule rounded-lg p-3 space-y-2">
                    <p className="label text-dw-blue">Gatilhos Ativados ({signal.gatilhos.length})</p>
                    <ul className="space-y-1">
                        {signal.gatilhos.map((g, i) => (
                            <li key={i} className="text-xs text-dw-ink-mid flex items-start gap-2">
                                <span className="text-dw-blue mt-0.5">•</span>
                                <span>{g}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Gatilhos v2 / PUCK — shadow (expandido) */}
            {expanded && signal.gatilhos_v2 && signal.gatilhos_v2.length > 0 && (
                <div className="bg-dw-bg-soft border border-dw-rule-soft rounded-lg p-3 space-y-2">
                    <p className="label text-dw-ink-muted" title="Gatilhos da matriz v2 e da Camada PUCK — em telemetria (não pontuam ainda)">
                        Gatilhos v2 / PUCK — shadow ({signal.gatilhos_v2.length})
                    </p>
                    <ul className="space-y-1">
                        {signal.gatilhos_v2.map((g, i) => (
                            <li key={i} className="text-xs text-dw-ink-muted flex items-start gap-2">
                                <span className="mt-0.5">◦</span>
                                <span>{g}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Toggle */}
            <button
                className="btn-secondary w-full justify-center text-xs"
                onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
            >
                {expanded ? '▼ Ocultar Detalhes' : '▶ Ver Detalhes & Greeks'}
            </button>
        </div>
    )
}
