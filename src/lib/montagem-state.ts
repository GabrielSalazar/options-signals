/**
 * Estado mutável do Simulador/Montagem (carteira, eventos, mercado) e transições
 * fiéis ao Simulador.de.Opcoes.B3.html: montagem, vencimento, alvos, desmontagem,
 * rolagem e passo de mercado (determinístico ou estocástico GBM).
 * As funções mutam o objeto recebido (o chamador clona antes de commitar no React).
 */
import {
  type OptionSide,
  type OptionType,
  type RollPlan,
  type SimAsset,
  type SimConfig,
  type SimEvent,
  type SimLeg,
  type SimOperation,
  type UnwindPlan,
  addBizDays,
  buildUnwindPlan,
  continuousRate,
  createInitialSimulatorState,
  feesSplit,
  fillOpen,
  fmtBrl,
  fmtN,
  legDescription,
  modelLeg,
  opToPos,
  optionSeriesCode,
  pnlAt,
  r2,
  randn,
} from './montagem-engine';

export interface SimState {
  simDate: number;
  cfg: SimConfig;
  assets: Record<string, SimAsset>;
  ops: SimOperation[];
  events: SimEvent[];
  sel: string | null;
  mktTk: string;
  seq: number;
}

export type ToastKind = '' | 'pos' | 'neg' | 'warn';

export interface SimToast {
  msg: string;
  kind: ToastKind;
}

export function createSimState(
  refDateMs?: number,
  liveAssets?: Partial<Record<string, Partial<SimAsset>>>
): SimState {
  const init = createInitialSimulatorState(refDateMs, liveAssets);
  return { ...init, seq: 1000 };
}

export function cloneState(s: SimState): SimState {
  return JSON.parse(JSON.stringify(s)) as SimState;
}

export function nextId(s: SimState, prefix: string): string {
  s.seq += 1;
  return `${prefix}${s.seq}`;
}

export function logEvent(
  s: SimState,
  op: SimOperation,
  type: SimEvent['type'],
  text: string,
  cash: number | null
): void {
  s.events.push({
    id: nextId(s, 'e'),
    t: s.simDate,
    op: op.id,
    opName: `${op.name} · ${op.tk}`,
    type,
    text,
    cash,
  });
}

export function openOperation(
  s: SimState,
  tk: string,
  name: string,
  specs: [OptionSide, OptionType, number, number, number][]
): SimOperation {
  const asset = s.assets[tk];
  const legs: SimLeg[] = specs.map(([side, type, K, qty, exp]) => {
    const p = modelLeg({ type, K, exp }, asset, s.cfg, s.simDate).p;
    return { id: nextId(s, 'l'), side, type, K: r2(K), qty, qty0: qty, exp, entry: fillOpen(p, side, s.cfg.slip) };
  });
  const cash = -legs.reduce((acc, l) => acc + l.side * l.qty * l.entry, 0);
  const fees = feesSplit(legs.map((l) => ({ q: l.qty, p: l.entry })), s.cfg).total;
  const op: SimOperation = {
    id: nextId(s, 'op'),
    tk,
    name,
    created: s.simDate,
    legs,
    cash,
    fees,
    basis: Math.abs(cash) || 1,
    status: 'open',
    realized: null,
    trigger: null,
    hist: [],
  };
  s.ops.push(op);
  logEvent(
    s,
    op,
    'Montagem',
    legs.map((l) => `${legDescription(l, tk)} a ${fmtN(l.entry)}`).join(' · '),
    cash - fees
  );
  op.hist.push(pnlAt(opToPos(op), asset, s.cfg, asset.spot, s.simDate));
  return op;
}

export function closeIfFlat(s: SimState, op: SimOperation): void {
  if (op.legs.every((l) => l.qty <= 0)) {
    op.status = 'closed';
    op.realized = op.cash - op.fees;
    op.closedAt = s.simDate;
    op.trigger = null;
  }
}

export function recordHistory(s: SimState): void {
  for (const op of s.ops) {
    if (op.status !== 'open') continue;
    const a = s.assets[op.tk];
    op.hist.push(pnlAt(opToPos(op), a, s.cfg, a.spot, s.simDate));
    if (op.hist.length > 140) op.hist.shift();
  }
}

export function settleExpiries(
  s: SimState,
  shouldSettle: (op: SimOperation, leg: SimLeg) => boolean = () => true
): SimToast[] {
  const toasts: SimToast[] = [];
  for (const op of s.ops) {
    if (op.status !== 'open') continue;
    const sp = s.assets[op.tk].spot;
    for (const l of op.legs) {
      if (l.qty > 0 && l.exp <= s.simDate && shouldSettle(op, l)) {
        const intr = l.type === 'C' ? Math.max(0, sp - l.K) : Math.max(0, l.K - sp);
        const cf = l.side * l.qty * intr;
        op.cash += cf;
        const code = optionSeriesCode(op.tk, l.type, l.exp, l.K);
        logEvent(
          s,
          op,
          'Vencimento',
          `${code} ${intr > 0 ? `exercida a R$ ${fmtN(intr)} (liquidação financeira)` : 'virou pó'}`,
          cf
        );
        toasts.push({
          msg: `${op.tk}: ${code} venceu ${intr > 0 ? 'dentro do dinheiro' : 'sem valor'}`,
          kind: intr > 0 ? 'warn' : '',
        });
        l.qty = 0;
      }
    }
    closeIfFlat(s, op);
  }
  return toasts;
}

export function applyUnwind(s: SimState, op: SimOperation, plan: UnwindPlan, label: string): void {
  for (const t of plan.trades) {
    const leg = op.legs.find((l) => l.id === t.l.id);
    if (leg) leg.qty -= t.q;
  }
  op.cash += plan.proceeds;
  op.fees += plan.fs.total;
  logEvent(
    s,
    op,
    'Desmontagem',
    `${label}: ${plan.trades
      .map(
        (t) =>
          `${t.l.side > 0 ? 'Venda' : 'Compra'} ${t.q.toLocaleString('pt-BR')} ${optionSeriesCode(
            op.tk,
            t.l.type,
            t.l.exp,
            t.l.K
          )} a ${fmtN(t.fill)}`
      )
      .join(' · ')}`,
    plan.proceeds - plan.fs.total
  );
  closeIfFlat(s, op);
  recordHistory(s);
}

export function checkTriggers(s: SimState): SimToast[] {
  const toasts: SimToast[] = [];
  for (const op of s.ops) {
    if (op.status !== 'open' || !op.trigger) continue;
    const asset = s.assets[op.tk];
    const p = pnlAt(opToPos(op), asset, s.cfg, asset.spot, s.simDate) / op.basis;
    const tp = op.trigger.tp / 100;
    const sl = op.trigger.sl / 100;
    if (p >= tp || p <= -sl) {
      const hit = p >= tp ? 'meta de lucro' : 'stop de perda';
      const plan = buildUnwindPlan(op, asset, s.cfg, s.simDate, {
        method: 'total',
        selectedLegs: {},
        pct: 100,
        order: 'mkt',
        tp: 0,
        sl: 0,
      });
      applyUnwind(s, op, plan, `Desmontagem automática (${hit})`);
      toasts.push({
        msg: `${op.tk}: ${hit} atingido, operação desmontada com ${fmtBrl(op.realized ?? 0, { sign: true })}`,
        kind: p > 0 ? 'pos' : 'neg',
      });
    }
  }
  return toasts;
}

export function applyRoll(s: SimState, op: SimOperation, plan: RollPlan, rowsText: string): void {
  for (const t of plan.close) {
    const leg = op.legs.find((l) => l.id === t.l.id);
    if (leg) leg.qty = 0;
  }
  for (const o of plan.opens) {
    op.legs.push({
      id: nextId(s, 'l'),
      side: o.side,
      type: o.type,
      K: o.K,
      qty: o.qty,
      qty0: o.qty0,
      exp: o.exp,
      entry: o.entry,
    });
  }
  op.cash += plan.proceeds - plan.costNew;
  op.fees += plan.fs.total;
  logEvent(s, op, 'Rolagem', rowsText, plan.proceeds - plan.costNew - plan.fs.total);
  recordHistory(s);
}

export function stepDays(s: SimState, n: number, random: boolean): SimToast[] {
  const toasts: SimToast[] = [];
  for (let i = 0; i < n; i += 1) {
    s.simDate = addBizDays(s.simDate, 1);
    if (random) {
      const r = continuousRate(s.cfg);
      const dt = 1 / 252;
      for (const k of Object.keys(s.assets)) {
        const a = s.assets[k];
        a.spot = r2(a.spot * Math.exp((r - (a.hv * a.hv) / 2) * dt + a.hv * Math.sqrt(dt) * randn()));
        a.iv = Math.min(0.9, Math.max(0.05, a.iv + 0.12 * (a.iv0 - a.iv) + 0.006 * randn()));
      }
    }
    toasts.push(...settleExpiries(s));
    toasts.push(...checkTriggers(s));
    recordHistory(s);
  }
  return toasts;
}
