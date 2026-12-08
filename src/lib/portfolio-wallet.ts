/**
 * Motor de carteira sincronizada entre `/montagem` e `/portfolio`.
 * Avalia todas as operações montadas (abertas e encerradas) + eventuais hedges manuais
 * usando exatamente a mesma precificação Black-Scholes 252 DU de `montagem-engine.ts`,
 * garantindo paridade centavo a centavo com a tela de Montagem.
 */

import { B3_CATALOG_MAP } from './montagem-b3-catalog';
import { isoDateToUtcMs } from './montagem-link';
import {
  type GreeksAggregate,
  type PositionAnalysis,
  type SimAsset,
  type SimConfig,
  type SimOperation,
  type SimTrigger,
  type UnwindPlan,
  addBizDays,
  analyzePosition,
  bizDays,
  blackScholes,
  buildUnwindPlan,
  continuousRate,
  evalLegs,
  fmtDateBr,
  opToPos,
  pnlAt,
  r2,
} from './montagem-engine';
import {
  type SimState,
  type SimToast,
  applyUnwind,
  checkTriggers,
  cloneState,
  logEvent,
  recordHistory,
  settleExpiries,
} from './montagem-state';

export interface ManualHedgePosition {
  id: string;
  ticker: string;
  type: 'stock' | 'call' | 'put';
  quantity: number; // positivo = comprado, negativo = vendido
  S0: number;
  strike?: number;
  T?: number; // dias úteis
  sigma?: number; // % (ex: 30)
}

export interface EvaluatedManualHedge extends ManualHedgePosition {
  value: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface TriggerProgress {
  tpPct: number;
  slPct: number;
  nearAlert: boolean;
}

export interface EvaluatedOperation {
  op: SimOperation;
  asset: SimAsset;
  analysis: PositionAnalysis | null;
  openLegsCount: number;
  closedLegsCount: number;
  totalContracts: number;
  pnl: number;
  pnlPct: number;
  capitalAtRisk: number;
  isCredit: boolean;
  nextExpiry: number | null;
  dte: number;
  greeks: GreeksAggregate;
  pop: number;
  maxGain: number;
  maxLoss: number;
  unlimGain: boolean;
  unlimLoss: boolean;
  breakevens: number[];
  triggerProgress: TriggerProgress | null;
  eventsCount: number;
}

export interface TickerExposure {
  ticker: string;
  spot: number;
  iv: number;
  opsCount: number;
  hedgesCount: number;
  openPnl: number;
  value: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface ExpiryBucket {
  key: 'curto' | 'medio' | 'longo' | 'acoes';
  label: string;
  count: number;
  value: number;
  delta: number;
  theta: number;
  vega: number;
}

export interface WalletAlerts {
  expiredOps: EvaluatedOperation[];
  expiringSoonOps: EvaluatedOperation[];
  nearTriggerOps: EvaluatedOperation[];
}

export interface WalletSummary {
  totalPnl: number;
  openPnl: number;
  realizedPnl: number;
  openCount: number;
  closedCount: number;
  openCapital: number;
  openReturnPct: number;
  totalMv: number;
  totalDelta: number;
  totalGamma: number;
  totalTheta: number;
  totalVega: number;
  tickersCount: number;
  alerts: WalletAlerts;
}

export interface WalletEvaluation {
  operations: EvaluatedOperation[];
  hedges: EvaluatedManualHedge[];
  summary: WalletSummary;
  byTicker: TickerExposure[];
  expiryBuckets: ExpiryBucket[];
}

export interface StressCell {
  ivLabel: string;
  pnl: number;
  value: number;
}

export interface StressRow {
  spotLabel: string;
  cells: StressCell[];
}

export interface LiveQuotePatch {
  spot: number;
  iv: number;
  hv: number;
  /** Data (UTC ms) do pregão a que `spot` se refere. */
  date?: number;
  /** Fechamentos recentes [data UTC ms, fechamento], em ordem crescente. */
  closes?: Array<[number, number]>;
}

const VOL_MIN = 0.05;
const VOL_MAX = 0.9;
const VOL_FALLBACK = 0.25;

const inVolRange = (v: number): boolean => Number.isFinite(v) && v >= VOL_MIN && v <= VOL_MAX;

/** Interpreta o payload de `/api/market/indicators/[tk]` (IV/HV em decimal). */
export function parseLiveQuote(data: unknown): LiveQuotePatch | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const spot = Number(d.preco_atual);
  if (!Number.isFinite(spot) || spot <= 0) return null;
  const hvRaw = Number(d.hv_20);
  const hv = inVolRange(hvRaw) ? hvRaw : VOL_FALLBACK;
  const ivRaw = d.iv_atm != null ? Number(d.iv_atm) : NaN;
  const patch: LiveQuotePatch = { spot: r2(spot), iv: inVolRange(ivRaw) ? ivRaw : hv, hv };

  const date = typeof d.data_cotacao === 'string' ? isoDateToUtcMs(d.data_cotacao) : null;
  if (date !== null) patch.date = date;
  if (Array.isArray(d.fechamentos)) {
    const closes: Array<[number, number]> = [];
    for (const row of d.fechamentos) {
      if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
      const t = isoDateToUtcMs(row[0]);
      const c = Number(row[1]);
      if (t !== null && Number.isFinite(c) && c > 0) closes.push([t, c]);
    }
    if (closes.length > 0) patch.closes = closes.sort((a, b) => a[0] - b[0]);
  }
  return patch;
}

const BRT_OFFSET_MS = 3 * 3600 * 1000;
/** Hora (BRT) a partir da qual o candle do dia é tratado como fechamento oficial. */
const B3_CLOSE_FINAL_HOUR = 18;

/** Dia de hoje em Brasília (UTC ms à meia-noite). */
function todayBrtMs(now: number): number {
  const brt = new Date(now - BRT_OFFSET_MS);
  return Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate());
}

/** O fechamento do pregão `day` (UTC ms) já é oficial no instante `now`? */
function isFinalClose(day: number, now: number): boolean {
  const todayBrt = todayBrtMs(now);
  const brtHour = new Date(now - BRT_OFFSET_MS).getUTCHours();
  return day < todayBrt || (day === todayBrt && brtHour >= B3_CLOSE_FINAL_HOUR);
}

/** Fechamento oficial do dia do vencimento `exp` (ou do último pregão antes dele), se coberto. */
function officialExpiryClose(p: LiveQuotePatch | undefined, exp: number, now: number): number | null {
  const closes = p?.closes ?? [];
  if (closes.length === 0 || closes[0][0] > exp || closes[closes.length - 1][0] < exp) return null;
  let found: [number, number] | null = null;
  for (const row of closes) {
    if (row[0] > exp) break;
    found = row;
  }
  return found && isFinalClose(found[0], now) ? found[1] : null;
}

/**
 * Avança o relógio da carteira (mutando `s`, já clonado) até o pregão das cotações.
 * Vencimentos no intervalo só são liquidados com o fechamento OFICIAL do próprio dia
 * (ticker cotado agora, fechamentos cobrindo a data, pregão encerrado); os demais ficam
 * pendentes para o "Liquidar vencimentos". Nunca volta a data.
 */
function advanceToMarketDate(
  s: SimState,
  patches: Record<string, LiveQuotePatch>,
  now: number
): SimToast[] {
  const dates = Object.values(patches)
    .map((p) => p.date)
    .filter((d): d is number => typeof d === 'number');
  if (dates.length === 0) return [];
  // Uma fonte com data futura (ex.: timestamp UTC após 21h BRT) não pode adiantar o relógio.
  const target = Math.min(Math.max(...dates), todayBrtMs(now));
  if (target <= s.simDate) return [];

  const from = s.simDate;
  const pending = new Map<string, number>(); // op.id -> vencimento sem fechamento oficial
  const exps = new Set<number>();
  for (const op of s.ops) {
    if (op.status !== 'open') continue;
    for (const l of op.legs) {
      if (l.qty > 0 && l.exp > from && l.exp <= target) exps.add(l.exp);
    }
  }

  const toasts: SimToast[] = [];
  for (const exp of Array.from(exps).sort((a, b) => a - b)) {
    s.simDate = exp;
    const settleable = new Set<string>();
    for (const tk of Object.keys(s.assets)) {
      const close = officialExpiryClose(patches[tk], exp, now);
      if (close === null) continue;
      s.assets[tk] = { ...s.assets[tk], spot: r2(close) };
      settleable.add(tk);
    }
    for (const op of s.ops) {
      const expiring = op.status === 'open' && op.legs.some((l) => l.qty > 0 && l.exp === exp);
      if (expiring && !settleable.has(op.tk) && !pending.has(op.id)) pending.set(op.id, exp);
    }
    toasts.push(...settleExpiries(s, (op, leg) => leg.exp === exp && settleable.has(op.tk)));
  }
  s.simDate = target;

  for (const [opId, exp] of pending) {
    const op = s.ops.find((o) => o.id === opId);
    if (!op || op.status !== 'open') continue;
    toasts.push({
      msg: `${op.tk}: vencimento de ${fmtDateBr(exp)} sem fechamento oficial — use "Liquidar vencimentos".`,
      kind: 'warn',
    });
  }
  return toasts;
}

export function cleanZero(v: number): number {
  return Math.abs(v) < 0.005 ? 0 : v;
}

export function resolveWalletAsset(state: SimState, ticker: string): SimAsset {
  const existing = state.assets[ticker];
  if (existing && Number.isFinite(existing.spot) && existing.spot > 0) {
    return existing;
  }
  const ref = B3_CATALOG_MAP[ticker];
  if (ref) {
    const step = ref.spot >= 50 ? 1.0 : ref.spot >= 15 ? 0.5 : 0.25;
    return { spot: ref.spot, base: ref.spot, iv: ref.iv, iv0: ref.iv, hv: ref.hv, step };
  }
  return { spot: 30, base: 30, iv: 0.3, iv0: 0.3, hv: 0.28, step: 0.5 };
}

export function evaluateOperation(op: SimOperation, state: SimState): EvaluatedOperation {
  const asset = resolveWalletAsset(state, op.tk);
  const openLegs = op.legs.filter((l) => l.qty > 0);
  const closedLegs = op.legs.filter((l) => l.qty <= 0);
  const totalContracts = openLegs.reduce((acc, l) => acc + l.qty, 0);
  const eventsCount = state.events.filter((e) => e.op === op.id).length;
  const capitalAtRisk = op.basis > 0 ? op.basis : Math.abs(op.cash) || 1;
  const isCredit = op.cash > 0;

  if (op.status === 'open' && openLegs.length > 0) {
    const pos = opToPos(op);
    const analysis = analyzePosition(pos, asset, state.cfg, state.simDate);
    const pnl = analysis.pnl;
    const pnlPct = capitalAtRisk > 0 ? pnl / capitalAtRisk : 0;

    let triggerProgress: TriggerProgress | null = null;
    if (op.trigger) {
      const tpRatio = op.trigger.tp > 0 ? Math.max(0, (pnlPct * 100) / op.trigger.tp) : 0;
      const slRatio = op.trigger.sl > 0 ? Math.max(0, (-pnlPct * 100) / op.trigger.sl) : 0;
      triggerProgress = {
        tpPct: Math.min(100, tpRatio * 100),
        slPct: Math.min(100, slRatio * 100),
        nearAlert: tpRatio >= 0.75 || slRatio >= 0.75,
      };
    }

    return {
      op,
      asset,
      analysis,
      openLegsCount: openLegs.length,
      closedLegsCount: closedLegs.length,
      totalContracts,
      pnl,
      pnlPct,
      capitalAtRisk,
      isCredit,
      nextExpiry: analysis.E > 0 ? analysis.E : null,
      dte: analysis.dte,
      greeks: analysis.greeks,
      pop: analysis.pop,
      maxGain: analysis.maxG,
      maxLoss: analysis.maxL,
      unlimGain: analysis.unlimG,
      unlimLoss: analysis.unlimL,
      breakevens: analysis.bes,
      triggerProgress,
      eventsCount,
    };
  }

  const pnl = op.realized ?? op.cash - op.fees;
  const pnlPct = capitalAtRisk > 0 ? pnl / capitalAtRisk : 0;

  return {
    op,
    asset,
    analysis: null,
    openLegsCount: 0,
    closedLegsCount: op.legs.length,
    totalContracts: 0,
    pnl,
    pnlPct,
    capitalAtRisk,
    isCredit,
    nextExpiry: null,
    dte: 0,
    greeks: { mv: 0, de: 0, ga: 0, th: 0, ve: 0 },
    pop: 0,
    maxGain: 0,
    maxLoss: 0,
    unlimGain: false,
    unlimLoss: false,
    breakevens: [],
    triggerProgress: null,
    eventsCount,
  };
}

export function evaluateManualHedge(
  hedge: ManualHedgePosition,
  cfg: SimConfig
): EvaluatedManualHedge {
  if (hedge.type === 'stock') {
    const valid = Number.isFinite(hedge.S0) && hedge.S0 > 0 && Number.isFinite(hedge.quantity);
    return {
      ...hedge,
      value: valid ? hedge.S0 * hedge.quantity : 0,
      delta: valid ? hedge.quantity : 0,
      gamma: 0,
      theta: 0,
      vega: 0,
    };
  }

  const valid =
    Number.isFinite(hedge.S0) &&
    hedge.S0 > 0 &&
    hedge.strike != null &&
    hedge.strike > 0 &&
    hedge.T != null &&
    hedge.T > 0 &&
    hedge.sigma != null &&
    hedge.sigma > 0 &&
    Number.isFinite(hedge.quantity);

  if (!valid) {
    return { ...hedge, value: 0, delta: 0, gamma: 0, theta: 0, vega: 0 };
  }

  const bs = blackScholes(
    hedge.type === 'call' ? 'C' : 'P',
    hedge.S0,
    hedge.strike!,
    hedge.T! / 252,
    continuousRate(cfg),
    Math.max(0.05, hedge.sigma! / 100)
  );

  return {
    ...hedge,
    value: bs.p * hedge.quantity,
    delta: bs.d * hedge.quantity,
    gamma: bs.g * hedge.quantity,
    theta: bs.th * hedge.quantity,
    vega: bs.ve * hedge.quantity,
  };
}

export function evaluateWallet(
  state: SimState,
  manualHedges: ManualHedgePosition[] = []
): WalletEvaluation {
  const operations = state.ops.map((op) => evaluateOperation(op, state));
  const hedges = manualHedges.map((h) => evaluateManualHedge(h, state.cfg));

  let openPnl = 0;
  let realizedPnl = 0;
  let openCount = 0;
  let closedCount = 0;
  let openCapital = 0;
  let totalMv = 0;
  let totalDelta = 0;
  let totalGamma = 0;
  let totalTheta = 0;
  let totalVega = 0;

  const expiredOps: EvaluatedOperation[] = [];
  const expiringSoonOps: EvaluatedOperation[] = [];
  const nearTriggerOps: EvaluatedOperation[] = [];

  const tickerMap = new Map<string, TickerExposure>();
  const ensureTicker = (tk: string, spot: number, iv: number) => {
    let cur = tickerMap.get(tk);
    if (!cur) {
      cur = {
        ticker: tk,
        spot,
        iv,
        opsCount: 0,
        hedgesCount: 0,
        openPnl: 0,
        value: 0,
        delta: 0,
        gamma: 0,
        theta: 0,
        vega: 0,
      };
      tickerMap.set(tk, cur);
    }
    return cur;
  };

  const buckets: ExpiryBucket[] = [
    { key: 'curto', label: 'Curto prazo (≤ 10 DU)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
    { key: 'medio', label: 'Médio prazo (11–30 DU)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
    { key: 'longo', label: 'Longo prazo (> 30 DU)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
    { key: 'acoes', label: 'Ações à vista (Hedge)', count: 0, value: 0, delta: 0, theta: 0, vega: 0 },
  ];

  const r = continuousRate(state.cfg);

  for (const ev of operations) {
    if (ev.op.status === 'open') {
      openCount += 1;
      openPnl += ev.pnl;
      openCapital += ev.capitalAtRisk;
      totalMv += ev.greeks.mv;
      totalDelta += ev.greeks.de;
      totalGamma += ev.greeks.ga;
      totalTheta += ev.greeks.th;
      totalVega += ev.greeks.ve;

      if (ev.nextExpiry != null && ev.nextExpiry <= state.simDate) {
        expiredOps.push(ev);
      } else if (ev.dte > 0 && ev.dte <= 5) {
        expiringSoonOps.push(ev);
      }
      if (ev.triggerProgress?.nearAlert) {
        nearTriggerOps.push(ev);
      }

      const tkRow = ensureTicker(ev.op.tk, ev.asset.spot, ev.asset.iv);
      tkRow.opsCount += 1;
      tkRow.openPnl += ev.pnl;
      tkRow.value += ev.greeks.mv;
      tkRow.delta += ev.greeks.de;
      tkRow.gamma += ev.greeks.ga;
      tkRow.theta += ev.greeks.th;
      tkRow.vega += ev.greeks.ve;

      // Agrupa cada perna aberta por faixa de DU
      const v = Math.max(0.02, ev.asset.iv);
      for (const leg of ev.op.legs) {
        if (!(leg.qty > 0)) continue;
        const legDte = leg.exp <= state.simDate ? 0 : bizDays(state.simDate, leg.exp);
        const bs = blackScholes(leg.type, ev.asset.spot, leg.K, legDte / 252, r, v);
        const q = leg.side * leg.qty;
        const idx = legDte <= 10 ? 0 : legDte <= 30 ? 1 : 2;
        const b = buckets[idx];
        b.count += 1;
        b.value += q * bs.p;
        b.delta += q * bs.d;
        b.theta += q * bs.th;
        b.vega += q * bs.ve;
      }
    } else {
      closedCount += 1;
      realizedPnl += ev.pnl;
    }
  }

  for (const h of hedges) {
    totalMv += h.value;
    totalDelta += h.delta;
    totalGamma += h.gamma;
    totalTheta += h.theta;
    totalVega += h.vega;

    const asset = resolveWalletAsset(state, h.ticker);
    const tkRow = ensureTicker(h.ticker, h.S0 || asset.spot, asset.iv);
    tkRow.hedgesCount += 1;
    tkRow.value += h.value;
    tkRow.delta += h.delta;
    tkRow.gamma += h.gamma;
    tkRow.theta += h.theta;
    tkRow.vega += h.vega;

    const idx = h.type === 'stock' ? 3 : (h.T ?? 20) <= 10 ? 0 : (h.T ?? 20) <= 30 ? 1 : 2;
    const b = buckets[idx];
    b.count += 1;
    b.value += h.value;
    b.delta += h.delta;
    b.theta += h.theta;
    b.vega += h.vega;
  }

  const byTicker = Array.from(tickerMap.values())
    .map((g) => ({
      ...g,
      delta: Number(g.delta.toFixed(0)),
      gamma: Number(g.gamma.toFixed(2)),
      theta: Number(g.theta.toFixed(2)),
      vega: Number(g.vega.toFixed(2)),
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const expiryBuckets = buckets.filter((b) => b.count > 0);

  return {
    operations,
    hedges,
    summary: {
      totalPnl: openPnl + realizedPnl,
      openPnl,
      realizedPnl,
      openCount,
      closedCount,
      openCapital,
      openReturnPct: openCapital > 0 ? openPnl / openCapital : 0,
      totalMv,
      totalDelta,
      totalGamma,
      totalTheta,
      totalVega,
      tickersCount: tickerMap.size,
      alerts: {
        expiredOps,
        expiringSoonOps,
        nearTriggerOps,
      },
    },
    byTicker,
    expiryBuckets,
  };
}

export function computeWalletStressMatrix(
  state: SimState,
  manualHedges: ManualHedgePosition[],
  stressDays: 0 | 1 | 5 | 10
): StressRow[] {
  const spotShocks = [
    { label: 'Spot −5%', mult: 0.95 },
    { label: 'Spot Atual', mult: 1.0 },
    { label: 'Spot +5%', mult: 1.05 },
  ];
  const ivShocks = [
    { label: 'IV −10pp', deltaPp: -10 },
    { label: 'IV Atual', deltaPp: 0 },
    { label: 'IV +10pp', deltaPp: 10 },
  ];

  const openOps = state.ops.filter((op) => op.status === 'open');
  const evaluatedHedges = manualHedges.map((h) => evaluateManualHedge(h, state.cfg));
  const r = continuousRate(state.cfg);
  const targetDate = stressDays > 0 ? addBizDays(state.simDate, stressDays) : state.simDate;

  let baseMv = 0;
  for (const op of openOps) {
    const asset = resolveWalletAsset(state, op.tk);
    baseMv += evalLegs(op.legs, asset, state.cfg, asset.spot, state.simDate, 0).mv;
  }
  for (const h of evaluatedHedges) {
    baseMv += h.value;
  }

  return spotShocks.map((sp) => ({
    spotLabel: sp.label,
    cells: ivShocks.map((iv) => {
      let scenarioMv = 0;

      for (const op of openOps) {
        const asset = resolveWalletAsset(state, op.tk);
        scenarioMv += evalLegs(
          op.legs,
          asset,
          state.cfg,
          asset.spot * sp.mult,
          targetDate,
          iv.deltaPp / 100
        ).mv;
      }

      for (const h of manualHedges) {
        const sShock = h.S0 * sp.mult;
        if (h.type === 'stock') {
          if (sShock > 0) scenarioMv += sShock * h.quantity;
        } else if (
          h.strike != null &&
          h.strike > 0 &&
          h.T != null &&
          h.T > 0 &&
          h.sigma != null &&
          h.sigma > 0 &&
          sShock > 0
        ) {
          const remDu = h.T - stressDays;
          const sigmaShock = Math.max(0.05, (h.sigma + iv.deltaPp) / 100);
          const bs = blackScholes(
            h.type === 'call' ? 'C' : 'P',
            sShock,
            h.strike,
            Math.max(0, remDu) / 252,
            r,
            sigmaShock
          );
          scenarioMv += bs.p * h.quantity;
        }
      }

      return {
        ivLabel: iv.label,
        pnl: cleanZero(scenarioMv - baseMv),
        value: scenarioMv,
      };
    }),
  }));
}

export function previewCloseOperation(state: SimState, opId: string): UnwindPlan | null {
  const op = state.ops.find((o) => o.id === opId);
  if (!op || op.status !== 'open') return null;
  const asset = resolveWalletAsset(state, op.tk);
  return buildUnwindPlan(op, asset, state.cfg, state.simDate, {
    method: 'total',
    selectedLegs: {},
    pct: 100,
    order: 'mkt',
    tp: 0,
    sl: 0,
  });
}

export function closeOperationAtMarket(
  state: SimState,
  opId: string
): { nextState: SimState; plan: UnwindPlan; realized: number; netProceeds: number } | null {
  const next = cloneState(state);
  const op = next.ops.find((o) => o.id === opId);
  if (!op || op.status !== 'open') return null;
  const asset = resolveWalletAsset(next, op.tk);
  if (!next.assets[op.tk]) next.assets[op.tk] = asset;

  const plan = buildUnwindPlan(op, asset, next.cfg, next.simDate, {
    method: 'total',
    selectedLegs: {},
    pct: 100,
    order: 'mkt',
    tp: 0,
    sl: 0,
  });
  if (!plan.trades.length) return null;

  applyUnwind(next, op, plan, 'Desmontagem total (Portfólio)');
  return {
    nextState: next,
    plan,
    realized: op.realized ?? op.cash - op.fees,
    netProceeds: plan.proceeds - plan.fs.total,
  };
}

export function updateOperationTrigger(
  state: SimState,
  opId: string,
  trigger: SimTrigger | null
): { nextState: SimState; toasts: SimToast[] } | null {
  const next = cloneState(state);
  const op = next.ops.find((o) => o.id === opId);
  if (!op || op.status !== 'open') return null;
  if (!next.assets[op.tk]) next.assets[op.tk] = resolveWalletAsset(next, op.tk);

  if (trigger === null) {
    op.trigger = null;
    logEvent(next, op, 'Alvo', 'Alvo automático desarmado (Portfólio)', null);
    return {
      nextState: next,
      toasts: [{ msg: `${op.tk}: alvo automático removido.`, kind: '' }],
    };
  }

  const tp = Math.max(1, Math.round(trigger.tp));
  const sl = Math.max(1, Math.round(trigger.sl));
  op.trigger = { tp, sl };
  logEvent(next, op, 'Alvo', `Alvo automático armado: meta +${tp}% / stop -${sl}%`, null);
  const hitToasts = checkTriggers(next);
  return {
    nextState: next,
    toasts: hitToasts.length
      ? hitToasts
      : [{ msg: `${op.tk}: alvo armado (TP +${tp}% / SL −${sl}%).`, kind: 'warn' }],
  };
}

export function renameOperationInWallet(
  state: SimState,
  opId: string,
  newName: string
): SimState | null {
  const clean = newName.trim();
  if (!clean) return null;
  const next = cloneState(state);
  const op = next.ops.find((o) => o.id === opId);
  if (!op) return null;
  op.name = clean.slice(0, 60);
  for (const ev of next.events) {
    if (ev.op === opId) {
      ev.opName = `${op.name} · ${op.tk}`;
    }
  }
  return next;
}

export function deleteOperationFromWallet(state: SimState, opId: string): SimState | null {
  if (!state.ops.some((o) => o.id === opId)) return null;
  const next = cloneState(state);
  next.ops = next.ops.filter((o) => o.id !== opId);
  next.events = next.events.filter((e) => e.op !== opId);
  if (next.sel === opId) {
    const firstOpen = next.ops.find((o) => o.status === 'open');
    next.sel = firstOpen?.id ?? next.ops[0]?.id ?? null;
  }
  return next;
}

export function settleWalletExpiries(state: SimState): { nextState: SimState; toasts: SimToast[] } {
  const next = cloneState(state);
  const toasts = settleExpiries(next);
  recordHistory(next);
  return { nextState: next, toasts };
}

export function applyLiveQuotesToWallet(
  state: SimState,
  patches: Record<string, LiveQuotePatch>,
  now: number = Date.now()
): { nextState: SimState; updatedCount: number; toasts: SimToast[] } {
  const next = cloneState(state);
  const expiryToasts = advanceToMarketDate(next, patches, now);
  let updatedCount = 0;
  for (const [tk, p] of Object.entries(patches)) {
    if (!Number.isFinite(p.spot) || p.spot <= 0) continue;
    const step = p.spot >= 50 ? 1.0 : p.spot >= 15 ? 0.5 : 0.25;
    const spot = r2(p.spot);
    const iv = Math.min(VOL_MAX, Math.max(VOL_MIN, p.iv));
    const hv = Math.min(VOL_MAX, Math.max(VOL_MIN, p.hv));
    next.assets[tk] = {
      spot,
      base: spot,
      iv,
      iv0: iv,
      hv,
      step,
    };
    updatedCount += 1;
  }
  const toasts = [...expiryToasts, ...(updatedCount > 0 ? checkTriggers(next) : [])];
  if (updatedCount > 0) {
    for (const op of next.ops) {
      if (op.status !== 'open') continue;
      const a = next.assets[op.tk];
      if (!a) continue;
      const nextPnl = pnlAt(opToPos(op), a, next.cfg, a.spot, next.simDate);
      const last = op.hist.length > 0 ? op.hist[op.hist.length - 1] : null;
      if (last === null || Math.abs(nextPnl - last) > 0.01) {
        op.hist.push(nextPnl);
        if (op.hist.length > 140) op.hist.shift();
      }
    }
  }
  return { nextState: next, updatedCount, toasts };
}

export function getWalletTickersToSync(
  state: SimState,
  manualHedges: ManualHedgePosition[] = []
): string[] {
  const set = new Set<string>();
  for (const op of state.ops) {
    if (op.status === 'open') set.add(op.tk);
  }
  for (const h of manualHedges) {
    if (h.ticker) set.add(h.ticker);
  }
  return Array.from(set);
}
