import { describe, expect, it } from 'vitest';

import { fmtSignalDate } from './format';

describe('fmtSignalDate', () => {
  it('formata a data de geração do sinal no horário de Brasília', () => {
    // 06/12/2026 18:16 UTC = 15:16 BRT
    expect(fmtSignalDate('2026-12-06T18:16:44.100423+00:00')).toBe('06/12/2026 15:16');
  });

  it('usa o dia de Brasília quando em UTC já é o dia seguinte', () => {
    expect(fmtSignalDate('2026-12-08T01:47:00Z')).toBe('07/12/2026 22:47');
  });

  it('retorna null sem data ou com data inválida', () => {
    expect(fmtSignalDate(undefined)).toBeNull();
    expect(fmtSignalDate('')).toBeNull();
    expect(fmtSignalDate('não é data')).toBeNull();
  });
});
