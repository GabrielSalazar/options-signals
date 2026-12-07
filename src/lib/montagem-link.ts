import type { Signal } from '@/types/signals';
import { STRATEGY_TEMPLATES, type TemplateKey } from '@/lib/montagem-engine';
import type { SimState } from '@/lib/montagem-state';
import { createSimState } from '@/lib/montagem-state';

export const MONTAGEM_STORAGE_KEY = 'options_signals_montagem_state_v1';
export const PORTFOLIO_STORAGE_KEY = 'options_signals_portfolio_positions_v1';
export const PORTFOLIO_HEDGES_STORAGE_KEY = 'options_signals_portfolio_hedges_v2';

export type MontagemOpTab = 'overview' | 'build' | 'unwind' | 'roll' | 'history';

export interface MontagemOpFocus {
  opId?: string;
  tab?: MontagemOpTab;
}

const VALID_OP_TABS: readonly MontagemOpTab[] = ['overview', 'build', 'unwind', 'roll', 'history'];

export function buildMontagemOpUrl(opId: string, tab: MontagemOpTab = 'overview'): string {
  const params = new URLSearchParams();
  params.set('op', opId);
  params.set('tab', tab);
  return `/montagem?${params.toString()}`;
}

export function buildMontagemNewUrl(): string {
  return '/montagem?tab=build';
}

export function parseMontagemOpQuery(search: string): MontagemOpFocus | null {
  const params = new URLSearchParams(search);
  const rawOp = params.get('op')?.trim() || undefined;
  const rawTab = params.get('tab')?.trim() as MontagemOpTab | undefined;
  const tab = rawTab && VALID_OP_TABS.includes(rawTab) ? rawTab : undefined;
  if (!rawOp && !tab) return null;
  return { opId: rawOp, tab };
}

export interface MontagemQueryParams {
  tk: string;
  type: 'C' | 'P';
  tpl?: TemplateKey;
  strike?: number;
  exp?: string;
  spot?: number;
  series?: string;
}

export function buildMontagemUrl(
  signal: Pick<
    Signal,
    'ticker' | 'tipo_sinal' | 'strike_ref' | 'vencimento_data' | 'preco_acao' | 'ticker_opcao'
  >,
  templateKey?: TemplateKey
): string {
  const params = new URLSearchParams();
  params.set('tk', signal.ticker.toUpperCase());
  params.set('type', signal.tipo_sinal === 'PUT' ? 'P' : 'C');
  if (templateKey && templateKey in STRATEGY_TEMPLATES) {
    params.set('tpl', templateKey);
  }
  if (signal.strike_ref != null && Number.isFinite(signal.strike_ref) && signal.strike_ref > 0) {
    params.set('strike', signal.strike_ref.toFixed(2));
  }
  if (signal.vencimento_data && /^\d{4}-\d{2}-\d{2}$/.test(signal.vencimento_data)) {
    params.set('exp', signal.vencimento_data);
  }
  if (signal.preco_acao != null && Number.isFinite(signal.preco_acao) && signal.preco_acao > 0) {
    params.set('spot', signal.preco_acao.toFixed(2));
  }
  if (signal.ticker_opcao && !signal.ticker_opcao.startsWith('N/A')) {
    params.set('series', signal.ticker_opcao);
  }
  return `/montagem?${params.toString()}`;
}

export function parseMontagemQuery(search: string): MontagemQueryParams | null {
  const params = new URLSearchParams(search);
  const rawTk = params.get('tk')?.trim().toUpperCase();
  if (!rawTk || !/^[A-Z]{4}\d{1,2}$/.test(rawTk)) return null;

  const rawType = params.get('type')?.trim().toUpperCase();
  const type: 'C' | 'P' = rawType === 'P' || rawType === 'PUT' ? 'P' : 'C';

  const rawTpl = params.get('tpl')?.trim() as TemplateKey | undefined;
  const tpl = rawTpl && rawTpl in STRATEGY_TEMPLATES ? rawTpl : undefined;

  const strikeNum = Number(params.get('strike'));
  const strike = Number.isFinite(strikeNum) && strikeNum > 0 ? strikeNum : undefined;

  const spotNum = Number(params.get('spot'));
  const spot = Number.isFinite(spotNum) && spotNum > 0 ? spotNum : undefined;

  const rawExp = params.get('exp')?.trim();
  const exp = rawExp && /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : undefined;

  const series = params.get('series')?.trim() || undefined;

  return { tk: rawTk, type, tpl, strike, exp, spot, series };
}

export function isoDateToUtcMs(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

export function saveMontagemState(state: SimState): void {
  if (typeof window === 'undefined') return;
  try {
    const payload = {
      ops: state.ops,
      events: state.events,
      cfg: state.cfg,
      sel: state.sel,
      mktTk: state.mktTk,
      seq: state.seq,
      simDate: state.simDate,
      assets: state.assets,
    };
    window.localStorage.setItem(MONTAGEM_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadMontagemState(): SimState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MONTAGEM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SimState>;
    if (!Array.isArray(parsed.ops) || !parsed.cfg) return null;
    const base = createSimState();
    return {
      ...base,
      simDate: typeof parsed.simDate === 'number' ? parsed.simDate : base.simDate,
      assets: { ...base.assets, ...(parsed.assets ?? {}) },
      cfg: { ...base.cfg, ...parsed.cfg },
      ops: parsed.ops,
      events: Array.isArray(parsed.events) ? parsed.events : base.events,
      sel: typeof parsed.sel === 'string' || parsed.sel === null ? parsed.sel : base.sel,
      mktTk: typeof parsed.mktTk === 'string' && parsed.mktTk ? parsed.mktTk : base.mktTk,
      seq: typeof parsed.seq === 'number' ? parsed.seq : base.seq,
    };
  } catch {
    return null;
  }
}

export function clearMontagemState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MONTAGEM_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadPortfolioPositions<T>(): T[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PORTFOLIO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

export function savePortfolioPositions<T>(positions: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(positions));
  } catch {
    // ignore
  }
}

export function clearPortfolioPositions(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PORTFOLIO_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadPortfolioHedges<T>(): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PORTFOLIO_HEDGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function savePortfolioHedges<T>(hedges: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PORTFOLIO_HEDGES_STORAGE_KEY, JSON.stringify(hedges));
  } catch {
    // ignore
  }
}

export function clearPortfolioHedges(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PORTFOLIO_HEDGES_STORAGE_KEY);
  } catch {
    // ignore
  }
}
