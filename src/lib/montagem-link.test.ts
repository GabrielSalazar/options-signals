import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  buildMontagemUrl,
  buildMontagemOpUrl,
  buildMontagemNewUrl,
  parseMontagemQuery,
  parseMontagemOpQuery,
  isoDateToUtcMs,
  saveMontagemState,
  loadMontagemState,
  clearMontagemState,
  savePortfolioPositions,
  loadPortfolioPositions,
  clearPortfolioPositions,
  savePortfolioHedges,
  loadPortfolioHedges,
  clearPortfolioHedges,
  MONTAGEM_STORAGE_KEY,
  watchMontagemStorage,
} from './montagem-link';
import { createSimState } from './montagem-state';
import type { SimState } from './montagem-state';

describe('montagem-link', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('constrói URL da Montagem a partir de um sinal CALL', () => {
    const url = buildMontagemUrl({
      ticker: 'PETR4',
      tipo_sinal: 'CALL',
      strike_ref: 39.5,
      vencimento_data: '2026-06-19',
      preco_acao: 37.5,
      ticker_opcao: 'PETRF395',
    });
    expect(url).toBe(
      '/montagem?tk=PETR4&type=C&strike=39.50&exp=2026-06-19&spot=37.50&series=PETRF395'
    );
  });

  it('faz parse válido de query params e ignora ticker inválido', () => {
    expect(parseMontagemQuery('?tk=vale3&type=P&strike=58.00&exp=2026-07-17&spot=60.10')).toEqual({
      tk: 'VALE3',
      type: 'P',
      tpl: undefined,
      strike: 58,
      exp: '2026-07-17',
      spot: 60.1,
      series: undefined,
    });
    expect(parseMontagemQuery('?tk=PETR4&type=C&tpl=bull_call&strike=39.00')?.tpl).toBe('bull_call');
    expect(parseMontagemQuery('?tk=PETR4&tpl=inexistente')?.tpl).toBeUndefined();
    expect(parseMontagemQuery('?tk=INVALIDO!')).toBeNull();
    expect(parseMontagemQuery('')).toBeNull();
  });

  it('converte data ISO YYYY-MM-DD para timestamp UTC', () => {
    expect(isoDateToUtcMs('2026-06-19')).toBe(Date.UTC(2026, 5, 19));
    expect(isoDateToUtcMs('invalida')).toBeNull();
  });

  it('persiste e restaura estado da Montagem e Portfólio no localStorage', () => {
    const sim = createSimState();
    sim.mktTk = 'VALE3';
    saveMontagemState(sim);
    const restored = loadMontagemState();
    expect(restored?.mktTk).toBe('VALE3');
    expect(restored?.ops.length).toBe(sim.ops.length);
    clearMontagemState();
    expect(loadMontagemState()).toBeNull();

    savePortfolioPositions([{ id: '1', ticker: 'PETR4', quantity: 100 }]);
    expect(loadPortfolioPositions()).toHaveLength(1);
    clearPortfolioPositions();
    expect(loadPortfolioPositions()).toBeNull();

    savePortfolioHedges([{ id: 'h1', ticker: 'PETR4', type: 'stock', quantity: -200, S0: 36.8 }]);
    expect(loadPortfolioHedges()).toHaveLength(1);
    clearPortfolioHedges();
    expect(loadPortfolioHedges()).toEqual([]);
  });

  it('constrói e interpreta URLs de foco de operação na Montagem', () => {
    expect(buildMontagemOpUrl('op1', 'roll')).toBe('/montagem?op=op1&tab=roll');
    expect(buildMontagemOpUrl('op2')).toBe('/montagem?op=op2&tab=overview');
    expect(buildMontagemNewUrl()).toBe('/montagem?tab=build');

    expect(parseMontagemOpQuery('?op=op1&tab=unwind')).toEqual({ opId: 'op1', tab: 'unwind' });
    expect(parseMontagemOpQuery('?tab=build')).toEqual({ opId: undefined, tab: 'build' });
    expect(parseMontagemOpQuery('?op=op5&tab=invalida')).toEqual({ opId: 'op5', tab: undefined });
    expect(parseMontagemOpQuery('')).toBeNull();
  });
});

describe('watchMontagemStorage — sincronização entre abas', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  function writeFromOtherTab(state: SimState): string {
    const before = window.localStorage.getItem(MONTAGEM_STORAGE_KEY);
    saveMontagemState(state);
    const raw = window.localStorage.getItem(MONTAGEM_STORAGE_KEY) as string;
    window.dispatchEvent(
      new StorageEvent('storage', { key: MONTAGEM_STORAGE_KEY, oldValue: before, newValue: raw })
    );
    return raw;
  }

  it('recarrega a carteira quando outra aba grava (ex.: encerramento no Portfólio)', () => {
    const own = createSimState();
    const ownRaw = saveMontagemState(own);
    const received: Array<{ state: SimState; raw: string }> = [];
    const stop = watchMontagemStorage(() => ownRaw, (state, raw) => received.push({ state, raw }));

    const other = createSimState();
    other.ops = other.ops.slice(1);
    const otherRaw = writeFromOtherTab(other);

    expect(received).toHaveLength(1);
    expect(received[0].raw).toBe(otherRaw);
    expect(received[0].state.ops.map((o) => o.id)).toEqual(other.ops.map((o) => o.id));
    stop();
  });

  it('ignora a própria gravação, outras chaves e eventos após o cleanup', () => {
    const own = createSimState();
    const lastRaw = saveMontagemState(own);
    const onChange = vi.fn();
    const stop = watchMontagemStorage(() => lastRaw, onChange);

    window.dispatchEvent(new StorageEvent('storage', { key: MONTAGEM_STORAGE_KEY, newValue: lastRaw }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'outra_chave', newValue: 'x' }));
    window.dispatchEvent(new Event('focus'));
    expect(onChange).not.toHaveBeenCalled();

    stop();
    const other = createSimState();
    other.ops = [];
    writeFromOtherTab(other);
    window.dispatchEvent(new Event('focus'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ao voltar o foco, recarrega se a gravação mudou sem evento de storage', () => {
    const ownRaw = saveMontagemState(createSimState());
    const onChange = vi.fn();
    const stop = watchMontagemStorage(() => ownRaw, onChange);

    const other = createSimState();
    other.ops = [];
    saveMontagemState(other);
    window.dispatchEvent(new Event('focus'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].ops).toEqual([]);
    stop();
  });
});
