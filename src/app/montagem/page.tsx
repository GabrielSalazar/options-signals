'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  FastForward,
  History,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  type RollOptions,
  type UnwindOptions,
  STRATEGY_TEMPLATES,
  bizDays,
  buildRollPlan,
  buildUnwindPlan,
  fmtBrl,
  fmtDateBr,
  fmtDateWithWeekday,
  fmtN,
  fmtPct,
  listExpiries,
  opToPos,
  optionSeriesCode,
  pnlAt,
  r2,
} from '@/lib/montagem-engine';
import {
  type SimState,
  type SimToast,
  applyRoll,
  applyUnwind,
  checkTriggers,
  cloneState,
  createSimState,
  logEvent,
  openOperation,
  stepDays,
} from '@/lib/montagem-state';
import {
  B3_CATALOG_MAP,
  B3_INITIAL_SYNC_TICKERS,
  B3_TIER_LABELS,
} from '@/lib/montagem-b3-catalog';
import {
  clearMontagemState,
  isoDateToUtcMs,
  loadMontagemState,
  parseMontagemOpQuery,
  parseMontagemQuery,
  saveMontagemState,
  watchMontagemStorage,
} from '@/lib/montagem-link';
import {
  type LiveQuotePatch,
  applyLiveQuotesToWallet,
  parseLiveQuote,
} from '@/lib/portfolio-wallet';
import { Sparkline } from '@/components/montagem/MontagemCharts';
import { ExecModal, type ExecModalSpec, LegsTable } from '@/components/montagem/MontagemShared';
import {
  type BuildDraft,
  BuildTab,
  HistoryTab,
  OverviewTab,
  RollTab,
  UnwindTab,
  createDraft,
} from '@/components/montagem/MontagemTabs';

type ActiveTab = 'overview' | 'build' | 'unwind' | 'roll' | 'history';

interface ToastItem extends SimToast {
  id: number;
}

function defaultUnwindOpts(): UnwindOptions {
  return {
    method: 'total',
    selectedLegs: {},
    pct: 50,
    order: 'mkt',
    tp: 25,
    sl: 30,
  };
}

function defaultRollOpts(simDate: number, opExp?: number): RollOptions {
  const exps = listExpiries(simDate, 8);
  const nextExp = exps.find((e) => !opExp || e > opExp) ?? exps[1] ?? exps[0];
  return {
    strat: 'trad',
    selectedLegs: {},
    exp: nextExp,
    shift: 0,
    mult: 1,
    order: 'mkt',
  };
}

export default function MontagemPage() {
  const [state, setState] = useState<SimState>(() => createSimState());
  const [tab, setTab] = useState<ActiveTab>('overview');
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [ovMode, setOvMode] = useState<'exp' | 'today' | 'both'>('both');
  const [showClosed, setShowClosed] = useState(false);
  const [histAll, setHistAll] = useState(false);

  const [draft, setDraft] = useState<BuildDraft>(() => {
    const init = createSimState();
    return createDraft(init.mktTk, init.assets[init.mktTk], init.simDate);
  });
  const [unwindOpts, setUnwindOpts] = useState<UnwindOptions>(defaultUnwindOpts);
  const [rollOpts, setRollOpts] = useState<RollOptions>(() => {
    const init = createSimState();
    const firstExp = init.ops[0]?.legs.find((l) => l.qty > 0)?.exp;
    return defaultRollOpts(init.simDate, firstExp);
  });

  const [execModal, setExecModal] = useState<ExecModalSpec | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const userModifiedRef = useRef(false);
  const hydratedRef = useRef(false);
  // JSON da última gravação desta aba e estado vindo de outra aba (não regravar).
  const lastSavedRawRef = useRef<string | null>(null);
  const externalStateRef = useRef<SimState | null>(null);
  const stateRef = useRef<SimState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const syncedTickersRef = useRef<Set<string>>(new Set());
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'live' | 'offline'>('syncing');
  const [syncTime, setSyncTime] = useState<string | null>(null);
  const [syncedCount, setSyncedCount] = useState(0);

  const pushToasts = useCallback((items: SimToast[]) => {
    if (!items.length) return;
    const stamped = items.map((t) => {
      toastSeq.current += 1;
      return { ...t, id: toastSeq.current };
    });
    setToasts((prev) => [...prev, ...stamped].slice(-5));
    stamped.forEach((item) => {
      setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== item.id));
      }, 4200);
    });
  }, []);

  const syncLiveB3 = useCallback(
    async (tickersToFetch: string[], manual = false) => {
      if (!tickersToFetch.length) return;
      if (manual) setSyncStatus('syncing');
      try {
        const results = await Promise.allSettled(
          tickersToFetch.map(async (tk) => {
            const res = await fetch(`/api/market/indicators/${encodeURIComponent(tk)}`, {
              cache: 'no-store',
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as { hora?: string };
            return { tk, data };
          })
        );

        const patches: Record<string, LiveQuotePatch> = {};
        let latestHora: string | null = null;

        for (const r of results) {
          if (r.status !== 'fulfilled') continue;
          const { tk, data } = r.value;
          const patch = parseLiveQuote(data);
          if (!patch) continue;
          patches[tk] = patch;
          if (data.hora) latestHora = data.hora;
        }

        const count = Object.keys(patches).length;
        if (count === 0) {
          if (syncedTickersRef.current.size === 0) {
            setSyncStatus('offline');
          }
          if (manual) {
            pushToasts([{ msg: 'Não foi possível obter cotações reais da B3 no momento.', kind: 'warn' }]);
          }
          return;
        }

        for (const tk of Object.keys(patches)) {
          syncedTickersRef.current.add(tk);
        }
        setSyncedCount(syncedTickersRef.current.size);
        setSyncTime(
          latestHora ??
            new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        );
        setSyncStatus('live');

        if (!userModifiedRef.current && !manual) {
          const dates = Object.values(patches)
            .map((p) => p.date)
            .filter((d): d is number => typeof d === 'number');
          const fresh = createSimState(dates.length ? Math.max(...dates) : undefined, patches);
          stateRef.current = fresh;
          setState(fresh);
          setDraft(createDraft(fresh.mktTk, fresh.assets[fresh.mktTk], fresh.simDate));
        } else {
          // Mesmo caminho do Portfólio: alinha a data-base ao pregão da cotação, liquida
          // vencimentos do intervalo e dispara alvos — com toasts e stateRef atualizados.
          const { nextState, toasts: syncToasts } = applyLiveQuotesToWallet(stateRef.current, patches);
          stateRef.current = nextState;
          setState(nextState);
          if (syncToasts.length) pushToasts(syncToasts);
          setDraft((prev) => {
            if (userModifiedRef.current || prev.tpl === 'custom') return prev;
            const p = patches[prev.tk];
            if (!p) return prev;
            const step = p.spot >= 50 ? 1.0 : p.spot >= 15 ? 0.5 : 0.25;
            const K = r2(Math.round(p.spot / step) * step);
            const w = step * 2;
            return {
              ...prev,
              K,
              w,
              legs: STRATEGY_TEMPLATES[prev.tpl].f(K, w).map(([side, type, kVal, mult]) => ({
                side,
                type,
                K: r2(kVal),
                qty: prev.qty * mult,
                exp: prev.exp,
              })),
            };
          });
        }

        if (manual) {
          pushToasts([
            {
              msg: `Dados reais B3 atualizados para ${count} ativo(s).`,
              kind: 'pos',
            },
          ]);
        }
      } catch {
        if (syncedTickersRef.current.size === 0) {
          setSyncStatus('offline');
        }
        if (manual) {
          pushToasts([{ msg: 'Falha ao conectar com os dados reais da B3.', kind: 'warn' }]);
        }
      }
    },
    [pushToasts]
  );

  // Hidrata carteira salva em localStorage e aplica query params do Scanner (?tk=...) ou do Portfólio (?op=...&tab=...)
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = loadMontagemState();
      const baseState = saved ?? createSimState();
      if (saved) {
        userModifiedRef.current = true;
      }

      const openOpTickers = baseState.ops.filter((o) => o.status === 'open').map((o) => o.tk);
      const q = typeof window !== 'undefined' ? parseMontagemQuery(window.location.search) : null;
      const opFocus =
        typeof window !== 'undefined' ? parseMontagemOpQuery(window.location.search) : null;

      if (q) {
        userModifiedRef.current = true;
        const next = cloneState(baseState);
        if (!next.assets[q.tk]) {
          const spot = q.spot ?? 30;
          const step = spot >= 50 ? 1.0 : spot >= 15 ? 0.5 : 0.25;
          next.assets[q.tk] = { spot: r2(spot), base: r2(spot), iv: 0.30, iv0: 0.30, hv: 0.28, step };
        } else if (q.spot) {
          next.assets[q.tk].spot = r2(q.spot);
          next.assets[q.tk].base = r2(q.spot);
        }
        next.mktTk = q.tk;
        setState(next);

        const asset = next.assets[q.tk];
        const baseDraft = createDraft(q.tk, asset, next.simDate);
        const tpl = q.tpl ?? (q.type === 'P' ? 'long_put' : 'long_call');
        const strike = q.strike ? r2(q.strike) : baseDraft.K;
        const parsedExp = q.exp ? isoDateToUtcMs(q.exp) : null;
        const exp = parsedExp && parsedExp > next.simDate ? parsedExp : baseDraft.exp;
        const tplSpec = STRATEGY_TEMPLATES[tpl];
        const legs = tplSpec
          ? tplSpec.f(strike, baseDraft.w).map(([side, type, kVal, mult]) => ({
              side,
              type,
              K: r2(kVal),
              qty: baseDraft.qty * mult,
              exp,
            }))
          : [{ side: 1 as const, type: q.type, K: strike, qty: baseDraft.qty, exp }];

        setDraft({
          ...baseDraft,
          tk: q.tk,
          tpl,
          K: strike,
          exp,
          legs,
        });
        setTab('build');
        pushToasts([
          {
            msg: `Estratégia carregada do Scanner: ${tplSpec?.n ?? q.type} em ${q.tk} · K=R$ ${fmtN(strike)}${q.series ? ` (${q.series})` : ''}.`,
            kind: 'pos',
          },
        ]);
        const initialList = Array.from(new Set([q.tk, ...openOpTickers, ...B3_INITIAL_SYNC_TICKERS]));
        void syncLiveB3(initialList, false);
      } else if (opFocus) {
        const next = cloneState(baseState);
        const targetOp = opFocus.opId ? next.ops.find((o) => o.id === opFocus.opId) : undefined;
        if (targetOp) {
          userModifiedRef.current = true;
          next.sel = targetOp.id;
          next.mktTk = targetOp.tk;
          const firstExp = targetOp.legs.find((l) => l.qty > 0)?.exp;
          setUnwindOpts(defaultUnwindOpts());
          setRollOpts(defaultRollOpts(next.simDate, firstExp));
          const requestedTab = opFocus.tab ?? 'overview';
          const resolvedTab: ActiveTab =
            targetOp.status === 'closed' && (requestedTab === 'unwind' || requestedTab === 'roll')
              ? 'overview'
              : requestedTab;
          setTab(resolvedTab);
        } else if (opFocus.tab === 'build') {
          const activeTk = next.assets[next.mktTk] ? next.mktTk : 'PETR4';
          setDraft(createDraft(activeTk, next.assets[activeTk], next.simDate));
          setTab('build');
        }
        setState(next);
        const initialList = Array.from(new Set([...openOpTickers, ...B3_INITIAL_SYNC_TICKERS]));
        void syncLiveB3(initialList, false);
      } else {
        if (saved) {
          setState(saved);
        }
        const initialList = Array.from(new Set([...openOpTickers, ...B3_INITIAL_SYNC_TICKERS]));
        void syncLiveB3(initialList, false);
      }

      hydratedRef.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, [syncLiveB3, pushToasts]);

  // Persiste automaticamente a carteira em localStorage após hidratação
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (state === externalStateRef.current) return;
    const raw = saveMontagemState(state);
    // Gravação falhou (quota/storage bloqueado): não marca o storage velho como "nosso".
    if (raw !== null) lastSavedRawRef.current = raw;
  }, [state]);

  // Outra aba (ex.: /portfolio encerrando ou excluindo uma operação) gravou a carteira:
  // recarrega antes do próximo autosave, senão esta aba sobrescreveria a mudança.
  useEffect(
    () =>
      watchMontagemStorage(
        () => lastSavedRawRef.current,
        (fresh, raw) => {
          if (!hydratedRef.current) return;
          userModifiedRef.current = true;
          lastSavedRawRef.current = raw;
          externalStateRef.current = fresh;
          stateRef.current = fresh;
          setState(fresh);
        }
      ),
    []
  );

  // Helper para sincronizar sob demanda qualquer ativo B3 selecionado ainda não consultado
  const ensureTickerSynced = useCallback(
    (tk: string) => {
      if (!syncedTickersRef.current.has(tk)) {
        void syncLiveB3([tk], false);
      }
    },
    [syncLiveB3]
  );

  const mutate = useCallback(
    (fn: (s: SimState) => SimToast[] | void) => {
      userModifiedRef.current = true;
      const next = cloneState(stateRef.current);
      const res = fn(next);
      stateRef.current = next;
      setState(next);
      if (res && res.length) {
        pushToasts(res);
      }
    },
    [pushToasts]
  );

  const handleCloseExecModal = useCallback(() => setExecModal(null), []);

  // Market simulation timer
  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.round(800 / speed);
    const id = setInterval(() => {
      mutate((s) => stepDays(s, 1, true));
    }, intervalMs);
    return () => clearInterval(id);
  }, [playing, speed, mutate]);

  const curOp = useMemo(
    () => state.ops.find((o) => o.id === state.sel) ?? state.ops[0] ?? null,
    [state.ops, state.sel]
  );
  const mktAsset = state.assets[state.mktTk] ?? Object.values(state.assets)[0];
  const curAsset = curOp ? state.assets[curOp.tk] : mktAsset;

  // Portfolio totals
  const portfolioSummary = useMemo(() => {
    let total = 0;
    let openCount = 0;
    let closedCount = 0;
    const opPnls: Record<string, number> = {};
    for (const op of state.ops) {
      if (op.status === 'open') {
        openCount += 1;
        const a = state.assets[op.tk];
        const p = pnlAt(opToPos(op), a, state.cfg, a.spot, state.simDate);
        opPnls[op.id] = p;
        total += p;
      } else {
        closedCount += 1;
        const p = op.realized ?? 0;
        opPnls[op.id] = p;
        total += p;
      }
    }
    return { total, openCount, closedCount, opPnls };
  }, [state.ops, state.assets, state.cfg, state.simDate]);

  const handleSelectOp = (opId: string) => {
    const target = state.ops.find((o) => o.id === opId);
    if (!target) return;
    mutate((s) => {
      s.sel = opId;
      s.mktTk = target.tk;
    });
    const firstExp = target.legs.find((l) => l.qty > 0)?.exp;
    setUnwindOpts(defaultUnwindOpts());
    setRollOpts(defaultRollOpts(state.simDate, firstExp));
    setShowClosed(false);
    if (tab === 'build' || (target.status === 'closed' && (tab === 'unwind' || tab === 'roll'))) {
      setTab('overview');
    }
  };

  const handleOpenBuild = () => {
    setDraft(createDraft(state.mktTk, state.assets[state.mktTk], state.simDate));
    setTab('build');
  };

  const handleAddAsset = (tk: string, spot: number, ivPct: number, hvPct: number) => {
    const clean = tk.trim().toUpperCase();
    if (!/^[A-Z]{4}\d{1,2}$/.test(clean)) {
      pushToasts([{ msg: 'Código inválido. Use padrão B3, ex.: VALE3, ITUB4 ou BOVA11.', kind: 'neg' }]);
      return;
    }
    if (!Number.isFinite(spot) || spot <= 0 || !Number.isFinite(ivPct) || ivPct <= 0 || !Number.isFinite(hvPct) || hvPct <= 0) {
      pushToasts([{ msg: 'Informe preço, IV e VH válidos maiores que zero.', kind: 'neg' }]);
      return;
    }
    const step = spot >= 50 ? 1.0 : spot >= 15 ? 0.5 : 0.25;
    const newAsset = {
      spot: r2(spot),
      base: r2(spot),
      iv: Math.min(0.9, Math.max(0.05, ivPct / 100)),
      iv0: Math.min(0.9, Math.max(0.05, ivPct / 100)),
      hv: Math.min(0.9, Math.max(0.05, hvPct / 100)),
      step,
    };
    mutate((s) => {
      s.assets[clean] = newAsset;
      s.mktTk = clean;
    });
    setDraft(createDraft(clean, newAsset, state.simDate));
    pushToasts([{ msg: `${clean} cadastrado a R$ ${fmtN(newAsset.spot)} (IV ${fmtN(newAsset.iv * 100, 1)}%).`, kind: 'pos' }]);
  };

  const handleConfirmBuild = () => {
    if (!draft.legs.length) return;
    const asset = state.assets[draft.tk];
    const tplName = STRATEGY_TEMPLATES[draft.tpl]?.n ?? 'Personalizada';
    const specs: [1 | -1, 'C' | 'P', number, number, number][] = draft.legs.map((l) => [
      l.side,
      l.type,
      l.K,
      l.qty,
      l.exp,
    ]);

    let createdOpCash = 0;
    let createdOpFees = 0;
    let modalRows: [string, string][] = [];

    mutate((s) => {
      const op = openOperation(s, draft.tk, tplName, specs);
      s.sel = op.id;
      s.mktTk = draft.tk;
      createdOpCash = op.cash;
      createdOpFees = op.fees;
      modalRows = op.legs.map((l) => [
        `${l.side > 0 ? 'Compra' : 'Venda'} ${l.qty.toLocaleString('pt-BR')} ${optionSeriesCode(
          op.tk,
          l.type,
          l.exp,
          l.K
        )}`,
        `R$ ${fmtN(l.entry)} · ${fmtBrl(-l.side * l.qty * l.entry, { sign: true })}`,
      ]);
      return [{ msg: `${tplName} em ${draft.tk} montada com sucesso.`, kind: 'pos' }];
    });

    const netCash = createdOpCash - createdOpFees;
    setExecModal({
      title: `Montando ${tplName} · ${draft.tk}`,
      rows: modalRows.length
        ? modalRows
        : draft.legs.map((l) => [
            `${l.side > 0 ? 'Compra' : 'Venda'} ${l.qty.toLocaleString('pt-BR')} ${optionSeriesCode(
              draft.tk,
              l.type,
              l.exp,
              l.K
            )}`,
            `Strike R$ ${fmtN(l.K)}`,
          ]),
      summary:
        netCash >= 0
          ? `Crédito líquido recebido (após taxas): ${fmtBrl(netCash, { sign: true })}`
          : `Débito líquido pago (com taxas): ${fmtBrl(netCash, { sign: true })}`,
      summaryPositive: netCash >= 0,
    });
    setUnwindOpts(defaultUnwindOpts());
    setRollOpts(defaultRollOpts(state.simDate, draft.exp));
    setTab('overview');
    void asset;
  };

  const handleExecuteUnwind = () => {
    if (!curOp || curOp.status !== 'open') return;
    const plan = buildUnwindPlan(curOp, curAsset, state.cfg, state.simDate, unwindOpts);
    if (!plan.trades.length) return;
    const label = unwindOpts.method === 'total' ? 'Desmontagem total' : `Desmontagem parcial (${unwindOpts.pct}%)`;
    const rows: [string, string][] = plan.trades.map((t) => [
      `${t.l.side > 0 ? 'Venda' : 'Compra'} ${t.q.toLocaleString('pt-BR')} ${optionSeriesCode(
        curOp.tk,
        t.l.type,
        t.l.exp,
        t.l.K
      )}`,
      `R$ ${fmtN(t.fill)} · ${fmtBrl(t.l.side * t.q * t.fill, { sign: true })}`,
    ]);
    const netCf = plan.proceeds - plan.fs.total;

    mutate((s) => {
      const target = s.ops.find((o) => o.id === curOp.id);
      if (!target) return;
      applyUnwind(s, target, plan, label);
      return [
        {
          msg: `${curOp.tk}: ${label.toLowerCase()} executada (${fmtBrl(netCf, { sign: true })}).`,
          kind: netCf >= 0 ? 'pos' : 'warn',
        },
      ];
    });

    setExecModal({
      title: `${label} · ${curOp.tk}`,
      rows,
      summary: `Fluxo líquido da desmontagem (após taxas de ${fmtBrl(plan.fs.total)}): ${fmtBrl(netCf, {
        sign: true,
      })}`,
      summaryPositive: netCf >= 0,
    });
    setTab('overview');
  };

  const handleArmTrigger = () => {
    if (!curOp || curOp.status !== 'open') return;
    mutate((s) => {
      const target = s.ops.find((o) => o.id === curOp.id);
      if (!target) return;
      target.trigger = { tp: unwindOpts.tp, sl: unwindOpts.sl };
      logEvent(
        s,
        target,
        'Alvo',
        `Alvo automático armado: meta +${unwindOpts.tp}% / stop -${unwindOpts.sl}%`,
        null
      );
      const hitToasts = checkTriggers(s);
      if (hitToasts.length) return hitToasts;
      return [{ msg: `${curOp.tk}: alvo armado (+${unwindOpts.tp}% / -${unwindOpts.sl}%).`, kind: 'warn' }];
    });
  };

  const handleDisarmTrigger = () => {
    if (!curOp) return;
    mutate((s) => {
      const target = s.ops.find((o) => o.id === curOp.id);
      if (!target) return;
      target.trigger = null;
      logEvent(s, target, 'Alvo', 'Alvo automático desarmado', null);
      return [{ msg: `${curOp.tk}: alvo automático removido.`, kind: '' }];
    });
  };

  const handleExecuteRoll = () => {
    if (!curOp || curOp.status !== 'open') return;
    const plan = buildRollPlan(curOp, curAsset, state.cfg, state.simDate, rollOpts);
    if (!plan.close.length || !plan.opens.length) return;
    const closeText = plan.close
      .map(
        (t) =>
          `Fecha ${t.q.toLocaleString('pt-BR')} ${optionSeriesCode(curOp.tk, t.l.type, t.l.exp, t.l.K)} a ${fmtN(
            t.fill
          )}`
      )
      .join(' · ');
    const openText = plan.opens
      .map(
        (o) =>
          `Abre ${o.qty.toLocaleString('pt-BR')} ${optionSeriesCode(curOp.tk, o.type, o.exp, o.K)} a ${fmtN(
            o.entry
          )}`
      )
      .join(' · ');

    const rows: [string, string][] = [
      ...plan.close.map<[string, string]>((t) => [
        `Fechar ${t.q.toLocaleString('pt-BR')} ${optionSeriesCode(curOp.tk, t.l.type, t.l.exp, t.l.K)}`,
        `R$ ${fmtN(t.fill)} · ${fmtBrl(t.l.side * t.q * t.fill, { sign: true })}`,
      ]),
      ...plan.opens.map<[string, string]>((o) => [
        `Abrir ${o.qty.toLocaleString('pt-BR')} ${optionSeriesCode(curOp.tk, o.type, o.exp, o.K)}`,
        `R$ ${fmtN(o.entry)} · ${fmtBrl(-o.side * o.qty * o.entry, { sign: true })}`,
      ]),
    ];

    const netCashFlow = -plan.net;

    mutate((s) => {
      const target = s.ops.find((o) => o.id === curOp.id);
      if (!target) return;
      applyRoll(s, target, plan, `${closeText} → ${openText}`);
      return [
        {
          msg: `${curOp.tk}: rolagem executada para ${fmtDateBr(plan.targetExp)} (${fmtBrl(netCashFlow, {
            sign: true,
          })}).`,
          kind: netCashFlow >= 0 ? 'pos' : 'warn',
        },
      ];
    });

    setExecModal({
      title: `Rolagem · ${curOp.tk} → ${fmtDateBr(plan.targetExp)}`,
      rows,
      summary: `Fluxo líquido da rolagem (após taxas de ${fmtBrl(plan.fs.total)}): ${fmtBrl(netCashFlow, {
        sign: true,
      })}`,
      summaryPositive: netCashFlow >= 0,
    });
    const nextExps = listExpiries(state.simDate, 8);
    const nextAfter = nextExps.find((e) => e > plan.targetExp) ?? nextExps[nextExps.length - 1];
    setRollOpts((prev) => ({ ...prev, exp: nextAfter, selectedLegs: {} }));
    setTab('overview');
  };

  // Spot slider bounds
  const spotMin = r2(Math.min(mktAsset.base * 0.6, mktAsset.spot * 0.9));
  const spotMax = r2(Math.max(mktAsset.base * 1.4, mktAsset.spot * 1.1));
  const spotDelta = mktAsset.spot / mktAsset.base - 1;

  // Keep draft strike synced if user drags spot while on Build tab? No, keep manual control unless requested.
  const openLegsCount = curOp ? curOp.legs.filter((l) => l.qty > 0).length : 0;
  const minOpenExp = curOp
    ? curOp.legs.filter((l) => l.qty > 0).reduce((m, l) => Math.min(m, l.exp), Infinity)
    : Infinity;
  const curDu = Number.isFinite(minOpenExp) ? bizDays(state.simDate, minOpenExp) : 0;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* =====================================================================
          STICKY MARKET CONSOLE
          ===================================================================== */}
      <div className="sticky top-[70px] md:top-[114px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3">
          {/* Row 1: Title + Simulation Time Controls + Parameters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold text-dw-ink leading-tight">
                    Montagem &amp; Simulador de Opções B3
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      syncStatus === 'live'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : syncStatus === 'syncing'
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        syncStatus === 'live'
                          ? 'bg-emerald-600'
                          : syncStatus === 'syncing'
                            ? 'bg-blue-600 animate-pulse'
                            : 'bg-amber-500'
                      }`}
                    />
                    {syncStatus === 'live'
                      ? `Dados reais B3 (${syncedCount} ativos · ${syncTime})`
                      : syncStatus === 'syncing'
                        ? 'Sincronizando cotações B3…'
                        : 'Cotações de referência (offline)'}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-dw-ink/75">
                  Black-Scholes 252 DU · Cotações B3 em tempo real com simulação de cenários, desmontagem e rolagem
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={() => {
                  const activeTickers = Array.from(
                    new Set([
                      state.mktTk,
                      draft.tk,
                      ...state.ops.filter((o) => o.status === 'open').map((o) => o.tk),
                    ])
                  );
                  void syncLiveB3(activeTickers, true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 transition"
                title="Buscar preço à vista, IV ATM e HV 20d reais da B3 para os ativos em uso"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Atualizar B3
              </button>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold tabular-nums text-dw-ink">
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
                {fmtDateWithWeekday(state.simDate)}
              </span>

              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm ${
                  playing
                    ? 'bg-amber-600 text-white hover:bg-amber-700'
                    : 'bg-[#0F2440] text-white hover:bg-[#1a365d]'
                }`}
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pausar' : 'Simular mercado'}
              </button>

              <button
                type="button"
                onClick={() => mutate((s) => stepDays(s, 1, false))}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
                title="Avançar 1 dia útil (somente passagem do tempo)"
              >
                +1 dia
              </button>
              <button
                type="button"
                onClick={() => mutate((s) => stepDays(s, 5, false))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
                title="Avançar 5 dias úteis"
              >
                <FastForward className="w-3.5 h-3.5" />
                +5 dias
              </button>

              <select
                aria-label="Velocidade da simulação"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value) as 1 | 2 | 4)}
                className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink"
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={4}>4×</option>
              </select>

              {/* Parameters Popover */}
              <details className="relative">
                <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition">
                  <Settings2 className="w-3.5 h-3.5 text-dw-ink" />
                  Parâmetros
                </summary>
                <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-xl p-4 z-30 space-y-3">
                  <div className="text-xs font-bold text-dw-ink uppercase tracking-wider border-b border-slate-100 pb-2">
                    Parâmetros do modelo &amp; custos B3
                  </div>
                  <label className="block text-xs font-semibold text-dw-ink">
                    Selic (% a.a.)
                    <input
                      type="number"
                      step={0.25}
                      min={0}
                      max={40}
                      value={r2(state.cfg.selic * 100)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) {
                          mutate((s) => {
                            s.cfg.selic = v / 100;
                          });
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-dw-ink tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-dw-ink">
                    Emolumentos B3 (%)
                    <input
                      type="number"
                      step={0.01}
                      min={0}
                      max={5}
                      value={r2(state.cfg.fee * 100)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) {
                          mutate((s) => {
                            s.cfg.fee = v / 100;
                          });
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-dw-ink tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-dw-ink">
                    Corretagem por perna (R$)
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={100}
                      value={state.cfg.brok}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) {
                          mutate((s) => {
                            s.cfg.brok = v;
                          });
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-dw-ink tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-dw-ink">
                    Spread de execução (%)
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={10}
                      value={r2(state.cfg.slip * 100)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) {
                          mutate((s) => {
                            s.cfg.slip = v / 100;
                          });
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-dw-ink tabular-nums"
                    />
                  </label>
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        clearMontagemState();
                        userModifiedRef.current = false;
                        const fresh = createSimState();
                        setState(fresh);
                        setDraft(createDraft(fresh.mktTk, fresh.assets[fresh.mktTk], fresh.simDate));
                        pushToasts([{ msg: 'Carteira restaurada para o exemplo padrão.', kind: 'pos' }]);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar carteira exemplo
                    </button>
                  </div>
                </div>
              </details>
            </div>
          </div>

          {/* Row 2: Asset selector + Real-time Spot & IV Sliders */}
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700" />
              <select
                aria-label="Ativo do console de mercado"
                value={state.mktTk}
                onChange={(e) => {
                  const tk = e.target.value;
                  mutate((s) => {
                    s.mktTk = tk;
                  });
                  ensureTickerSynced(tk);
                }}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-dw-ink max-w-[240px]"
              >
                {(['tier1', 'tier2', 'tier3'] as const).map((tier) => {
                  const group = Object.keys(state.assets).filter((tk) => B3_CATALOG_MAP[tk]?.tier === tier);
                  if (!group.length) return null;
                  return (
                    <optgroup key={tier} label={B3_TIER_LABELS[tier]}>
                      {group.map((tk) => (
                        <option key={tk} value={tk}>
                          {tk} · {B3_CATALOG_MAP[tk].name} · R$ {fmtN(state.assets[tk].spot)}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {Object.keys(state.assets).some((tk) => !B3_CATALOG_MAP[tk]) && (
                  <optgroup label="Cadastrados manualmente">
                    {Object.keys(state.assets)
                      .filter((tk) => !B3_CATALOG_MAP[tk])
                      .map((tk) => (
                        <option key={tk} value={tk}>
                          {tk} · R$ {fmtN(state.assets[tk].spot)}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* Spot Slider */}
            <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink whitespace-nowrap">
                Preço
              </span>
              <input
                type="range"
                aria-label="Preço à vista do ativo"
                min={spotMin}
                max={spotMax}
                step={0.05}
                value={mktAsset.spot}
                onChange={(e) => {
                  const val = r2(Number(e.target.value));
                  mutate((s) => {
                    s.assets[s.mktTk].spot = val;
                    return checkTriggers(s);
                  });
                }}
                className="flex-1 accent-[#0F2440] cursor-pointer"
              />
              <span className="text-xs font-extrabold tabular-nums text-dw-ink min-w-[74px] text-right">
                R$ {fmtN(mktAsset.spot)}
              </span>
              <span
                className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                  spotDelta > 0.0005
                    ? 'bg-emerald-50 text-emerald-700'
                    : spotDelta < -0.0005
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-dw-ink'
                }`}
              >
                {fmtPct(spotDelta)}
              </span>
            </div>

            {/* IV Slider */}
            <div className="flex items-center gap-2.5 flex-1 min-w-[210px]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink whitespace-nowrap">
                Vol. Implícita
              </span>
              <input
                type="range"
                aria-label="Volatilidade implícita do ativo"
                min={5}
                max={90}
                step={0.5}
                value={r2(mktAsset.iv * 100)}
                onChange={(e) => {
                  const iv = Number(e.target.value) / 100;
                  mutate((s) => {
                    s.assets[s.mktTk].iv = iv;
                    return checkTriggers(s);
                  });
                }}
                className="flex-1 accent-blue-700 cursor-pointer"
              />
              <span className="text-xs font-extrabold tabular-nums text-dw-ink min-w-[48px] text-right">
                {fmtN(mktAsset.iv * 100, 1)}%
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                mutate((s) => {
                  const a = s.assets[s.mktTk];
                  a.spot = a.base;
                  a.iv = a.iv0;
                  return checkTriggers(s);
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
              title="Restaurar spot e IV iniciais deste ativo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MAIN CONTAINER
          ===================================================================== */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* PORTFOLIO BOOK STRIP */}
        <section aria-label="Carteira de operações" className="flex items-stretch gap-3 overflow-x-auto pb-1">
          {/* Navy Portfolio Total Card */}
          <div className="shrink-0 w-56 rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Resultado da carteira
            </div>
            <div
              className={`text-2xl font-extrabold tabular-nums mt-1 ${
                portfolioSummary.total > 0.01
                  ? 'text-emerald-300'
                  : portfolioSummary.total < -0.01
                    ? 'text-rose-300'
                    : 'text-white'
              }`}
            >
              {fmtBrl(portfolioSummary.total, { sign: true })}
            </div>
            <div className="text-[11px] font-semibold text-blue-100/90 mt-2">
              {portfolioSummary.openCount} aberta(s) · {portfolioSummary.closedCount} encerrada(s)
            </div>
          </div>

          {/* Operation Cards */}
          {state.ops.map((op) => {
            const pnl = portfolioSummary.opPnls[op.id] ?? 0;
            const ret = op.basis ? pnl / op.basis : 0;
            const isSelected = curOp?.id === op.id && tab !== 'build';
            const opMinExp = op.legs.filter((l) => l.qty > 0).reduce((m, l) => Math.min(m, l.exp), Infinity);
            const du = Number.isFinite(opMinExp) ? bizDays(state.simDate, opMinExp) : 0;

            return (
              <button
                key={op.id}
                type="button"
                onClick={() => handleSelectOp(op.id)}
                className={`shrink-0 w-60 text-left rounded-xl p-3.5 border transition flex flex-col justify-between ${
                  isSelected
                    ? 'bg-white border-blue-600 ring-2 ring-blue-600/20 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-dw-ink tracking-tight">{op.tk}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      op.status === 'closed'
                        ? 'bg-slate-200 text-dw-ink'
                        : op.trigger
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {op.status === 'closed' ? 'Encerrada' : op.trigger ? 'Alvo' : 'Aberta'}
                  </span>
                </div>

                <div className="text-xs font-semibold text-dw-ink/80 truncate mt-0.5">{op.name}</div>

                <div className="flex items-end justify-between gap-2 mt-2">
                  <div>
                    <div
                      className={`text-base font-extrabold tabular-nums leading-tight ${
                        pnl > 0.01 ? 'text-emerald-700' : pnl < -0.01 ? 'text-rose-700' : 'text-dw-ink'
                      }`}
                    >
                      {fmtBrl(pnl, { sign: true })}
                    </div>
                    <div className="text-[11px] font-semibold text-dw-ink/75 tabular-nums mt-0.5">
                      {fmtPct(ret)} · {op.status === 'open' ? `${du} DU` : 'Realizado'}
                    </div>
                  </div>
                  <div className="w-16 h-7 shrink-0">
                    <Sparkline values={op.hist} />
                  </div>
                </div>
              </button>
            );
          })}

          {/* + Nova operação button */}
          <button
            type="button"
            onClick={handleOpenBuild}
            className={`shrink-0 w-44 rounded-xl border-2 border-dashed p-4 flex flex-col items-center justify-center gap-1.5 transition ${
              tab === 'build'
                ? 'border-blue-600 bg-blue-50/70 text-blue-800'
                : 'border-slate-300 bg-white/70 text-dw-ink hover:border-blue-500 hover:bg-blue-50/40'
            }`}
          >
            <Plus className="w-5 h-5" />
            <span className="text-xs font-bold">Nova operação</span>
          </button>
        </section>

        {/* ===================================================================
            OPERATION HEADER + TABS
            =================================================================== */}
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
          {tab === 'build' ? (
            <div>
              <div className="text-base font-extrabold text-dw-ink">Montar nova estrutura de opções</div>
              <div className="text-xs font-medium text-dw-ink/75">
                Escolha o ativo, modelo ou monte perna a perna com precificação Black-Scholes em tempo real
              </div>
            </div>
          ) : curOp ? (
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-dw-ink">
                  {curOp.name} · {curOp.tk}
                </h2>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold text-dw-ink tabular-nums">
                  Spot R$ {fmtN(curAsset.spot)} · IV {fmtN(curAsset.iv * 100, 1)}%
                </span>
              </div>
              <div className="text-xs font-medium text-dw-ink/75 mt-0.5">
                {curOp.status === 'open'
                  ? `Montada em ${fmtDateBr(curOp.created)} · ${openLegsCount} perna(s) aberta(s) · ${curDu} DU até o próximo vencimento`
                  : `Encerrada em ${fmtDateBr(curOp.closedAt ?? state.simDate)} · Resultado realizado ${fmtBrl(
                      curOp.realized ?? 0,
                      { sign: true }
                    )}`}
              </div>
            </div>
          ) : (
            <div className="text-sm font-bold text-dw-ink">Nenhuma operação selecionada</div>
          )}

          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            {[
              { id: 'overview' as const, label: 'Visão geral', icon: Activity, disabled: !curOp },
              {
                id: 'unwind' as const,
                label: 'Desmontagem',
                icon: TrendingDown,
                disabled: !curOp || curOp.status === 'closed',
              },
              {
                id: 'roll' as const,
                label: 'Rolagem',
                icon: RefreshCw,
                disabled: !curOp || curOp.status === 'closed',
              },
              { id: 'history' as const, label: 'Histórico', icon: History, disabled: !curOp },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={item.disabled}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    active
                      ? 'bg-[#0F2440] text-white shadow-sm'
                      : item.disabled
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-100 text-dw-ink hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              aria-selected={tab === 'build'}
              onClick={handleOpenBuild}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'build'
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Montar nova
            </button>
          </div>
        </div>

        {/* ===================================================================
            TAB CONTENT
            =================================================================== */}
        {tab === 'build' && (
          <BuildTab
            draft={draft}
            assets={state.assets}
            cfg={state.cfg}
            simDate={state.simDate}
            hasOps={state.ops.length > 0}
            onChangeDraft={(next) => {
              setDraft(next);
              if (next.tk !== state.mktTk && state.assets[next.tk]) {
                mutate((s) => {
                  s.mktTk = next.tk;
                });
                ensureTickerSynced(next.tk);
              }
            }}
            onAddAsset={handleAddAsset}
            onCancel={() => setTab('overview')}
            onConfirmBuild={handleConfirmBuild}
          />
        )}

        {tab === 'overview' && curOp && curOp.status === 'open' && (
          <OverviewTab
            op={curOp}
            asset={curAsset}
            cfg={state.cfg}
            simDate={state.simDate}
            ovMode={ovMode}
            onOvMode={setOvMode}
            showClosed={showClosed}
            onToggleClosed={() => setShowClosed((v) => !v)}
          />
        )}

        {tab === 'overview' && curOp && curOp.status === 'closed' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-dw-ink/70">
                  Operação encerrada em {fmtDateBr(curOp.closedAt ?? state.simDate)}
                </div>
                <div className="text-lg font-extrabold text-dw-ink mt-1">
                  Resultado realizado:{' '}
                  <span
                    className={
                      (curOp.realized ?? 0) > 0.01
                        ? 'text-emerald-700'
                        : (curOp.realized ?? 0) < -0.01
                          ? 'text-rose-700'
                          : 'text-dw-ink'
                    }
                  >
                    {fmtBrl(curOp.realized ?? 0, { sign: true })}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleOpenBuild}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition"
              >
                <Plus className="w-4 h-4" />
                Montar nova operação
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-extrabold text-dw-ink mb-3">Pernas da operação (encerradas)</h3>
              <LegsTable
                op={curOp}
                asset={curAsset}
                cfg={state.cfg}
                simDate={state.simDate}
                showClosed={true}
              />
            </div>

            <HistoryTab
              events={state.events}
              opId={curOp.id}
              histAll={false}
              onToggleHistAll={(v) => {
                setHistAll(v);
                if (v) setTab('history');
              }}
            />
          </div>
        )}

        {tab === 'unwind' && curOp && curOp.status === 'open' && (
          <UnwindTab
            op={curOp}
            asset={curAsset}
            cfg={state.cfg}
            simDate={state.simDate}
            opts={unwindOpts}
            onChangeOpts={(patch) => setUnwindOpts((prev) => ({ ...prev, ...patch }))}
            showClosed={showClosed}
            onToggleClosed={() => setShowClosed((v) => !v)}
            onBack={() => setTab('overview')}
            onExecuteUnwind={handleExecuteUnwind}
            onArmTrigger={handleArmTrigger}
            onDisarmTrigger={handleDisarmTrigger}
          />
        )}

        {tab === 'roll' && curOp && curOp.status === 'open' && (
          <RollTab
            op={curOp}
            asset={curAsset}
            cfg={state.cfg}
            simDate={state.simDate}
            opts={rollOpts}
            onChangeOpts={(patch) => setRollOpts((prev) => ({ ...prev, ...patch }))}
            onBack={() => setTab('overview')}
            onExecuteRoll={handleExecuteRoll}
          />
        )}

        {tab === 'history' && curOp && (
          <HistoryTab
            events={state.events}
            opId={curOp.id}
            histAll={histAll}
            onToggleHistAll={setHistAll}
          />
        )}
      </div>

      {/* =====================================================================
          EXECUTION MODAL
          ===================================================================== */}
      {execModal && <ExecModal spec={execModal} onClose={handleCloseExecModal} />}

      {/* =====================================================================
          TOAST STACK
          ===================================================================== */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold ${
                t.kind === 'pos'
                  ? 'bg-emerald-700 text-white border-emerald-600'
                  : t.kind === 'neg'
                    ? 'bg-rose-700 text-white border-rose-600'
                    : t.kind === 'warn'
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'bg-[#0F2440] text-white border-slate-700'
              }`}
            >
              <span>{t.msg}</span>
              <button
                type="button"
                aria-label="Fechar notificação"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-80 hover:opacity-100"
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
