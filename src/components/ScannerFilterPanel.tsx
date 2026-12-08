'use client';

import React, { useId, useMemo, useState } from 'react';
import {
    ArrowLeftRight,
    Calendar,
    ChevronDown,
    ChevronUp,
    Filter,
    Gauge,
    Layers,
    Search,
    Shield,
    SlidersHorizontal,
    Target,
    Trash2,
    TrendingUp,
    X,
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
import { getTickerSector, SECTORS } from '@/lib/tickers';

export type FiltroDirecao = 'TODAS' | 'CALL' | 'PUT';
export type FiltroSetup = 'TODOS' | SetupOperacional;
export type FiltroTipoVencimento = 'TODOS' | TipoVencimento;

export interface ScannerFiltersState {
    setor: string;
    preset: PresetEstrategia;
    direcao: FiltroDirecao;
    tipoVencimento: FiltroTipoVencimento;
    vencimentoData: string;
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
    minScore: number;
    minDTE: number | null;
    maxDTE: number | null;
    minDelta: number | null;
    maxDelta: number | null;
    minVolumeK: number;
    maxPremio: number | null;
}

export const DEFAULT_SCANNER_FILTERS: ScannerFiltersState = {
    setor: 'Todos',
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
    { id: 'IGNICAO_MOMENTUM', label: 'Ignição Momentum', title: 'Candle forte de virada (CLV ≥ 0,65, MACD acelerando, OBV e rompimento EMA9/VWAP/SuperTrend)' },
    { id: 'PULLBACK_TENDENCIA', label: 'Pullback', title: 'Reteste na EMA21 em tendência alinhada (EMA9/21/50 + SuperTrend)' },
    { id: 'TENDENCIA_ESTRUTURAL', label: 'Tendência Estrutural', title: 'Impulso direcional acima/abaixo de EMA9/21/50/200 + SuperTrend + OBV' },
    { id: 'EXPLOSAO_SQUEEZE', label: 'Squeeze', title: 'Disparo de TTM Squeeze (expansão de volatilidade)' },
    { id: 'REVERSAO_EXAUSTAO', label: 'Reversão', title: 'Reversão de exaustão (RSI/Stoch extremo ou esticamento ATR)' },
    { id: 'MOMENTUM_CONTINUACAO', label: 'Momentum', title: 'Continuação de momentum / confluência clássica' },
];

const VOL_ACTIVE_STYLE: Record<FiltroVolatilidade, { background: string; color: string; borderColor: string }> = {
    TODAS: { background: '#2563EB', color: '#fff', borderColor: '#2563EB' },
    BAIXISSIMA: { background: '#0E7490', color: '#fff', borderColor: '#0E7490' },
    BAIXA: { background: '#047857', color: '#fff', borderColor: '#047857' },
    ALTA: { background: '#C2410C', color: '#fff', borderColor: '#C2410C' },
    ALTISSIMA: { background: '#B91C1C', color: '#fff', borderColor: '#B91C1C' },
};

type FilterTabId =
    | 'vencimento'
    | 'estrategia'
    | 'direcao'
    | 'moneyness'
    | 'volatilidade'
    | 'setup'
    | 'risco'
    | 'avancados';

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
    return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatDteRangeLabel(minDTE: number | null, maxDTE: number | null): string {
    if (minDTE != null && maxDTE != null) return `DTE ${minDTE}–${maxDTE}d`;
    if (minDTE != null) return `DTE ≥ ${minDTE}d`;
    if (maxDTE != null) return `DTE ≤ ${maxDTE}d`;
    return 'DTE';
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
    if (f.setor !== 'Todos') n += 1;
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

interface Props {
    results: Signal[];
    visiveisCount: number;
    ativosUnicos: number;
    filters: ScannerFiltersState;
    onChange: <K extends keyof ScannerFiltersState>(key: K, value: ScannerFiltersState[K]) => void;
    onPatch: (patch: Partial<ScannerFiltersState>) => void;
    onReset: () => void;
}

export default function ScannerFilterPanel({
    results,
    visiveisCount,
    filters,
    onChange,
    onPatch,
    onReset,
}: Props) {
    const [openTab, setOpenTab] = useState<FilterTabId | null>(null);
    const uid = useId();

    const toggleTab = (tab: FilterTabId) => {
        setOpenTab((prev) => (prev === tab ? null : tab));
    };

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
    const riscoCount =
        (filters.perfil !== 'TODOS' ? 1 : 0) +
        (filters.apenasSemRuido ? 1 : 0) +
        (filters.apenasSemVetos ? 1 : 0) +
        (filters.apenasSemanalAlinhado ? 1 : 0) +
        (filters.apenasRsIbov ? 1 : 0) +
        (filters.apenasSqueeze ? 1 : 0);

    const activeChips = useMemo(() => {
        const chips: { id: string; label: string; onRemove: () => void }[] = [];
        if (filters.setor !== 'Todos') {
            chips.push({
                id: 'setor',
                label: `Setor: ${filters.setor}`,
                onRemove: () => onChange('setor', 'Todos'),
            });
        }
        if (filters.tipoVencimento !== 'TODOS') {
            chips.push({
                id: 'tipoVenc',
                label: filters.tipoVencimento === 'SEMANAL' ? 'Semanais' : 'Mensais',
                onRemove: () => onChange('tipoVencimento', 'TODOS'),
            });
        }
        if (filters.vencimentoData) {
            chips.push({
                id: 'vencData',
                label: `Venc: ${formatVencimentoChip(filters.vencimentoData)}`,
                onRemove: () => onChange('vencimentoData', ''),
            });
        }
        if (filters.preset !== 'TODOS') {
            const p = PRESETS_ESTRATEGIA.find((x) => x.id === filters.preset);
            chips.push({
                id: 'preset',
                label: p?.label ?? filters.preset,
                onRemove: () => onChange('preset', 'TODOS'),
            });
        }
        if (filters.direcao !== 'TODAS') {
            chips.push({
                id: 'direcao',
                label: filters.direcao === 'CALL' ? 'CALL Alta' : 'PUT Baixa',
                onRemove: () => onChange('direcao', 'TODAS'),
            });
        }
        if (filters.moneyness !== 'TODAS') {
            chips.push({
                id: 'moneyness',
                label: filters.moneyness,
                onRemove: () => onChange('moneyness', 'TODAS'),
            });
        }
        if (filters.volatilidade !== 'TODAS') {
            chips.push({
                id: 'vol',
                label: `Vol: ${VOLATILIDADE_LABEL[filters.volatilidade]}`,
                onRemove: () => onChange('volatilidade', 'TODAS'),
            });
        }
        if (filters.filtroSetup !== 'TODOS') {
            const s = SETUP_FILTER_OPTIONS.find((x) => x.id === filters.filtroSetup);
            chips.push({
                id: 'setup',
                label: s?.label ?? filters.filtroSetup,
                onRemove: () => onChange('filtroSetup', 'TODOS'),
            });
        }
        if (filters.perfil !== 'TODOS') {
            chips.push({
                id: 'perfil',
                label: FILTRO_LABEL[filters.perfil],
                onRemove: () => onChange('perfil', 'TODOS'),
            });
        }
        if (filters.apenasSemRuido) {
            chips.push({ id: 'semRuido', label: 'Sem ruído', onRemove: () => onChange('apenasSemRuido', false) });
        }
        if (filters.apenasSemVetos) {
            chips.push({ id: 'semVetos', label: 'Sem vetos', onRemove: () => onChange('apenasSemVetos', false) });
        }
        if (filters.apenasSemanalAlinhado) {
            chips.push({ id: 'semanal', label: 'Semanal ✓', onRemove: () => onChange('apenasSemanalAlinhado', false) });
        }
        if (filters.apenasRsIbov) {
            chips.push({ id: 'rsIbov', label: 'RS vs IBOV ✓', onRemove: () => onChange('apenasRsIbov', false) });
        }
        if (filters.apenasSqueeze) {
            chips.push({ id: 'squeeze', label: 'Squeeze ⚡', onRemove: () => onChange('apenasSqueeze', false) });
        }
        if (filters.minScore > 0) {
            chips.push({ id: 'score', label: `Score ≥ ${filters.minScore}`, onRemove: () => onChange('minScore', 0) });
        }
        if (filters.minDTE != null || filters.maxDTE != null) {
            chips.push({
                id: 'dte',
                label: formatDteRangeLabel(filters.minDTE, filters.maxDTE),
                onRemove: () => onPatch({ minDTE: null, maxDTE: null }),
            });
        }
        if (filters.minDelta != null || filters.maxDelta != null) {
            chips.push({
                id: 'delta',
                label: `|Δ| ${(filters.minDelta ?? 0).toFixed(2)}–${(filters.maxDelta ?? 1).toFixed(2)}`,
                onRemove: () => onPatch({ minDelta: null, maxDelta: null }),
            });
        }
        if (filters.minVolumeK > 0) {
            chips.push({
                id: 'volMin',
                label: formatVolumeAcoes(filters.minVolumeK),
                onRemove: () => onChange('minVolumeK', 0),
            });
        }
        if (filters.maxPremio != null) {
            chips.push({
                id: 'premio',
                label: `Prêmio ≤ R$ ${filters.maxPremio.toFixed(2)}`,
                onRemove: () => onChange('maxPremio', null),
            });
        }
        if (filters.filtroTicker.trim()) {
            chips.push({
                id: 'busca',
                label: `Busca: ${filters.filtroTicker.trim()}`,
                onRemove: () => onChange('filtroTicker', ''),
            });
        }
        return chips;
    }, [filters, onChange, onPatch]);

    const pillBase =
        'text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer';
    const pillIdle = {
        background: '#FFFFFF',
        color: '#111218',
        borderColor: '#CBD5E1',
    };
    const pillBlue = {
        background: '#2563EB',
        color: '#FFFFFF',
        borderColor: '#2563EB',
    };

    const categories: {
        id: Exclude<FilterTabId, 'avancados'>;
        label: string;
        icon: React.ReactNode;
        badgeCount: number;
    }[] = [
        {
            id: 'vencimento',
            label: 'Vencimento',
            icon: <Calendar className="w-3.5 h-3.5" />,
            badgeCount: (filters.tipoVencimento !== 'TODOS' ? 1 : 0) + (filters.vencimentoData ? 1 : 0),
        },
        {
            id: 'estrategia',
            label: 'Estratégia',
            icon: <Target className="w-3.5 h-3.5" />,
            badgeCount: filters.preset !== 'TODOS' ? 1 : 0,
        },
        {
            id: 'direcao',
            label: 'Direção',
            icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
            badgeCount: filters.direcao !== 'TODAS' ? 1 : 0,
        },
        {
            id: 'moneyness',
            label: 'Moneyness',
            icon: <Layers className="w-3.5 h-3.5" />,
            badgeCount: filters.moneyness !== 'TODAS' ? 1 : 0,
        },
        {
            id: 'volatilidade',
            label: 'Volatilidade',
            icon: <Gauge className="w-3.5 h-3.5" />,
            badgeCount: filters.volatilidade !== 'TODAS' ? 1 : 0,
        },
        {
            id: 'setup',
            label: 'Setup',
            icon: <TrendingUp className="w-3.5 h-3.5" />,
            badgeCount: filters.filtroSetup !== 'TODOS' ? 1 : 0,
        },
        {
            id: 'risco',
            label: 'Risco',
            icon: <Shield className="w-3.5 h-3.5" />,
            badgeCount: riscoCount,
        },
    ];

    const sectorCounts = useMemo(() => {
        const counts: Record<string, number> = { Todos: results.length };
        for (const s of results) {
            const sec = getTickerSector(s.ticker);
            counts[sec] = (counts[sec] ?? 0) + 1;
        }
        return counts;
    }, [results]);

    return (
        <section
            aria-label="Filtros do scanner"
            className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 space-y-3"
        >
            {/* ── Linha 1: Cabeçalho + Busca + Limpar ── */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-blue-600" />
                    <h2 className="text-sm font-extrabold text-dw-ink">Filtros do scanner</h2>
                    <span className="text-xs font-semibold text-dw-ink bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                        {visiveisCount} de {results.length} séries
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-dw-ink absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            value={filters.filtroTicker}
                            onChange={(e) => onChange('filtroTicker', e.target.value.toUpperCase())}
                            placeholder="Buscar ticker, empresa ou série..."
                            aria-label="Buscar nos resultados"
                            className="h-8 w-56 sm:w-64 bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2.5 font-mono text-xs uppercase text-dw-ink placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                    </div>

                    {filtrosAtivos > 0 && (
                        <div className="flex items-center gap-2 text-xs font-semibold text-dw-ink">
                            <span>
                                {filtrosAtivos} {filtrosAtivos === 1 ? 'ativo' : 'ativos'}
                            </span>
                            <button
                                type="button"
                                onClick={onReset}
                                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-bold"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                Limpar
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Linha 1.5: Filtro por Setor B3 (mesma taxonomia de /signals) ── */}
            <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-dw-ink/70 flex items-center gap-1.5">
                    <Filter className="w-3 h-3 text-blue-600" />
                    Filtrar por setor
                </div>
                <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-1"
                    role="group"
                    aria-label="Filtrar oportunidades por setor"
                >
                    {([...Object.keys(SECTORS), ...((sectorCounts['Outros'] ?? 0) > 0 ? ['Outros'] : [])]).map((sec) => {
                        const active = filters.setor === sec;
                        const count = sectorCounts[sec] ?? 0;
                        return (
                            <button
                                key={sec}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onChange('setor', sec)}
                                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition ${
                                    active
                                        ? 'bg-[#0F2440] text-white border-[#0F2440] shadow-sm'
                                        : count > 0
                                          ? 'bg-white text-dw-ink border-slate-300 hover:border-blue-500 hover:bg-slate-50'
                                          : 'bg-slate-50 text-dw-ink/60 border-slate-200 hover:text-dw-ink hover:border-slate-300'
                                }`}
                            >
                                <span>{sec}</span>
                                {count > 0 && (
                                    <span
                                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                                            active
                                                ? 'bg-white/20 text-white'
                                                : 'bg-blue-50 text-blue-800'
                                        }`}
                                    >
                                        {count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* ── Linha 2: Barra compacta de Dropdown Triggers ── */}
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Categorias de filtro">
                {categories.map((cat) => {
                    const isOpen = openTab === cat.id;
                    const hasActive = cat.badgeCount > 0;
                    return (
                        <button
                            key={cat.id}
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => toggleTab(cat.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                                isOpen
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : hasActive
                                        ? 'bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100'
                                        : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                            }`}
                        >
                            <span className={isOpen ? 'text-white' : 'text-blue-600'}>{cat.icon}</span>
                            <span>{cat.label}</span>
                            {hasActive && (
                                <span
                                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                                        isOpen ? 'bg-white/20 text-white' : 'bg-blue-600 text-white'
                                    }`}
                                >
                                    {cat.badgeCount}
                                </span>
                            )}
                            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                    );
                })}
            </div>

            {/* ── Painel contextual da categoria selecionada ── */}
            {openTab && openTab !== 'avancados' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                    {openTab === 'vencimento' && (
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tipo de vencimento">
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
                                            onClick={() => onPatch({ tipoVencimento: op.id, vencimentoData: '' })}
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
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Data de vencimento">
                                    {vencimentosDisponiveis
                                        .filter((v) => filters.tipoVencimento === 'TODOS' || v.tipo === filters.tipoVencimento)
                                        .map((v) => {
                                            const ativo = filters.vencimentoData === v.key;
                                            const isSemanal = v.tipo === 'SEMANAL';
                                            return (
                                                <button
                                                    key={v.key}
                                                    type="button"
                                                    aria-pressed={ativo}
                                                    title={`${isSemanal ? `Semanal${v.codigoSemana ? ` ${v.codigoSemana}` : ''}` : 'Mensal (3ª sexta B3)'} · ${v.dte} pregões · ${v.count} série(s)`}
                                                    onClick={() => onChange('vencimentoData', ativo ? '' : v.key)}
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
                                                    <span className="text-[10px]">
                                                        {isSemanal ? (v.codigoSemana || 'Sem') : 'Men'} · {v.dte}d
                                                    </span>
                                                </button>
                                            );
                                        })}
                                </div>
                            )}
                        </div>
                    )}

                    {openTab === 'estrategia' && (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Estratégia">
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
                    )}

                    {openTab === 'direcao' && (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Direção do sinal">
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
                    )}

                    {openTab === 'moneyness' && (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Moneyness da opção">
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
                    )}

                    {openTab === 'volatilidade' && (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Volatilidade">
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
                    )}

                    {openTab === 'setup' && (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tendência e setup operacional">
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
                    )}

                    {openTab === 'risco' && (
                        <div className="space-y-2.5">
                            <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink block">
                                    Perfil do Investidor
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Perfil do investidor">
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
                            </div>
                            <div className="space-y-1 pt-2 border-t border-slate-200">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink block">
                                    Anti-Ruído &amp; Confirmações
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtros anti-ruído">
                                    {[
                                        {
                                            label: 'Sem ruído',
                                            ativo: filters.apenasSemRuido,
                                            toggle: () => onChange('apenasSemRuido', !filters.apenasSemRuido),
                                            title: 'Oculta sinais classificados como Ruidosos (2+ alertas)',
                                        },
                                        {
                                            label: 'Sem vetos',
                                            ativo: filters.apenasSemVetos,
                                            toggle: () => onChange('apenasSemVetos', !filters.apenasSemVetos),
                                            title: 'Exibe apenas sinais sem vetos técnicos',
                                        },
                                        {
                                            label: 'Semanal ✓',
                                            ativo: filters.apenasSemanalAlinhado,
                                            toggle: () => onChange('apenasSemanalAlinhado', !filters.apenasSemanalAlinhado),
                                            title: 'Alinhados à tendência semanal (MTF)',
                                        },
                                        {
                                            label: 'RS vs IBOV ✓',
                                            ativo: filters.apenasRsIbov,
                                            toggle: () => onChange('apenasRsIbov', !filters.apenasRsIbov),
                                            title: 'Força Relativa 20d a favor vs IBOV (BOVA11)',
                                        },
                                        {
                                            label: 'Squeeze ⚡',
                                            ativo: filters.apenasSqueeze,
                                            toggle: () => onChange('apenasSqueeze', !filters.apenasSqueeze),
                                            title: 'TTM Squeeze em compressão ou disparo',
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
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ── Linha 3: Chips de Filtros Ativos + Gatilho de Filtros Avançados ── */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-dw-ink">Filtros ativos:</span>
                    {activeChips.length === 0 ? (
                        <span className="text-xs text-dw-ink">Nenhum (mostrando todas as séries)</span>
                    ) : (
                        activeChips.map((chip) => (
                            <span
                                key={chip.id}
                                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200"
                            >
                                <span>{chip.label}</span>
                                <button
                                    type="button"
                                    aria-label={`Remover filtro ${chip.label}`}
                                    onClick={chip.onRemove}
                                    className="hover:text-rose-700 transition-colors"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        ))
                    )}
                </div>

                <button
                    type="button"
                    aria-expanded={openTab === 'avancados'}
                    onClick={() => toggleTab('avancados')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-dw-ink hover:text-blue-700 transition-colors"
                >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                    <span>Filtros avançados: Score · DTE · Delta · Volume · Prêmio</span>
                    {avancadosAtivos > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">
                            {avancadosAtivos}
                        </span>
                    )}
                    {openTab === 'avancados' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
            </div>

            {/* ── Gaveta de Filtros Avançados (Numéricos) ── */}
            {openTab === 'avancados' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {/* Score Mínimo */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span
                                id={`${uid}-score-titulo`}
                                className="text-[11px] font-bold uppercase tracking-wider text-dw-ink"
                            >
                                Score Mínimo
                            </span>
                            <span className="text-xs font-mono font-bold text-blue-700">
                                {filters.minScore > 0 ? `≥ ${filters.minScore}/100` : 'Qualquer'}
                            </span>
                        </div>
                        <Slider
                            aria-labelledby={`${uid}-score-titulo`}
                            value={[filters.minScore]}
                            onValueChange={(v) => onChange('minScore', v[0])}
                            max={100}
                            step={5}
                            className="py-1"
                        />
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Atalhos de score mínimo">
                            {[0, 50, 65, 75].map((sc) => (
                                <button
                                    key={sc}
                                    type="button"
                                    aria-pressed={filters.minScore === sc}
                                    onClick={() => onChange('minScore', sc)}
                                    className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                    style={filters.minScore === sc ? pillBlue : pillIdle}
                                >
                                    {sc === 0 ? 'Todos' : `≥ ${sc}`}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* DTE (pregões) */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                DTE (pregões)
                            </label>
                            <span className="text-xs font-mono font-bold text-blue-700">
                                {filters.minDTE != null || filters.maxDTE != null
                                    ? formatDteRangeLabel(filters.minDTE, filters.maxDTE).replace('DTE ', '')
                                    : 'Qualquer'}
                            </span>
                        </div>
                        <div className="flex gap-2">
                            <div className="flex-1">
                                <label htmlFor={`${uid}-dte-min`} className="text-[10px] font-semibold text-dw-ink block mb-0.5">Mín</label>
                                <input
                                    id={`${uid}-dte-min`}
                                    aria-label="DTE mínimo"
                                    type="number"
                                    min={0}
                                    max={120}
                                    placeholder="0"
                                    value={filters.minDTE ?? ''}
                                    onChange={(e) => onChange('minDTE', parseOptionalNumber(e.target.value))}
                                    className="w-full h-8 bg-white border border-slate-300 rounded-md px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="flex-1">
                                <label htmlFor={`${uid}-dte-max`} className="text-[10px] font-semibold text-dw-ink block mb-0.5">Máx</label>
                                <input
                                    id={`${uid}-dte-max`}
                                    aria-label="DTE máximo"
                                    type="number"
                                    min={0}
                                    max={120}
                                    placeholder="90"
                                    value={filters.maxDTE ?? ''}
                                    onChange={(e) => onChange('maxDTE', parseOptionalNumber(e.target.value))}
                                    className="w-full h-8 bg-white border border-slate-300 rounded-md px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-blue-500"
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Atalhos de DTE">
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
                                        aria-pressed={ativo}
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

                    {/* Faixa de Delta */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-dw-ink">
                                Faixa de Delta (|Δ|)
                            </label>
                            <span className="text-xs font-mono font-bold text-blue-700">
                                {(filters.minDelta ?? 0).toFixed(2)}–{(filters.maxDelta ?? 1).toFixed(2)}
                            </span>
                        </div>
                        <div className="flex gap-2">
                            <div className="flex-1">
                                <label htmlFor={`${uid}-delta-min`} className="text-[10px] font-semibold text-dw-ink block mb-0.5">Mín</label>
                                <input
                                    id={`${uid}-delta-min`}
                                    aria-label="Delta mínimo"
                                    type="number"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    placeholder="0.00"
                                    value={filters.minDelta ?? ''}
                                    onChange={(e) => onChange('minDelta', parseOptionalNumber(e.target.value))}
                                    className="w-full h-8 bg-white border border-slate-300 rounded-md px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="flex-1">
                                <label htmlFor={`${uid}-delta-max`} className="text-[10px] font-semibold text-dw-ink block mb-0.5">Máx</label>
                                <input
                                    id={`${uid}-delta-max`}
                                    aria-label="Delta máximo"
                                    type="number"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    placeholder="1.00"
                                    value={filters.maxDelta ?? ''}
                                    onChange={(e) => onChange('maxDelta', parseOptionalNumber(e.target.value))}
                                    className="w-full h-8 bg-white border border-slate-300 rounded-md px-2 font-mono text-xs text-dw-ink focus:outline-none focus:border-blue-500"
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Atalhos de delta">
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
                                        aria-pressed={ativo}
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

                    {/* Volume Médio da Ação */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span
                                id={`${uid}-volume-titulo`}
                                className="text-[11px] font-bold uppercase tracking-wider text-dw-ink"
                            >
                                Volume Médio da Ação
                            </span>
                            <span className="text-xs font-mono font-bold text-blue-700">
                                {formatVolumeAcoes(filters.minVolumeK)}
                            </span>
                        </div>
                        <Slider
                            aria-labelledby={`${uid}-volume-titulo`}
                            value={[filters.minVolumeK]}
                            onValueChange={(v) => onChange('minVolumeK', v[0])}
                            max={10000}
                            step={250}
                            className="py-1"
                        />
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Atalhos de volume médio">
                            {[
                                { label: 'Todos', val: 0 },
                                { label: '≥ 500k', val: 500 },
                                { label: '≥ 2M', val: 2000 },
                                { label: '≥ 5M', val: 5000 },
                            ].map((p) => (
                                <button
                                    key={p.label}
                                    type="button"
                                    aria-pressed={filters.minVolumeK === p.val}
                                    onClick={() => onChange('minVolumeK', p.val)}
                                    className="text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors"
                                    style={filters.minVolumeK === p.val ? pillBlue : pillIdle}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Prêmio Máximo (R$) */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <label
                                htmlFor={`${uid}-premio-max`}
                                className="text-[11px] font-bold uppercase tracking-wider text-dw-ink"
                            >
                                Prêmio Máximo (R$)
                            </label>
                            <span className="text-xs font-mono font-bold text-blue-700">
                                {filters.maxPremio != null ? `≤ R$ ${filters.maxPremio.toFixed(2)}` : 'Sem limite'}
                            </span>
                        </div>
                        <input
                            id={`${uid}-premio-max`}
                            type="number"
                            min={0.05}
                            step={0.25}
                            placeholder="Ex: 1.50 (vazio = sem limite)"
                            value={filters.maxPremio ?? ''}
                            onChange={(e) => onChange('maxPremio', parseOptionalNumber(e.target.value))}
                            className="w-full h-8 bg-white border border-slate-300 rounded-md px-2 font-mono text-xs text-dw-ink placeholder:font-sans focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Atalhos de prêmio máximo">
                            {[
                                { label: 'Sem limite', val: null },
                                { label: '≤ R$ 0,50', val: 0.5 },
                                { label: '≤ R$ 1,00', val: 1.0 },
                                { label: '≤ R$ 2,50', val: 2.5 },
                            ].map((p) => (
                                <button
                                    key={p.label}
                                    type="button"
                                    aria-pressed={filters.maxPremio === p.val}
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
        </section>
    );
}
