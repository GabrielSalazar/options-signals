import type { Signal } from '@/types/signals';
import { thirdFridayIso, todayIsoLocal, diffDaysIso } from '@/lib/calendario-eventos';

const CALL_MONTH_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'] as const;
const PUT_MONTH_LETTERS = ['M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'] as const;

export function getNormalizedScore(s: Pick<Signal, 'score' | 'score_ponderado'>): number {
  const raw = s.score_ponderado ?? ((s.score ?? 0) * 10);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function nextMonthlyB3Expiry(refIso: string): { iso: string; month: number; year: number; dte: number } {
  const [y, m] = refIso.split('-').map(Number);
  let year = y || 2026;
  let month0 = (m || 12) - 1;

  for (let i = 0; i < 3; i += 1) {
    const expIso = thirdFridayIso(year, month0);
    const diff = diffDaysIso(refIso, expIso);
    if (diff >= 10) {
      return { iso: expIso, month: month0 + 1, year, dte: Math.max(10, Math.round((diff * 5) / 7)) };
    }
    month0 += 1;
    if (month0 > 11) {
      month0 = 0;
      year += 1;
    }
  }
  const fallback = thirdFridayIso(year, month0);
  return { iso: fallback, month: month0 + 1, year, dte: 21 };
}

function makeB3OptionCode(ticker: string, tipo: 'CALL' | 'PUT', month1: number, strike: number): string {
  const root = ticker.slice(0, 4).toUpperCase();
  const letters = tipo === 'CALL' ? CALL_MONTH_LETTERS : PUT_MONTH_LETTERS;
  const letter = letters[(month1 - 1 + 12) % 12];
  const kStr = String(Math.round(strike * 10)).slice(0, 3);
  return `${root}${letter}${kStr}`;
}

export function getDemoSignals(limit?: number): Signal[] {
  const refIso = todayIsoLocal();
  const exp = nextMonthlyB3Expiry(refIso);

  const all: Signal[] = [
    {
      ticker: 'PETR4', nome: 'Petrobras PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
      preco_acao: 37.50, ticker_opcao: makeB3OptionCode('PETR4', 'CALL', exp.month, 39.38),
      moneyness: 'OTM', strike_ref: 39.38, dist_otm_pct: 5, hv_20d: 32.5, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.45, preco_tela: 0.43, entrada_min: 0.40, entrada_max: 0.50,
      alvo1: 0.56, alvo2: 1.13, alvo_final: 2.25, stop: 0.26, rr_alvo1: 0.8, rr_alvo2: 1.51,
      rr_final: 3.96, score: 8, score_ponderado: 82, stoch_k: 22.5, rsi: 32.1, vol_ratio: 1.8,
      gatilhos: ['Estocástico: cruzamento altista em sobrevenda', 'RSI sobrevenda: 32.1', 'Preço em suporte 20D: R$36.50', 'EMA9 cruzou acima EMA21'],
    },
    {
      ticker: 'VALE3', nome: 'Vale', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
      preco_acao: 58.12, ticker_opcao: makeB3OptionCode('VALE3', 'PUT', exp.month, 55.20),
      moneyness: 'OTM', strike_ref: 55.20, dist_otm_pct: 5, hv_20d: 28.2, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.38, preco_tela: 0.36, entrada_min: 0.34, entrada_max: 0.42,
      alvo1: 0.47, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.68, rr_alvo2: 1.92,
      rr_final: 3.93, score: 7, score_ponderado: 74, stoch_k: 78.5, rsi: 68.3, vol_ratio: 1.6,
      gatilhos: ['Estocástico: cruzamento baixista em sobrecompra', 'RSI sobrecompra: 68.3', 'Preço em resistência 20D'],
    },
    {
      ticker: 'MGLU3', nome: 'Magazine Luiza', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
      preco_acao: 9.85, ticker_opcao: makeB3OptionCode('MGLU3', 'CALL', exp.month, 10.95),
      moneyness: 'OTM', strike_ref: 10.95, dist_otm_pct: 11, hv_20d: 42.1, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.32, preco_tela: 0.31, entrada_min: 0.29, entrada_max: 0.35,
      alvo1: 0.40, alvo2: 0.80, alvo_final: 1.60, stop: 0.19, rr_alvo1: 0.91, rr_alvo2: 2.27,
      rr_final: 4.82, score: 9, score_ponderado: 88, stoch_k: 18.2, rsi: 28.9, vol_ratio: 2.1,
      gatilhos: ['Estocástico: cruzamento altista em sobrevenda', 'RSI sobrevenda: 28.9', 'Volume 2.1x acima da média', 'Divergência altista RSI'],
    },
    {
      ticker: 'ITUB4', nome: 'Itaú Unibanco PN', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
      preco_acao: 33.45, ticker_opcao: makeB3OptionCode('ITUB4', 'CALL', exp.month, 35.10),
      moneyness: 'OTM', strike_ref: 35.10, dist_otm_pct: 5, hv_20d: 22.8, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.38, preco_tela: null, entrada_min: 0.34, entrada_max: 0.42,
      alvo1: 0.48, alvo2: 0.95, alvo_final: 1.90, stop: 0.22, rr_alvo1: 0.71, rr_alvo2: 1.68,
      rr_final: 4.18, score: 7, score_ponderado: 73, stoch_k: 25.4, rsi: 34.2, vol_ratio: 1.5,
      gatilhos: ['Estocástico sobrevenda', 'RSI sobrevenda: 34.2', 'Suporte em R$32.80'],
    },
    {
      ticker: 'WEGE3', nome: 'Weg', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
      preco_acao: 52.70, ticker_opcao: makeB3OptionCode('WEGE3', 'PUT', exp.month, 49.90),
      moneyness: 'OTM', strike_ref: 49.90, dist_otm_pct: 5, hv_20d: 19.4, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.55, preco_tela: null, entrada_min: 0.50, entrada_max: 0.60,
      alvo1: 0.69, alvo2: 1.38, alvo_final: 2.75, stop: 0.32, rr_alvo1: 0.76, rr_alvo2: 1.53,
      rr_final: 3.84, score: 6, score_ponderado: 66, stoch_k: 72.1, rsi: 66.8, vol_ratio: 1.4,
      gatilhos: ['RSI sobrecompra: 66.8', 'Resistência histórica R$53.50', 'Volume declinante'],
    },
    {
      ticker: 'ABEV3', nome: 'Ambev', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
      preco_acao: 11.94, ticker_opcao: makeB3OptionCode('ABEV3', 'CALL', exp.month, 12.53),
      moneyness: 'OTM', strike_ref: 12.53, dist_otm_pct: 5, hv_20d: 24.6, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.18, preco_tela: null, entrada_min: 0.16, entrada_max: 0.20,
      alvo1: 0.22, alvo2: 0.45, alvo_final: 0.90, stop: 0.10, rr_alvo1: 0.75, rr_alvo2: 1.81,
      rr_final: 4.50, score: 8, score_ponderado: 78, stoch_k: 19.3, rsi: 30.5, vol_ratio: 1.9,
      gatilhos: ['Estocástico sobrevenda', 'RSI sobrevenda: 30.5', 'Suporte forte R$11.60', 'Candle de reversão'],
    },
    {
      ticker: 'BBAS3', nome: 'Banco do Brasil', tipo_sinal: 'CALL', direcao: 'COMPRA DE CALL',
      preco_acao: 28.72, ticker_opcao: makeB3OptionCode('BBAS3', 'CALL', exp.month, 30.15),
      moneyness: 'OTM', strike_ref: 30.15, dist_otm_pct: 5, hv_20d: 26.3, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.29, preco_tela: null, entrada_min: 0.26, entrada_max: 0.32,
      alvo1: 0.36, alvo2: 0.72, alvo_final: 1.45, stop: 0.17, rr_alvo1: 0.67, rr_alvo2: 1.53,
      rr_final: 3.94, score: 7, score_ponderado: 72, stoch_k: 28.1, rsi: 35.7, vol_ratio: 1.7,
      gatilhos: ['RSI sobrevenda', 'Cruzamento de médias EMA21/EMA50', 'Suporte em R$27.90'],
    },
    {
      ticker: 'EGIE3', nome: 'Engie Brasil', tipo_sinal: 'PUT', direcao: 'COMPRA DE PUT',
      preco_acao: 47.20, ticker_opcao: makeB3OptionCode('EGIE3', 'PUT', exp.month, 44.80),
      moneyness: 'OTM', strike_ref: 44.80, dist_otm_pct: 5, hv_20d: 16.2, dte: exp.dte,
      mes_venc: exp.month, ano_venc: exp.year, vencimento_data: exp.iso, tipo_vencimento: 'MENSAL',
      premio_est: 0.42, preco_tela: null, entrada_min: 0.38, entrada_max: 0.46,
      alvo1: 0.52, alvo2: 1.05, alvo_final: 2.10, stop: 0.25, rr_alvo1: 0.71, rr_alvo2: 1.68,
      rr_final: 4.20, score: 6, score_ponderado: 64, stoch_k: 75.8, rsi: 70.2, vol_ratio: 1.3,
      gatilhos: ['RSI sobrecompra: 70.2', 'Topo duplo no gráfico diário', 'Divergência baixista MACD'],
    },
  ];

  return limit != null ? all.slice(0, limit) : all;
}
