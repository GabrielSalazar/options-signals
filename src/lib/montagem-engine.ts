/**
 * Motor completo do Simulador & Montagem de Opções B3 (replicado 100% do Simulador.de.Opcoes.B3.html).
 * Funções puras de calendário B3 (252 DU), Black-Scholes + Gregas, análise de payoff/breakevens/POP,
 * templates de 12 estratégias, montagem, desmontagem (total/parcial/alvo), rolagem e simulação estocástica.
 */

import { buildDefaultB3Assets } from './montagem-b3-catalog';

export const DAY_MS = 86_400_000;
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

export type OptionType = 'C' | 'P';
export type OptionSide = 1 | -1;

export interface SimAsset {
  spot: number;
  base: number;
  iv: number;
  iv0: number;
  hv: number;
  step: number;
}

export interface SimConfig {
  selic: number; // ex: 0.1425 (14.25% a.a.)
  fee: number;   // emolumentos B3 % do prêmio (ex: 0.0004)
  brok: number;  // corretagem R$ por ordem
  slip: number;  // metade do spread de execução (ex: 0.01 = 1% por ponta -> 2% total)
}

export interface SimLeg {
  id: string;
  side: OptionSide;
  type: OptionType;
  K: number;
  qty: number;
  qty0: number;
  exp: number; // UTC ms
  entry: number;
}

export interface DraftLeg {
  side: OptionSide;
  type: OptionType;
  K: number;
  qty: number;
  exp: number;
}

export interface SimTrigger {
  tp: number; // % lucro sobre basis
  sl: number; // % perda sobre basis
}

export interface SimOperation {
  id: string;
  tk: string;
  name: string;
  created: number;
  closedAt?: number;
  legs: SimLeg[];
  cash: number;
  fees: number;
  basis: number;
  status: 'open' | 'closed';
  realized: number | null;
  trigger: SimTrigger | null;
  hist: number[];
}

export interface SimEvent {
  id: string;
  t: number;
  op: string;
  opName: string;
  type: 'Montagem' | 'Desmontagem' | 'Rolagem' | 'Vencimento' | 'Alvo';
  text: string;
  cash: number | null;
}

export interface SimPositionView {
  tk: string;
  legs: SimLeg[];
  cash: number;
  fees: number;
  basis: number;
}

export interface BSResult {
  p: number;
  d: number;
  g: number;
  th: number;
  ve: number;
}

export interface GreeksAggregate {
  mv: number;
  de: number;
  ga: number;
  th: number;
  ve: number;
}

export interface PositionAnalysis {
  E: number;
  dte: number;
  bes: number[];
  maxG: number;
  maxL: number;
  unlimG: boolean;
  unlimL: boolean;
  regions: [number | null, number | null][];
  greeks: GreeksAggregate;
  pop: number;
  pnl: number;
  mv: number;
}

export type StrategyCategory =
  | 'puras'
  | 'spreads'
  | 'volatilidade'
  | 'borboletas'
  | 'razao'
  | 'hibridas'
  | 'direcionais_vol'
  | 'sinteticas';

export type StrategyBias = 'alta' | 'baixa' | 'neutro' | 'renda' | 'hedge';

export const STRATEGY_CATEGORIES: { id: StrategyCategory; label: string }[] = [
  { id: 'puras', label: 'Posições Puras' },
  { id: 'spreads', label: 'Spreads (Travas)' },
  { id: 'volatilidade', label: 'Volatilidade' },
  { id: 'borboletas', label: 'Borboletas & Condores' },
  { id: 'razao', label: 'Razão / Backspread' },
  { id: 'hibridas', label: 'Crédito & Híbridas' },
  { id: 'direcionais_vol', label: 'Direcionais (Vol)' },
  { id: 'sinteticas', label: 'Sintéticas / Arbitragem' },
];

export type TemplateKey =
  | 'long_call'
  | 'short_call'
  | 'long_put'
  | 'short_put'
  | 'bull_call'
  | 'bear_put'
  | 'bull_put'
  | 'bear_call'
  | 'long_straddle'
  | 'long_strangle'
  | 'short_straddle'
  | 'short_strangle'
  | 'butterfly'
  | 'iron_condor'
  | 'iron_butterfly'
  | 'long_call_condor'
  | 'broken_wing_butterfly'
  | 'broken_wing_put_butterfly'
  | 'call_ratio_backspread'
  | 'put_ratio_backspread'
  | 'call_front_ratio'
  | 'put_front_ratio'
  | 'jade_lizard'
  | 'collar'
  | 'seagull'
  | 'risk_reversal'
  | 'fence'
  | 'strap'
  | 'strip'
  | 'box_spread'
  | 'synthetic_long'
  | 'synthetic_short'
  | 'custom';

export interface StrategyTemplate {
  n: string;
  sub: string;
  cat: StrategyCategory;
  bias: StrategyBias;
  risk?: boolean;
  w: 0 | 1;
  f: (K: number, w: number) => [OptionSide, OptionType, number, number][];
}

const safeK = (k: number) => Math.max(0.5, k);

export const STRATEGY_TEMPLATES: Record<TemplateKey, StrategyTemplate> = {
  // ── POSIÇÕES PURAS ──
  long_call: {
    n: 'Long Call', sub: 'Compra de Call', cat: 'puras', bias: 'alta', w: 0,
    f: (K) => [[1, 'C', K, 1]],
  },
  short_call: {
    n: 'Short Call', sub: 'Venda de Call', cat: 'puras', bias: 'neutro', risk: true, w: 0,
    f: (K) => [[-1, 'C', K, 1]],
  },
  long_put: {
    n: 'Long Put', sub: 'Compra de Put', cat: 'puras', bias: 'baixa', w: 0,
    f: (K) => [[1, 'P', K, 1]],
  },
  short_put: {
    n: 'Short Put', sub: 'Venda de Put', cat: 'puras', bias: 'alta', w: 0,
    f: (K) => [[-1, 'P', K, 1]],
  },

  // ── SPREADS (TRAVAS) ──
  bull_call: {
    n: 'Bull Call Spread', sub: 'Trava de Alta com Call', cat: 'spreads', bias: 'alta', w: 1,
    f: (K, w) => [[1, 'C', K, 1], [-1, 'C', K + w, 1]],
  },
  bear_put: {
    n: 'Bear Put Spread', sub: 'Trava de Baixa com Put', cat: 'spreads', bias: 'baixa', w: 1,
    f: (K, w) => [[1, 'P', K, 1], [-1, 'P', safeK(K - w), 1]],
  },
  bull_put: {
    n: 'Bull Put Spread', sub: 'Trava de Alta com Put', cat: 'spreads', bias: 'renda', w: 1,
    f: (K, w) => [[-1, 'P', K, 1], [1, 'P', safeK(K - w), 1]],
  },
  bear_call: {
    n: 'Bear Call Spread', sub: 'Trava de Baixa com Call', cat: 'spreads', bias: 'renda', w: 1,
    f: (K, w) => [[-1, 'C', K, 1], [1, 'C', K + w, 1]],
  },

  // ── VOLATILIDADE ──
  long_straddle: {
    n: 'Long Straddle', sub: 'Straddle Comprado', cat: 'volatilidade', bias: 'neutro', w: 0,
    f: (K) => [[1, 'C', K, 1], [1, 'P', K, 1]],
  },
  long_strangle: {
    n: 'Long Strangle', sub: 'Strangle Comprado', cat: 'volatilidade', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'C', K + w, 1], [1, 'P', safeK(K - w), 1]],
  },
  short_straddle: {
    n: 'Short Straddle', sub: 'Straddle Vendido', cat: 'volatilidade', bias: 'renda', risk: true, w: 0,
    f: (K) => [[-1, 'C', K, 1], [-1, 'P', K, 1]],
  },
  short_strangle: {
    n: 'Short Strangle', sub: 'Strangle Vendido', cat: 'volatilidade', bias: 'renda', risk: true, w: 1,
    f: (K, w) => [[-1, 'C', K + w, 1], [-1, 'P', safeK(K - w), 1]],
  },
  butterfly: {
    n: 'Butterfly Spread', sub: 'Borboleta com Call', cat: 'volatilidade', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'C', safeK(K - w), 1], [-1, 'C', K, 2], [1, 'C', K + w, 1]],
  },

  // ── BORBOLETAS & CONDORES AVANÇADOS ──
  iron_condor: {
    n: 'Iron Condor', sub: 'Condor de Ferro', cat: 'borboletas', bias: 'renda', w: 1,
    f: (K, w) => [[1, 'P', safeK(K - 2 * w), 1], [-1, 'P', safeK(K - w), 1], [-1, 'C', K + w, 1], [1, 'C', K + 2 * w, 1]],
  },
  iron_butterfly: {
    n: 'Iron Butterfly', sub: 'Borboleta de Ferro', cat: 'borboletas', bias: 'renda', w: 1,
    f: (K, w) => [[1, 'P', safeK(K - w), 1], [-1, 'P', K, 1], [-1, 'C', K, 1], [1, 'C', K + w, 1]],
  },
  long_call_condor: {
    n: 'Long Call Condor', sub: 'Condor de Call', cat: 'borboletas', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'C', safeK(K - 2 * w), 1], [-1, 'C', safeK(K - w), 1], [-1, 'C', K + w, 1], [1, 'C', K + 2 * w, 1]],
  },
  broken_wing_butterfly: {
    n: 'Broken Wing Butterfly', sub: 'Borboleta Asa Quebrada (Call)', cat: 'borboletas', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'C', safeK(K - w), 1], [-1, 'C', K, 2], [1, 'C', K + 2 * w, 1]],
  },
  broken_wing_put_butterfly: {
    n: 'Broken Wing Put', sub: 'Borboleta Asa Quebrada (Put)', cat: 'borboletas', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'P', K + w, 1], [-1, 'P', K, 2], [1, 'P', safeK(K - 2 * w), 1]],
  },

  // ── RAZÃO / BACKSPREAD ──
  call_ratio_backspread: {
    n: 'Call Ratio Backspread', sub: 'Backspread de Call (1×2)', cat: 'razao', bias: 'alta', w: 1,
    f: (K, w) => [[-1, 'C', K, 1], [1, 'C', K + w, 2]],
  },
  put_ratio_backspread: {
    n: 'Put Ratio Backspread', sub: 'Backspread de Put (1×2)', cat: 'razao', bias: 'baixa', w: 1,
    f: (K, w) => [[-1, 'P', K, 1], [1, 'P', safeK(K - w), 2]],
  },
  call_front_ratio: {
    n: 'Call Front Ratio Spread', sub: 'Front Ratio de Call (1×2)', cat: 'razao', bias: 'renda', risk: true, w: 1,
    f: (K, w) => [[1, 'C', K, 1], [-1, 'C', K + w, 2]],
  },
  put_front_ratio: {
    n: 'Put Front Ratio Spread', sub: 'Front Ratio de Put (1×2)', cat: 'razao', bias: 'renda', risk: true, w: 1,
    f: (K, w) => [[1, 'P', K, 1], [-1, 'P', safeK(K - w), 2]],
  },

  // ── CRÉDITO & HÍBRIDAS ──
  jade_lizard: {
    n: 'Jade Lizard', sub: 'Put Vendida + Trava de Baixa Call', cat: 'hibridas', bias: 'renda', w: 1,
    f: (K, w) => [[-1, 'P', safeK(K - w), 1], [-1, 'C', K + w, 1], [1, 'C', K + 2 * w, 1]],
  },
  collar: {
    n: 'Collar', sub: 'Colar (Put Comprada + Call Vendida)', cat: 'hibridas', bias: 'hedge', w: 1,
    f: (K, w) => [[1, 'P', safeK(K - w), 1], [-1, 'C', K + w, 1]],
  },
  seagull: {
    n: 'Seagull', sub: 'Gaivota Altista', cat: 'hibridas', bias: 'alta', w: 1,
    f: (K, w) => [[-1, 'P', safeK(K - w), 1], [1, 'C', K, 1], [-1, 'C', K + w, 1]],
  },
  risk_reversal: {
    n: 'Risk Reversal', sub: 'Combo (Put Vendida + Call Comprada)', cat: 'hibridas', bias: 'alta', w: 1,
    f: (K, w) => [[-1, 'P', safeK(K - w), 1], [1, 'C', K + w, 1]],
  },
  fence: {
    n: 'Fence', sub: 'Cerca (Collar Financiado)', cat: 'hibridas', bias: 'hedge', risk: true, w: 1,
    f: (K, w) => [[-1, 'P', safeK(K - 2 * w), 1], [1, 'P', safeK(K - w), 1], [-1, 'C', K + w, 1]],
  },

  // ── DIRECIONAIS (VOL) ──
  strap: {
    n: 'Strap', sub: '2 Calls + 1 Put ATM', cat: 'direcionais_vol', bias: 'alta', w: 0,
    f: (K) => [[1, 'C', K, 2], [1, 'P', K, 1]],
  },
  strip: {
    n: 'Strip', sub: '1 Call + 2 Puts ATM', cat: 'direcionais_vol', bias: 'baixa', w: 0,
    f: (K) => [[1, 'C', K, 1], [1, 'P', K, 2]],
  },

  // ── SINTÉTICAS / ARBITRAGEM ──
  box_spread: {
    n: 'Box Spread', sub: 'Caixa (Arbitragem)', cat: 'sinteticas', bias: 'neutro', w: 1,
    f: (K, w) => [[1, 'C', safeK(K - w), 1], [-1, 'C', K + w, 1], [-1, 'P', safeK(K - w), 1], [1, 'P', K + w, 1]],
  },
  synthetic_long: {
    n: 'Synthetic Long', sub: 'Sintético Comprado', cat: 'sinteticas', bias: 'alta', w: 0,
    f: (K) => [[1, 'C', K, 1], [-1, 'P', K, 1]],
  },
  synthetic_short: {
    n: 'Synthetic Short', sub: 'Sintético Vendido', cat: 'sinteticas', bias: 'baixa', risk: true, w: 0,
    f: (K) => [[-1, 'C', K, 1], [1, 'P', K, 1]],
  },
  custom: {
    n: 'Personalizada', sub: 'Montagem livre perna a perna', cat: 'sinteticas', bias: 'neutro', w: 0,
    f: (K) => [[1, 'C', K, 1]],
  },
};

/* ---------- Utilitários de data e formatação ---------- */
const pad = (n: number) => String(n).padStart(2, '0');

export function parseUtcDate(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fmtDateBr(t: number): string {
  const d = new Date(t);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export function fmtDateWithWeekday(t: number): string {
  const d = new Date(t);
  return `${WD[d.getUTCDay()]}, ${fmtDateBr(t)}`;
}

export function isBizDay(t: number): boolean {
  const w = new Date(t).getUTCDay();
  return w !== 0 && w !== 6;
}

const bizMemo = new Map<string, number>();

export function bizDays(a: number, b: number): number {
  if (b <= a) return 0;
  const k = `${a}_${b}`;
  const cached = bizMemo.get(k);
  if (cached !== undefined) return cached;
  let n = 0;
  for (let t = a + DAY_MS; t <= b; t += DAY_MS) {
    if (isBizDay(t)) n += 1;
  }
  bizMemo.set(k, n);
  return n;
}

export function addBizDays(t: number, n: number): number {
  let cur = t;
  let rem = n;
  while (rem > 0) {
    cur += DAY_MS;
    if (isBizDay(cur)) rem -= 1;
  }
  return cur;
}

export function thirdFriday(y: number, m0: number): number {
  let t = Date.UTC(y, m0, 1);
  while (new Date(t).getUTCDay() !== 5) t += DAY_MS;
  return t + 14 * DAY_MS;
}

export function listExpiries(from: number, n = 8): number[] {
  const out: number[] = [];
  const d = new Date(from);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth();
  while (out.length < n) {
    const t = thirdFriday(y, m);
    if (t > from) out.push(t);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return out;
}

export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const roundStep = (x: number, step: number): number => r2(Math.round(x / step) * step);

export function fmtN(v: number, digits = 2): string {
  return Number(v).toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtBrl(v: number, opts: { sign?: boolean; compact?: boolean } = {}): string {
  const a = Math.abs(v);
  const s =
    opts.compact !== false && a >= 10_000
      ? `R$ ${fmtN(a / 1000, 2)} mil`
      : `R$ ${fmtN(a, 2)}`;
  const prefix = v < -0.004 ? '−' : opts.sign && v > 0.004 ? '+' : '';
  return `${prefix}${s}`;
}

export function fmtPct(v: number, digits = 1, sign = true): string {
  const prefix = v > 0.00005 && sign ? '+' : v < -0.00005 ? '−' : '';
  return `${prefix}${fmtN(Math.abs(v * 100), digits)}%`;
}

export function fmtSigned(v: number, digits = 2): string {
  const prefix = v > 0.00005 ? '+' : v < -0.00005 ? '−' : '';
  return `${prefix}${fmtN(Math.abs(v), digits)}`;
}

/**
 * Identificação da perna por ativo, tipo, strike e vencimento (ex.: "PETR4 Call 38,50 · 15/05").
 * Não gera código de série: o ticker B3 real não deriva do strike (ajustes de proventos,
 * numeração sequencial) e um código inventado pode apontar para OUTRA série na corretora.
 */
export function optionLegLabel(tk: string, type: OptionType, exp: number, K: number): string {
  const d = new Date(exp);
  const venc = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
  return `${tk.toUpperCase()} ${type === 'C' ? 'Call' : 'Put'} ${fmtN(K)} · ${venc}`;
}

export function randn(): number {
  let u = 0;
  let v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* ---------- Precificação Black-Scholes (252 DU) ---------- */
export function ncdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804 * Math.exp((-x * x) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}

export function blackScholes(
  type: OptionType,
  S0: number,
  K: number,
  T: number,
  r: number,
  v: number
): BSResult {
  if (T <= 0) {
    const intr = type === 'C' ? Math.max(0, S0 - K) : Math.max(0, K - S0);
    return {
      p: intr,
      d: type === 'C' ? (S0 > K ? 1 : 0) : S0 < K ? -1 : 0,
      g: 0,
      th: 0,
      ve: 0,
    };
  }
  const sq = Math.sqrt(T);
  const d1 = (Math.log(S0 / K) + (r + (v * v) / 2) * T) / (v * sq);
  const d2 = d1 - v * sq;
  const nd1 = Math.exp((-d1 * d1) / 2) / 2.5066282746;
  const dk = K * Math.exp(-r * T);
  let p: number;
  let d: number;
  let th: number;
  if (type === 'C') {
    p = S0 * ncdf(d1) - dk * ncdf(d2);
    d = ncdf(d1);
    th = (-S0 * nd1 * v) / (2 * sq) - r * dk * ncdf(d2);
  } else {
    p = dk * ncdf(-d2) - S0 * ncdf(-d1);
    d = ncdf(d1) - 1;
    th = (-S0 * nd1 * v) / (2 * sq) + r * dk * ncdf(-d2);
  }
  return {
    p: Math.max(0, p),
    d,
    g: nd1 / (S0 * v * sq),
    th: th / 252,
    ve: (S0 * nd1 * sq) / 100,
  };
}

export const continuousRate = (cfg: SimConfig): number => Math.log(1 + cfg.selic);

export function modelLeg(
  leg: Pick<DraftLeg, 'type' | 'K' | 'exp'>,
  asset: SimAsset,
  cfg: SimConfig,
  simDate: number,
  spotOverride?: number
): BSResult {
  const T = simDate >= leg.exp ? 0 : bizDays(simDate, leg.exp) / 252;
  return blackScholes(
    leg.type,
    spotOverride ?? asset.spot,
    leg.K,
    T,
    continuousRate(cfg),
    Math.max(0.02, asset.iv)
  );
}

export function evalLegs(
  legs: Pick<SimLeg, 'side' | 'type' | 'K' | 'qty' | 'exp'>[],
  asset: SimAsset,
  cfg: SimConfig,
  spot: number,
  t: number,
  dv = 0
): GreeksAggregate {
  const r = continuousRate(cfg);
  const v = Math.max(0.02, asset.iv + dv);
  let mv = 0;
  let de = 0;
  let ga = 0;
  let th = 0;
  let ve = 0;
  for (const l of legs) {
    if (!(l.qty > 0)) continue;
    const T = t >= l.exp ? 0 : bizDays(t, l.exp) / 252;
    const o = blackScholes(l.type, spot, l.K, T, r, v);
    const q = l.side * l.qty;
    mv += q * o.p;
    de += q * o.d;
    ga += q * o.g;
    th += q * o.th;
    ve += q * o.ve;
  }
  return { mv, de, ga, th, ve };
}

export const fillOpen = (p: number, side: OptionSide, slip: number): number =>
  Math.max(0.01, r2(p * (1 + side * slip)));

export const fillClose = (p: number, side: OptionSide, slip: number): number =>
  Math.max(0, r2(p * (1 - side * slip)));

export function feesSplit(
  trades: { q: number; p: number }[],
  cfg: SimConfig
): { em: number; brok: number; total: number } {
  let em = 0;
  let n = 0;
  for (const x of trades) {
    if (x.q > 0) {
      em += x.q * x.p * cfg.fee;
      n += 1;
    }
  }
  const brok = n * cfg.brok;
  return { em, brok, total: em + brok };
}

export function pnlAt(
  pos: SimPositionView,
  asset: SimAsset,
  cfg: SimConfig,
  spot: number,
  t: number
): number {
  return pos.cash - pos.fees + evalLegs(pos.legs, asset, cfg, spot, t).mv;
}

export function positionHorizon(pos: SimPositionView): number {
  const openExps = pos.legs.filter((l) => l.qty > 0).map((l) => l.exp);
  return openExps.length > 0 ? Math.min(...openExps) : 0;
}

export function opToPos(op: SimOperation): SimPositionView {
  return {
    tk: op.tk,
    legs: op.legs.filter((l) => l.qty > 0),
    cash: op.cash,
    fees: op.fees,
    basis: op.basis,
  };
}

export function calcPop(
  pos: SimPositionView,
  asset: SimAsset,
  cfg: SimConfig,
  simDate: number,
  E: number
): number {
  const T = bizDays(simDate, E) / 252;
  const f = (x: number) => pnlAt(pos, asset, cfg, x, E);
  if (T <= 0) return f(asset.spot) > 0 ? 1 : 0;
  const v = asset.iv;
  const sd = v * Math.sqrt(T);
  const mu = (continuousRate(cfg) - (v * v) / 2) * T;
  let acc = 0;
  const dz = 0.025;
  for (let z = -5; z <= 5; z += dz) {
    if (f(asset.spot * Math.exp(mu + sd * z)) > 0.5) {
      acc += (Math.exp((-z * z) / 2) / 2.5066282746) * dz;
    }
  }
  return Math.min(1, acc);
}

export function analyzePosition(
  pos: SimPositionView,
  asset: SimAsset,
  cfg: SimConfig,
  simDate: number
): PositionAnalysis {
  const sp = asset.spot;
  const E = positionHorizon(pos);
  const f = (x: number) => pnlAt(pos, asset, cfg, x, E);
  const N = 480;
  const lo = sp * 0.02;
  const hi = sp * 3;
  const wx: number[] = [];
  const wy: number[] = [];
  for (let i = 0; i <= N; i += 1) {
    const x = lo + ((hi - lo) * i) / N;
    wx.push(x);
    wy.push(f(x));
  }
  const thr = Math.max(0.5, Math.abs(pos.basis || 0) * 1e-5);
  const bes: number[] = [];
  for (let i = 1; i <= N; i += 1) {
    const s0 = wy[i - 1] > thr;
    const s1 = wy[i] > thr;
    if (s0 !== s1) {
      let A = wx[i - 1];
      let B = wx[i];
      for (let k = 0; k < 36; k += 1) {
        const M = (A + B) / 2;
        if ((f(M) > thr) === s0) A = M;
        else B = M;
      }
      bes.push((A + B) / 2);
    }
  }
  const segs: [number, number][] = [];
  let st: number | null = null;
  for (let i = 0; i <= N; i += 1) {
    if (wy[i] > thr && st === null) st = i;
    if ((wy[i] <= thr || i === N) && st !== null) {
      segs.push([st, wy[i] > thr ? i : i - 1]);
      st = null;
    }
  }
  const sl = (wy[N] - wy[N - 8]) / (wx[N] - wx[N - 8]);
  const ky = pos.legs.map((l) => f(l.K));
  const maxG = Math.max(...wy, ...ky);
  const maxL = Math.min(...wy, ...ky);
  const unlimG = sl > 0.5;
  const unlimL = sl < -0.5;
  const regions: [number | null, number | null][] = segs.map(([i, j]) => {
    const a0 = i === 0;
    const b0 = j === N;
    const A = a0
      ? null
      : bes.find((b) => Math.abs(b - wx[i]) < ((hi - lo) / N) * 1.5) ?? wx[i];
    const B = b0
      ? null
      : bes.find((b) => Math.abs(b - wx[j]) < ((hi - lo) / N) * 1.5) ?? wx[j];
    return [A, B];
  });
  const greeks = evalLegs(pos.legs, asset, cfg, sp, simDate);
  return {
    E,
    dte: bizDays(simDate, E),
    bes,
    maxG,
    maxL,
    unlimG,
    unlimL,
    regions,
    greeks,
    pop: calcPop(pos, asset, cfg, simDate, E),
    pnl: pnlAt(pos, asset, cfg, sp, simDate),
    mv: greeks.mv,
  };
}

export function describeProfitRegions(an: PositionAnalysis): string {
  if (!an.regions.length) return 'sem faixa de lucro no vencimento com os preços atuais';
  return an.regions
    .map(([A, B]) => {
      if (A === null && B === null) return 'em qualquer preço';
      if (A === null && B !== null) return `abaixo de R$ ${fmtN(B)}`;
      if (B === null && A !== null) return `acima de R$ ${fmtN(A)}`;
      return `entre R$ ${fmtN(A!)} e R$ ${fmtN(B!)}`;
    })
    .join(' ou ');
}

export function xRangeFor(spot: number, ...positions: SimPositionView[]): [number, number] {
  let lo = spot * 0.65;
  let hi = spot * 1.35;
  for (const p of positions) {
    for (const l of p.legs) {
      if (l.qty > 0) {
        lo = Math.min(lo, l.K * 0.85);
        hi = Math.max(hi, l.K * 1.15);
      }
    }
  }
  return [lo, hi];
}

export function makeGrid(lo: number, hi: number, n = 121): number[] {
  return Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));
}

export function legDescription(l: Pick<SimLeg, 'side' | 'type' | 'K' | 'qty' | 'exp'>, tk: string): string {
  return `${l.side > 0 ? 'Compra' : 'Venda'} ${l.qty.toLocaleString('pt-BR')} ${optionLegLabel(tk, l.type, l.exp, l.K)}`;
}

export function legsSummaryText(op: SimOperation): string {
  const openLegs = op.legs.filter((l) => l.qty > 0);
  const src = openLegs.length ? openLegs : op.legs;
  return src
    .map((l) => `${l.side > 0 ? 'Compra' : 'Venda'} de ${l.type === 'C' ? 'Call' : 'Put'} ${fmtN(l.K)}`)
    .join(' + ');
}

/* ---------- Planos de Desmontagem e Rolagem ---------- */
export interface UnwindOptions {
  method: 'total' | 'parcial' | 'alvo';
  selectedLegs: Record<string, boolean>;
  pct: number;
  order: 'mkt' | 'lim';
  tp: number;
  sl: number;
}

export interface UnwindTrade {
  l: SimLeg;
  q: number;
  p: number;
  fill: number;
}

export interface UnwindPlan {
  trades: UnwindTrade[];
  proceeds: number;
  fs: { em: number; brok: number; total: number };
  after: SimPositionView;
  closedPnl: number;
  slip: number;
}

/** Lote padrão de opções na B3. */
export const OPTION_LOT = 100;

/**
 * Quantidade a encerrar de uma perna numa desmontagem parcial (`factor` = fração pedida).
 * Nunca vende mais que o pedido nem que a perna: pernas em lotes cheios encerram em lotes
 * de 100 arredondando para baixo (0 quando o pedido não chega a 1 lote); quantidade fora de
 * lote é encerrada em unidades.
 */
export function partialUnwindQty(qty: number, factor: number): number {
  if (factor >= 1) return qty;
  const raw = qty * Math.max(0, factor) + 1e-9;
  const q = qty % OPTION_LOT === 0 ? Math.floor(raw / OPTION_LOT) * OPTION_LOT : Math.floor(raw);
  return Math.min(qty, Math.max(0, q));
}

export function buildUnwindPlan(
  op: SimOperation,
  asset: SimAsset,
  cfg: SimConfig,
  simDate: number,
  opts: UnwindOptions
): UnwindPlan {
  const slip = opts.order === 'lim' ? 0 : cfg.slip;
  const openLegs = op.legs.filter((l) => l.qty > 0);
  const sel =
    opts.method === 'parcial'
      ? openLegs.filter((l) => opts.selectedLegs[l.id] !== false)
      : openLegs;
  const factor = opts.method === 'parcial' ? opts.pct / 100 : 1;
  const trades: UnwindTrade[] = sel
    .map((l) => {
      const p = modelLeg(l, asset, cfg, simDate).p;
      const q = partialUnwindQty(l.qty, factor);
      return { l, q, p, fill: fillClose(p, l.side, slip) };
    })
    .filter((t) => t.q > 0);

  const proceeds = trades.reduce((s, t) => s + t.l.side * t.q * t.fill, 0);
  const fs = feesSplit(trades.map((t) => ({ q: t.q, p: t.fill })), cfg);
  const legsAfter = op.legs
    .map((l) => {
      const t = trades.find((x) => x.l.id === l.id);
      return { ...l, qty: l.qty - (t ? t.q : 0) };
    })
    .filter((l) => l.qty > 0);

  const after: SimPositionView = {
    tk: op.tk,
    legs: legsAfter,
    cash: op.cash + proceeds,
    fees: op.fees + fs.total,
    basis: op.basis,
  };
  const closedPnl =
    trades.reduce((s, t) => s + t.l.side * t.q * (t.fill - t.l.entry), 0) - fs.total;

  return { trades, proceeds, fs, after, closedPnl, slip };
}

export interface RollOptions {
  strat: 'trad' | 'ajuste' | 'parcial';
  exp: number | null;
  shift: number;
  mult: number;
  selectedLegs: Record<string, boolean>;
  order: 'mkt' | 'lim';
}

export interface RollOpenLeg extends SimLeg {
  modelPrice: number;
  fromId: string;
}

export interface RollPlan {
  exps: number[];
  targetExp: number;
  sel: SimLeg[];
  close: UnwindTrade[];
  opens: RollOpenLeg[];
  proceeds: number;
  costNew: number;
  fs: { em: number; brok: number; total: number };
  net: number;
  after: SimPositionView;
  E: number;
  shift: number;
}

export function buildRollPlan(
  op: SimOperation,
  asset: SimAsset,
  cfg: SimConfig,
  simDate: number,
  opts: RollOptions
): RollPlan {
  const pos = opToPos(op);
  const E = positionHorizon(pos);
  const exps = listExpiries(E, 6);
  const targetExp = opts.exp && opts.exp > E && exps.includes(opts.exp) ? opts.exp : exps[0];
  const slip = opts.order === 'lim' ? 0 : cfg.slip;
  const sel =
    opts.strat === 'parcial'
      ? pos.legs.filter((l) => opts.selectedLegs[l.id] !== false)
      : pos.legs;
  const shift = opts.strat === 'ajuste' ? Number(opts.shift) || 0 : 0;

  const close: UnwindTrade[] = sel.map((l) => {
    const p = modelLeg(l, asset, cfg, simDate).p;
    return { l, q: l.qty, p, fill: fillClose(p, l.side, slip) };
  });

  const opens: RollOpenLeg[] = sel.map((l, idx) => {
    const qty = Math.max(100, Math.round((l.qty * opts.mult) / 100) * 100);
    const K = r2(Math.max(0.01, l.K + shift));
    const modelPrice = modelLeg({ type: l.type, K, exp: targetExp }, asset, cfg, simDate).p;
    return {
      id: `roll-${l.id}-${idx}`,
      side: l.side,
      type: l.type,
      K,
      qty,
      qty0: qty,
      exp: targetExp,
      entry: fillOpen(modelPrice, l.side, slip),
      modelPrice,
      fromId: l.id,
    };
  });

  const proceeds = close.reduce((s, t) => s + t.l.side * t.q * t.fill, 0);
  const costNew = opens.reduce((s, l) => s + l.side * l.qty * l.entry, 0);
  const fs = feesSplit(
    close.map((t) => ({ q: t.q, p: t.fill })).concat(opens.map((l) => ({ q: l.qty, p: l.entry }))),
    cfg
  );
  const selIds = new Set(sel.map((l) => l.id));
  const keep = pos.legs.filter((l) => !selIds.has(l.id));
  const after: SimPositionView = {
    tk: op.tk,
    legs: [...keep, ...opens],
    cash: op.cash + proceeds - costNew,
    fees: op.fees + fs.total,
    basis: op.basis,
  };

  return {
    exps,
    targetExp,
    sel,
    close,
    opens,
    proceeds,
    costNew,
    fs,
    net: costNew - proceeds + fs.total,
    after,
    E,
    shift,
  };
}

/* ---------- Seed inicial fiel ao Simulador.de.Opcoes.B3.html ---------- */
export interface InitialSimulatorState {
  simDate: number;
  cfg: SimConfig;
  assets: Record<string, SimAsset>;
  ops: SimOperation[];
  events: SimEvent[];
  sel: string;
  mktTk: string;
}

/** Retorna 00:00 UTC da data local atual (para que o simulador sempre abra no dia de hoje). */
export function todayUtc(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Subtrai `n` dias úteis de uma data UTC. */
export function subBizDays(t: number, n: number): number {
  let d = t;
  let k = 0;
  while (k < n) {
    d -= DAY_MS;
    const w = new Date(d).getUTCDay();
    if (w !== 0 && w !== 6) k += 1;
  }
  return d;
}

export function createInitialSimulatorState(
  refDateMs?: number,
  liveAssets?: Partial<Record<string, Partial<SimAsset>>>
): InitialSimulatorState {
  let idSeq = 1;
  const nextId = (p: string) => `${p}${idSeq++}`;

  const cfg: SimConfig = { selic: 0.1425, fee: 0.0004, brok: 0, slip: 0.01 };
  const assets: Record<string, SimAsset> = buildDefaultB3Assets();
  if (liveAssets) {
    for (const [tk, patch] of Object.entries(liveAssets)) {
      if (!patch) continue;
      const existing = assets[tk];
      if (existing) {
        const spot = patch.spot && patch.spot > 0 ? r2(patch.spot) : existing.spot;
        const iv = patch.iv && patch.iv >= 0.05 && patch.iv <= 0.9 ? patch.iv : existing.iv;
        const hv = patch.hv && patch.hv >= 0.05 && patch.hv <= 0.9 ? patch.hv : existing.hv;
        const step = spot >= 50 ? 1.0 : spot >= 15 ? 0.5 : 0.25;
        assets[tk] = { spot, base: spot, iv, iv0: iv, hv, step };
      }
    }
  }

  const ops: SimOperation[] = [];
  const events: SimEvent[] = [];

  const targetToday = refDateMs ?? todayUtc();
  const startDate = subBizDays(targetToday, 5);
  let simDate = startDate;

  // Vencimentos reais futuros da B3 (3ª sexta-feira) sempre à frente da data atual
  const futureExps = listExpiries(targetToday, 4);
  const expShort = bizDays(targetToday, futureExps[0]) >= 10 ? futureExps[0] : futureExps[1];
  const expLong = expShort === futureExps[0] ? futureExps[1] : futureExps[2];

  const openSeed = (
    tk: string,
    name: string,
    specs: [OptionSide, OptionType, number, number, number][]
  ): SimOperation => {
    const asset = assets[tk];
    const legs: SimLeg[] = specs.map(([side, type, K, qty, exp]) => {
      const p = modelLeg({ type, K, exp }, asset, cfg, simDate).p;
      return { id: nextId('l'), side, type, K: r2(K), qty, qty0: qty, exp, entry: fillOpen(p, side, cfg.slip) };
    });
    const cash = -legs.reduce((s, l) => s + l.side * l.qty * l.entry, 0);
    const fees = feesSplit(legs.map((l) => ({ q: l.qty, p: l.entry })), cfg).total;
    const op: SimOperation = {
      id: nextId('op'),
      tk,
      name,
      created: simDate,
      legs,
      cash,
      fees,
      basis: Math.abs(cash) || 1,
      status: 'open',
      realized: null,
      trigger: null,
      hist: [],
    };
    ops.push(op);
    events.push({
      id: nextId('e'),
      t: simDate,
      op: op.id,
      opName: `${op.name} · ${op.tk}`,
      type: 'Montagem',
      text: legs.map((l) => `${legDescription(l, tk)} a ${fmtN(l.entry)}`).join(' · '),
      cash: cash - fees,
    });
    op.hist.push(pnlAt(opToPos(op), asset, cfg, asset.spot, simDate));
    return op;
  };

  const recordAll = () => {
    for (const op of ops) {
      if (op.status !== 'open') continue;
      const a = assets[op.tk];
      op.hist.push(pnlAt(opToPos(op), a, cfg, a.spot, simDate));
    }
  };

  const p0 = assets.PETR4.base;
  const b0 = assets.BOVA11.base;
  const pK = roundStep(p0, assets.PETR4.step);
  const bK = roundStep(b0, assets.BOVA11.step);
  const bW = Math.max(2, roundStep(b0 * 0.03, assets.BOVA11.step));

  // Inicia 5 dias úteis atrás com leve deslocamento para gerar sparkline até o spot real de hoje
  assets.PETR4.spot = r2(p0 * 0.975);
  assets.BOVA11.spot = r2(b0 * 0.992);

  const op1 = openSeed('PETR4', 'Long Straddle', [
    [1, 'P', pK, 1000, expLong],
    [1, 'C', pK, 1000, expLong],
  ]);

  simDate = addBizDays(startDate, 1);
  assets.PETR4.spot = r2(p0 * 0.982);
  recordAll();

  openSeed('BOVA11', 'Iron Condor', [
    [1, 'P', r2(bK - 2 * bW), 1000, expShort],
    [-1, 'P', r2(bK - bW), 1000, expShort],
    [-1, 'C', r2(bK + bW), 1000, expShort],
    [1, 'C', r2(bK + 2 * bW), 1000, expShort],
  ]);

  const factors: [number, number][] = [
    [0.986, 0.996],
    [0.993, 1.002],
    [0.997, 0.998],
    [1.0, 1.0],
  ];
  factors.forEach(([fp, fb], idx) => {
    simDate = idx === factors.length - 1 ? targetToday : addBizDays(startDate, idx + 2);
    assets.PETR4.spot = r2(p0 * fp);
    assets.BOVA11.spot = r2(b0 * fb);
    recordAll();
  });

  return {
    simDate: targetToday,
    cfg,
    assets,
    ops,
    events,
    sel: op1.id,
    mktTk: 'PETR4',
  };
}
