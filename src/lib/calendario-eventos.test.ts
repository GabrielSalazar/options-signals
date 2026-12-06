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
});
