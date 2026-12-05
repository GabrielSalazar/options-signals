'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { fetchScan, getBackendUrl } from '@/lib/api';
import { BACKEND_URL } from '@/lib/config';
import { ALL_B3_TICKERS } from '@/lib/tickers';
import { SetupOperacional, Signal } from '@/types/signals';
import SignalCard from '@/components/SignalCard';
import PerfilSelector from '@/components/PerfilSelector';
import MoneynessSelector, { type FiltroMoneyness } from '@/components/MoneynessSelector';
import VolatilidadeSelector from '@/components/VolatilidadeSelector';
import { FILTRO_LABEL, passaNoPerfil, type FiltroPerfil } from '@/lib/risk-profile';
import {
    VOLATILIDADE_LABEL,
    passaNaVolatilidade,
    type FiltroVolatilidade,
} from '@/lib/volatility-filter';
import {
    PRESETS_ESTRATEGIA,
    passaNoPreset,
    type PresetEstrategia,
} from '@/lib/scanner-presets';
import { AlertCircle, Search, Activity, ArrowRight, ChevronDown, ChevronUp, SlidersHorizontal, Wifi, WifiOff, Zap, RotateCcw } from 'lucide-react';
import { Slider } from '@/components/ui/slider';

type BackendStatus = 'checking' | 'waking' | 'online' | 'offline';
type FiltroDirecao = 'TODAS' | 'CALL' | 'PUT';
type FiltroSetup = 'TODOS' | SetupOperacional;

const SETUP_FILTER_OPTIONS: { id: FiltroSetup; label: string; title: string }[] = [
    { id: 'TODOS', label: 'Todos', title: 'Exibe todos os tipos de setup' },
    { id: 'ROMPIMENTO_DONCHIAN', label: 'Rompimento 20D', title: 'Rompimento confirmado da máxima/mínima de 20 pregões (Donchian + Volume + ADX)' },
    { id: 'PULLBACK_TENDENCIA', label: 'Pullback', title: 'Reteste na EMA21 em tendência alinhada (EMA9/21/50 + SuperTrend)' },
    { id: 'EXPLOSAO_SQUEEZE', label: 'Squeeze', title: 'Disparo de TTM Squeeze (expansão de volatilidade)' },
    { id: 'REVERSAO_EXAUSTAO', label: 'Reversão', title: 'Reversão de exaustão (RSI/Stoch extremo ou esticamento ATR)' },
    { id: 'MOMENTUM_CONTINUACAO', label: 'Momentum', title: 'Continuação de momentum / confluência clássica' },
];

const WAKE_TIMEOUT_S = 90;
const HEALTH_RETRY_INTERVAL_S = 6;
const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v1';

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
    const [showFilters, setShowFilters] = useState(false);
    const [isBatchScan, setIsBatchScan] = useState(false);
    const [sseProgress, setSseProgress] = useState({ completed: 0, total: 0, lastTicker: '' });

    const [minVolume, setMinVolume] = useState(0);
    const [minDTE, setMinDTE] = useState(0);
    const [maxDTE, setMaxDTE] = useState(90);
    const [minConfidence, setMinConfidence] = useState(0);
    const [minDelta, setMinDelta] = useState(0.0);
    const [maxDelta, setMaxDelta] = useState(1.0);
    const [moneyness, setMoneyness] = useState<FiltroMoneyness>('TODAS');
    const [direcao, setDirecao] = useState<FiltroDirecao>('TODAS');
    const [perfil, setPerfil] = useState<FiltroPerfil>('TODOS');
    const [volatilidade, setVolatilidade] = useState<FiltroVolatilidade>('TODAS');
    const [preset, setPreset] = useState<PresetEstrategia>('TODOS');
    const [filtroSetup, setFiltroSetup] = useState<FiltroSetup>('TODOS');
    const [apenasSemRuido, setApenasSemRuido] = useState(false);
    const [apenasSemVetos, setApenasSemVetos] = useState(false);
    const [apenasSemanalAlinhado, setApenasSemanalAlinhado] = useState(false);
    const [apenasRsIbov, setApenasRsIbov] = useState(false);
    const [apenasSqueeze, setApenasSqueeze] = useState(false);
    const [filtroTicker, setFiltroTicker] = useState('');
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

    const limparFiltros = () => {
        setMinVolume(0);
        setMinDTE(0);
        setMaxDTE(90);
        setMinConfidence(0);
        setMinDelta(0.0);
        setMaxDelta(1.0);
        setMoneyness('TODAS');
        setDirecao('TODAS');
        setPerfil('TODOS');
        setVolatilidade('TODAS');
        setPreset('TODOS');
        setFiltroSetup('TODOS');
        setApenasSemRuido(false);
        setApenasSemVetos(false);
        setApenasSemanalAlinhado(false);
        setApenasRsIbov(false);
        setApenasSqueeze(false);
        setFiltroTicker('');
    };

    const isMatchesFilters = (signal: Signal): boolean => {
        if (!passaNoPreset(signal, preset)) return false;
        if (filtroSetup !== 'TODOS' && signal.setup_operacional !== filtroSetup) return false;
        if (moneyness !== 'TODAS' && (signal.moneyness ?? 'OTM') !== moneyness) return false;
        if (direcao !== 'TODAS' && signal.tipo_sinal !== direcao) return false;
        if (apenasSemRuido && signal.qualidade_sinal?.nivel === 'BAIXA') return false;
        if (apenasSemVetos && (signal.vetos_v2?.length ?? 0) > 0) return false;
        if (apenasSemanalAlinhado && signal.mtf_alinhado !== true) return false;
        if (apenasRsIbov && signal.rs_ibov_alinhado !== true) return false;
        if (apenasSqueeze && !signal.squeeze_release && !signal.squeeze_on) return false;
        if (filtroTicker.trim()) {
            const q = filtroTicker.trim().toUpperCase();
            const matchTicker = signal.ticker.toUpperCase().includes(q);
            const matchNome = signal.nome?.toUpperCase().includes(q) ?? false;
            const matchOpcao = signal.ticker_opcao?.toUpperCase().includes(q) ?? false;
            if (!matchTicker && !matchNome && !matchOpcao) return false;
        }
        if (!passaNoPerfil(signal, perfil)) return false;
        if (!passaNaVolatilidade(signal, volatilidade)) return false;

        const confidenceScore = signal.score_ponderado ?? (signal.score * 10);
        if (confidenceScore < minConfidence) return false;
        if (minVolume > 0 && signal.vol_media_20 !== undefined) {
            const volInThousands = signal.vol_media_20 / 1000;
            if (volInThousands < minVolume) return false;
        }
        if (Number.isFinite(minDTE) && signal.dte < minDTE) return false;
        if (Number.isFinite(maxDTE) && signal.dte > maxDTE) return false;
        if (signal.greeks?.delta !== undefined) {
            const deltaAbs = Math.abs(signal.greeks.delta);
            if (Number.isFinite(minDelta) && deltaAbs < minDelta) return false;
            if (Number.isFinite(maxDelta) && deltaAbs > maxDelta) return false;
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
    const ocultosFiltros = results.length - visiveis.length;
    const ativosUnicos = new Set(results.map((s) => s.ticker)).size;
    const lastScanLabel = lastScanAt
        ? new Date(lastScanAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : null;
    const isDisabled = loading || backendStatus === 'checking' || backendStatus === 'waking' || backendStatus === 'offline';

    return (
        <main className="main-content">
            <div className="page-header">
                <div>
                    <h1 className="font-serif">Opportunity Scanner</h1>
                    <p className="mt-2 text-dw-ink-light text-lg">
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
                            <p className="text-xs text-dw-ink-muted">Conectando ao servidor FastAPI</p>
                        </div>
                        <Activity className="w-4 h-4 animate-spin ml-auto text-dw-ink-muted" />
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
                            <p className="text-xs text-dw-ink-muted mb-3">
                                O Render free tier hiberna após 15 min. O servidor leva ~45s para iniciar. Tentando a cada {HEALTH_RETRY_INTERVAL_S}s.
                            </p>
                            <div className="w-full h-1.5 rounded-full" style={{ background: 'var(--dw-bg-soft)' }}>
                                <div className="h-1.5 rounded-full transition-all duration-1000" style={{ width: `${progressPct}%`, background: '#F59E0B' }} />
                            </div>
                            <p className="text-[10px] text-dw-ink-muted mt-1.5 text-right">{Math.max(0, WAKE_TIMEOUT_S - wakeElapsed)}s restantes até timeout</p>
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
                                <p className="text-xs text-dw-ink-muted">Não foi possível conectar após {WAKE_TIMEOUT_S}s.</p>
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

            {/* ── Scan Form ──────────────────────────────────── */}
            <div className="card mb-8">
                <div className="flex items-center gap-2 mb-4">
                    <Search className="w-5 h-5 text-dw-blue" />
                    <h3 className="font-serif">Novo Scan</h3>
                </div>
                <form onSubmit={handleScan} className="space-y-6">
                    <div className="flex flex-col sm:flex-row gap-4 items-end">
                        <div className="w-full sm:w-1/2">
                            <label className="block text-sm font-semibold text-dw-ink-mid mb-1">
                                Ticker{' '}
                                <span className="font-normal text-dw-ink-muted">
                                    {ticker.trim() ? '— scan individual (carrega ITM, ATM e OTM)' : `— vazio = todos os ${ALL_B3_TICKERS.length} ativos B3 (ITM, ATM e OTM)`}
                                </span>
                            </label>
                            <input
                                value={ticker}
                                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                                placeholder={`Vazio = scan completo (${ALL_B3_TICKERS.length} ativos)`}
                                className="w-full bg-dw-bg-soft border border-dw-rule rounded-md px-3 py-2 font-mono text-lg uppercase tracking-wider text-dw-ink focus:outline-none focus:border-dw-blue transition-colors"
                            />
                            {backendStatus === 'online' && (
                                <p className="text-[10px] text-dw-ink-muted mt-1">
                                    Um único scan guarda todas as séries (ITM, ATM e OTM) — depois filtre à vontade sem recarregar.
                                </p>
                            )}
                        </div>
                        <button type="button" onClick={() => setShowFilters(!showFilters)} className="btn-secondary flex items-center gap-2">
                            <SlidersHorizontal className="w-4 h-4" />
                            Filtros avançados {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                        <button
                            type="submit"
                            disabled={isDisabled}
                            className="btn-demo flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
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

                    {showFilters && (
                        <div className="pt-4 border-t border-dw-rule-soft grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <label className="label">Volume Mínimo</label>
                                    <span className="text-xs font-mono text-dw-blue">{minVolume.toLocaleString()}</span>
                                </div>
                                <Slider value={[minVolume]} onValueChange={(v) => setMinVolume(v[0])} max={5000} step={100} className="py-2" />
                            </div>
                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <label className="label">DTE (dias)</label>
                                    <span className="text-xs font-mono text-dw-blue">{minDTE}–{maxDTE}</span>
                                </div>
                                <div className="flex gap-3">
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink-muted">Mín</label>
                                        <input type="number" value={minDTE} onChange={(e) => setMinDTE(parseInt(e.target.value))} className="w-full h-8 bg-dw-bg-soft border border-dw-rule rounded px-2 text-xs text-dw-ink" />
                                    </div>
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink-muted">Máx</label>
                                        <input type="number" value={maxDTE} onChange={(e) => setMaxDTE(parseInt(e.target.value))} className="w-full h-8 bg-dw-bg-soft border border-dw-rule rounded px-2 text-xs text-dw-ink" />
                                    </div>
                                </div>
                            </div>
                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <label className="label">Confiança Mínima</label>
                                    <span className="text-xs font-mono text-dw-blue">{minConfidence}%</span>
                                </div>
                                <Slider value={[minConfidence]} onValueChange={(v) => setMinConfidence(v[0])} max={100} step={5} className="py-2" />
                            </div>
                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <label className="label">Delta Range</label>
                                    <span className="text-xs font-mono text-dw-blue">{minDelta.toFixed(2)}–{maxDelta.toFixed(2)}</span>
                                </div>
                                <div className="flex gap-3">
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink-muted">Mín</label>
                                        <input type="number" step="0.05" value={minDelta} onChange={(e) => setMinDelta(parseFloat(e.target.value))} className="w-full h-8 bg-dw-bg-soft border border-dw-rule rounded px-2 text-xs text-dw-ink" />
                                    </div>
                                    <div className="flex-1">
                                        <label className="text-[10px] text-dw-ink-muted">Máx</label>
                                        <input type="number" step="0.05" value={maxDelta} onChange={(e) => setMaxDelta(parseFloat(e.target.value))} className="w-full h-8 bg-dw-bg-soft border border-dw-rule rounded px-2 text-xs text-dw-ink" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </form>

                {/* SSE progress bar */}
                {loading && isBatchScan && sseProgress.total > 0 && (
                    <div className="mt-4 pt-4 border-t border-dw-rule-soft">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-dw-ink-muted">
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
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-2 text-dw-green bg-emerald-50 w-fit px-4 py-1.5 rounded-full border border-emerald-100 text-sm font-semibold">
                                <Activity className="w-4 h-4" />
                                {visiveis.length} de {results.length} {results.length === 1 ? 'série' : 'séries'}
                                {ativosUnicos > 0 ? ` (${ativosUnicos} ${ativosUnicos === 1 ? 'ativo' : 'ativos'})` : ''}
                                {searchedTicker ? ` · ${searchedTicker}` : ''}
                                {loading && isBatchScan && ' · scan em andamento...'}
                            </div>
                            {lastScanLabel && !loading && (
                                <span className="text-xs text-dw-ink-muted">
                                    Em memória desde {lastScanLabel} · filtros instantâneos
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                value={filtroTicker}
                                onChange={(e) => setFiltroTicker(e.target.value.toUpperCase())}
                                placeholder="Filtrar nos resultados (ex: PETR4)..."
                                className="h-8 bg-dw-bg-soft border border-dw-rule rounded-md px-2.5 font-mono text-xs uppercase text-dw-ink focus:outline-none focus:border-dw-blue"
                            />
                            <div
                                role="group"
                                aria-label="Direção do sinal"
                                className="inline-flex items-center gap-1 rounded-lg border border-dw-rule p-1"
                            >
                                {(['TODAS', 'CALL', 'PUT'] as const).map((op) => {
                                    const ativo = direcao === op;
                                    return (
                                        <button
                                            key={op}
                                            type="button"
                                            aria-pressed={ativo}
                                            onClick={() => setDirecao(op)}
                                            className="text-xs font-semibold px-2.5 py-1 rounded-md transition-colors"
                                            style={
                                                ativo
                                                    ? {
                                                        background: op === 'CALL' ? 'var(--dw-green)' : op === 'PUT' ? 'var(--dw-red)' : 'var(--dw-blue)',
                                                        color: '#fff',
                                                    }
                                                    : { color: 'var(--dw-ink-mid)' }
                                            }
                                        >
                                            {op === 'TODAS' ? 'CALL/PUT' : op}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Presets de estratégia">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink-muted">
                            Estratégia:
                        </span>
                        {PRESETS_ESTRATEGIA.map((p) => {
                            const ativo = preset === p.id;
                            return (
                                <button
                                    key={p.id}
                                    type="button"
                                    aria-pressed={ativo}
                                    title={p.descricao}
                                    onClick={() => setPreset(p.id)}
                                    className="text-xs font-semibold px-3 py-1 rounded-full border transition-colors"
                                    style={
                                        ativo
                                            ? { background: 'var(--dw-blue)', color: '#fff', borderColor: 'var(--dw-blue)' }
                                            : { background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-mid)', borderColor: 'var(--dw-rule)' }
                                    }
                                >
                                    {p.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <MoneynessSelector valor={moneyness} onChange={setMoneyness} />
                        <VolatilidadeSelector valor={volatilidade} onChange={setVolatilidade} />
                        <PerfilSelector valor={perfil} onChange={setPerfil} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtro de setup operacional">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink-muted">
                            Setup:
                        </span>
                        {SETUP_FILTER_OPTIONS.map((op) => {
                            const ativo = filtroSetup === op.id;
                            return (
                                <button
                                    key={op.id}
                                    type="button"
                                    aria-pressed={ativo}
                                    title={op.title}
                                    onClick={() => setFiltroSetup(op.id)}
                                    className="text-xs font-semibold px-3 py-1 rounded-full border transition-colors"
                                    style={
                                        ativo
                                            ? { background: 'var(--dw-blue)', color: '#fff', borderColor: 'var(--dw-blue)' }
                                            : { background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-mid)', borderColor: 'var(--dw-rule)' }
                                    }
                                >
                                    {op.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtros anti-ruído">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink-muted">
                            Anti-ruído:
                        </span>
                        {[
                            {
                                label: 'Sem ruído',
                                ativo: apenasSemRuido,
                                toggle: () => setApenasSemRuido((v) => !v),
                                title: 'Oculta sinais classificados como Ruidosos (2+ alertas de lateralidade, esticamento ou vetos)',
                            },
                            {
                                label: 'Sem vetos',
                                ativo: apenasSemVetos,
                                toggle: () => setApenasSemVetos((v) => !v),
                                title: 'Exibe apenas sinais sem vetos técnicos (ADX, SuperTrend, EMA200, Bandas)',
                            },
                            {
                                label: 'Semanal ✓',
                                ativo: apenasSemanalAlinhado,
                                toggle: () => setApenasSemanalAlinhado((v) => !v),
                                title: 'Exibe apenas sinais alinhados à tendência semanal (MTF)',
                            },
                            {
                                label: 'RS vs IBOV ✓',
                                ativo: apenasRsIbov,
                                toggle: () => setApenasRsIbov((v) => !v),
                                title: 'Exibe apenas ativos com Força Relativa 20d a favor do sinal vs IBOV (BOVA11)',
                            },
                            {
                                label: 'Squeeze ⚡',
                                ativo: apenasSqueeze,
                                toggle: () => setApenasSqueeze((v) => !v),
                                title: 'Exibe apenas ativos em TTM Squeeze (compressão ou disparo)',
                            },
                        ].map((f) => (
                            <button
                                key={f.label}
                                type="button"
                                aria-pressed={f.ativo}
                                title={f.title}
                                onClick={f.toggle}
                                className="text-xs font-semibold px-3 py-1 rounded-full border transition-colors"
                                style={
                                    f.ativo
                                        ? { background: 'var(--dw-green)', color: '#fff', borderColor: 'var(--dw-green)' }
                                        : { background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-mid)', borderColor: 'var(--dw-rule)' }
                                }
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>

                    {ocultosFiltros > 0 && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-dw-ink-muted">
                            <span>
                                {ocultosFiltros} {ocultosFiltros === 1 ? 'sinal oculto' : 'sinais ocultos'} pelos filtros ativos
                                {moneyness !== 'TODAS' ? ` · série ${moneyness}` : ''}
                                {direcao !== 'TODAS' ? ` · ${direcao}` : ''}
                                {volatilidade !== 'TODAS' ? ` · vol ${VOLATILIDADE_LABEL[volatilidade]}` : ''}
                                {perfil !== 'TODOS' ? ` · perfil ${FILTRO_LABEL[perfil]}` : ''}.
                            </span>
                            <button
                                type="button"
                                onClick={limparFiltros}
                                className="inline-flex items-center gap-1 font-semibold text-dw-blue hover:underline"
                            >
                                <RotateCcw className="w-3 h-3" />
                                Limpar filtros
                            </button>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {visiveis.map((signal, idx) => (
                            <SignalCard key={`${signal.ticker}-${signal.moneyness ?? 'OTM'}-${idx}`} signal={signal} />
                        ))}
                    </div>
                </div>
            )}
        </main>
    );
}
