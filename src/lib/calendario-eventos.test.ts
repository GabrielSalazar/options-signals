import { describe, expect, it } from 'vitest';
import {
  firstFridayIso,
  generateMarketCalendarEvents,
  indexFutureExpiryIso,
  thirdFridayIso,
} from './calendario-eventos';

describe('calendario-eventos', () => {
  it('computes 3rd Friday monthly B3 expiry and 1st Friday Payroll accurately', () => {
    expect(thirdFridayIso(2026, 11)).toBe('2026-12-18'); // Dez/2026
    expect(firstFridayIso(2026, 11)).toBe('2026-12-04'); // Payroll Dez/2026
  });

  it('computes even-month index future expiry (WIN/IND) on Wednesday closest to 15th', () => {
    expect(indexFutureExpiryIso(2026, 10)).toBeNull(); // Nov (ímpar)
    expect(indexFutureExpiryIso(2026, 11)).toBe('2026-12-16'); // Dez/2026 (quarta-feira dia 16)
  });

  it('includes official COPOM 2026 dates aligned with backend event_service.py', () => {
    const events = generateMarketCalendarEvents([2026]);
    const copomDec = events.filter((e) => e.date === '2026-12-08' || e.date === '2026-12-09');
    expect(copomDec.length).toBeGreaterThanOrEqual(2);
    expect(copomDec.some((e) => e.impact === 'critico' && e.category === 'juros')).toBe(true);

    // Chronologically sorted
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i].date >= events[i - 1].date).toBe(true);
    }
  });

  it('locks official Dec/2026 FOMC (09/12 16h00 BRT) and CPI (10/12 10h30 BRT) dates', () => {
    const events = generateMarketCalendarEvents([2026]);
    const fomcDec = events.find((e) => e.id === 'fomc-2026-12-09');
    expect(fomcDec).toBeDefined();
    expect(fomcDec?.timeBrt).toBe('16h00 BRT (14h ET)');
    expect(events.find((e) => e.id === 'fomc-2026-12-16')).toBeUndefined();

    const cpiDec = events.find((e) => e.id === 'cpi-2026-12-10');
    expect(cpiDec).toBeDefined();
    expect(cpiDec?.timeBrt).toBe('10h30 BRT (08h30 ET)');
  });

  it('locks revised 2027 FOMC, official 2027 COPOM and holiday-adjusted 2027 Payroll', () => {
    const events = generateMarketCalendarEvents([2027]);

    // FOMC 2027 revisado em 12/11/2026
    expect(events.find((e) => e.id === 'fomc-2027-06-09')).toBeDefined();
    expect(events.find((e) => e.id === 'fomc-2027-11-17')).toBeDefined();
    expect(events.find((e) => e.id === 'fomc-2027-06-16')).toBeUndefined();
    expect(events.find((e) => e.id === 'fomc-2027-10-27')).toBeUndefined();
    expect(events.find((e) => e.id === 'fomc-2027-12-15')).toBeUndefined();

    // COPOM 2027 oficial BCB
    expect(events.find((e) => e.id === 'copom-d2-2027-09-22')).toBeDefined();
    expect(events.find((e) => e.id === 'copom-d2-2027-10-27')).toBeDefined();
    expect(events.find((e) => e.id === 'copom-d2-2027-09-15')).toBeUndefined();
    expect(events.find((e) => e.id === 'copom-d2-2027-11-03')).toBeUndefined();

    // Payroll Jan/2027 ajustado para 08/01 (01/01 é feriado)
    expect(events.find((e) => e.id === 'payroll-2027-01-08')).toBeDefined();
    expect(events.find((e) => e.id === 'payroll-2027-01-01')).toBeUndefined();
  });

  it('antecipa vencimentos e PTAX quando caem em feriado nacional B3', () => {
    // 20/11/2026 = Consciência Negra (3ª sexta) -> antecipa para 19/11/2026
    expect(thirdFridayIso(2026, 10)).toBe('2026-11-19');
    const events2026 = generateMarketCalendarEvents([2026]);
    expect(events2026.find((e) => e.id === 'venc-mensal-2026-11-19')).toBeDefined();
    // 31/12/2026 sem pregão na B3 -> PTAX antecipa para 30/12/2026
    expect(events2026.find((e) => e.id === 'venc-dol-2026-12-30')).toBeDefined();
  });
});
