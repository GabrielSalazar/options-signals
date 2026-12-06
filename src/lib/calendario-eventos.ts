/**
 * Motor de Calendário de Eventos que interferem em ações e opções na B3.
 * Combina datas oficiais (COPOM 2026 alinhado ao backend/services/event_service.py,
 * FOMC 2026-2027) com regras determinísticas da B3 (vencimentos mensais 3ª sexta,
 * semanais W1-W5, índice futuro WIN/IND, dólar futuro WDO/DOL, Payroll EUA, IPCA/CPI).
 */

export type EventCategory = 'juros' | 'vencimento' | 'macro' | 'corporativo';
export type EventImpact = 'critico' | 'alto' | 'medio';
export type EventRegion = 'BR' | 'EUA' | 'B3';

export interface MarketCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  category: EventCategory;
  impact: EventImpact;
  region: EventRegion;
  timeBrt?: string;
  ticker?: string;
  affectedSectors: string[];
  optionsEffect: string;
  actionTip: string;
  custom?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toIsoDate(y: number, m0: number, d: number): string {
  return `${y}-${pad(m0 + 1)}-${pad(d)}`;
}

export function todayIsoLocal(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

export function formatIsoBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const WD_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export function weekdayShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return WD_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 3ª sexta-feira do mês (vencimento mensal oficial de opções de ações na B3). */
export function thirdFridayIso(year: number, month0: number): string {
  const firstDow = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const firstFri = 1 + ((5 - firstDow + 7) % 7);
  return toIsoDate(year, month0, firstFri + 14);
}

/** 1ª sexta-feira do mês (Payroll EUA). */
export function firstFridayIso(year: number, month0: number): string {
  const firstDow = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const firstFri = 1 + ((5 - firstDow + 7) % 7);
  return toIsoDate(year, month0, firstFri);
}

/** Todas as sextas-feiras de um mês (para vencimentos semanais W1..W5). */
export function allFridaysOfMonth(year: number, month0: number): string[] {
  const res: string[] = [];
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  for (let d = 1; d <= daysInMonth; d += 1) {
    if (new Date(Date.UTC(year, month0, d)).getUTCDay() === 5) {
      res.push(toIsoDate(year, month0, d));
    }
  }
  return res;
}

/** Quarta-feira mais próxima do dia 15 nos meses pares (Vencimento WIN/IND B3). */
export function indexFutureExpiryIso(year: number, month0: number): string | null {
  // Meses pares (1-indexed: 2, 4, 6, 8, 10, 12 -> month0: 1, 3, 5, 7, 9, 11)
  if (month0 % 2 === 0) return null;
  let bestDay = 15;
  let bestDist = 99;
  for (let d = 12; d <= 18; d += 1) {
    if (new Date(Date.UTC(year, month0, d)).getUTCDay() === 3) {
      const dist = Math.abs(d - 15);
      if (dist < bestDist) {
        bestDist = dist;
        bestDay = d;
      }
    }
  }
  return toIsoDate(year, month0, bestDay);
}

/** Último dia útil do mês (Vencimento Dólar Futuro WDO/DOL + PTAX). */
export function lastBizDayIso(year: number, month0: number): string {
  let d = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  while (d > 1) {
    const dow = new Date(Date.UTC(year, month0, d)).getUTCDay();
    if (dow !== 0 && dow !== 6) break;
    d -= 1;
  }
  return toIsoDate(year, month0, d);
}

/** Dia útil mais próximo de um dia alvo (para estimativa mensal de IPCA/CPI). */
function nearestBizDayIso(year: number, month0: number, targetDay: number): string {
  const maxDay = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  let d = Math.min(targetDay, maxDay);
  const dow = new Date(Date.UTC(year, month0, d)).getUTCDay();
  if (dow === 6) d = Math.max(1, d - 1);
  if (dow === 0) d = Math.min(maxDay, d + 1);
  return toIsoDate(year, month0, d);
}

// Datas oficiais COPOM 2026 (alinhadas a backend/services/event_service.py) + estimativa 2027
const COPOM_DECISION_DATES: { day1: string; day2: string }[] = [
  // 2026 (Oficial BCB)
  { day1: '2026-01-27', day2: '2026-01-28' },
  { day1: '2026-03-17', day2: '2026-03-18' },
  { day1: '2026-04-28', day2: '2026-04-29' },
  { day1: '2026-06-16', day2: '2026-06-17' },
  { day1: '2026-08-04', day2: '2026-08-05' },
  { day1: '2026-09-15', day2: '2026-09-16' },
  { day1: '2026-11-03', day2: '2026-11-04' },
  { day1: '2026-12-08', day2: '2026-12-09' },
  // 2027 (Calendário previsto BCB — 8 reuniões)
  { day1: '2027-01-26', day2: '2027-01-27' },
  { day1: '2027-03-16', day2: '2027-03-17' },
  { day1: '2027-04-27', day2: '2027-04-28' },
  { day1: '2027-06-15', day2: '2027-06-16' },
  { day1: '2027-08-03', day2: '2027-08-04' },
  { day1: '2027-09-14', day2: '2027-09-15' },
  { day1: '2027-11-02', day2: '2027-11-03' },
  { day1: '2027-12-07', day2: '2027-12-08' },
];

// Datas FOMC (Federal Reserve EUA) 2026 e 2027
const FOMC_DECISION_DATES: string[] = [
  '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17',
  '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-16',
  '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-16',
  '2027-07-28', '2027-09-15', '2027-10-27', '2027-12-15',
];

const EARNINGS_WINDOWS: { date: string; title: string; quarter: string }[] = [
  { date: '2026-02-18', title: 'Pico Temporada de Balanços 4T25 (B3)', quarter: '4T25' },
  { date: '2026-05-07', title: 'Pico Temporada de Balanços 1T26 (B3)', quarter: '1T26' },
  { date: '2026-08-06', title: 'Pico Temporada de Balanços 2T26 (B3)', quarter: '2T26' },
  { date: '2026-11-05', title: 'Pico Temporada de Balanços 3T26 (B3)', quarter: '3T26' },
  { date: '2027-02-18', title: 'Pico Temporada de Balanços 4T26 (B3)', quarter: '4T26' },
  { date: '2027-05-06', title: 'Pico Temporada de Balanços 1T27 (B3)', quarter: '1T27' },
  { date: '2027-08-05', title: 'Pico Temporada de Balanços 2T27 (B3)', quarter: '2T27' },
  { date: '2027-11-04', title: 'Pico Temporada de Balanços 3T27 (B3)', quarter: '3T27' },
];

export function generateMarketCalendarEvents(years: number[] = [2026, 2027]): MarketCalendarEvent[] {
  const events: MarketCalendarEvent[] = [];

  // 1. COPOM (ambos os dias, igual ao backend)
  for (const c of COPOM_DECISION_DATES) {
    const y = Number(c.day2.slice(0, 4));
    if (!years.includes(y)) continue;
    events.push({
      id: `copom-d1-${c.day1}`,
      date: c.day1,
      title: 'Reunião COPOM (Dia 1) — Selic',
      category: 'juros',
      impact: 'alto',
      region: 'BR',
      timeBrt: 'Dia todo',
      affectedSectors: ['Financeiro & Bancos', 'Varejo', 'Imobiliário & Construção', 'ETFs'],
      optionsEffect:
        'A Volatilidade Implícita (IV) tende a inflar antes do comunicado, encarecendo compras secas de CALL/PUT.',
      actionTip:
        'Prefira travas (spreads) para neutralizar Vega ou aguarde a decisão antes de montar compras secas.',
    });
    events.push({
      id: `copom-d2-${c.day2}`,
      date: c.day2,
      title: 'Decisão COPOM (Taxa Selic) — BCB',
      category: 'juros',
      impact: 'critico',
      region: 'BR',
      timeBrt: '18h30 BRT',
      affectedSectors: ['Financeiro & Bancos', 'Varejo', 'Imobiliário & Construção', 'ETFs'],
      optionsEffect:
        'Gatilho de gap na abertura seguinte + forte IV Crush pós-decisão. Altera a taxa livre de risco (r) no Black-Scholes.',
      actionTip:
        'Perfil Conservador bloqueia novas compras secas na data; revise stops em varejo e bancos.',
    });
  }

  // 2. FOMC (FED EUA)
  for (const dt of FOMC_DECISION_DATES) {
    const y = Number(dt.slice(0, 4));
    if (!years.includes(y)) continue;
    events.push({
      id: `fomc-${dt}`,
      date: dt,
      title: 'Decisão FOMC (Juros EUA / Federal Reserve)',
      category: 'juros',
      impact: 'critico',
      region: 'EUA',
      timeBrt: '15h00–16h00 BRT',
      affectedSectors: ['ETFs', 'Mineração & Siderurgia', 'Petróleo & Gás', 'Financeiro & Bancos'],
      optionsEffect:
        'Picos agudos de volatilidade intraday em BOVA11, IVVB11, dólar e ADRs (VALE3/PETR4) durante a coletiva do FED.',
      actionTip:
        'Evite ordens a mercado no horário do anúncio (spread bid-ask abre); use ordens limitadas.',
    });
  }

  // 3. Eventos mensais determinísticos B3 e Macro
  for (const year of years) {
    for (let m0 = 0; m0 < 12; m0 += 1) {
      // Vencimento Mensal + Semanais de Opções B3
      const fridays = allFridaysOfMonth(year, m0);
      const monthlyFri = thirdFridayIso(year, m0);

      fridays.forEach((fri, idx) => {
        const weekCode = `W${idx + 1}`;
        if (fri === monthlyFri) {
          events.push({
            id: `venc-mensal-${fri}`,
            date: fri,
            title: 'Vencimento Mensal de Opções sobre Ações (B3)',
            category: 'vencimento',
            impact: 'alto',
            region: 'B3',
            timeBrt: '10h00–17h00 BRT',
            affectedSectors: ['Todos os ativos com opções na B3'],
            optionsEffect:
              'Efeito Gamma Pin nos strikes mais líquidos (PETR4, VALE3, BOVA11, BBAS3, ITUB4) e Theta máximo na última semana.',
            actionTip:
              'Zere ou role posições abertas até 3–5 DU antes para não sofrer risco de exercício automático.',
          });
        } else {
          events.push({
            id: `venc-semanal-${fri}`,
            date: fri,
            title: `Vencimento Semanal de Opções B3 (${weekCode})`,
            category: 'vencimento',
            impact: 'medio',
            region: 'B3',
            timeBrt: '10h00–17h00 BRT',
            affectedSectors: ['ETFs', 'Petróleo & Gás', 'Mineração & Siderurgia', 'Financeiro & Bancos'],
            optionsEffect:
              'Aceleração extrema de Gamma e Theta nas séries semanais de BOVA11, PETR4, VALE3, ITUB4, BBAS3 e MGLU3.',
            actionTip:
              'Ideal para operações curtas táticas; nunca deixe posição comprada virar pó no dia do vencimento.',
          });
        }
      });

      // Vencimento Índice Futuro (meses pares)
      const indExp = indexFutureExpiryIso(year, m0);
      if (indExp) {
        events.push({
          id: `venc-ind-${indExp}`,
          date: indExp,
          title: 'Vencimento de Índice Futuro (WIN / IND)',
          category: 'vencimento',
          impact: 'alto',
          region: 'B3',
          timeBrt: '17h00 BRT',
          affectedSectors: ['ETFs', 'Financeiro & Bancos', 'Petróleo & Gás', 'Mineração & Siderurgia'],
          optionsEffect:
            'Forte fluxo institucional de rolagem e arbitragem à vista × futuro nas blue chips do Ibovespa.',
          actionTip:
            'Atenção a movimentos bruscos nos últimos 60 minutos de pregão em BOVA11 e blue chips.',
        });
      }

      // Vencimento Dólar Futuro (PTAX)
      const dolExp = lastBizDayIso(year, m0);
      events.push({
        id: `venc-dol-${dolExp}`,
        date: dolExp,
        title: 'Formação da PTAX & Vencimento Dólar Futuro (WDO)',
        category: 'vencimento',
        impact: 'medio',
        region: 'B3',
        timeBrt: '10h00–13h10 BRT',
        affectedSectors: ['Mineração & Siderurgia', 'Papel & Celulose', 'Industrial & Bens de Capital'],
        optionsEffect:
          'Volatilidade concentrada na janela da PTAX impactando exportadoras (VALE3, SUZB3, EMBR3, WEGE3, PRIO3).',
        actionTip:
          'Observe o rompimento de volatilidade nas exportadoras entre 10h e 13h15.',
      });

      // Payroll EUA (1ª sexta-feira)
      const payroll = firstFridayIso(year, m0);
      events.push({
        id: `payroll-${payroll}`,
        date: payroll,
        title: 'Payroll EUA (Relatório de Emprego)',
        category: 'macro',
        impact: 'alto',
        region: 'EUA',
        timeBrt: '09h30 / 10h30 BRT',
        affectedSectors: ['ETFs', 'Financeiro & Bancos', 'Varejo', 'Mineração & Siderurgia'],
        optionsEffect:
          'Um dos maiores geradores de gap na abertura da B3 e reprecificação imediata da curva de juros.',
        actionTip:
          'Avalie reduzir exposição direcional overnight na quinta-feira se estiver muito alavancado em OTM.',
      });

      // IPCA Brasil (aprox. dia 10)
      const ipca = nearestBizDayIso(year, m0, 10);
      events.push({
        id: `ipca-${ipca}`,
        date: ipca,
        title: 'IPCA (Inflação Oficial Brasil — IBGE)',
        category: 'macro',
        impact: 'alto',
        region: 'BR',
        timeBrt: '09h00 BRT',
        affectedSectors: ['Varejo', 'Imobiliário & Construção', 'Financeiro & Bancos', 'Educação'],
        optionsEffect:
          'Surpresa na inflação movimenta DI futuro e provoca forte oscilação em ações sensíveis a juros (MGLU3, LREN3, CYRE3).',
        actionTip:
          'Abertura das 10h costuma ter spread largo em opções de varejo; aguarde 10–15 min para precificação estabilizar.',
      });

      // CPI EUA (aprox. dia 13)
      const cpi = nearestBizDayIso(year, m0, 13);
      events.push({
        id: `cpi-${cpi}`,
        date: cpi,
        title: 'CPI EUA (Inflação ao Consumidor)',
        category: 'macro',
        impact: 'alto',
        region: 'EUA',
        timeBrt: '09h30 / 10h30 BRT',
        affectedSectors: ['ETFs', 'Tech & Serviços', 'Financeiro & Bancos'],
        optionsEffect:
          'Impacta Treasuries e apetite global a risco, elevando a volatilidade implícita de BOVA11 e IVVB11.',
        actionTip:
          'Bom catalisador para estruturas compradas de volatilidade (Straddle/Strangle) quando a IV está barata.',
      });
    }
  }

  // 4. Janelas de Balanços Trimestrais B3
  for (const ew of EARNINGS_WINDOWS) {
    const y = Number(ew.date.slice(0, 4));
    if (!years.includes(y)) continue;
    events.push({
      id: `balancos-${ew.date}`,
      date: ew.date,
      title: ew.title,
      category: 'corporativo',
      impact: 'alto',
      region: 'B3',
      timeBrt: 'Após fechamento',
      affectedSectors: ['Financeiro & Bancos', 'Petróleo & Gás', 'Mineração & Siderurgia', 'Varejo'],
      optionsEffect:
        'Forte expansão de IV antes dos resultados seguida de IV Crush imediato após divulgação — mesmo acertando a direção, uma opção cara pode perder valor.',
      actionTip:
        'Cadastre abaixo a data exata do balanço ou data-com de dividendos do seu ativo favorito.',
    });
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}
