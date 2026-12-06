import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildMontagemUrl,
  parseMontagemQuery,
  isoDateToUtcMs,
  saveMontagemState,
  loadMontagemState,
  clearMontagemState,
  savePortfolioPositions,
  loadPortfolioPositions,
  clearPortfolioPositions,
} from './montagem-link';
import { createSimState } from './montagem-state';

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
    const parsed = parseMontagemQuery('?tk=vale3&type=P&strike=58.00&exp=2026-07-17&spot=60.10');
    expect(parsed).toEqual({
      tk: 'VALE3',
      type: 'P',
      strike: 58,
      exp: '2026-07-17',
      spot: 60.1,
      series: undefined,
    });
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
  });
});
