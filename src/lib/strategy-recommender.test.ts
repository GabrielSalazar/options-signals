import { describe, expect, it } from 'vitest';
import type { Signal } from '@/types/signals';
import {
  buildSessionStrategySummary,
  recommendStrategyForSignal,
} from './strategy-recommender';

const makeSignal = (overrides: Partial<Signal> = {}): Signal => ({
  ticker: 'PETR4',
  nome: 'Petrobras PN',
  tipo_sinal: 'CALL',
  direcao: 'COMPRA DE CALL',
  preco_acao: 37.5,
  ticker_opcao: 'PETRF390',
  moneyness: 'OTM',
  strike_ref: 39.0,
  dist_otm_pct: 4,
  hv_20d: 28,
  iv_rank: 25,
  dte: 22,
  mes_venc: 6,
  ano_venc: 2026,
  vencimento_data: '2026-06-19',
  premio_est: 0.5,
  preco_tela: 0.48,
  entrada_min: 0.45,
  entrada_max: 0.52,
  alvo1: 0.7,
  alvo2: 1.1,
  alvo_final: 1.8,
  stop: 0.28,
  rr_alvo1: 1.1,
  rr_alvo2: 2.5,
  rr_final: 4.0,
  score: 8,
  score_ponderado: 82,
  stoch_k: 24,
  rsi: 36,
  vol_ratio: 1.7,
  gatilhos: ['EMA9 > EMA21'],
  ...overrides,
});

describe('strategy-recommender', () => {
  it('recomenda Long Call em cenário CALL limpo com volatilidade baixa', () => {
    const rec = recommendStrategyForSignal(makeSignal({ iv_rank: 22, dte: 25, mtf_alinhado: true }));
    expect(rec.templateKey).toBe('long_call');
    expect(rec.scenarioTag).toBe('COMPRA_SECA');
    expect(rec.confidence).toBe('Alta');
  });

  it('recomenda Bull Call Spread (e Bull Put como alternativa) quando há evento COPOM ou IV altíssima', () => {
    const rec = recommendStrategyForSignal(makeSignal({ evento_label: 'COPOM', iv_rank: 85 }));
    expect(rec.templateKey).toBe('bull_call');
    expect(rec.alternative.templateKey).toBe('bull_put');
    expect(rec.scenarioTag).toBe('CREDITO_IV');
  });

  it('recomenda Bear Put Spread em PUT com volatilidade alta ou DTE curto', () => {
    const rec = recommendStrategyForSignal(
      makeSignal({ tipo_sinal: 'PUT', iv_rank: 65, dte: 9, alerta_rolagem: true })
    );
    expect(rec.templateKey).toBe('bear_put');
    expect(rec.scenarioTag).toBe('TRAVA_DEBITO');
  });

  it('recomenda Strap (CALL) e Strip (PUT) em compressão TTM Squeeze com volatilidade baixa', () => {
    const recCall = recommendStrategyForSignal(makeSignal({ squeeze_release: true, iv_rank: 18 }));
    expect(recCall.templateKey).toBe('strap');
    expect(recCall.scenarioTag).toBe('EXPLOSAO_VOL');

    const recPut = recommendStrategyForSignal(
      makeSignal({ tipo_sinal: 'PUT', squeeze_on: true, iv_rank: 30 })
    );
    expect(recPut.templateKey).toBe('strip');
  });

  it('recomenda Iron Condor em mercado lateral (CHOP > 61.8) com IV elevada', () => {
    const rec = recommendStrategyForSignal(makeSignal({ chop: 68.5, iv_rank: 70 }));
    expect(rec.templateKey).toBe('iron_condor');
    expect(rec.scenarioTag).toBe('LATERAL_RENDA');
  });

  it('consolida o resumo tático da sessão com Top 3 deduplicado por ativo', () => {
    const signals = [
      makeSignal({ ticker: 'PETR4', score_ponderado: 88 }),
      makeSignal({ ticker: 'PETR4', moneyness: 'ATM', score_ponderado: 84 }),
      makeSignal({ ticker: 'VALE3', tipo_sinal: 'PUT', score_ponderado: 79, iv_rank: 80 }),
      makeSignal({ ticker: 'ITUB4', score_ponderado: 74 }),
      makeSignal({ ticker: 'WEGE3', score_ponderado: 68 }),
    ];
    const summary = buildSessionStrategySummary(signals);
    expect(summary).not.toBeNull();
    expect(summary?.total).toBe(5);
    expect(summary?.marketBias).toBe('Altista');
    expect(summary?.topPicks).toHaveLength(3);
    expect(summary?.topPicks.map((p) => p.signal.ticker)).toEqual(['PETR4', 'VALE3', 'ITUB4']);
  });
});
