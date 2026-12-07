'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { fetchScan, getBackendUrl } from '@/lib/api';
import { BACKEND_URL } from '@/lib/config';
import { mensagemDeErro } from '@/lib/api-error';
import { ALL_B3_TICKERS, getTickerSector, isTickerValido, MENSAGEM_TICKER_INVALIDO } from '@/lib/tickers';
import { Moneyness, SerieComparativo, Signal } from '@/types/signals';
import SignalCard, { formatVencimentoCurto } from '@/components/SignalCard';
import OpportunityInspector from '@/components/OpportunityInspector';
import ScanInterrompidoBanner from '@/components/ScanInterrompidoBanner';
import StrategySuggestionBanner from '@/components/StrategySuggestionBanner';
import ScannerFilterPanel, {
    DEFAULT_SCANNER_FILTERS,
    getSignalVencimentoKey,
    type ScannerFiltersState,
} from '@/components/ScannerFilterPanel';
import { passaNoPerfil } from '@/lib/risk-profile';
import { passaNaVolatilidade } from '@/lib/volatility-filter';
import { passaNoPreset } from '@/lib/scanner-presets';
import {
    Activity,
    AlertCircle,
    ArrowRight,
    Award,
    Building2,
    ChevronDown,
    ChevronRight,
    Clock,
    Layers,
    LayoutGrid,
    Scale,
    Search,
    Table2,
    Target,
    Wifi,
    WifiOff,
    Zap,
} from 'lucide-react';

type BackendStatus = 'checking' | 'waking' | 'online' | 'offline';
type ViewMode = 'cards' | 'table';
type SortBy = 'score' | 'dte' | 'premio' | 'rr';

const WAKE_TIMEOUT_S = 90;
const HEALTH_RETRY_INTERVAL_S = 6;
const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';
const SCANNER_FILTERS_KEY = 'options_signals_scanner_filters_v1';

function loadSavedScannerFilters(): ScannerFiltersState | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(SCANNER_FILTERS_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<ScannerFiltersState>;
        return { ...DEFAULT_SCANNER_FILTERS, ...parsed };
    } catch {
        return null;
    }
}

function saveScannerFilters(filters: ScannerFiltersState) {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(SCANNER_FILTERS_KEY, JSON.stringify(filters));
    } catch {
        // ignore storage quota errors
    }
}

interface ScannerCachePayload {
    results: Signal[];
    searchedTicker: string;
    savedAt: string;
}

function loadScannerCache(): ScannerCachePayload | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(SCANNER_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as ScannerCachePayload;
        if (!Array.isArray(parsed.results) || parsed.results.length === 0) return null;
        return parsed;
    } catch {
        return null;
    }
}

function saveScannerCache(payload: ScannerCachePayload) {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(SCANNER_CACHE_KEY, JSON.stringify(payload));
    } catch {
        // ignore storage quota errors
    }
}

function getSignalUid(s: Signal, idx?: number): string {
    return `${s.ticker}::${getSignalVencimentoKey(s)}::${s.moneyness ?? 'OTM'}::${s.ticker_opcao ?? idx ?? 0}`;
}

function getSignalScore(s: Signal): number {
    return s.score_ponderado ?? (s.score * 10 || 0);
}

const DEMO_SIGNALS: Signal[] = [
    {
        ticker: 'PETR4', nome: 'Petrobras PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
        preco_acao: 37.50, ticker_opcao: 'PETRF380', moneyness: 'OTM', strike_ref: 39.38, dist_otm_pct: 5, hv_20d: 32.5, dte: 21,
        mes_venc: 6, ano_venc: 2026, vencimento_data: '2026-06-19', tipo_vencimento: 'MENSAL',
        premio_est: 0.45, preco_tela: 0.43, entrada_min: 0.40, entrada_max: 0.50,
        alvo1: 0.56, alvo2: 1.13, alvo_final: 2.25, stop: 0.26, rr_alvo1: 0.8, rr_alvo2: 1.51,
        rr_final: 3.96, score: 8, stoch_k: 22.5, rsi: 32.1, vol_ratio: 1.8,
        gatilhos: ['📈 Estocástico: cruzamento altista em sobrevenda', '📈 RSI sobrevenda: 32.1', '📈 Preço em suporte 20D: R$36.50', '📈 EMA9 cruzou acima EMA21'],
    },
    {
        ticker: 'VALE3', nome: 'Vale', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
        preco_acao: 68.20, ticker_opcao: 'VALEP645', moneyness: 'OTM', strike_ref: 64.59, dist_otm_pct: 5, hv_20d: 28.2, dte: 21,
        mes_venc: 6, ano_venc: 2026, vencimento_data: '2026-06-19', tipo_vencimento: 'MENSAL',
        premio_est: 0.38, preco_tela: 0.36, entrada_min: 0.34, entrada_max: 0.42,
        alvo1: 0.47, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.68, rr_alvo2: 1.92,
        rr_final: 3.93, score: 7, stoch_k: 78.5, rsi: 68.3, vol_ratio: 1.6,
        gatilhos: ['📉 Estocástico: cruzamento baixista em sobrecompra', '📉 RSI sobrecompra: 68.3', '📉 Preço em resistência 20D'],
    },
    {
        ticker: 'MGLU3', nome: 'Magazine Luiza', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
        preco_acao: 9.85, ticker_opcao: 'MGLUF109', moneyness: 'OTM', strike_ref: 10.95, dist_otm_pct: 11, hv_20d: 42.1, dte: 21,
        mes_venc: 6, ano_venc: 2026, vencimento_data: '2026-06-19', tipo_vencimento: 'MENSAL',
        premio_est: 0.32, preco_tela: 0.31, entrada_min: 0.29, entrada_max: 0.35,
        alvo1: 0.40, alvo2: 0.80, alvo_final: 1.60, stop: 0.19, rr_alvo1: 0.91, rr_alvo2: 2.27,
        rr_final: 4.82, score: 9, stoch_k: 18.2, rsi: 28.9, vol_ratio: 2.1,
        gatilhos: ['📈 Estocástico: cruzamento altista em sobrevenda', '📈 RSI sobrevenda: 28.9', '📈 Volume 2.1x acima da média', '📈 Divergência altista RSI'],
    },
];

export default function ScannerPage() {
    const [ticker, setTicker] = useState('');
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<Signal[]>([]);
    const [error, setError] = useState('');
    const [searchedTicker, setSearchedTicker] = useState('');
    const [isBatchScan, setIsBatchScan] = useState(false);
    const [sseProgress, setSseProgress] = useState({ completed: 0, total: 0, lastTicker: '' });
    const [scanInterrompido, setScanInterrompido] = useState<{ concluidos: number; total: number } | null>(null);
    const [filters, setFilters] = useState<ScannerFiltersState>(DEFAULT_SCANNER_FILTERS);
    const [lastScanAt, setLastScanAt] = useState<string | null>(null);

    const [viewMode, setViewMode] = useState<ViewMode>('cards');
    const [sortBy, setSortBy] = useState<SortBy>('score');
    const [selectedUid, setSelectedUid] = useState<string | null>(null);
    const [collapsedTickers, setCollapsedTickers] = useState<Record<string, boolean>>({});

    const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
    const [wakeElapsed, setWakeElapsed] = useState(0);
    const [justCameOnline, setJustCameOnline] = useState(false);

    const elapsedRef = useRef(0);
    const elapsedIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const mountedRef = useRef(true);
    const filtersHydratedRef = useRef(false);
    const esRef = useRef<EventSource | null>(null);

    const clearTimers = () => {
        if (elapsedIntervalRef.current) clearInterval(elapsedIntervalRef.current);
        if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
    };

    const checkHealth = useCallback(async (): Promise<boolean> => {
        try {
            const controller = new AbortController();
            const t = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(`${BACKEND_URL}/health`, {
                signal: controller.signal,
                cache: 'no-store',
            });
            clearTimeout(t);
            return res.ok;
        } catch {
            return false;
        }
    }, []);

    const startWaking = useCallback(() => {
        if (!mountedRef.current) return;
        setBackendStatus('waking');
        elapsedRef.current = 0;

        elapsedIntervalRef.current = setInterval(() => {
            if (!mountedRef.current) return;
            elapsedRef.current += 1;
            setWakeElapsed(elapsedRef.current);
            if (elapsedRef.current >= WAKE_TIMEOUT_S) {
                clearTimers();
                setBackendStatus('offline');
            }
        }, 1000);

        const retry = async () => {
            if (!mountedRef.current || elapsedRef.current >= WAKE_TIMEOUT_S) return;
            const alive = await checkHealth();
            if (!mountedRef.current) return;
            if (alive) {
                clearTimers();
                setBackendStatus('online');
                setJustCameOnline(true);
                setTimeout(() => setJustCameOnline(false), 3000);
            } else {
                retryTimeoutRef.current = setTimeout(retry, HEALTH_RETRY_INTERVAL_S * 1000);
            }
        };

        retryTimeoutRef.current = setTimeout(retry, HEALTH_RETRY_INTERVAL_S * 1000);
    }, [checkHealth]);

    useEffect(() => {
        mountedRef.current = true;
        const savedFilters = loadSavedScannerFilters();
        if (savedFilters) {
            setFilters(savedFilters);
        }
        filtersHydratedRef.current = true;
        const cached = loadScannerCache();
        if (cached) {
            setResults(cached.results);
            setSearchedTicker(cached.searchedTicker);
            setLastScanAt(cached.savedAt);
        }
        checkHealth().then((alive) => {
            if (!mountedRef.current) return;
            if (alive) setBackendStatus('online');
            else startWaking();
        });
        return () => {
            mountedRef.current = false;
            clearTimers();
            if (esRef.current) { esRef.current.close(); esRef.current = null; }
        };
    }, [checkHealth, startWaking]);

    useEffect(() => {
        if (!filtersHydratedRef.current) return;
        saveScannerFilters(filters);
    }, [filters]);

    const retryWake = () => {
        clearTimers();
        setWakeElapsed(0);
        elapsedRef.current = 0;
        setBackendStatus('checking');
        checkHealth().then((alive) => {
            if (!mountedRef.current) return;
            if (alive) setBackendStatus('online');
            else startWaking();
        });
    };

    const updateFilter = useCallback(<K extends keyof ScannerFiltersState>(
        key: K,
        value: ScannerFiltersState[K]
    ) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
    }, []);

    const patchFilters = useCallback((patch: Partial<ScannerFiltersState>) => {
        setFilters((prev) => ({ ...prev, ...patch }));
    }, []);

    const limparFiltros = useCallback(() => {
        setFilters(DEFAULT_SCANNER_FILTERS);
        if (typeof window !== 'undefined') {
            try {
                window.localStorage.removeItem(SCANNER_FILTERS_KEY);
            } catch {
                // ignore
            }
        }
    }, []);

    const isMatchesFilters = useCallback((signal: Signal): boolean => {
        if (!passaNoPreset(signal, filters.preset)) return false;
        if (filters.direcao !== 'TODAS' && signal.tipo_sinal !== filters.direcao) return false;
        if (
            filters.tipoVencimento !== 'TODOS' &&
            (signal.tipo_vencimento ?? 'MENSAL') !== filters.tipoVencimento
        ) {
            return false;
        }
        if (filters.vencimentoData && getSignalVencimentoKey(signal) !== filters.vencimentoData) {
            return false;
        }
        if (filters.moneyness !== 'TODAS' && (signal.moneyness ?? 'OTM') !== filters.moneyness) {
            return false;
        }
        if (filters.filtroSetup !== 'TODOS' && signal.setup_operacional !== filters.filtroSetup) {
            return false;
        }
        if (filters.apenasSemRuido && signal.qualidade_sinal?.nivel === 'BAIXA') return false;
        if (filters.apenasSemVetos && (signal.vetos_v2?.length ?? 0) > 0) return false;
        if (filters.apenasSemanalAlinhado && signal.mtf_alinhado !== true) return false;
        if (filters.apenasRsIbov && signal.rs_ibov_alinhado !== true) return false;
        if (filters.apenasSqueeze && !signal.squeeze_release && !signal.squeeze_on) return false;
        if (filters.setor !== 'Todos' && getTickerSector(signal.ticker) !== filters.setor) return false;
        if (filters.filtroTicker.trim()) {
            const q = filters.filtroTicker.trim().toUpperCase();
            const matchTicker = signal.ticker.toUpperCase().includes(q);
            const matchNome = signal.nome?.toUpperCase().includes(q) ?? false;
            const matchOpcao = signal.ticker_opcao?.toUpperCase().includes(q) ?? false;
            if (!matchTicker && !matchNome && !matchOpcao) return false;
        }
        if (!passaNoPerfil(signal, filters.perfil)) return false;
        if (!passaNaVolatilidade(signal, filters.volatilidade)) return false;

        const score = getSignalScore(signal);
        if (filters.minScore > 0 && score < filters.minScore) return false;
        if (filters.minVolumeK > 0 && signal.vol_media_20 !== undefined) {
            const volInThousands = signal.vol_media_20 / 1000;
            if (volInThousands < filters.minVolumeK) return false;
        }
        if (filters.minDTE != null && signal.dte < filters.minDTE) return false;
        if (filters.maxDTE != null && signal.dte > filters.maxDTE) return false;
        if (signal.greeks?.delta !== undefined) {
            const deltaAbs = Math.abs(signal.greeks.delta);
            if (filters.minDelta != null && deltaAbs < filters.minDelta) return false;
            if (filters.maxDelta != null && deltaAbs > filters.maxDelta) return false;
        }
        if (filters.maxPremio != null) {
            const premio = signal.preco_tela ?? signal.premio_est;
            if (premio != null && premio > filters.maxPremio) return false;
        }
        return true;
    }, [filters]);

    // tickerAlvo vazio = scan em lote (SSE); preenchido = scan de um único ativo.
    const executarScan = async (tickerAlvo: string) => {
        if (backendStatus !== 'online') return;

        if (tickerAlvo && !isTickerValido(tickerAlvo)) {
            setError(MENSAGEM_TICKER_INVALIDO);
            return;
        }

        if (esRef.current) { esRef.current.close(); esRef.current = null; }

        setLoading(true);
        setError('');
        setScanInterrompido(null);
        // A data da execução anterior (cache) não vale para um scan novo ou interrompido.
        setLastScanAt(null);
        setResults([]);
        setSearchedTicker('');
        setSelectedUid(null);
        setCollapsedTickers({});
        const isBatch = !tickerAlvo;
        setIsBatchScan(isBatch);

        if (isBatch) {
            setSseProgress({ completed: 0, total: ALL_B3_TICKERS.length, lastTicker: '' });
            const backendUrl = getBackendUrl();
            const tickersParam = ALL_B3_TICKERS.join(',');
            const es = new EventSource(`${backendUrl}/signals/scan/stream?tickers=${tickersParam}&moneyness=ALL`);
            esRef.current = es;
            const accumulated: Signal[] = [];
            // Último progresso recebido; o state sseProgress ficaria obsoleto dentro deste closure.
            let ultimoProgresso = { completed: 0, total: ALL_B3_TICKERS.length };

            es.onmessage = (event) => {
                if (!mountedRef.current) { es.close(); return; }
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'progress') {
                        ultimoProgresso = { completed: data.completed, total: data.total };
                        setSseProgress({ completed: data.completed, total: data.total, lastTicker: data.ticker });
                        const batchSignals: Signal[] = Array.isArray(data.signals)
                            ? data.signals
                            : data.has_signal && data.signal
                                ? [data.signal]
                                : [];
                        if (batchSignals.length > 0) {
                            accumulated.push(...batchSignals);
                            setResults([...accumulated]);
                        }
                    } else if (data.type === 'done') {
                        es.close();
                        esRef.current = null;
                        setLoading(false);
                        setScanInterrompido(null);
                        const label = `${ALL_B3_TICKERS.length} ativos B3`;
                        setSearchedTicker(label);
                        if (accumulated.length === 0) {
                            setError(`Nenhum sinal encontrado nos ${ALL_B3_TICKERS.length} tickers com as estratégias atuais.`);
                        } else {
                            const savedAt = new Date().toISOString();
                            setLastScanAt(savedAt);
                            saveScannerCache({ results: accumulated, searchedTicker: label, savedAt });
                        }
                    }
                } catch {
                    // ignore parse errors
                }
            };

            es.onerror = () => {
                es.close();
                esRef.current = null;
                if (!mountedRef.current) return;
                setLoading(false);
                if (accumulated.length === 0) {
                    setError('Erro na conexão com o backend. Tente novamente.');
                } else {
                    // Resultados parciais não entram no cache: só o evento 'done' o grava.
                    setScanInterrompido({
                        concluidos: ultimoProgresso.completed,
                        total: ultimoProgresso.total,
                    });
                }
            };
        } else {
            try {
                const data = await fetchScan(tickerAlvo, { moneyness: 'ALL' });
                const signals: Signal[] = Array.isArray(data.sinais)
                    ? data.sinais
                    : data.sinal
                        ? [data.sinal]
                        : [];
                const tickerLabel = tickerAlvo.toUpperCase();
                setSearchedTicker(tickerLabel);
                if (signals.length > 0) {
                    setResults(signals);
                    const savedAt = new Date().toISOString();
                    setLastScanAt(savedAt);
                    saveScannerCache({ results: signals, searchedTicker: tickerLabel, savedAt });
                } else {
                    setResults([]);
                    setError(`Nenhum sinal encontrado para ${tickerLabel} com as estratégias atuais.`);
                }
            } catch (err) {
                setError(mensagemDeErro(err));
            } finally {
                setLoading(false);
            }
        }
    };

    const handleScan = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        return executarScan(ticker.trim());
    };

    // Refaz o scan completo (todos os ativos) — usado pelo aviso de scan interrompido.
    const retentarScanCompleto = () => {
        setTicker('');
        return executarScan('');
    };

    const visiveis = useMemo(() => {
        const filtered = results.filter(isMatchesFilters);
        return [...filtered].sort((a, b) => {
            if (sortBy === 'dte') return (a.dte ?? 999) - (b.dte ?? 999);
            if (sortBy === 'premio') return (a.preco_tela ?? a.premio_est ?? 999) - (b.preco_tela ?? b.premio_est ?? 999);
            if (sortBy === 'rr') return (b.rr_alvo1 ?? 0) - (a.rr_alvo1 ?? 0);
            return getSignalScore(b) - getSignalScore(a);
        });
    }, [results, isMatchesFilters, sortBy]);

    // Comparativo contextual de séries (ITM · ATM · OTM) por (ticker, vencimento)
    const seriesPorGrupo = useMemo(() => {
        const ordem: Record<Moneyness, number> = { ITM: 0, ATM: 1, OTM: 2 };
        const map = new Map<string, SerieComparativo[]>();
        for (const s of visiveis) {
            const gKey = `${s.ticker}::${getSignalVencimentoKey(s)}`;
            const lista = map.get(gKey) ?? [];
            const moneyness: Moneyness = s.moneyness ?? 'OTM';
            lista.push({
                moneyness,
                ticker_opcao: s.ticker_opcao,
                strike_ref: s.strike_ref,
                premio: s.preco_tela ?? s.premio_est,
                cotacao_real: s.preco_tela != null,
                delta: s.greeks?.delta ?? null,
                stop_pct: s.stop_pct ?? null,
                alvo1: s.alvo1,
                alvo2: s.alvo2,
                stop: s.stop,
            });
            map.set(gKey, lista);
        }
        map.forEach((lista) => lista.sort((a, b) => ordem[a.moneyness] - ordem[b.moneyness]));
        return map;
    }, [visiveis]);

    // Agrupamento por ativo para os accordions + Comparação de vencimentos
    const gruposPorAtivo = useMemo(() => {
        const map = new Map<string, Signal[]>();
        for (const s of visiveis) {
            const arr = map.get(s.ticker) ?? [];
            arr.push(s);
            map.set(s.ticker, arr);
        }
        return Array.from(map.entries())
            .map(([tk, items]) => {
                const scoreMedio = Math.round(
                    items.reduce((acc, item) => acc + getSignalScore(item), 0) / items.length
                );
                // Para a tabela "Comparação de vencimentos", pega o melhor representante por data de vencimento
                const porVenc = new Map<string, Signal>();
                for (const it of items) {
                    const vk = getSignalVencimentoKey(it);
                    if (!vk) continue;
                    const existing = porVenc.get(vk);
                    if (!existing || getSignalScore(it) > getSignalScore(existing)) {
                        porVenc.set(vk, it);
                    }
                }
                const vencComparativo = Array.from(porVenc.entries())
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([, sig]) => sig)
                    .slice(0, 3);

                return {
                    ticker: tk,
                    nome: items[0].nome,
                    tipoSinal: items[0].tipo_sinal,
                    setupLabel: items[0].setup_operacional_label,
                    scoreMedio,
                    items,
                    vencComparativo,
                };
            })
            .sort((a, b) => b.scoreMedio - a.scoreMedio);
    }, [visiveis]);

    // Sinal selecionado para o painel lateral "Análise da oportunidade"
    const selectedSignal = useMemo(() => {
        if (visiveis.length === 0) return null;
        if (selectedUid) {
            const found = visiveis.find((s, i) => getSignalUid(s, i) === selectedUid);
            if (found) return found;
        }
        return visiveis[0];
    }, [visiveis, selectedUid]);

    const ativosUnicos = useMemo(() => new Set(results.map((s) => s.ticker)).size, [results]);
    const altaQualidadeCount = useMemo(
        () => results.filter((s) => s.qualidade_sinal?.nivel === 'ALTA').length,
        [results]
    );
    const lastScanLabel = lastScanAt
        ? new Date(lastScanAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : null;
    const progressPct = Math.min((wakeElapsed / WAKE_TIMEOUT_S) * 100, 100);
    const ssePct = sseProgress.total > 0 ? Math.round((sseProgress.completed / sseProgress.total) * 100) : 0;
    const isDisabled = loading || backendStatus === 'checking' || backendStatus === 'waking' || backendStatus === 'offline';

    const toggleAccordion = (tk: string) => {
        setCollapsedTickers((prev) => ({ ...prev, [tk]: !prev[tk] }));
    };

    return (
        <main className="main-content space-y-5">
            {/* ── LINHA SUPERIOR: Novo Scan (7 cols) + 3 KPIs (5 cols) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Card Novo Scan */}
                <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 flex flex-col justify-between gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Search className="w-4 h-4 text-blue-600" />
                            <h1 className="text-base font-extrabold text-dw-ink">Novo scan</h1>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-dw-ink border border-slate-200">
                                {ALL_B3_TICKERS.length} ativos
                            </span>
                        </div>

                        <div>
                            {backendStatus === 'online' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                    Market data online
                                </span>
                            )}
                            {(backendStatus === 'checking' || backendStatus === 'waking') && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                                    <Activity className="w-3 h-3 animate-spin" />
                                    Acordando ({wakeElapsed}s)...
                                </span>
                            )}
                            {backendStatus === 'offline' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    <WifiOff className="w-3 h-3" />
                                    Offline
                                </span>
                            )}
                        </div>
                    </div>

                    <form onSubmit={handleScan} className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1">
                            <input
                                list="b3-tickers-list"
                                value={ticker}
                                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                                placeholder="Todos os ativos B3 (ou digite ex: BOVA11, PETR4)"
                                aria-label="Ticker para escanear"
                                className="w-full h-10 bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm font-semibold text-dw-ink placeholder:font-normal focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                            />
                            <datalist id="b3-tickers-list">
                                {ALL_B3_TICKERS.map((tk) => (
                                    <option key={tk} value={tk} />
                                ))}
                            </datalist>
                        </div>
                        <button
                            type="submit"
                            disabled={isDisabled}
                            className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            {loading && isBatchScan ? (
                                <><Activity className="w-4 h-4 animate-spin" /> {ssePct}% ({sseProgress.completed}/{sseProgress.total})</>
                            ) : loading ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Escaneando...</>
                            ) : backendStatus === 'checking' ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Conectando...</>
                            ) : backendStatus === 'waking' ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Aguarde ({wakeElapsed}s)</>
                            ) : ticker.trim() ? (
                                <>Executar {ticker} <ArrowRight className="w-4 h-4" /></>
                            ) : (
                                <>Executar scan <ArrowRight className="w-4 h-4" /></>
                            )}
                        </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-dw-ink">
                        <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-blue-600" />
                            {lastScanLabel
                                ? `Última execução: ${lastScanLabel} · Dados em memória · ${results.length} séries identificadas`
                                : 'Carrega semanais reais + 3 mensais em ITM, ATM e OTM numa única passada'}
                        </span>
                        {searchedTicker && !loading && (
                            <span className="font-mono font-semibold text-blue-700">{searchedTicker}</span>
                        )}
                    </div>

                    {loading && isBatchScan && sseProgress.total > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-dw-ink font-medium">
                                    Analisando{sseProgress.lastTicker ? ` · ${sseProgress.lastTicker}` : '...'}
                                </span>
                                <span className="font-mono font-bold text-blue-700">
                                    {sseProgress.completed}/{sseProgress.total} ({results.length} séries)
                                </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                                    style={{ width: `${ssePct}%` }}
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* 3 KPI Cards (Séries · Alta qualidade · Ativos) */}
                <div className="lg:col-span-5 grid grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 flex flex-col items-center justify-center text-center gap-1">
                        <Layers className="w-5 h-5 text-blue-600 mb-0.5" />
                        <span className="font-mono text-3xl font-extrabold text-dw-ink leading-none">
                            {results.length}
                        </span>
                        <span className="text-xs font-semibold text-dw-ink">Séries</span>
                    </div>
                    <div className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 flex flex-col items-center justify-center text-center gap-1">
                        <Award className="w-5 h-5 text-emerald-600 mb-0.5" />
                        <span className="font-mono text-3xl font-extrabold text-emerald-700 leading-none">
                            {altaQualidadeCount}
                        </span>
                        <span className="text-xs font-semibold text-dw-ink">Alta qualidade</span>
                    </div>
                    <div className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 flex flex-col items-center justify-center text-center gap-1">
                        <Building2 className="w-5 h-5 text-blue-600 mb-0.5" />
                        <span className="font-mono text-3xl font-extrabold text-dw-ink leading-none">
                            {ativosUnicos}
                        </span>
                        <span className="text-xs font-semibold text-dw-ink">Ativos</span>
                    </div>
                </div>
            </div>

            {/* ── Banners de conexão / wake-up ── */}
            {backendStatus === 'waking' && (
                <div className="rounded-2xl bg-white border border-amber-300 p-4 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-amber-100 shrink-0">
                        <Zap className="w-5 h-5 text-amber-700" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between">
                            <p className="text-sm font-bold text-dw-ink">Backend acordando no Render...</p>
                            <span className="font-mono text-sm font-bold text-amber-700">{wakeElapsed}s</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full bg-amber-500 transition-all duration-1000" style={{ width: `${progressPct}%` }} />
                        </div>
                    </div>
                </div>
            )}

            {backendStatus === 'offline' && (
                <div className="space-y-4">
                    <div className="rounded-2xl bg-white border border-rose-300 p-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <WifiOff className="w-5 h-5 text-rose-600 shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-rose-700">Backend offline</p>
                                <p className="text-xs text-dw-ink">Exibindo modo demo com sinais de exemplo.</p>
                            </div>
                        </div>
                        <button type="button" onClick={retryWake} className="btn-secondary text-xs font-bold">
                            Tentar novamente
                        </button>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {DEMO_SIGNALS.map((signal) => (
                            <SignalCard key={signal.ticker} signal={signal} />
                        ))}
                    </div>
                </div>
            )}

            {justCameOnline && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-3 flex items-center gap-2.5 text-sm font-bold text-emerald-900">
                    <Wifi className="w-4 h-4 text-emerald-700" />
                    Backend online! Pode executar o scan agora.
                </div>
            )}

            {error && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-3 text-rose-800">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    <p className="text-sm font-semibold">{error}</p>
                </div>
            )}

            {scanInterrompido && (
                <ScanInterrompidoBanner
                    concluidos={scanInterrompido.concluidos}
                    total={scanInterrompido.total}
                    onRetry={retentarScanCompleto}
                />
            )}

            {/* ── WORKSPACE MASTER-DETAIL (Filtros + Oportunidades | Análise da Oportunidade) ── */}
            {results.length > 0 && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                    {/* Coluna Principal (8 cols): Filtros + Oportunidades */}
                    <div className="xl:col-span-8 space-y-4">
                        <ScannerFilterPanel
                            results={results}
                            visiveisCount={visiveis.length}
                            ativosUnicos={ativosUnicos}
                            filters={filters}
                            onChange={updateFilter}
                            onPatch={patchFilters}
                            onReset={limparFiltros}
                        />

                        {visiveis.length > 0 && (
                            <StrategySuggestionBanner
                                signals={visiveis}
                                onSelectSignal={(sig) => setSelectedUid(getSignalUid(sig))}
                                contextLabel="séries filtradas no Scanner"
                            />
                        )}

                        {/* Barra de título "Oportunidades encontradas" + Cards/Tabela + Ordenar por */}
                        <div className="rounded-2xl bg-white border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2">
                                    <Target className="w-4 h-4 text-blue-600" />
                                    <h2 className="text-sm font-extrabold text-dw-ink">
                                        Oportunidades encontradas
                                    </h2>
                                    <span className="text-xs font-semibold text-dw-ink bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                                        {visiveis.length} {visiveis.length === 1 ? 'série' : 'séries'} · {gruposPorAtivo.length}{' '}
                                        {gruposPorAtivo.length === 1 ? 'ativo' : 'ativos'}
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {/* Toggle Cards / Tabela */}
                                    <div
                                        role="group"
                                        aria-label="Modo de visualização"
                                        className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                                    >
                                        <button
                                            type="button"
                                            aria-pressed={viewMode === 'cards'}
                                            onClick={() => setViewMode('cards')}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                                viewMode === 'cards'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-dw-ink hover:bg-white'
                                            }`}
                                        >
                                            <LayoutGrid className="w-3.5 h-3.5" />
                                            Cards
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={viewMode === 'table'}
                                            onClick={() => setViewMode('table')}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                                viewMode === 'table'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-dw-ink hover:bg-white'
                                            }`}
                                        >
                                            <Table2 className="w-3.5 h-3.5" />
                                            Tabela
                                        </button>
                                    </div>

                                    {/* Ordenar por */}
                                    <div className="inline-flex items-center gap-1.5 text-xs">
                                        <label htmlFor="scanner-sort" className="font-semibold text-dw-ink">
                                            Ordenar por:
                                        </label>
                                        <select
                                            id="scanner-sort"
                                            value={sortBy}
                                            onChange={(e) => setSortBy(e.target.value as SortBy)}
                                            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-dw-ink focus:outline-none focus:border-blue-500"
                                        >
                                            <option value="score">Score (maior)</option>
                                            <option value="dte">DTE (menor)</option>
                                            <option value="premio">Prêmio (menor)</option>
                                            <option value="rr">R/R Alvo 1 (maior)</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {visiveis.length === 0 ? (
                                <div className="py-10 text-center space-y-2">
                                    <p className="text-sm font-bold text-dw-ink">
                                        Nenhuma série corresponde aos filtros ativos.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={limparFiltros}
                                        className="text-xs font-bold text-blue-700 hover:underline"
                                    >
                                        Limpar filtros e mostrar todas as {results.length} séries
                                    </button>
                                </div>
                            ) : viewMode === 'table' ? (
                                /* ── MODO TABELA ── */
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-dw-ink bg-slate-50">
                                                <th className="py-2 px-2">Ativo</th>
                                                <th className="py-2 px-2">Série B3</th>
                                                <th className="py-2 px-2">Dir.</th>
                                                <th className="py-2 px-2">Série</th>
                                                <th className="py-2 px-2">Venc.</th>
                                                <th className="py-2 px-2 text-right">Strike</th>
                                                <th className="py-2 px-2 text-right">Prêmio</th>
                                                <th className="py-2 px-2 text-right">Delta</th>
                                                <th className="py-2 px-2 text-right">R/R 1</th>
                                                <th className="py-2 px-2 text-right">Score</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 text-xs font-mono text-dw-ink">
                                            {visiveis.map((sig, idx) => {
                                                const uid = getSignalUid(sig, idx);
                                                const isSel = selectedSignal && getSignalUid(selectedSignal) === uid;
                                                const isCall = sig.tipo_sinal === 'CALL';
                                                const premio = sig.preco_tela ?? sig.premio_est;
                                                return (
                                                    <tr
                                                        key={uid}
                                                        onClick={() => setSelectedUid(uid)}
                                                        className={`cursor-pointer transition-colors ${
                                                            isSel ? 'bg-blue-50 font-bold' : 'hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <td className="py-2 px-2 font-sans font-extrabold">{sig.ticker}</td>
                                                        <td className="py-2 px-2 font-bold text-blue-700">
                                                            {sig.ticker_opcao && !sig.ticker_opcao.startsWith('N/A')
                                                                ? sig.ticker_opcao
                                                                : 'Est.'}
                                                        </td>
                                                        <td className="py-2 px-2">
                                                            <span
                                                                className="font-sans text-[10px] font-bold px-1.5 py-0.5 rounded"
                                                                style={{
                                                                    background: isCall ? '#DCFCE7' : '#FEE2E2',
                                                                    color: isCall ? '#047857' : '#B91C1C',
                                                                }}
                                                            >
                                                                {sig.tipo_sinal}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-2 font-sans font-bold">{sig.moneyness ?? 'OTM'}</td>
                                                        <td className="py-2 px-2 whitespace-nowrap">
                                                            {formatVencimentoCurto(sig)} ({sig.dte}d)
                                                        </td>
                                                        <td className="py-2 px-2 text-right">R$ {sig.strike_ref?.toFixed(2)}</td>
                                                        <td className="py-2 px-2 text-right whitespace-nowrap">
                                                            <span>R$ {premio?.toFixed(2)}</span>
                                                            <span
                                                                className="ml-1.5 font-sans text-[9px] font-bold px-1.5 py-0.5 rounded uppercase"
                                                                style={
                                                                    sig.preco_tela != null
                                                                        ? { background: '#ECFDF5', color: '#047857' }
                                                                        : { background: '#FFFBEB', color: '#B45309' }
                                                                }
                                                                title={sig.preco_tela != null ? 'Cotação real na B3 (opcoes.net.br)' : 'Prêmio estimado via Black-Scholes'}
                                                            >
                                                                {sig.preco_tela != null ? 'Book B3' : 'Est. BS'}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-2 text-right">
                                                            {sig.greeks?.delta != null ? sig.greeks.delta.toFixed(2) : '—'}
                                                        </td>
                                                        <td className="py-2 px-2 text-right">{sig.rr_alvo1?.toFixed(1)}x</td>
                                                        <td className="py-2 px-2 text-right font-extrabold text-blue-700">
                                                            {getSignalScore(sig)}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                /* ── MODO CARDS (Agrupado por ativo em Accordions + Comparação de Vencimentos) ── */
                                <div className="space-y-3">
                                    {gruposPorAtivo.map((grupo) => {
                                        const isCollapsed = collapsedTickers[grupo.ticker] === true;
                                        const isCall = grupo.tipoSinal === 'CALL';
                                        const hasMultiVenc = grupo.vencComparativo.length >= 2;
                                        return (
                                            <div
                                                key={grupo.ticker}
                                                className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                                            >
                                                {/* Cabeçalho do grupo de ativo */}
                                                <button
                                                    type="button"
                                                    aria-expanded={!isCollapsed}
                                                    onClick={() => toggleAccordion(grupo.ticker)}
                                                    className="w-full px-4 py-3 bg-white hover:bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-left transition-colors"
                                                >
                                                    <div className="flex flex-wrap items-center gap-2.5">
                                                        {isCollapsed ? (
                                                            <ChevronRight className="w-4 h-4 text-dw-ink" />
                                                        ) : (
                                                            <ChevronDown className="w-4 h-4 text-dw-ink" />
                                                        )}
                                                        <div>
                                                            <span className="text-base font-extrabold text-dw-ink">
                                                                {grupo.ticker}
                                                            </span>
                                                            <span className="text-xs font-medium text-dw-ink ml-2">
                                                                {grupo.nome}
                                                            </span>
                                                        </div>
                                                        <span className="text-xs font-semibold text-dw-ink bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                                                            {grupo.items.length}{' '}
                                                            {grupo.items.length === 1
                                                                ? 'oportunidade'
                                                                : 'oportunidades'}
                                                        </span>
                                                        <span
                                                            className="text-[11px] font-bold px-2.5 py-0.5 rounded-md"
                                                            style={{
                                                                background: isCall ? '#DCFCE7' : '#FEE2E2',
                                                                color: isCall ? '#047857' : '#B91C1C',
                                                            }}
                                                        >
                                                            {grupo.tipoSinal}
                                                            {grupo.setupLabel ? ` · ${grupo.setupLabel}` : ''}
                                                        </span>
                                                    </div>

                                                    <div className="text-right">
                                                        <span className="text-[10px] font-semibold text-dw-ink block leading-none">
                                                            Score médio
                                                        </span>
                                                        <span className="font-mono text-sm font-extrabold text-blue-700">
                                                            {grupo.scoreMedio}
                                                            <span className="text-dw-ink font-medium text-xs">/100</span>
                                                        </span>
                                                    </div>
                                                </button>

                                                {/* Corpo expandido do ativo */}
                                                {!isCollapsed && (
                                                    <div className="p-3 border-t border-slate-200">
                                                        <div
                                                            className={
                                                                hasMultiVenc
                                                                    ? 'grid grid-cols-1 lg:grid-cols-12 gap-3 items-start'
                                                                    : 'space-y-3'
                                                            }
                                                        >
                                                            {/* Mini-tabela Comparação de vencimentos (lado esquerdo) */}
                                                            {hasMultiVenc && (
                                                                <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                                                                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-dw-ink">
                                                                        <Scale className="w-3.5 h-3.5 text-blue-600" />
                                                                        Comparação de vencimentos
                                                                    </div>
                                                                    <div className="overflow-x-auto">
                                                                        <table className="w-full text-left border-collapse text-[11px]">
                                                                            <thead>
                                                                                <tr className="border-b border-slate-200">
                                                                                    <th className="py-1.5 pr-1 font-bold text-dw-ink">Métrica</th>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => {
                                                                                        const vUid = getSignalUid(vSig, vi);
                                                                                        const active = selectedSignal && getSignalUid(selectedSignal) === vUid;
                                                                                        return (
                                                                                            <th key={vUid} className="py-1.5 px-1 text-center">
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => setSelectedUid(vUid)}
                                                                                                    className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] transition-colors ${
                                                                                                        active
                                                                                                            ? 'bg-blue-600 text-white'
                                                                                                            : 'bg-slate-100 text-dw-ink hover:bg-blue-50'
                                                                                                    }`}
                                                                                                >
                                                                                                    {formatVencimentoCurto(vSig)}
                                                                                                </button>
                                                                                            </th>
                                                                                        );
                                                                                    })}
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className="divide-y divide-slate-100 font-mono text-dw-ink">
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">Série</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center font-bold text-blue-700 text-[10px]">
                                                                                            {vSig.ticker_opcao && !vSig.ticker_opcao.startsWith('N/A')
                                                                                                ? vSig.ticker_opcao
                                                                                                : vSig.moneyness ?? 'OTM'}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">Score</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center font-bold">
                                                                                            {getSignalScore(vSig)}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">Strike</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center">
                                                                                            R$ {vSig.strike_ref?.toFixed(2)}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">Prêmio</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center font-bold">
                                                                                            R$ {(vSig.preco_tela ?? vSig.premio_est)?.toFixed(2)}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">Delta</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center">
                                                                                            {vSig.greeks?.delta != null ? vSig.greeks.delta.toFixed(2) : '—'}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">DTE</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center">
                                                                                            {vSig.dte}d
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                                <tr>
                                                                                    <td className="py-1.5 pr-1 font-sans font-semibold">POP</td>
                                                                                    {grupo.vencComparativo.map((vSig, vi) => (
                                                                                        <td key={vi} className="py-1.5 px-1 text-center">
                                                                                            {vSig.greeks?.prob_profit != null
                                                                                                ? `${(vSig.greeks.prob_profit * 100).toFixed(0)}%`
                                                                                                : '—'}
                                                                                        </td>
                                                                                    ))}
                                                                                </tr>
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                </div>
                                                            )}

                                                            {/* Stack de Cards do ativo */}
                                                            <div className={hasMultiVenc ? 'lg:col-span-8 space-y-3' : 'space-y-3'}>
                                                                {grupo.items.map((signal, idx) => {
                                                                    const vKey = getSignalVencimentoKey(signal);
                                                                    const uid = getSignalUid(signal, idx);
                                                                    const grupoSeries = seriesPorGrupo.get(`${signal.ticker}::${vKey}`) ?? [];
                                                                    const isSel = selectedSignal != null && getSignalUid(selectedSignal) === uid;
                                                                    return (
                                                                        <SignalCard
                                                                            key={uid}
                                                                            signal={signal}
                                                                            seriesComparativo={grupoSeries}
                                                                            selected={isSel}
                                                                            onSelect={() => setSelectedUid(uid)}
                                                                        />
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Coluna Lateral Sticky (4 cols): Análise da Oportunidade */}
                    <div className="xl:col-span-4 xl:sticky xl:top-6">
                        <OpportunityInspector signal={selectedSignal} />
                    </div>
                </div>
            )}
        </main>
    );
}
