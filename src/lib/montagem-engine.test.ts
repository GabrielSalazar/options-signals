import { describe, expect, it } from 'vitest';
import {
  STRATEGY_TEMPLATES,
  analyzePosition,
  bizDays,
  blackScholes,
  buildRollPlan,
  buildUnwindPlan,
  listExpiries,
  opToPos,
  optionLegLabel,
  pnlAt,
  thirdFriday,
} from './montagem-engine';
import {
  applyRoll,
  applyUnwind,
  checkTriggers,
  cloneState,
  createSimState,
  openOperation,
  settleExpiries,
  stepDays,
} from './montagem-state';

describe('montagem-engine', () => {
  it('computes Black-Scholes intrinsic values at T=0 and put-call parity for T>0', () => {
    const callExp = blackScholes('C', 35, 30, 0, 0.1, 0.3);
    const putExp = blackScholes('P', 25, 30, 0, 0.1, 0.3);
    expect(callExp.p).toBeCloseTo(5, 6);
    expect(putExp.p).toBeCloseTo(5, 6);

    const S = 40;
    const K = 40;
    const T = 30 / 252;
    const r = Math.log(1 + 0.1425);
    const sig = 0.32;
    const c = blackScholes('C', S, K, T, r, sig);
    const p = blackScholes('P', S, K, T, r, sig);

    // Put-Call parity: C - P = S - K * exp(-r*T)
    expect(c.p - p.p).toBeCloseTo(S - K * Math.exp(-r * T), 4);
    expect(c.d).toBeGreaterThan(0.4);
    expect(c.d).toBeLessThan(0.7);
    expect(p.d).toBeCloseTo(c.d - 1, 5);
    expect(c.g).toBeGreaterThan(0);
    expect(c.ve).toBeGreaterThan(0);
    expect(c.th).toBeLessThan(0);
  });

  it('generates B3 option series codes and 3rd-Friday expiries', () => {
    const fri = thirdFriday(2026, 4); // May 2026 (0-indexed month 4)
    const d = new Date(fri);
    expect(d.getUTCDay()).toBe(5);
    expect(d.getUTCDate()).toBeGreaterThanOrEqual(15);
    expect(d.getUTCDate()).toBeLessThanOrEqual(21);

    // Sem código de série inventado (o ticker B3 real não deriva do strike):
    // a perna é identificada por ativo, tipo, strike e vencimento.
    expect(optionLegLabel('PETR4', 'C', fri, 38.5)).toBe('PETR4 Call 38,50 · 15/05');
    expect(optionLegLabel('BOVA11', 'P', fri, 166)).toBe('BOVA11 Put 166,00 · 15/05');

    const exps = listExpiries(Date.UTC(2026, 3, 20), 6);
    expect(exps).toHaveLength(6);
    for (let i = 1; i < exps.length; i += 1) {
      expect(exps[i]).toBeGreaterThan(exps[i - 1]);
      expect(bizDays(Date.UTC(2026, 3, 20), exps[i])).toBeGreaterThan(0);
    }
  });

  it('seeds initial state with today date, real B3 tickers (PETR4 + BOVA11), and future expiries', () => {
    const s = createSimState();
    const now = new Date();
    const expectedToday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    expect(s.simDate).toBe(expectedToday);
    expect(Object.keys(s.assets).length).toBeGreaterThanOrEqual(65);
    expect(s.assets.VALE3).toBeDefined();
    expect(s.assets.MGLU3).toBeDefined();
    expect(s.assets.BBDC4).toBeDefined();
    expect(s.ops.length).toBe(2);
    expect(s.ops[0].tk).toBe('PETR4');
    expect(s.ops[1].tk).toBe('BOVA11');
    for (const op of s.ops) {
      for (const l of op.legs) {
        expect(l.exp).toBeGreaterThan(s.simDate);
      }
    }

    const op = s.ops[0];
    const asset = s.assets[op.tk];
    const an = analyzePosition(opToPos(op), asset, s.cfg, s.simDate);
    expect(an.bes.length).toBe(2); // Long Straddle has 2 breakevens
    expect(an.pop).toBeGreaterThan(0);
    expect(an.pop).toBeLessThan(1);
    expect(an.maxL).toBeLessThan(0);
    expect(Object.keys(STRATEGY_TEMPLATES).length).toBeGreaterThanOrEqual(30);
    // Validate Broken Wing Butterfly (Borboleta Asa Quebrada) asymmetric strikes
    const bwb = STRATEGY_TEMPLATES.broken_wing_butterfly.f(36, 2);
    expect(bwb).toHaveLength(3);
    expect(bwb[0][2]).toBe(34);
    expect(bwb[1][2]).toBe(36);
    expect(bwb[2][2]).toBe(40); // skipped strike (+2w)
  });

  it('supports opening, partial/total unwinding, trigger execution, rolling, and expiry settlement', () => {
    const s = cloneState(createSimState());
    const exps = listExpiries(s.simDate, 6);
    const op = openOperation(s, 'PETR4', 'Trava de Alta', [
      [1, 'C', 38, 1000, exps[1]],
      [-1, 'C', 40, 1000, exps[1]],
    ]);
    expect(op.status).toBe('open');
    expect(op.legs).toHaveLength(2);

    // Partial unwind 50%
    const partialPlan = buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, {
      method: 'parcial',
      selectedLegs: { [op.legs[0].id]: true, [op.legs[1].id]: true },
      pct: 50,
      order: 'mkt',
      tp: 25,
      sl: 30,
    });
    applyUnwind(s, op, partialPlan, 'Parcial 50%');
    expect(op.status).toBe('open');
    expect(op.legs[0].qty).toBe(500);

    // Roll to next expiry
    const rollPlan = buildRollPlan(op, s.assets.PETR4, s.cfg, s.simDate, {
      strat: 'trad',
      selectedLegs: {},
      exp: exps[2],
      shift: 0,
      mult: 1,
      order: 'mkt',
    });
    applyRoll(s, op, rollPlan, 'Rolagem teste');
    expect(op.legs.filter((l) => l.qty > 0)).toHaveLength(2);
    expect(op.legs.filter((l) => l.qty > 0)[0].exp).toBe(exps[2]);

    // Trigger auto-unwind when spot rallies strongly
    op.trigger = { tp: 10, sl: 50 };
    s.assets.PETR4.spot = 48;
    const triggerToasts = checkTriggers(s);
    expect(triggerToasts.length).toBeGreaterThan(0);
    expect(op.status).toBe('closed');
    expect(op.realized).not.toBeNull();

    // Expiry settlement on remaining open ops
    const s2 = cloneState(createSimState());
    const firstOp = s2.ops[0];
    const maxExp = Math.max(...firstOp.legs.map((l) => l.exp));
    s2.simDate = maxExp;
    const expToasts = settleExpiries(s2);
    expect(expToasts.length).toBeGreaterThan(0);
    expect(firstOp.status).toBe('closed');
    expect(firstOp.legs.every((l) => l.qty === 0)).toBe(true);

    // Deterministic stepDays advances date and records history
    const s3 = cloneState(createSimState());
    const prevDate = s3.simDate;
    const prevHistLen = s3.ops[0].hist.length;
    stepDays(s3, 3, false);
    expect(s3.simDate).toBeGreaterThan(prevDate);
    expect(s3.ops[0].hist.length).toBeGreaterThan(prevHistLen);
    expect(
      Number.isFinite(pnlAt(opToPos(s3.ops[0]), s3.assets[s3.ops[0].tk], s3.cfg, s3.assets[s3.ops[0].tk].spot, s3.simDate))
    ).toBe(true);
  });
});

describe('desmontagem parcial — quantidade por perna', () => {
  const partial = (pct: number, legIds: string[]) => ({
    method: 'parcial' as const,
    selectedLegs: Object.fromEntries(legIds.map((id) => [id, true])),
    pct,
    order: 'mkt' as const,
    tp: 25,
    sl: 30,
  });

  function openSpread(qty: number) {
    const s = cloneState(createSimState());
    const exps = listExpiries(s.simDate, 6);
    const op = openOperation(s, 'PETR4', 'Trava de Alta', [
      [1, 'C', 38, qty, exps[1]],
      [-1, 'C', 40, qty, exps[1]],
    ]);
    return { s, op, ids: op.legs.map((l) => l.id) };
  }

  it('50% de 1 lote não encerra a perna inteira', () => {
    const { s, op, ids } = openSpread(100);
    const plan = buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, partial(50, ids));
    expect(plan.trades).toHaveLength(0);
    expect(plan.after.legs.map((l) => l.qty)).toEqual([100, 100]);
  });

  it('arredonda para baixo em lotes de 100: nunca vende mais que o percentual pedido', () => {
    const { s, op, ids } = openSpread(1000);
    const plan = buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, partial(75, ids));
    expect(plan.trades.map((t) => t.q)).toEqual([700, 700]);
  });

  it('25% e depois 75% nunca deixam perna negativa', () => {
    const { s, op, ids } = openSpread(100);
    applyUnwind(s, op, buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, partial(25, ids)), 'Parcial 25%');
    applyUnwind(s, op, buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, partial(75, ids)), 'Parcial 75%');
    expect(op.legs.every((l) => l.qty >= 0 && l.qty <= 100)).toBe(true);
  });

  it('perna com quantidade fora de lote (herdada) encerra em unidades, limitada à quantidade', () => {
    const { s, op, ids } = openSpread(100);
    op.legs.forEach((l) => (l.qty = 75));
    const plan = buildUnwindPlan(op, s.assets.PETR4, s.cfg, s.simDate, partial(75, ids));
    expect(plan.trades.map((t) => t.q)).toEqual([56, 56]);
    expect(plan.after.legs.map((l) => l.qty)).toEqual([19, 19]);
  });
});
