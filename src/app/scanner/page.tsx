'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { fetchScan, getBackendUrl } from '@/lib/api';
import { BACKEND_URL } from '@/lib/config';
import { ALL_B3_TICKERS } from '@/lib/tickers';
import { Moneyness, SerieComparativo, Signal } from '@/types/signals';
import SignalCard from '@/components/SignalCard';
import ScannerFilterPanel, {
    DEFAULT_SCANNER_FILTERS,
    getSignalVencimentoKey,
    type ScannerFiltersState,
} from '@/components/ScannerFilterPanel';
import { passaNoPerfil } from '@/lib/risk-profile';
import { passaNaVolatilidade } from '@/lib/volatility-filter';
import { passaNoPreset } from '@/lib/scanner-presets';
import { AlertCircle, Search, Activity, ArrowRight, Wifi, WifiOff, Zap } from 'lucide-react';

type BackendStatus = 'checking' | 'waking' | 'online' | 'offline';

const WAKE_TIMEOUT_S = 90;
const HEALTH_RETRY_INTERVAL_S = 6;
const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';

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

const DEMO_SIGNALS: Signal[] = [
    {
        ticker: 'PETR4', nome: 'Petrobras PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
        preco_acao: 37.50, ticker_opcao: 'PETRF380', strike_ref: 39.38, dist_otm_pct: 5, hv_20d: 32.5, dte: 21,
        mes_venc: 6, ano_venc: 2026, premio_est: 0.45, preco_tela: 0.43, entrada_min: 0.40, entrada_max: 0.50,
        alvo1: 0.56, alvo2: 1.13, alvo_final: 2.25, stop: 0.26, rr_alvo1: 0.8, rr_alvo2: 1.51,
        rr_final: 3.96, score: 8, stoch_k: 22.5, rsi: 32.1, vol_ratio: 1.8,
        gatilhos: ['📈 Estocástico: cruzamento altista em sobrevenda', '📈 RSI sobrevenda: 32.1', '📈 Preço em suporte 20D: R$36.50', '📈 EMA9 cruzou acima EMA21'],
    },
    {
        ticker: 'VALE3', nome: 'Vale', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
        preco_acao: 68.20, ticker_opcao: 'VALEP645', strike_ref: 64.59, dist_otm_pct: 5, hv_20d: 28.2, dte: 21,
        mes_venc: 6, ano_venc: 2026, premio_est: 0.38, preco_tela: 0.36, entrada_min: 0.34, entrada_max: 0.42,
        alvo1: 0.47, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.68, rr_alvo2: 1.92,
        rr_final: 3.93, score: 7, stoch_k: 78.5, rsi: 68.3, vol_ratio: 1.6,
        gatilhos: ['📉 Estocástico: cruzamento baixista em sobrecompra', '📉 RSI sobrecompra: 68.3', '📉 Preço em resistência 20D'],
    },
    {
        ticker: 'MGLU3', nome: 'Magazine Luiza', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
        preco_acao: 9.85, ticker_opcao: 'MGLUF109', strike_ref: 10.95, dist_otm_pct: 11, hv_20d: 42.1, dte: 21,
        mes_venc: 6, ano_venc: 2026, premio_est: 0.32, preco_tela: 0.31, entrada_min: 0.29, entrada_max: 0.35,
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
    const [filters, setFilters] = useState<ScannerFiltersState>(DEFAULT_SCANNER_FILTERS);
    const [lastScanAt, setLastScanAt] = useState<string | null>(null);

    const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
    const [wakeElapsed, setWakeElapsed] = useState(0);
    const [justCameOnline, setJustCameOnline] = useState(false);

    const elapsedRef = useRef(0);
    const elapsedIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const mountedRef = useRef(true);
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
                cache: 'no-store' 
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

    const updateFilter = <K extends keyof ScannerFiltersState>(
        key: K,
        value: ScannerFiltersState[K]
    ) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
    };

    const patchFilters = (patch: Partial<ScannerFiltersState>) => {
        setFilters((prev) => ({ ...prev, ...patch }));
    };

    const limparFiltros = () => {
        setFilters(DEFAULT_SCANNER_FILTERS);
    };

    const isMatchesFilters = (signal: Signal): boolean => {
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
        if (filters.filtroTicker.trim()) {
            const q = filters.filtroTicker.trim().toUpperCase();
            const matchTicker = signal.ticker.toUpperCase().includes(q);
            const matchNome = signal.nome?.toUpperCase().includes(q) ?? false;
            const matchOpcao = signal.ticker_opcao?.toUpperCase().includes(q) ?? false;
            if (!matchTicker && !matchNome && !matchOpcao) return false;
        }
        if (!passaNoPerfil(signal, filters.perfil)) return false;
        if (!passaNaVolatilidade(signal, filters.volatilidade)) return false;

        const score = signal.score_ponderado ?? (signal.score * 10);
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
    };

    const handleScan = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (backendStatus !== 'online') return;

        // Close any existing SSE
        if (esRef.current) { esRef.current.close(); esRef.current = null; }

        setLoading(true);
        setError('');
        setResults([]);
        setSearchedTicker('');
        const isBatch = !ticker.trim();
        setIsBatchScan(isBatch);

        if (isBatch) {
            // ── Batch scan via SSE stream (carrega todas as séries ITM/ATM/OTM de uma vez) ──
            setSseProgress({ completed: 0, total: ALL_B3_TICKERS.length, lastTicker: '' });
            const backendUrl = getBackendUrl();
            const tickersParam = ALL_B3_TICKERS.join(',');
            const es = new EventSource(`${backendUrl}/signals/scan/stream?tickers=${tickersParam}&moneyness=ALL`);
            esRef.current = es;
            const accumulated: Signal[] = [];

            es.onmessage = (event) => {
                if (!mountedRef.current) { es.close(); return; }
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'progress') {
                        setSseProgress({ completed: data.completed, total: data.total, lastTicker: data.ticker });
                        const batchSignals: Signal[] = Array.isArray(data.signals)
                            ? data.signals
                            : data.has_signal && data.signal
                                ? [data.signal]
                                : [];
                        if (batchSignals.length > 0) {
                            // Guarda TODOS os sinais brutos sem descartar — os filtros rodam instantaneamente no cliente
                            accumulated.push(...batchSignals);
                            setResults([...accumulated]);
                        }
                    } else if (data.type === 'done') {
                        es.close();
                        esRef.current = null;
                        setLoading(false);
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
                if (accumulated.length === 0) setError('Erro na conexão com o backend. Tente novamente.');
            };
        } else {
            // ── Single ticker scan (carrega ITM/ATM/OTM de uma vez) ──────────
            try {
                const data = await fetchScan(ticker.trim(), { moneyness: 'ALL' });
                const signals: Signal[] = Array.isArray(data.sinais)
                    ? data.sinais
                    : data.sinal
                        ? [data.sinal]
                        : [];
                const tickerLabel = ticker.trim().toUpperCase();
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
                const e = err as { response?: { data?: { detail?: string } }; message?: string };
                setError(e.response?.data?.detail || e.message || 'Falha ao escanear.');
            } finally {
                setLoading(false);
            }
        }
    };

    const progressPct = Math.min((wakeElapsed / WAKE_TIMEOUT_S) * 100, 100);
    const ssePct = sseProgress.total > 0 ? Math.round((sseProgress.completed / sseProgress.total) * 100) : 0;
    const visiveis = results.filter(isMatchesFilters);
    const ativosUnicos = new Set(results.map((s) => s.ticker)).size;

    // Agrupa séries visíveis por (ticker, vencimento) em ordem ITM → ATM → OTM.
    // Quando os filtros deixam apenas 1 série no grupo, o card mostra só o selo
    // "SÉRIE <código>"; quando restam 2+, exibe também a mini-tabela comparativa.
    const ORDEM_MONEYNESS: Record<Moneyness, number> = { ITM: 0, ATM: 1, OTM: 2 };
    const seriesPorGrupo = new Map<string, SerieComparativo[]>();
    for (const s of visiveis) {
        const gKey = `${s.ticker}::${getSignalVencimentoKey(s)}`;
        const lista = seriesPorGrupo.get(gKey) ?? [];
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
        seriesPorGrupo.set(gKey, lista);
    }
    seriesPorGrupo.forEach((lista) => {
        lista.sort((a, b) => ORDEM_MONEYNESS[a.moneyness] - ORDEM_MONEYNESS[b.moneyness]);
    });
    const lastScanLabel = lastScanAt
        ? new Date(lastScanAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : null;
    const isDisabled = loading || backendStatus === 'checking' || backendStatus === 'waking' || backendStatus === 'offline';

    return (
        <main className="main-content">
            <div className="page-header">
                <div>
                    <h1 className="font-serif">Opportunity Scanner</h1>
                    <p className="mt-2 text-dw-ink text-lg">
                        Scan em tempo real para High IV, RSI Reversions e Gamma Squeezes em opções da B3.
                    </p>
                </div>
                <div className="flex items-center gap-2 self-start mt-2">
                    {backendStatus === 'online' && (
                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                            style={{ background: 'var(--dw-green-soft)', color: 'var(--dw-green)' }}>
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                            Backend online
                        </span>
                    )}
                    {(backendStatus === 'checking' || backendStatus === 'waking') && (
                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                            style={{ background: '#FEF3C7', color: '#92400E' }}>
                            <Activity className="w-3 h-3 animate-spin" />
                            Acordando...
                        </span>
                    )}
                    {backendStatus === 'offline' && (
                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                            style={{ background: 'var(--dw-red-soft)', color: 'var(--dw-red)' }}>
                            <WifiOff className="w-3 h-3" />
                            Offline
                        </span>
                    )}
                </div>
            </div>

            {/* ── Wake-up banners ──────────────────────────────── */}
            {backendStatus === 'checking' && (
                <div className="card mb-6" style={{ borderColor: '#FCD34D', borderWidth: '1.5px' }}>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: '#FEF3C7' }}>
                            <Wifi className="w-5 h-5" style={{ color: '#92400E' }} />
                        </div>
                        <div>
                            <p className="text-sm font-semibold" style={{ color: '#92400E' }}>Verificando backend...</p>
                            <p className="text-xs text-dw-ink">Conectando ao servidor FastAPI</p>
                        </div>
                        <Activity className="w-4 h-4 animate-spin ml-auto text-dw-ink" />
                    </div>
                </div>
            )}

            {backendStatus === 'waking' && (
                <div className="card mb-6" style={{ borderColor: '#FCD34D', borderWidth: '1.5px' }}>
                    <div className="flex items-start gap-4">
                        <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: '#FEF3C7' }}>
                            <Zap className="w-5 h-5" style={{ color: '#D97706' }} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                                <p className="text-sm font-semibold" style={{ color: '#92400E' }}>Backend acordando...</p>
                                <span className="font-mono text-sm font-bold" style={{ color: '#D97706' }}>{wakeElapsed}s</span>
                            </div>
                            <p className="text-xs text-dw-ink mb-3">
                                O Render free tier hiberna após 15 min. O servidor leva ~45s para iniciar. Tentando a cada {HEALTH_RETRY_INTERVAL_S}s.
                            </p>
                            <div className="w-full h-1.5 rounded-full" style={{ background: 'var(--dw-bg-soft)' }}>
                                <div className="h-1.5 rounded-full transition-all duration-1000" style={{ width: `${progressPct}%`, background: '#F59E0B' }} />
                            </div>
                            <p className="text-[10px] text-dw-ink mt-1.5 text-right">{Math.max(0, WAKE_TIMEOUT_S - wakeElapsed)}s restantes até timeout</p>
                        </div>
                    </div>
                </div>
            )}

            {backendStatus === 'offline' && (
                <>
                    <div className="card mb-4" style={{ borderColor: 'var(--dw-red)', borderWidth: '1.5px' }}>
                        <div className="flex items-center gap-4">
                            <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--dw-red-soft)' }}>
                                <WifiOff className="w-5 h-5 text-dw-red" />
                            </div>
                            <div className="flex-1">
                                <p className="text-sm font-semibold text-dw-red">Backend offline</p>
                                <p className="text-xs text-dw-ink">Não foi possível conectar após {WAKE_TIMEOUT_S}s.</p>
                            </div>
                            <button onClick={retryWake} className="btn-secondary text-sm flex-shrink-0">Tentar novamente</button>
                        </div>
                    </div>
                    <div className="card mb-6" style={{ borderColor: 'var(--dw-yellow)', background: '#FFFBEB' }}>
                        <div className="flex items-center gap-2">
                            <AlertCircle className="w-4 h-4" style={{ color: '#D97706' }} />
                            <p className="text-sm font-semibold" style={{ color: '#92400E' }}>Modo Demo · Sinais de exemplo</p>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
                        {DEMO_SIGNALS.map((signal) => (
                            <SignalCard key={signal.ticker} signal={signal} />
                        ))}
                    </div>
                </>
            )}

            {justCameOnline && (
                <div className="card mb-6" style={{ borderColor: 'var(--dw-green)', borderWidth: '1.5px', background: 'var(--dw-green-soft)' }}>
                    <div className="flex items-center gap-3">
                        <Wifi className="w-5 h-5 text-dw-green" />
                        <p className="text-sm font-semibold" style={{ color: 'var(--dw-green)' }}>Backend online! Pode escanear agora.</p>
                    </div>
                </div>
            )}

            {/* ── Scan Form (enxuto — filtros ficam no Painel de Filtros abaixo) ── */}
            <div className="card mb-6">
                <div className="flex items-center gap-2 mb-4">
                    <Search className="w-5 h-5 text-dw-blue" />
                    <h3 className="font-serif">Novo Scan</h3>
                </div>
                <form onSubmit={handleScan} className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-4 items-end">
                        <div className="w-full sm:flex-1">
                            <label className="block text-sm font-semibold text-dw-ink mb-1">
                                Ticker{' '}
                                <span className="font-normal text-dw-ink">
                                    {ticker.trim()
                                        ? '— scan individual (semanais reais + 3 mensais · ITM, ATM e OTM)'
                                        : `— vazio = todos os ${ALL_B3_TICKERS.length} ativos B3 (semanais reais + 3 mensais · ITM, ATM e OTM)`}
                                </span>
                            </label>
                            <input
                                value={ticker}
                                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                                placeholder={`Vazio = scan completo (${ALL_B3_TICKERS.length} ativos)`}
                                className="w-full bg-dw-bg-soft border border-dw-rule rounded-md px-3 py-2 font-mono text-lg uppercase tracking-wider text-dw-ink focus:outline-none focus:border-dw-blue transition-colors"
                            />
                            {backendStatus === 'online' && (
                                <p className="text-[11px] text-dw-ink mt-1">
                                    Um único scan carrega semanais + mensais (até ~2,5 meses) em ITM, ATM e OTM — depois filtre instantaneamente abaixo sem recarregar.
                                </p>
                            )}
                        </div>
                        <button
                            type="submit"
                            disabled={isDisabled}
                            className="btn-demo flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{ background: isDisabled ? undefined : 'var(--dw-blue)' }}
                        >
                            {loading && isBatchScan ? (
                                <><Activity className="w-4 h-4 animate-spin" /> {ssePct}% ({sseProgress.completed}/{sseProgress.total})</>
                            ) : loading ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Scanning...</>
                            ) : backendStatus === 'checking' ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Verificando...</>
                            ) : backendStatus === 'waking' ? (
                                <><Activity className="w-4 h-4 animate-spin" /> Aguarde ({wakeElapsed}s)</>
                            ) : ticker.trim() ? (
                                <>Scan {ticker} <ArrowRight className="w-4 h-4" /></>
                            ) : (
                                <>Scan B3 Completo <ArrowRight className="w-4 h-4" /></>
                            )}
                        </button>
                    </div>
                </form>

                {/* SSE progress bar */}
                {loading && isBatchScan && sseProgress.total > 0 && (
                    <div className="mt-4 pt-4 border-t border-dw-rule-soft">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-dw-ink">
                                Analisando{sseProgress.lastTicker ? ` · ${sseProgress.lastTicker}` : '...'}
                            </span>
                            <span className="text-xs font-mono font-bold text-dw-blue">
                                {sseProgress.completed}/{sseProgress.total}
                            </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-dw-bg-soft">
                            <div
                                className="h-1.5 rounded-full transition-all duration-300"
                                style={{ width: `${ssePct}%`, background: 'var(--dw-blue)' }}
                            />
                        </div>
                        {results.length > 0 && (
                            <p className="text-xs text-dw-green mt-1">{results.length} sinal(is) encontrado(s) até agora</p>
                        )}
                    </div>
                )}
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-100 rounded-lg flex items-center gap-3 text-dw-red mb-6">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <p className="text-sm">{error}</p>
                </div>
            )}

            {results.length > 0 && (
                <div className="space-y-6">
                    <ScannerFilterPanel
                        results={results}
                        visiveisCount={visiveis.length}
                        ativosUnicos={ativosUnicos}
                        searchedTicker={searchedTicker}
                        lastScanLabel={lastScanLabel}
                        loading={loading}
                        isBatchScan={isBatchScan}
                        filters={filters}
                        onChange={updateFilter}
                        onPatch={patchFilters}
                        onReset={limparFiltros}
                    />

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {visiveis.map((signal, idx) => {
                            const vKey = getSignalVencimentoKey(signal);
                            const grupoSeries = seriesPorGrupo.get(`${signal.ticker}::${vKey}`) ?? [];
                            return (
                                <SignalCard
                                    key={`${signal.ticker}-${vKey}-${signal.moneyness ?? 'OTM'}-${idx}`}
                                    signal={signal}
                                    seriesComparativo={grupoSeries}
                                />
                            );
                        })}
                    </div>
                </div>
            )}
        </main>
    );
}
