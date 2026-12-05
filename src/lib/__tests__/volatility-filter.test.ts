import { describe, it, expect } from 'vitest';
import {
  FILTROS_VOLATILIDADE,
  classificarVolatilidade,
  passaNaVolatilidade,
} from '@/lib/volatility-filter';
import type { Signal } from '@/types/signals';

const makeSignal = (over: Partial<Signal> = {}) => ({ hv_20d: 30, ...over }) as unknown as Signal;

describe('FILTROS_VOLATILIDADE', () => {
  it('começa em TODAS e segue da mais baixa para a mais alta', () => {
    expect(FILTROS_VOLATILIDADE).toEqual(['TODAS', 'BAIXISSIMA', 'BAIXA', 'ALTA', 'ALTISSIMA']);
  });
});

describe('classificarVolatilidade', () => {
  it('prioriza IV Rank quando disponível nas 4 faixas', () => {
    expect(classificarVolatilidade(makeSignal({ iv_rank: 15, iv_impl: 24 }))?.nivel).toBe('BAIXISSIMA');
    expect(classificarVolatilidade(makeSignal({ iv_rank: 35, iv_impl: 28 }))?.nivel).toBe('BAIXA');
    expect(classificarVolatilidade(makeSignal({ iv_rank: 65, iv_impl: 40 }))?.nivel).toBe('ALTA');
    const altissima = classificarVolatilidade(makeSignal({ iv_rank: 88, iv_impl: 58, hv_20d: 45 }));
    expect(altissima?.nivel).toBe('ALTISSIMA');
    expect(altissima?.base).toBe('iv_rank');
    expect(altissima?.tooltip).toContain('IV Rank 88');
    expect(altissima?.tooltip).toContain('IV 58.0%');
  });

  it('usa volatilidade anualizada (IV ou HV 20d) quando IV Rank está ausente', () => {
    expect(classificarVolatilidade(makeSignal({ hv_20d: 18 }))?.nivel).toBe('BAIXISSIMA');
    expect(classificarVolatilidade(makeSignal({ hv_20d: 29 }))?.nivel).toBe('BAIXA');
    expect(classificarVolatilidade(makeSignal({ hv_20d: 44 }))?.nivel).toBe('ALTA');
    const altissima = classificarVolatilidade(makeSignal({ hv_20d: 62.5 }));
    expect(altissima?.nivel).toBe('ALTISSIMA');
    expect(altissima?.base).toBe('vol_anual');
    expect(altissima?.tooltip).toContain('HV 20d 62.5%');
  });

  it('prefere iv_mercado sobre hv_20d no fallback sem IV Rank', () => {
    const info = classificarVolatilidade(makeSignal({ hv_20d: 25, iv_mercado: 58.2 }));
    expect(info?.nivel).toBe('ALTISSIMA');
    expect(info?.tooltip).toContain('IV mercado 58.2%');
  });

  it('retorna null quando não há nenhum dado numérico de volatilidade', () => {
    const semVol = {} as unknown as Signal;
    expect(classificarVolatilidade(semVol)).toBeNull();
  });
});

describe('passaNaVolatilidade', () => {
  it('TODAS libera qualquer sinal', () => {
    expect(passaNaVolatilidade(makeSignal({ hv_20d: 60 }), 'TODAS')).toBe(true);
    expect(passaNaVolatilidade({} as unknown as Signal, 'TODAS')).toBe(true);
  });

  it('filtra pelo nível correspondente', () => {
    const baixo = makeSignal({ iv_rank: 30 });
    expect(passaNaVolatilidade(baixo, 'BAIXA')).toBe(true);
    expect(passaNaVolatilidade(baixo, 'ALTA')).toBe(false);
    expect(passaNaVolatilidade(baixo, 'BAIXISSIMA')).toBe(false);
  });
});
