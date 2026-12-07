'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  Gauge,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtCcy, fmtNum } from '@/lib/format';
import { B3_CATALOG_MAP } from '@/lib/montagem-b3-catalog';
import {
  type SimEvent,
  type SimTrigger,
  fmtBrl,
  fmtDateBr,
  fmtN,
  fmtPct,
  optionSeriesCode,
  r2,
  todayUtc,
} from '@/lib/montagem-engine';
import {
  MONTAGEM_STORAGE_KEY,
  buildMontagemNewUrl,
  loadMontagemState,
  loadPortfolioHedges,
  saveMontagemState,
  savePortfolioHedges,
} from '@/lib/montagem-link';
import { type SimState, type SimToast, createSimState } from '@/lib/montagem-state';
import {
  type LiveQuotePatch,
  type ManualHedgePosition,
  applyLiveQuotesToWallet,
  cleanZero,
  closeOperationAtMarket,
  computeWalletStressMatrix,
  deleteOperationFromWallet,
  evaluateWallet,
  getWalletTickersToSync,
  renameOperationInWallet,
  resolveWalletAsset,
  settleWalletExpiries,
  updateOperationTrigger,
} from '@/lib/portfolio-wallet';
import PortfolioOperationCard from './PortfolioOperationCard';

type StatusFilter = 'open' | 'closed' | 'all';
type SortMode = 'recent' | 'dte' | 'worst_pnl' | 'best_pnl' | 'capital';
type HedgeType = 'stock' | 'call' | 'put';

interface ToastItem extends SimToast {
  id: number;
}

const QUICK_TICKERS = ['PETR4', 'VALE3', 'BOVA11', 'ITUB4', 'BBAS3', 'MGLU3'];
const B3_TICKER_RE = /^[A-Z]{4}\d{1,2}$/;

function fmtGamma(v: number): string {
  const clean = cleanZero(v);
  return `${clean >= 0 ? '+' : ''}${clean.toFixed(2).replace('.', ',')}`;
}

export default function PortfolioDashboard() {
  const [simState, setSimState] = useState<SimState>(() => createSimState());
  const [hasSavedWallet, setHasSavedWallet] = useState(false);
  const [manualHedges, setManualHedges] = useState<ManualHedgePosition[]>([]);

  // Filtros e controle da lista de operações
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [tickerFilter, setTickerFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Cenários de estresse e hedges avulsos
  const [stressDays, setStressDays] = useState<0 | 1 | 5 | 10>(0);
  const [showHedgesPanel, setShowHedgesPanel] = useState(false);
  const [newTicker, setNewTicker] = useState('PETR4');
  const [newType, setNewType] = useState<HedgeType>('stock');
  const [tickerError, setTickerError] = useState<string | null>(null);

  // Sync B3 ao vivo + toasts
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'live' | 'offline'>('idle');
  const [syncTime, setSyncTime] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const hydratedRef = useRef(false);
  const hasSavedWalletRef = useRef(false);
  const simStateRef = useRef<SimState>(simState);
  const manualHedgesRef = useRef<ManualHedgePosition[]>(manualHedges);
  const toastSeq = useRef(0);

  useEffect(() => {
    simStateRef.current = simState;
  }, [simState]);

  useEffect(() => {
    manualHedgesRef.current = manualHedges;
  }, [manualHedges]);

  const pushToasts = useCallback((items: SimToast[]) => {
    if (!items.length) return;
    const stamped = items.map((t) => {
      toastSeq.current += 1;
      return { ...t, id: toastSeq.current };
    });
    setToasts((prev) => [...prev, ...stamped].slice(-4));
    stamped.forEach((item) => {
      setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== item.id));
      }, 4200);
    });
  }, []);

  const commitWalletState = useCallback((next: SimState) => {
    simStateRef.current = next;
    hasSavedWalletRef.current = true;
    setHasSavedWallet(true);
    setSimState(next);
    saveMontagemState(next);
  }, []);

  const syncLiveB3 = useCallback(
    async (manual = false, explicitState?: SimState, explicitHedges?: ManualHedgePosition[]) => {
      const targetState = explicitState ?? simStateRef.current;
      const targetHedges = explicitHedges ?? manualHedgesRef.current;
      const tickers = getWalletTickersToSync(targetState, targetHedges);
      if (tickers.length === 0) {
        if (manual) {
          pushToasts([{ msg: 'Não há operações abertas ou hedges para sincronizar.', kind: '' }]);
        }
        return;
      }

      setSyncStatus('syncing');
      try {
        const results = await Promise.allSettled(
          tickers.map(async (tk) => {
            const res = await fetch(`/api/market/indicators/${encodeURIComponent(tk)}`, {
              cache: 'no-store',
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as {
              preco_atual?: number;
              iv_atm?: number | null;
              hv_20?: number | null;
              hora?: string;
            };
            return { tk, data };
          })
        );

        const patches: Record<string, LiveQuotePatch> = {};
        let latestHora: string | null = null;

        for (const r of results) {
          if (r.status !== 'fulfilled') continue;
          const { tk, data } = r.value;
          const spot = Number(data.preco_atual);
          if (!Number.isFinite(spot) || spot <= 0) continue;
          const hvRaw = Number(data.hv_20);
          const hv = Number.isFinite(hvRaw) && hvRaw >= 0.05 && hvRaw <= 0.9 ? hvRaw : 0.25;
          const ivRaw = data.iv_atm != null ? Number(data.iv_atm) : NaN;
          const iv = Number.isFinite(ivRaw) && ivRaw >= 0.05 && ivRaw <= 0.9 ? ivRaw : hv;
          patches[tk] = { spot: r2(spot), iv, hv };
          if (data.hora) latestHora = data.hora;
        }

        const count = Object.keys(patches).length;
        if (count === 0) {
          setSyncStatus('offline');
          if (manual) {
            pushToasts([{ msg: 'Cotações reais B3 indisponíveis no momento.', kind: 'warn' }]);
          }
          return;
        }

        const { nextState, toasts: triggerToasts } = applyLiveQuotesToWallet(
          simStateRef.current,
          patches
        );
        simStateRef.current = nextState;
        setSimState(nextState);
        if (hasSavedWalletRef.current || manual) {
          hasSavedWalletRef.current = true;
          setHasSavedWallet(true);
          saveMontagemState(nextState);
        }

        // Sincroniza Spot dos hedges avulsos com a cotação ao vivo
        setManualHedges((prev) => {
          if (prev.length === 0) return prev;
          let changed = false;
          const updated = prev.map((h) => {
            const p = patches[h.ticker];
            if (!p) return h;
            changed = true;
            return { ...h, S0: p.spot };
          });
          return changed ? updated : prev;
        });

        setSyncTime(
          latestHora ??
            new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        );
        setSyncStatus('live');

        if (triggerToasts.length > 0) {
          pushToasts(triggerToasts);
        } else if (manual) {
          pushToasts([
            { msg: `Cotações B3 atualizadas para ${count} ativo(s) da carteira.`, kind: 'pos' },
          ]);
        }
      } catch {
        setSyncStatus('offline');
        if (manual) {
          pushToasts([{ msg: 'Falha ao consultar cotações reais da B3.', kind: 'warn' }]);
        }
      }
    },
    [pushToasts]
  );

  // Hidrata carteira salva da Montagem e hedges avulsos + sincroniza cotações B3
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = loadMontagemState();
      const initialState = saved ?? createSimState();
      if (saved) {
        hasSavedWalletRef.current = true;
        setHasSavedWallet(true);
      }
      simStateRef.current = initialState;
      setSimState(initialState);

      const savedHedges = loadPortfolioHedges<ManualHedgePosition>().filter(
        (p) =>
          p &&
          typeof p.id === 'string' &&
          typeof p.ticker === 'string' &&
          (p.type === 'stock' || p.type === 'call' || p.type === 'put') &&
          typeof p.quantity === 'number' &&
          Number.isFinite(p.quantity) &&
          typeof p.S0 === 'number' &&
          Number.isFinite(p.S0) &&
          p.S0 > 0
      );
      manualHedgesRef.current = savedHedges;
      setManualHedges(savedHedges);
      if (savedHedges.length > 0) {
        setShowHedgesPanel(true);
      }

      hydratedRef.current = true;
      if (initialState.simDate <= todayUtc()) {
        void syncLiveB3(false, initialState, savedHedges);
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [syncLiveB3]);

  // Persiste hedges avulsos após hidratação
  useEffect(() => {
    if (!hydratedRef.current) return;
    savePortfolioHedges(manualHedges);
  }, [manualHedges]);

  // Sincronização automática cross-tab e retorno de foco (caso usuário monte algo em `/montagem`)
  useEffect(() => {
    const reloadFromStorage = () => {
      const fresh = loadMontagemState();
      if (!fresh) return;
      hasSavedWalletRef.current = true;
      setHasSavedWallet(true);
      simStateRef.current = fresh;
      setSimState(fresh);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === MONTAGEM_STORAGE_KEY) {
        reloadFromStorage();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', reloadFromStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', reloadFromStorage);
    };
  }, []);

  // Avaliação completa da carteira (Operações Montadas + Hedges Manuais)
  const wallet = useMemo(
    () => evaluateWallet(simState, manualHedges),
    [simState, manualHedges]
  );

  const stressMatrix = useMemo(
    () => computeWalletStressMatrix(simState, manualHedges, stressDays),
    [simState, manualHedges, stressDays]
  );

  // Tickers disponíveis para filtro rápido
  const availableTickers = useMemo(() => {
    const set = new Set<string>();
    for (const ev of wallet.operations) set.add(ev.op.tk);
    return Array.from(set).sort();
  }, [wallet.operations]);

  // Eventos agrupados por operação (mais recentes primeiro)
  const eventsByOp = useMemo(() => {
    const map: Record<string, SimEvent[]> = {};
    for (let i = simState.events.length - 1; i >= 0; i -= 1) {
      const ev = simState.events[i];
      if (!map[ev.op]) map[ev.op] = [];
      map[ev.op].push(ev);
    }
    return map;
  }, [simState.events]);

  // Operações filtradas e ordenadas
  const filteredOperations = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const list = wallet.operations.filter((item) => {
      if (statusFilter === 'open' && item.op.status !== 'open') return false;
      if (statusFilter === 'closed' && item.op.status !== 'closed') return false;
      if (tickerFilter !== 'ALL' && item.op.tk !== tickerFilter) return false;
      if (q) {
        const matchTk = item.op.tk.toUpperCase().includes(q);
        const matchName = item.op.name.toUpperCase().includes(q);
        const matchSeries = item.op.legs.some((l) =>
          optionSeriesCode(item.op.tk, l.type, l.exp, l.K).toUpperCase().includes(q)
        );
        if (!matchTk && !matchName && !matchSeries) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortMode) {
        case 'dte': {
          const da = a.op.status === 'open' ? a.dte : Number.MAX_SAFE_INTEGER;
          const db = b.op.status === 'open' ? b.dte : Number.MAX_SAFE_INTEGER;
          return da - db;
        }
        case 'worst_pnl':
          return a.pnl - b.pnl;
        case 'best_pnl':
          return b.pnl - a.pnl;
        case 'capital':
          return b.capitalAtRisk - a.capitalAtRisk;
        case 'recent':
        default:
          return b.op.created - a.op.created || b.op.id.localeCompare(a.op.id);
      }
    });
    return sorted;
  }, [wallet.operations, statusFilter, tickerFilter, searchQuery, sortMode]);

  // ── AÇÕES DE GESTÃO DAS OPERAÇÕES MONTADAS ──
  const handleCloseAtMarket = useCallback(
    (opId: string) => {
      const res = closeOperationAtMarket(simStateRef.current, opId);
      if (!res) return;
      commitWalletState(res.nextState);
      pushToasts([
        {
          msg: `Operação encerrada a mercado · Resultado realizado: ${fmtBrl(res.realized, { sign: true })}`,
          kind: res.realized >= 0 ? 'pos' : 'warn',
        },
      ]);
    },
    [commitWalletState, pushToasts]
  );

  const handleUpdateTrigger = useCallback(
    (opId: string, trigger: SimTrigger | null) => {
      const res = updateOperationTrigger(simStateRef.current, opId, trigger);
      if (!res) return;
      commitWalletState(res.nextState);
      pushToasts(res.toasts);
    },
    [commitWalletState, pushToasts]
  );

  const handleRenameOp = useCallback(
    (opId: string, newName: string) => {
      const next = renameOperationInWallet(simStateRef.current, opId, newName);
      if (!next) return;
      commitWalletState(next);
      pushToasts([{ msg: `Operação renomeada para "${newName}".`, kind: 'pos' }]);
    },
    [commitWalletState, pushToasts]
  );

  const handleDeleteOp = useCallback(
    (opId: string) => {
      const next = deleteOperationFromWallet(simStateRef.current, opId);
      if (!next) return;
      commitWalletState(next);
      setExpandedIds((prev) => {
        const copy = { ...prev };
        delete copy[opId];
        return copy;
      });
      pushToasts([{ msg: 'Operação removida da carteira e da Montagem.', kind: '' }]);
    },
    [commitWalletState, pushToasts]
  );

  const handleSettleExpiries = useCallback(() => {
    const { nextState, toasts: settleToasts } = settleWalletExpiries(simStateRef.current);
    commitWalletState(nextState);
    pushToasts(
      settleToasts.length
        ? settleToasts
        : [{ msg: 'Vencimentos pendentes liquidados.', kind: 'pos' }]
    );
  }, [commitWalletState, pushToasts]);

  // ── AÇÕES DE HEDGES / POSIÇÕES AVULSAS ──
  const addManualHedge = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const tk = newTicker.trim().toUpperCase();
    if (!B3_TICKER_RE.test(tk)) {
      setTickerError('Use um código B3 válido (ex.: PETR4, BOVA11, VALE3).');
      return;
    }
    setTickerError(null);
    const asset = resolveWalletAsset(simState, tk);
    const ref = B3_CATALOG_MAP[tk];
    const spot = asset.spot || ref?.spot || 30;
    const ivPct = Math.round((asset.iv || ref?.iv || 0.3) * 100);
    const item: ManualHedgePosition = {
      id: `hedge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticker: tk,
      type: newType,
      quantity: 100,
      S0: spot,
      ...(newType !== 'stock' ? { strike: Math.max(1, Math.round(spot)), T: 21, sigma: ivPct } : {}),
    };
    setManualHedges((prev) => [...prev, item]);
    setShowHedgesPanel(true);
  };

  const applyDeltaHedge = (ticker: string, delta: number, spot: number) => {
    const hedgeQty = -Math.round(delta);
    if (hedgeQty === 0) return;
    setManualHedges((prev) => [
      ...prev,
      {
        id: `hedge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ticker,
        type: 'stock',
        quantity: hedgeQty,
        S0: spot,
      },
    ]);
    setShowHedgesPanel(true);
    pushToasts([
      {
        msg: `Hedge simulado em ${ticker}: ${hedgeQty > 0 ? 'Compra' : 'Venda'} de ${Math.abs(hedgeQty).toLocaleString('pt-BR')} ações.`,
        kind: 'pos',
      },
    ]);
  };

  const updateManualHedge = (id: string, field: keyof ManualHedgePosition, val: string | number) => {
    setManualHedges((prev) => {
      const target = prev.find((p) => p.id === id);
      if (!target) return prev;
      if (field === 'ticker' || field === 'type') {
        return prev.map((p) => (p.id === id ? { ...p, [field]: val } : p));
      }
      const num = Number(val);
      if (!Number.isFinite(num)) return prev;
      if (field === 'S0') {
        if (num <= 0) return prev;
        return prev.map((p) => (p.ticker === target.ticker ? { ...p, S0: num } : p));
      }
      if (field === 'strike' && num <= 0) return prev;
      if (field === 'T' && num < 1) return prev;
      if (field === 'sigma' && num < 5) return prev;
      return prev.map((p) => (p.id === id ? { ...p, [field]: num } : p));
    });
  };

  const removeManualHedge = (id: string) => {
    setManualHedges((prev) => prev.filter((p) => p.id !== id));
  };

  const { summary, byTicker, expiryBuckets } = wallet;
  const { expiredOps, expiringSoonOps, nearTriggerOps } = summary.alerts;
  const hasAnyAlert =
    expiredOps.length > 0 || expiringSoonOps.length > 0 || nearTriggerOps.length > 0;

  const allExpanded =
    filteredOperations.length > 0 && filteredOperations.every((item) => expandedIds[item.op.id]);

  return (
    <div className="space-y-5">
      {/* ── BARRA DE SINCRONIZAÇÃO & STATUS DA CARTEIRA ── */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border ${
              syncStatus === 'live'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : syncStatus === 'syncing'
                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                syncStatus === 'live'
                  ? 'bg-emerald-500'
                  : syncStatus === 'syncing'
                    ? 'bg-blue-500 animate-pulse'
                    : 'bg-slate-400'
              }`}
            />
            {syncStatus === 'live'
              ? `B3 ao vivo${syncTime ? ` · ${syncTime}` : ''}`
              : syncStatus === 'syncing'
                ? 'Atualizando B3...'
                : 'Referência offline'}
          </span>

          <span className="text-dw-ink/80 font-medium">
            Data-base: <strong className="font-mono text-dw-ink">{fmtDateBr(simState.simDate)}</strong>
          </span>

          <span className="text-slate-300 hidden sm:inline">•</span>

          <span className="inline-flex items-center gap-1 text-dw-ink/80 font-medium">
            <Wallet className="w-3.5 h-3.5 text-blue-700" />
            {hasSavedWallet
              ? 'Sincronizado com sua carteira da Montagem'
              : 'Carteira inicial — monte ou gerencie operações'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncLiveB3(true)}
            disabled={syncStatus === 'syncing'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-bold text-dw-ink transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-700 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            Atualizar B3 ao vivo
          </button>
          <Link
            href={buildMontagemNewUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold transition shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Montar nova operação
          </Link>
        </div>
      </div>

      {/* ── 1. FAIXA EXECUTIVA DE KPIs DA CARTEIRA ── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
            Resultado da Carteira
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              summary.totalPnl > 0.004
                ? 'text-emerald-300'
                : summary.totalPnl < -0.004
                  ? 'text-rose-300'
                  : 'text-white'
            }`}
          >
            {fmtBrl(summary.totalPnl, { sign: true, compact: false })}
          </div>
          <div className="text-[11px] font-medium text-blue-100/90 mt-1 space-y-0.5 tabular-nums">
            <div>
              {summary.openCount} aberta(s) · {summary.closedCount} encerrada(s)
            </div>
            {summary.closedCount > 0 && (
              <div className="text-blue-200/85">
                Aberto: {fmtBrl(summary.openPnl, { sign: true })} · Realizado:{' '}
                {fmtBrl(summary.realizedPnl, { sign: true })}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Capital Alocado
            </span>
            <Briefcase className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-dw-ink mt-1">
            {fmtBrl(summary.openCapital)}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1 tabular-nums">
            Retorno aberto:{' '}
            <strong
              className={
                summary.openReturnPct > 0.0005
                  ? 'text-emerald-700'
                  : summary.openReturnPct < -0.0005
                    ? 'text-rose-700'
                    : 'text-dw-ink'
              }
            >
              {fmtPct(summary.openReturnPct)}
            </strong>{' '}
            · {summary.tickersCount} ativo(s)
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Delta Líquido
            </span>
            {summary.totalDelta >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              cleanZero(summary.totalDelta) >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {cleanZero(summary.totalDelta) >= 0 ? '+' : ''}
            {fmtNum(cleanZero(summary.totalDelta))}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            Ações equiv. · Gamma {fmtGamma(summary.totalGamma)}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Theta (Tempo / Dia)
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              cleanZero(summary.totalTheta) >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {fmtBrl(cleanZero(summary.totalTheta), { sign: true })}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            {summary.totalTheta >= 0 ? 'Recebe com a passagem do tempo' : 'Custo diário de carregamento'}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Vega (+1 pp IV)
            </span>
            <Gauge className="w-4 h-4 text-indigo-600" />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
              cleanZero(summary.totalVega) >= 0 ? 'text-blue-700' : 'text-rose-700'
            }`}
          >
            {fmtBrl(cleanZero(summary.totalVega), { sign: true })}
          </div>
          <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
            {summary.totalVega >= 0 ? 'Beneficia-se de alta na vol.' : 'Beneficia-se de queda na vol.'}
          </div>
        </div>
      </section>

      {/* ── ALERTAS ATIVOS DE VENCIMENTO OU ALVO TP/SL ── */}
      {hasAnyAlert && (
        <section className="space-y-2">
          {expiredOps.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-rose-950">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  <strong>{expiredOps.length} operação(ões) atingiram o vencimento:</strong>{' '}
                  {expiredOps.map((e) => `${e.op.tk} (${e.op.name})`).join(', ')}.
                </span>
              </div>
              <button
                type="button"
                onClick={handleSettleExpiries}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition"
              >
                Liquidar vencimentos
              </button>
            </div>
          )}

          {(expiringSoonOps.length > 0 || nearTriggerOps.length > 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {expiringSoonOps.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    <strong>{expiringSoonOps.length} vencendo em ≤ 5 DU:</strong>{' '}
                    {expiringSoonOps.map((e) => `${e.op.tk} (${e.dte} DU)`).join(', ')}
                  </span>
                )}
                {nearTriggerOps.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="w-4 h-4 text-amber-700 shrink-0" />
                    <strong>{nearTriggerOps.length} próxima(s) do alvo TP/SL:</strong>{' '}
                    {nearTriggerOps.map((e) => e.op.tk).join(', ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = { ...expandedIds };
                  for (const item of [...expiringSoonOps, ...nearTriggerOps]) {
                    next[item.op.id] = true;
                  }
                  setExpandedIds(next);
                }}
                className="px-3 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-xs font-bold text-amber-900 transition"
              >
                Inspecionar alertas
              </button>
            </div>
          )}
        </section>
      )}

      {/* ── 2. CARTEIRA DE OPERAÇÕES MONTADAS (GESTOR PRINCIPAL) ── */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-extrabold text-dw-ink flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-700" />
              Carteira de Operações Montadas
            </h2>
            <p className="text-xs text-dw-ink/75 mt-0.5">
              Todas as estruturas montadas na B3: acompanhe P&amp;L, pernas, curva de payoff, arme alvos TP/SL, role ou encerre a mercado
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filteredOperations.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (allExpanded) {
                    setExpandedIds({});
                  } else {
                    const next: Record<string, boolean> = {};
                    for (const item of filteredOperations) next[item.op.id] = true;
                    setExpandedIds(next);
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
              >
                {allExpanded ? 'Recolher todas' : 'Expandir todas'}
              </button>
            )}
          </div>
        </div>

        {/* Barra de Filtros, Busca e Ordenação */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status tabs */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start">
            {(
              [
                { id: 'open', label: `Abertas (${summary.openCount})` },
                { id: 'closed', label: `Encerradas (${summary.closedCount})` },
                { id: 'all', label: `Todas (${summary.openCount + summary.closedCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  statusFilter === t.id
                    ? 'bg-[#0F2440] text-white shadow-sm'
                    : 'text-dw-ink hover:bg-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Busca + Ordenação */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar ativo, estratégia ou série..."
                aria-label="Buscar operação na carteira"
                className="h-8 w-full sm:w-56 rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-7 text-xs font-medium text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-dw-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Ordenar operações"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
            >
              <option value="recent">Mais recentes</option>
              <option value="dte">Vencimento mais próximo (DU)</option>
              <option value="worst_pnl">Maior prejuízo primeiro</option>
              <option value="best_pnl">Maior lucro primeiro</option>
              <option value="capital">Maior capital alocado</option>
            </select>
          </div>
        </div>

        {/* Filtro rápido por ativo-objeto */}
        {availableTickers.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-dw-ink/65 mr-1">Ativo:</span>
            <button
              type="button"
              onClick={() => setTickerFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                tickerFilter === 'ALL'
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
              }`}
            >
              Todos (
              {statusFilter === 'open'
                ? summary.openCount
                : statusFilter === 'closed'
                  ? summary.closedCount
                  : summary.openCount + summary.closedCount}
              )
            </button>
            {availableTickers.map((tk) => {
              const count = wallet.operations.filter(
                (o) =>
                  o.op.tk === tk &&
                  (statusFilter === 'all' || o.op.status === statusFilter)
              ).length;
              return (
                <button
                  key={tk}
                  type="button"
                  onClick={() => setTickerFilter(tk)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border transition ${
                    tickerFilter === tk
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                  }`}
                >
                  {tk} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Lista de Operações */}
        {filteredOperations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-white border border-slate-200 mx-auto grid place-items-center text-blue-700">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-dw-ink">
                {wallet.operations.length === 0
                  ? 'Nenhuma operação montada na carteira'
                  : statusFilter === 'closed' && summary.closedCount === 0
                    ? 'Nenhuma operação encerrada ainda'
                    : 'Nenhuma operação corresponde aos filtros selecionados'}
              </h3>
              <p className="text-xs text-dw-ink/75 max-w-md mx-auto">
                {wallet.operations.length === 0
                  ? 'Monte sua primeira estrutura de opções na tela de Montagem ou a partir das oportunidades do Scanner.'
                  : 'Ajuste os filtros acima ou monte uma nova estratégia para acompanhar aqui.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(tickerFilter !== 'ALL' || searchQuery || statusFilter !== 'all') &&
                wallet.operations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setTickerFilter('ALL');
                      setSearchQuery('');
                    }}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink"
                  >
                    Ver todas as operações
                  </button>
                )}
              <Link
                href={buildMontagemNewUrl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Montar nova operação
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOperations.map((item) => (
              <PortfolioOperationCard
                key={item.op.id}
                item={item}
                state={simState}
                cfg={simState.cfg}
                events={eventsByOp[item.op.id] ?? []}
                expanded={Boolean(expandedIds[item.op.id])}
                onToggleExpand={() =>
                  setExpandedIds((prev) => ({ ...prev, [item.op.id]: !prev[item.op.id] }))
                }
                onCloseAtMarket={handleCloseAtMarket}
                onUpdateTrigger={handleUpdateTrigger}
                onRename={handleRenameOp}
                onDelete={handleDeleteOp}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── 3. GRÁFICOS DE EXPOSIÇÃO CONSOLIDADA DA CARTEIRA ── */}
      {byTicker.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">
                Exposição Direcional (Delta) por Ativo
              </h3>
              <p className="text-xs text-dw-ink/75">
                Verde = exposição comprada (lucra na alta) · Vermelho = exposição vendida (lucra na queda)
              </p>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byTicker}
                  layout="vertical"
                  margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                  <XAxis type="number" fontSize={11} stroke="#475569" tickLine={false} />
                  <YAxis
                    dataKey="ticker"
                    type="category"
                    fontSize={12}
                    fontWeight={700}
                    stroke="#111218"
                    width={64}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: number | undefined) => [
                      `${(v ?? 0) >= 0 ? '+' : ''}${fmtNum(v ?? 0)} ações`,
                      'Delta',
                    ]}
                    contentStyle={{
                      background: '#fff',
                      border: '1px solid #CBD5E1',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <ReferenceLine x={0} stroke="#0F2440" strokeWidth={1.5} />
                  <Bar dataKey="delta" barSize={28} radius={[6, 6, 6, 6]}>
                    {byTicker.map((entry, idx) => (
                      <Cell key={`delta-${idx}`} fill={entry.delta >= 0 ? '#059669' : '#DC2626'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">
                Carregamento Diário (Theta) vs Volatilidade (Vega)
              </h3>
              <p className="text-xs text-dw-ink/75">
                Compare quanto cada ativo perde ou ganha por dia útil (Theta) frente ao impacto de +1 pp na IV (Vega)
              </p>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byTicker} margin={{ top: 8, right: 20, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="ticker"
                    fontSize={12}
                    fontWeight={700}
                    stroke="#111218"
                    tickLine={false}
                  />
                  <YAxis
                    fontSize={11}
                    stroke="#475569"
                    tickLine={false}
                    tickFormatter={(v) => `R$${v}`}
                  />
                  <Tooltip
                    formatter={(v: number | undefined) => fmtCcy(v ?? 0)}
                    contentStyle={{
                      background: '#fff',
                      border: '1px solid #CBD5E1',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <ReferenceLine y={0} stroke="#0F2440" strokeWidth={1.5} />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 600 }} />
                  <Bar
                    dataKey="theta"
                    name="Theta (R$/dia)"
                    fill="#E11D48"
                    radius={[6, 6, 6, 6]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="vega"
                    name="Vega (R$ por +1pp IV)"
                    fill="#1D4ED8"
                    radius={[6, 6, 6, 6]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* ── 4. MATRIZ DE CENÁRIOS DE ESTRESSE + EXPOSIÇÃO POR VENCIMENTO (DU) ── */}
      {(summary.openCount > 0 || manualHedges.length > 0) && (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Matriz de Estresse Black-Scholes 252 DU */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-dw-ink">
                  Matriz de Cenários de Estresse (P&amp;L Consolidado)
                </h3>
                <p className="text-xs text-dw-ink/75">
                  Variação estimada sobre todas as operações abertas em Spot (±5%), IV (±10pp) e dias úteis
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                {([0, 1, 5, 10] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setStressDays(d)}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition ${
                      stressDays === d ? 'bg-[#0F2440] text-white' : 'text-dw-ink hover:bg-white'
                    }`}
                  >
                    {d === 0 ? 'Hoje' : `+${d} DU`}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-2 px-2.5">Cenário Spot</th>
                    <th className="py-2 px-2.5 text-right">IV −10pp</th>
                    <th className="py-2 px-2.5 text-right">IV Atual</th>
                    <th className="py-2 px-2.5 text-right">IV +10pp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                  {stressMatrix.map((row) => (
                    <tr key={row.spotLabel}>
                      <td className="py-2.5 px-2.5 font-sans font-bold text-dw-ink">
                        {row.spotLabel}
                      </td>
                      {row.cells.map((cell) => {
                        const isZero = Math.abs(cell.pnl) < 0.005;
                        const pos = cell.pnl >= 0;
                        return (
                          <td
                            key={cell.ivLabel}
                            className={`py-2.5 px-2.5 text-right font-extrabold ${
                              isZero
                                ? 'text-dw-ink bg-slate-50/70'
                                : pos
                                  ? 'text-emerald-700 bg-emerald-50/40'
                                  : 'text-rose-700 bg-rose-50/40'
                            }`}
                            title={`Valor de mercado projetado: ${fmtCcy(cell.value)}`}
                          >
                            {isZero ? fmtCcy(0) : `${pos ? '+' : ''}${fmtCcy(cell.pnl)}`}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Exposição por Faixa de Vencimento (DU) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-dw-ink">
                Exposição por Faixa de Vencimento (DU)
              </h3>
              <p className="text-xs text-dw-ink/75">
                Distribuição de pernas abertas, risco direcional, carregamento diário e volatilidade por prazo
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-2 px-2.5">Faixa</th>
                    <th className="py-2 px-2 text-right">Pernas</th>
                    <th className="py-2 px-2 text-right">Delta</th>
                    <th className="py-2 px-2 text-right">Theta/dia</th>
                    <th className="py-2 px-2 text-right">Vega</th>
                    <th className="py-2 px-2 text-right">Valor MTM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono tabular-nums text-dw-ink">
                  {expiryBuckets.map((b) => (
                    <tr key={b.key} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-2.5 font-sans font-bold">{b.label}</td>
                      <td className="py-2.5 px-2 text-right">{b.count}</td>
                      <td
                        className={`py-2.5 px-2 text-right font-bold ${
                          cleanZero(b.delta) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {cleanZero(b.delta) >= 0 ? '+' : ''}
                        {fmtNum(cleanZero(b.delta))}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-bold ${
                          cleanZero(b.theta) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {fmtBrl(cleanZero(b.theta), { sign: true })}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        {fmtBrl(cleanZero(b.vega), { sign: true })}
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold">{fmtCcy(b.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ── 5. DIAGNÓSTICO DE RISCO POR ATIVO & HEDGES AVULSOS EM AÇÕES ── */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Diagnóstico de Risco & Delta Hedge */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Diagnóstico de Risco &amp; Delta Hedge
            </h2>
            <p className="text-xs text-dw-ink/75 mt-0.5">
              Concentração por ativo-objeto com neutralização de Delta em 1 clique
            </p>
          </div>

          {byTicker.length === 0 ? (
            <p className="text-xs text-dw-ink/70">
              Monte uma operação ou adicione um hedge para visualizar o diagnóstico por ativo.
            </p>
          ) : (
            <div className="space-y-3">
              {byTicker.map((g) => {
                const needsHedge = Math.abs(g.delta) > 300;
                return (
                  <div
                    key={g.ticker}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-sm font-extrabold text-dw-ink">
                          {g.ticker}
                        </span>
                        <span className="ml-2 text-[11px] font-medium text-dw-ink/70">
                          {g.opsCount} op. · Spot R$ {fmtN(g.spot)}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          needsHedge
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {needsHedge ? 'Delta concentrado' : 'Equilibrado'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-xs tabular-nums">
                      <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                        <span className="text-[10px] font-bold text-dw-ink/65 block">Delta</span>
                        <span
                          className={`font-mono font-extrabold ${
                            cleanZero(g.delta) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {cleanZero(g.delta) >= 0 ? '+' : ''}
                          {fmtNum(cleanZero(g.delta))}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                        <span className="text-[10px] font-bold text-dw-ink/65 block">Gamma</span>
                        <span
                          className={`font-mono font-extrabold ${
                            cleanZero(g.gamma) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {fmtGamma(g.gamma)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
                        <span className="text-[10px] font-bold text-dw-ink/65 block">P&amp;L</span>
                        <span
                          className={`font-mono font-extrabold ${
                            g.openPnl > 0.004
                              ? 'text-emerald-700'
                              : g.openPnl < -0.004
                                ? 'text-rose-700'
                                : 'text-dw-ink'
                          }`}
                        >
                          {fmtBrl(g.openPnl, { sign: true })}
                        </span>
                      </div>
                    </div>

                    {needsHedge && (
                      <button
                        type="button"
                        onClick={() => applyDeltaHedge(g.ticker, g.delta, g.spot)}
                        className="w-full py-1.5 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-800 inline-flex items-center justify-between transition"
                      >
                        <span>
                          {g.delta > 0
                            ? `Vender ${fmtNum(g.delta)} ações`
                            : `Comprar ${fmtNum(Math.abs(g.delta))} ações`}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px]">
                          Simular hedge
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hedges em Ações & Posições Avulsas (simulador complementar) */}
        <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-700" />
                Hedges em Ações &amp; Pernas Avulsas ({manualHedges.length})
              </h2>
              <p className="text-xs text-dw-ink/75 mt-0.5">
                Complemente sua carteira com posição à vista (ex.: Delta Hedge ou Covered Call) sem alterar as estruturas da Montagem
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHedgesPanel((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
            >
              {showHedgesPanel ? 'Recolher' : 'Adicionar / Gerenciar'}
              {showHedgesPanel ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showHedgesPanel ? (
            <div className="space-y-4">
              <form onSubmit={addManualHedge} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newTicker}
                  onChange={(e) => {
                    setNewTicker(e.target.value.toUpperCase());
                    if (tickerError) setTickerError(null);
                  }}
                  placeholder="Ticker"
                  aria-label="Ticker do hedge ou posição avulsa"
                  className="h-8 w-24 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                />
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as HedgeType)}
                  aria-label="Tipo de ativo avulso"
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-dw-ink"
                >
                  <option value="stock">Ação (Hedge)</option>
                  <option value="call">Call avulsa</option>
                  <option value="put">Put avulsa</option>
                </select>
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold inline-flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
                {manualHedges.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualHedges([])}
                    className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-xs font-bold text-rose-700"
                  >
                    Limpar hedges
                  </button>
                )}
              </form>

              {tickerError && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                  {tickerError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-dw-ink/70 mr-1">Atalhos B3:</span>
                {QUICK_TICKERS.map((tk) => (
                  <button
                    key={tk}
                    type="button"
                    onClick={() => setNewTicker(tk)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition ${
                      newTicker === tk
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {tk}
                  </button>
                ))}
              </div>

              {wallet.hedges.length === 0 ? (
                <p className="text-xs text-dw-ink/70 bg-slate-50 rounded-xl border border-slate-200 p-3.5">
                  Nenhum hedge em ações ou perna avulsa adicionado. Use o formulário acima ou clique em{' '}
                  <strong>Simular hedge</strong> no card de diagnóstico ao lado.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                        <th className="py-2 px-2">Ativo</th>
                        <th className="py-2 px-2">Qtd</th>
                        <th className="py-2 px-2">Spot (R$)</th>
                        <th className="py-2 px-2">Strike</th>
                        <th className="py-2 px-2">DU</th>
                        <th className="py-2 px-2">IV (%)</th>
                        <th className="py-2 px-2 text-right">Delta</th>
                        <th className="py-2 px-2 text-right">Valor</th>
                        <th className="py-2 px-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                      {wallet.hedges.map((pos) => (
                        <tr key={pos.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-2 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-extrabold text-dw-ink">
                                {pos.ticker}
                              </span>
                              <span
                                className={`text-[10px] uppercase px-1.5 py-0.5 rounded font-extrabold ${
                                  pos.type === 'call'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : pos.type === 'put'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {pos.type === 'stock' ? 'AÇÃO' : pos.type}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step={100}
                              value={pos.quantity}
                              onChange={(e) =>
                                updateManualHedge(pos.id, 'quantity', e.target.value)
                              }
                              className="w-20 h-7 rounded-md border border-slate-300 bg-white px-2 font-mono text-xs font-bold text-dw-ink"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step={0.1}
                              value={pos.S0}
                              onChange={(e) => updateManualHedge(pos.id, 'S0', e.target.value)}
                              className="w-16 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                            />
                          </td>
                          <td className="py-2 px-2">
                            {pos.type !== 'stock' ? (
                              <input
                                type="number"
                                step={0.5}
                                value={pos.strike ?? ''}
                                onChange={(e) =>
                                  updateManualHedge(pos.id, 'strike', e.target.value)
                                }
                                className="w-16 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                              />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-2">
                            {pos.type !== 'stock' ? (
                              <input
                                type="number"
                                min={1}
                                value={pos.T ?? ''}
                                onChange={(e) => updateManualHedge(pos.id, 'T', e.target.value)}
                                className="w-14 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                              />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-2">
                            {pos.type !== 'stock' ? (
                              <input
                                type="number"
                                min={5}
                                value={pos.sigma ?? ''}
                                onChange={(e) => updateManualHedge(pos.id, 'sigma', e.target.value)}
                                className="w-14 h-7 rounded-md border border-slate-300 bg-white px-1.5 font-mono text-xs text-dw-ink"
                              />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-mono font-bold whitespace-nowrap ${
                              pos.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {pos.delta >= 0 ? '+' : ''}
                            {fmtNum(pos.delta)}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-mono font-extrabold whitespace-nowrap ${
                              pos.value >= 0 ? 'text-dw-ink' : 'text-rose-700'
                            }`}
                          >
                            {fmtCcy(pos.value)}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              aria-label={`Remover hedge ${pos.ticker}`}
                              onClick={() => removeManualHedge(pos.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-dw-ink/75">
              Todas as Gregas e a matriz de estresse acima refletem diretamente suas{' '}
              <strong>{summary.openCount} operação(ões) aberta(s)</strong> da Montagem. Expanda esta área caso queira adicionar ações à vista para hedge de Delta.
            </p>
          )}
        </div>
      </section>

      {/* ── TOASTS DE FEEDBACK ── */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm"
          role="status"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold shadow-lg bg-white flex items-center justify-between gap-2 ${
                t.kind === 'pos'
                  ? 'border-emerald-300 text-emerald-900'
                  : t.kind === 'neg'
                    ? 'border-rose-300 text-rose-900'
                    : t.kind === 'warn'
                      ? 'border-amber-300 text-amber-900'
                      : 'border-slate-300 text-dw-ink'
              }`}
            >
              <span>{t.msg}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Fechar aviso"
                className="text-slate-400 hover:text-dw-ink shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
