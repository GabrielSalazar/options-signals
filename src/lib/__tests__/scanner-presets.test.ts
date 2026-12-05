import { describe, it, expect } from 'vitest';
import { passaNoPreset } from '@/lib/scanner-presets';
import type { Signal } from '@/types/signals';

const base = {
  ticker: 'B3SA3',
  dte: 30,
  greeks: { delta: 0.55 },
  vetos_v2: [],
  qualidade_sinal: { nivel: 'ALTA', alertas: [], confirmacoes: [], sem_vetos: true },
} as unknown as Signal;

describe('passaNoPreset', () => {
  it('ROTACAO_TAB aceita ATM/ITM com DTE>=15 e prêmio entre 3% e 20%, rejeitando OTM e DTE curto', () => {
    expect(passaNoPreset({ ...base, moneyness: 'ATM', premio_pct_spot: 9.5 }, 'ROTACAO_TAB')).toBe(true);
    expect(passaNoPreset({ ...base, moneyness: 'ITM', premio_pct_spot: 12.0 }, 'ROTACAO_TAB')).toBe(true);
    expect(passaNoPreset({ ...base, moneyness: 'OTM', premio_pct_spot: 4.0 }, 'ROTACAO_TAB')).toBe(false);
    expect(passaNoPreset({ ...base, moneyness: 'ATM', dte: 10, premio_pct_spot: 8.0 }, 'ROTACAO_TAB')).toBe(false);
  });

  it('EXPLOSAO_TP aceita OTM com |delta| 0.18-0.45 sem vetos técnicos', () => {
    const otmOk = { ...base, moneyness: 'OTM', greeks: { delta: 0.30 } } as unknown as Signal;
    const otmComVeto = {
      ...otmOk,
      vetos_v2: [{ id: 'VETO_ADX', modo: 'shadow', motivo: 'lateral' }],
    } as unknown as Signal;
    const otmLoto = { ...base, moneyness: 'OTM', greeks: { delta: 0.10 } } as unknown as Signal;

    expect(passaNoPreset(otmOk, 'EXPLOSAO_TP')).toBe(true);
    expect(passaNoPreset(otmComVeto, 'EXPLOSAO_TP')).toBe(false);
    expect(passaNoPreset(otmLoto, 'EXPLOSAO_TP')).toBe(false);
    expect(passaNoPreset({ ...base, moneyness: 'ITM' }, 'EXPLOSAO_TP')).toBe(false);
  });
});
