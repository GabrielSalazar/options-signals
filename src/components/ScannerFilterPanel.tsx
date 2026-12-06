'use client';

import React, { useMemo, useState } from 'react';
import {
    Activity,
    Calendar,
    ChevronDown,
    ChevronUp,
    Compass,
    Gauge,
    Layers,
    RotateCcw,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    TrendingUp,
    UserCheck,
} from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import type { SetupOperacional, Signal, TipoVencimento } from '@/types/signals';
import { FILTROS_PERFIL, FILTRO_LABEL, type FiltroPerfil } from '@/lib/risk-profile';
import { MONEYNESS_OPCOES, type FiltroMoneyness } from '@/components/MoneynessSelector';
import {
    FILTROS_VOLATILIDADE,
    VOLATILIDADE_LABEL,
    type FiltroVolatilidade,
} from '@/lib/volatility-filter';
import { PRESETS_ESTRATEGIA, type PresetEstrategia } from '@/lib/scanner-presets';

export type FiltroDirecao = 'TODAS' | 'CALL' | 'PUT';
export type FiltroSetup = 'TODOS' | SetupOperacional;
export type FiltroTipoVencimento = 'TODOS' | TipoVencimento;

export interface ScannerFiltersState {
    preset: PresetEstrategia;
    direcao: FiltroDirecao;
    tipoVencimento: FiltroTipoVencimento;
    vencimentoData: string; // '' = todas as datas
    moneyness: FiltroMoneyness;
    volatilidade: FiltroVolatilidade;
    filtroSetup: FiltroSetup;
    perfil: FiltroPerfil;
    apenasSemRuido: boolean;
    apenasSemVetos: boolean;
    apenasSemanalAlinhado: boolean;
    apenasRsIbov: boolean;
    apenasSqueeze: boolean;
    filtroTicker: string;
    // Filtros avançados numéricos
    minScore: number;
    minDTE: number | null;
    maxDTE: number | null;
    minDelta: number | null;
    maxDelta: number | null;
    minVolumeK: number; // em milhares de ações/dia (vol_media_20 / 1000)
    maxPremio: number | null; // prêmio máximo da opção em R$
}

export const DEFAULT_SCANNER_FILTERS: ScannerFiltersState = {
    preset: 'TODOS',
    direcao: 'TODAS',
    tipoVencimento: 'TODOS',
    vencimentoData: '',
    moneyness: 'TODAS',
    volatilidade: 'TODAS',
    filtroSetup: 'TODOS',
    perfil: 'TODOS',
    apenasSemRuido: false,
    apenasSemVetos: false,
    apenasSemanalAlinhado: false,
    apenasRsIbov: false,
    apenasSqueeze: false,
    filtroTicker: '',
    minScore: 0,
    minDTE: null,
    maxDTE: null,
    minDelta: null,
    maxDelta: null,
    minVolumeK: 0,
    maxPremio: null,
};

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const SETUP_FILTER_OPTIONS: { id: FiltroSetup; label: string; title: string }[] = [
    { id: 'TODOS', label: 'Todos', title: 'Exibe todos os tipos de setup' },
    { id: 'ROMPIMENTO_DONCHIAN', label: 'Rompimento 20D', title: 'Rompimento confirmado da máxima/mínima de 20 pregões (Donchian + Volume + ADX)' },
    { id: 'PULLBACK_TENDENCIA', label: 'Pullback', title: 'Reteste na EMA21 em tendência alinhada (EMA9/21/50 + SuperTrend)' },
    { id: 'TENDENCIA_ESTRUTURAL', label: 'Tendência Estrutural', title: 'Impulso direcional acima/abaixo de EMA9/21/50/200 + SuperTrend + OBV' },
    { id: 'EXPLOSAO_SQUEEZE', label: 'Squeeze', title: 'Disparo de TTM Squeeze (expansão de volatilidade)' },
    { id: 'REVERSAO_EXAUSTAO', label: 'Reversão', title: 'Reversão de exaustão (RSI/Stoch extremo ou esticamento ATR)' },
    { id: 'MOMENTUM_CONTINUACAO', label: 'Momentum', title: 'Continuação de momentum / confluência clássica' },
];

const VOL_ACTIVE_STYLE: Record<FiltroVolatilidade, { background: string; color: string; borderColor: string }> = {
    TODAS: { background: 'var(--dw-blue)', color: '#fff', borderColor: 'var(--dw-blue)' },
    BAIXISSIMA: { background: '#0E7490', color: '#fff', borderColor: '#0E7490' },
    BAIXA: { background: '#047857', color: '#fff', borderColor: '#047857' },
    ALTA: { background: '#B45309', color: '#fff', borderColor: '#B45309' },
    ALTISSIMA: { background: '#B91C1C', color: '#fff', borderColor: '#B91C1C' },
};

export function getSignalVencimentoKey(signal: Signal): string {
    if (signal.vencimento_data && /^\d{4}-\d{2}-\d{2}$/.test(signal.vencimento_data)) {
        return signal.vencimento_data;
    }
    if (signal.ano_venc && signal.mes_venc) {
        return `${signal.ano_venc}-${String(signal.mes_venc).padStart(2, '0')}`;
    }
    return '';
}

function formatVencimentoChip(key: string): string {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
        const [, mStr, dStr] = key.split('-');
        const mesLabel = MESES[parseInt(mStr, 10) - 1] ?? mStr;
        return `${dStr}/${mesLabel}`;
    }
    if (/^\d{4}-\d{2}$/.test(key)) {
        const [yStr, mStr] = key.split('-');
        const mesLabel = MESES[parseInt(mStr, 10) - 1] ?? mStr;
        return `${mesLabel}/${yStr.slice(-2)}`;
    }
    return key;
}

function formatVolumeAcoes(volK: number): string {
    if (volK <= 0) return 'Sem mínimo';
    if (volK >= 1000) return `≥ ${(volK / 1000).toFixed(1).replace('.0', '')}M ações/dia`;
    return `≥ ${volK}k ações/dia`;
}

function parseOptionalNumber(raw: string): number | null {
    if (raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

export function contarFiltrosAvancadosAtivos(f: ScannerFiltersState): number {
    let n = 0;
    if (f.minScore > 0) n += 1;
    if (f.minDTE != null || f.maxDTE != null) n += 1;
    if (f.minDelta != null || f.maxDelta != null) n += 1;
    if (f.minVolumeK > 0) n += 1;
    if (f.maxPremio != null) n += 1;
    return n;
}

export function contarFiltrosAtivos(f: ScannerFiltersState): number {
    let n = contarFiltrosAvancadosAtivos(f);
    if (f.preset !== 'TODOS') n += 1;
    if (f.direcao !== 'TODAS') n += 1;
    if (f.tipoVencimento !== 'TODOS') n += 1;
    if (f.vencimentoData !== '') n += 1;
    if (f.moneyness !== 'TODAS') n += 1;
    if (f.volatilidade !== 'TODAS') n += 1;
    if (f.filtroSetup !== 'TODOS') n += 1;
    if (f.perfil !== 'TODOS') n += 1;
    if (f.apenasSemRuido) n += 1;
    if (f.apenasSemVetos) n += 1;
    if (f.apenasSemanalAlinhado) n += 1;
    if (f.apenasRsIbov) n += 1;
    if (f.apenasSqueeze) n += 1;
    if (f.filtroTicker.trim() !== '') n += 1;
    return n;
}

interface FilterSectionProps {
    icon: React.ReactNode;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    className?: string;
}

function FilterSection({ icon, title, subtitle, children, className = '' }: FilterSectionProps) {
    return (
        <div
            className={`rounded-lg border border-dw-rule-soft bg-[#FAFBFD] p-3 flex flex-col gap-2 ${className}`}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                    <span className="text-dw-blue">{icon}</span>
                    {title}
                </span>
                {subtitle && (
                    <span className="text-[10px] text-dw-ink">{subtitle}</span>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">{children}</div>
        </div>
    );
}

interface Props {
    results: Signal[];
    visiveisCount: number;
    ativosUnicos: number;
    searchedTicker: string;
    lastScanLabel: string | null;
    loading: boolean;
    isBatchScan: boolean;
    filters: ScannerFiltersState;
    onChange: <K extends keyof ScannerFiltersState>(key: K, value: ScannerFiltersState[K]) => void;
    onPatch: (patch: Partial<ScannerFiltersState>) => void;
    onReset: () => void;
}

export default function ScannerFilterPanel({
    results,
    visiveisCount,
    ativosUnicos,
    searchedTicker,
    lastScanLabel,
    loading,
    isBatchScan,
    filters,
    onChange,
    onPatch,
    onReset,
}: Props) {
    const [showAdvanced, setShowAdvanced] = useState(false);

    const vencimentosDisponiveis = useMemo(() => {
        const map = new Map<
            string,
            { key: string; label: string; tipo: TipoVencimento; codigoSemana: string; dte: number; count: number }
        >();
        for (const s of results) {
            const key = getSignalVencimentoKey(s);
            if (!key) continue;
            const tipo: TipoVencimento = s.tipo_vencimento === 'SEMANAL' ? 'SEMANAL' : 'MENSAL';
            const existing = map.get(key);
            if (existing) {
                existing.count += 1;
            } else {
                map.set(key, {
                    key,
                    label: formatVencimentoChip(key),
                    tipo,
                    codigoSemana: s.codigo_semana ?? '',
                    dte: s.dte,
                    count: 1,
                });
            }
        }
        return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
    }, [results]);

    const qtdSemanais = useMemo(
        () => results.filter((s) => s.tipo_vencimento === 'SEMANAL').length,
        [results]
    );
    const qtdMensais = useMemo(
        () => results.filter((s) => (s.tipo_vencimento ?? 'MENSAL') === 'MENSAL').length,
        [results]
    );

    const filtrosAtivos = contarFiltrosAtivos(filters);
    const avancadosAtivos = contarFiltrosAvancadosAtivos(filters);
    const ocultos = results.length - visiveisCount;

    const pillBase =
        'text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors cursor-pointer';
    const pillIdle = {
        background: '#FFFFFF',
        color: 'var(--dw-ink)',
        borderColor: 'var(--dw-rule)',
    };
    const pillBlue = {
        background: 'var(--dw-blue)',
        color: '#FFFFFF',
        borderColor: 'var(--dw-blue)',
    };

    return (
        <section
            aria-label="Painel de filtros do scanner"
            className="rounded-xl bg-white border border-dw-rule shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden"
        >
            {/* ── Cabeçalho: Resumo + Busca + Limpar ── */}
            <div className="px-4 py-3 border-b border-dw-rule-soft bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex items-center gap-2 text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 text-xs font-bold">
                        <Activity className="w-3.5 h-3.5" />
                        <span>
                            {visiveisCount} de {results.length} {results.length === 1 ? 'série' : 'séries'}
                        </span>
                        {ativosUnicos > 0 && (
                            <span className="font-normal text-emerald-700">
                                ({ativosUnicos} {ativosUnicos === 1 ? 'ativo' : 'ativos'})
                            </span>
                        )}
                        {searchedTicker && (
                            <span className="font-normal text-emerald-700">· {searchedTicker}</span>
                        )}
                        {loading && isBatchScan && (
                            <span className="font-normal text-emerald-700">· scan em andamento...</span>
                        )}
                    </div>
                    {lastScanLabel && !loading && (
                        <span className="text-[11px] text-dw-ink">
                            Em memória desde {lastScanLabel} · filtros instantâneos
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-dw-ink absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            value={filters.filtroTicker}
                            onChange={(e) => onChange('filtroTicker', e.target.value.toUpperCase())}
                            placeholder="Buscar ticker, empresa ou série..."
                            aria-label="Buscar nos resultados"
                            className="h-8 w-60 sm:w-64 bg-white border border-dw-rule rounded-md pl-8 pr-2.5 font-mono text-xs uppercase text-dw-ink placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-dw-blue"
                        />
                    </div>

                    {filtrosAtivos > 0 && (
                        <button
                            type="button"
                            onClick={onReset}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-blue-200 bg-blue-50 text-xs font-semibold text-dw-blue hover:bg-blue-100 transition-colors"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Limpar filtros ({filtrosAtivos})
                        </button>
                    )}
                </div>
            </div>

            {/* ── Corpo: Blocos de Filtros em Grid Estruturado ── */}
            <div className="p-4 space-y-3">
                {/* 1. VENCIMENTO (full-width: Tipo + Datas reais Semanais/Mensais) */}
                <FilterSection
                    icon={<Calendar className="w-3.5 h-3.5" />}
                    title="Vencimento"
                    subtitle={
                        vencimentosDisponiveis.length > 0
                            ? `${vencimentosDisponiveis.length} vencimento(s) disponíveis`
                            : undefined
                    }
                >
                    <div role="group" aria-label="Tipo de vencimento" className="inline-flex items-center gap-1">
                        {(
                            [
                                { id: 'TODOS', label: 'Todos' },
                                { id: 'SEMANAL', label: `Semanais (${qtdSemanais})` },
                                { id: 'MENSAL', label: `Mensais (${qtdMensais})` },
                            ] as const
                        ).map((op) => {
                            const ativo = filters.tipoVencimento === op.id;
                            const isWeekly = op.id === 'SEMANAL';
                            return (
                                <button
                                    key={op.id}
                                    type="button"
                                    aria-pressed={ativo}
                                    onClick={() => {
                                        onPatch({
                                            tipoVencimento: op.id,
                                            vencimentoData: '',
                                        });
                                    }}
                                    className={pillBase}
                                    style={
                                        ativo
                                            ? isWeekly
                                                ? { background: '#6D28D9', color: '#fff', borderColor: '#6D28D9' }
                                                : pillBlue
                                            : pillIdle
                                    }
                                >
                                    {op.label}
                                </button>
                            );
                        })}
                    </div>

                    {vencimentosDisponiveis.length > 0 && (
                        <>
                            <span className="h-4 w-px bg-dw-rule mx-1 hidden sm:inline-block" aria-hidden="true" />
                            <div role="group" aria-label="Data de vencimento" className="flex flex-wrap items-center gap-1.5">
                                {vencimentosDisponiveis
                                    .filter(
                                        (v) =>
                                            filters.tipoVencimento === 'TODOS' ||
                                            v.tipo === filters.tipoVencimento
                                    )
                                    .map((v) => {
                                        const ativo = filters.vencimentoData === v.key;
                                        const isSemanal = v.tipo === 'SEMANAL';
                                        return (
                                            <button
                                                key={v.key}
                                                type="button"
                                                aria-pressed={ativo}
                                                title={`${isSemanal ? `Semanal${v.codigoSemana ? ` ${v.codigoSemana}` : ''}` : 'Mensal (3ª sexta B3)'} · ${v.dte} pregões · ${v.count} série(s)`}
                                                onClick={() =>
                                                    onChange('vencimentoData', ativo ? '' : v.key)
                                                }
                                                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors cursor-pointer"
                                                style={
                                                    ativo
                                                        ? isSemanal
                                                            ? { background: '#6D28D9', color: '#fff', borderColor: '#6D28D9' }
                                                            : pillBlue
                                                        : isSemanal
                                                            ? { background: '#F5F3FF', color: '#6D28D9', borderColor: '#DDD6FE' }
                                                            : { background: '#F0F9FF', color: '#0369A1', borderColor: '#BAE6FD' }
                                                }
                                            >
                                                <span>{v.label}</span>
                                                <span className="text-[10px] opacity-80">
                                                    {isSemanal ? (v.codigoSemana || 'Sem') : 'Men'} · {v.dte}d
                                                </span>
                                            </button>
                                        );
                                    })}
                            </div>
                        </>
                    )}
                </FilterSection>

                {/* 2. Grid principal (2 colunas): Estratégia | Direção | Moneyness | Volatilidade | Tendência & Setup | Perfil do Investidor */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* ESTRATÉGIA */}
                    <FilterSection
                        icon={<Sparkles className="w-3.5 h-3.5" />}
                        title="Estratégia"
                        subtitle="Presets de operação"
                    >
                        <div role="group" aria-label="Estratégia" className="flex flex-wrap items-center gap-1.5">
                            {PRESETS_ESTRATEGIA.map((p) => {
                                const ativo = filters.preset === p.id;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={ativo}
                                        title={p.descricao}
                                        onClick={() => onChange('preset', p.id)}
                                        className={pillBase}
                                        style={ativo ? pillBlue : pillIdle}
                                    >
                                        {p.label}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>

                    {/* DIREÇÃO (CALL / PUT) */}
                    <FilterSection
                        icon={<Compass className="w-3.5 h-3.5" />}
                        title="Direção (CALL / PUT)"
                        subtitle="Sentido do movimento"
                    >
                        <div role="group" aria-label="Direção do sinal" className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    { id: 'TODAS', label: 'CALL & PUT' },
                                    { id: 'CALL', label: 'CALL · Alta' },
                                    { id: 'PUT', label: 'PUT · Baixa' },
                                ] as const
                            ).map((op) => {
                                const ativo = filters.direcao === op.id;
                                return (
                                    <button
                                        key={op.id}
                                        type="button"
                                        aria-pressed={ativo}
                                        onClick={() => onChange('direcao', op.id)}
                                        className={pillBase}
                                        style={
                                            ativo
                                                ? op.id === 'CALL'
                                                    ? { background: '#047857', color: '#fff', borderColor: '#047857' }
                                                    : op.id === 'PUT'
                                                        ? { background: '#B91C1C', color: '#fff', borderColor: '#B91C1C' }
                                                        : pillBlue
                                                : pillIdle
                                        }
                                    >
                                        {op.label}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>

                    {/* MONEYNESS */}
                    <FilterSection
                        icon={<Layers className="w-3.5 h-3.5" />}
                        title="Moneyness"
                        subtitle="ITM · ATM · OTM"
                    >
                        <div role="group" aria-label="Moneyness da opção" className="flex flex-wrap items-center gap-1.5">
                            {MONEYNESS_OPCOES.map((op) => {
                                const ativo = filters.moneyness === op.valor;
                                return (
                                    <button
                                        key={op.valor}
                                        type="button"
                                        aria-pressed={ativo}
                                        title={op.detalhe}
                                        onClick={() => onChange('moneyness', op.valor)}
                                        className={pillBase}
                                        style={ativo ? pillBlue : pillIdle}
                                    >
                                        {op.label}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>

                    {/* VOLATILIDADE */}
                    <FilterSection
                        icon={<Gauge className="w-3.5 h-3.5" />}
                        title="Volatilidade"
                        subtitle="Regime IV Rank / HV"
                    >
                        <div role="group" aria-label="Volatilidade" className="flex flex-wrap items-center gap-1.5">
                            {FILTROS_VOLATILIDADE.map((op) => {
                                const ativo = filters.volatilidade === op;
                                return (
                                    <button
                                        key={op}
                                        type="button"
                                        aria-pressed={ativo}
                                        onClick={() => onChange('volatilidade', op)}
                                        className={pillBase}
                                        style={ativo ? VOL_ACTIVE_STYLE[op] : pillIdle}
                                    >
                                        {VOLATILIDADE_LABEL[op]}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>

                    {/* TENDÊNCIA & SETUP */}
                    <FilterSection
                        icon={<TrendingUp className="w-3.5 h-3.5" />}
                        title="Tendência & Setup"
                        subtitle="Racional do sinal"
                    >
                        <div role="group" aria-label="Tendência e setup operacional" className="flex flex-wrap items-center gap-1.5">
                            {SETUP_FILTER_OPTIONS.map((op) => {
                                const ativo = filters.filtroSetup === op.id;
                                return (
                                    <button
                                        key={op.id}
                                        type="button"
                                        aria-pressed={ativo}
                                        title={op.title}
                                        onClick={() => onChange('filtroSetup', op.id)}
                                        className={pillBase}
                                        style={ativo ? pillBlue : pillIdle}
                                    >
                                        {op.label}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>

                    {/* PERFIL DO INVESTIDOR */}
                    <FilterSection
                        icon={<UserCheck className="w-3.5 h-3.5" />}
                        title="Perfil do Investidor"
                        subtitle="Enquadramento de risco"
                    >
                        <div role="group" aria-label="Perfil do investidor" className="flex flex-wrap items-center gap-1.5">
                            {FILTROS_PERFIL.map((op) => {
                                const ativo = filters.perfil === op;
                                return (
                                    <button
                                        key={op}
                                        type="button"
                                        aria-pressed={ativo}
                                        onClick={() => onChange('perfil', op)}
                                        className={pillBase}
                                        style={ativo ? pillBlue : pillIdle}
                                    >
                                        {FILTRO_LABEL[op]}
                                    </button>
                                );
                            })}
                        </div>
                    </FilterSection>
                </div>

                {/* 3. ANTI-RUÍDO & CONFIRMAÇÕES (full-width) */}
                <FilterSection
                    icon={<ShieldCheck className="w-3.5 h-3.5" />}
                    title="Anti-Ruído & Confirmações"
                    subtitle="Filtros de qualidade técnica"
                >
                    <div role="group" aria-label="Filtros anti-ruído" className="flex flex-wrap items-center gap-1.5">
                        {[
                            {
                                label: 'Sem ruído',
                                ativo: filters.apenasSemRuido,
                                toggle: () => onChange('apenasSemRuido', !filters.apenasSemRuido),
                                title: 'Oculta sinais classificados como Ruidosos (2+ alertas de lateralidade, esticamento ou vetos)',
                            },
                            {
                                label: 'Sem vetos',
                                ativo: filters.apenasSemVetos,
                                toggle: () => onChange('apenasSemVetos', !filters.apenasSemVetos),
                                title: 'Exibe apenas sinais sem vetos técnicos (ADX, SuperTrend, EMA200, Bandas)',
                            },
                            {
                                label: 'Semanal ✓',
                                ativo: filters.apenasSemanalAlinhado,
                                toggle: () => onChange('apenasSemanalAlinhado', !filters.apenasSemanalAlinhado),
                                title: 'Exibe apenas sinais alinhados à tendência semanal (MTF)',
                            },
                            {
                                label: 'RS vs IBOV ✓',
                                ativo: filters.apenasRsIbov,
                                toggle: () => onChange('apenasRsIbov', !filters.apenasRsIbov),
                                title: 'Exibe apenas ativos com Força Relativa 20d a favor do sinal vs IBOV (BOVA11)',
                            },
                            {
                                label: 'Squeeze ⚡',
                                ativo: filters.apenasSqueeze,
                                toggle: () => onChange('apenasSqueeze', !filters.apenasSqueeze),
                                title: 'Exibe apenas ativos em TTM Squeeze (compressão ou disparo)',
                            },
                        ].map((f) => (
                            <button
                                key={f.label}
                                type="button"
                                aria-pressed={f.ativo}
                                title={f.title}
                                onClick={f.toggle}
                                className="text-xs font-semibold px-3 py-1 rounded-full border transition-colors cursor-pointer"
                                style={
                                    f.ativo
                                        ? { background: '#047857', color: '#fff', borderColor: '#047857' }
                                        : pillIdle
                                }
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </FilterSection>

                {/* 4. GAVETA RETRÁTIL: FILTROS AVANÇADOS (NUMÉRICOS) */}
                <div className="rounded-lg border border-dw-rule-soft overflow-hidden">
                    <button
                        type="button"
                        aria-expanded={showAdvanced}
                        onClick={() => setShowAdvanced((v) => !v)}
                        className="w-full px-3.5 py-2.5 bg-[#F8FAFC] hover:bg-slate-100/80 flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-dw-ink transition-colors"
                    >
                        <span className="inline-flex items-center gap-2">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-dw-blue" />
                            Filtros Avançados (Numéricos)
                            {avancadosAtivos > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-dw-blue normal-case tracking-normal">
                                    {avancadosAtivos} {avancadosAtivos === 1 ? 'ativo' : 'ativos'}
                                </span>
                            )}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold normal-case text-dw-ink">
                            {showAdvanced ? 'Ocultar' : 'Score · DTE · Delta · Volume · Prêmio'}
                            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </span>
                    </button>

                    {showAdvanced && (
                        <div className="p-4 bg-white border-t border-dw-rule-soft grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            {/* Score Mínimo */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                        Score Mínimo
                                    </label>
                                    <span className="text-xs font-mono font-bold text-dw-blue">
                                        {filters.minScore > 0 ? `≥ ${filters.minScore}/100` : 'Qualquer'}
                                    </span>
                                </div>
                                <Slider
                                    value={[filters.minScore]}
                                    onValueChange={(v) => onChange('minScore', v[0])}
                                    max={100}
                                    step={5}
                                    className="py-1"
                                />
                                <div className="flex flex-wrap gap-1">
                                    {[0, 50, 65, 75].map((sc) => (
                                        <button
                                            key={sc}
                                            type="button"
                                            onClick={() => onChange('minScore', sc)}
                                            className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                            style={filters.minScore === sc ? pillBlue : pillIdle}
                                        >
                                            {sc === 0 ? 'Todos' : `≥ ${sc}`}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* DTE em pregões */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                        DTE (pregões)
                                    </label>
                                    <span className="text-xs font-mono font-bold text-dw-blue">
                                        {filters.minDTE ?? 0}–{filters.maxDTE ?? 90}d
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink block mb-0.5">Mín</label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={120}
                                            placeholder="0"
                                            value={filters.minDTE ?? ''}
                                            onChange={(e) => onChange('minDTE', parseOptionalNumber(e.target.value))}
                                            className="w-full h-8 bg-[#F8FAFC] border border-dw-rule rounded px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-dw-blue"
                                        />
                                    </div>
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink block mb-0.5">Máx</label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={120}
                                            placeholder="90"
                                            value={filters.maxDTE ?? ''}
                                            onChange={(e) => onChange('maxDTE', parseOptionalNumber(e.target.value))}
                                            className="w-full h-8 bg-[#F8FAFC] border border-dw-rule rounded px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-dw-blue"
                                        />
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                    {[
                                        { label: 'Todos', min: null, max: null },
                                        { label: 'Curto ≤12d', min: 1, max: 12 },
                                        { label: 'Médio 15–35d', min: 15, max: 35 },
                                        { label: 'Longo 36–85d', min: 36, max: 85 },
                                    ].map((p) => {
                                        const ativo = filters.minDTE === p.min && filters.maxDTE === p.max;
                                        return (
                                            <button
                                                key={p.label}
                                                type="button"
                                                onClick={() => onPatch({ minDTE: p.min, maxDTE: p.max })}
                                                className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                                style={ativo ? pillBlue : pillIdle}
                                            >
                                                {p.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Faixa de Delta |Δ| */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                        Faixa de Delta (|Δ|)
                                    </label>
                                    <span className="text-xs font-mono font-bold text-dw-blue">
                                        {(filters.minDelta ?? 0).toFixed(2)}–{(filters.maxDelta ?? 1).toFixed(2)}
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink block mb-0.5">Mín</label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={1}
                                            step={0.05}
                                            placeholder="0.00"
                                            value={filters.minDelta ?? ''}
                                            onChange={(e) => onChange('minDelta', parseOptionalNumber(e.target.value))}
                                            className="w-full h-8 bg-[#F8FAFC] border border-dw-rule rounded px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-dw-blue"
                                        />
                                    </div>
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink block mb-0.5">Máx</label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={1}
                                            step={0.05}
                                            placeholder="1.00"
                                            value={filters.maxDelta ?? ''}
                                            onChange={(e) => onChange('maxDelta', parseOptionalNumber(e.target.value))}
                                            className="w-full h-8 bg-[#F8FAFC] border border-dw-rule rounded px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-dw-blue"
                                        />
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                    {[
                                        { label: 'Todos', min: null, max: null },
                                        { label: 'OTM 0.15–0.35', min: 0.15, max: 0.35 },
                                        { label: 'ATM 0.40–0.60', min: 0.4, max: 0.6 },
                                        { label: 'ITM 0.65–0.95', min: 0.65, max: 0.95 },
                                    ].map((p) => {
                                        const ativo = filters.minDelta === p.min && filters.maxDelta === p.max;
                                        return (
                                            <button
                                                key={p.label}
                                                type="button"
                                                onClick={() => onPatch({ minDelta: p.min, maxDelta: p.max })}
                                                className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                                style={ativo ? pillBlue : pillIdle}
                                            >
                                                {p.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Volume Médio da Ação (com unidade explícita) */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                        Volume Médio da Ação
                                    </label>
                                    <span className="text-xs font-mono font-bold text-dw-blue">
                                        {formatVolumeAcoes(filters.minVolumeK)}
                                    </span>
                                </div>
                                <Slider
                                    value={[filters.minVolumeK]}
                                    onValueChange={(v) => onChange('minVolumeK', v[0])}
                                    max={10000}
                                    step={250}
                                    className="py-1"
                                />
                                <div className="flex flex-wrap gap-1">
                                    {[
                                        { label: 'Todos', val: 0 },
                                        { label: '≥ 500k', val: 500 },
                                        { label: '≥ 2M', val: 2000 },
                                        { label: '≥ 5M', val: 5000 },
                                    ].map((p) => (
                                        <button
                                            key={p.label}
                                            type="button"
                                            onClick={() => onChange('minVolumeK', p.val)}
                                            className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                            style={filters.minVolumeK === p.val ? pillBlue : pillIdle}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Prêmio Máximo da Opção (R$) */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                        Prêmio Máximo (R$)
                                    </label>
                                    <span className="text-xs font-mono font-bold text-dw-blue">
                                        {filters.maxPremio != null ? `≤ R$ ${filters.maxPremio.toFixed(2)}` : 'Sem limite'}
                                    </span>
                                </div>
                                <input
                                    type="number"
                                    min={0.05}
                                    step={0.25}
                                    placeholder="Ex: 1.50 (vazio = sem limite)"
                                    value={filters.maxPremio ?? ''}
                                    onChange={(e) => onChange('maxPremio', parseOptionalNumber(e.target.value))}
                                    className="w-full h-8 bg-[#F8FAFC] border border-dw-rule rounded px-2 font-mono text-xs text-dw-ink placeholder:font-sans focus:outline-none focus:border-dw-blue"
                                />
                                <div className="flex flex-wrap gap-1">
                                    {[
                                        { label: 'Sem limite', val: null },
                                        { label: '≤ R$ 0,50', val: 0.5 },
                                        { label: '≤ R$ 1,00', val: 1.0 },
                                        { label: '≤ R$ 2,50', val: 2.5 },
                                    ].map((p) => (
                                        <button
                                            key={p.label}
                                            type="button"
                                            onClick={() => onChange('maxPremio', p.val)}
                                            className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                            style={filters.maxPremio === p.val ? pillBlue : pillIdle}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Aviso discreto quando filtros ocultam resultados */}
                {ocultos > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-dw-ink">
                        <span>
                            {ocultos} {ocultos === 1 ? 'série oculta' : 'séries ocultas'} pelos filtros ativos.
                        </span>
                        <button
                            type="button"
                            onClick={onReset}
                            className="inline-flex items-center gap-1 font-semibold text-dw-blue hover:underline"
                        >
                            <RotateCcw className="w-3 h-3" />
                            Mostrar todas as {results.length} séries
                        </button>
                    </div>
                )}
            </div>
        </section>
    );
}
