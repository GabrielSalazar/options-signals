import type { ComponentProps } from 'react';
import type { StrategyExampleChart } from '@/components/StrategyExampleChart';

export type GuideCategoryId =
  | 'puras'
  | 'com_acao'
  | 'spreads'
  | 'volatilidade'
  | 'complexas'
  | 'razao'
  | 'borboletas'
  | 'hibridas'
  | 'direcionais_vol'
  | 'sinteticas';

export type GuideBias = 'alta' | 'baixa' | 'neutro' | 'renda' | 'hedge';
export type GuideFlow = 'Débito (Pagando)' | 'Crédito (Recebendo)' | 'Misto' | 'Travado';

export interface StrategyGuideItem {
  chartId: ComponentProps<typeof StrategyExampleChart>['id'];
  name: string;
  subtitle: string;
  category: GuideCategoryId;
  bias: GuideBias;
  flow: GuideFlow;
  risk?: boolean;
  description: string;
  example: string;
  s0: number;
  strikes: number[];
}

export const GUIDE_CATEGORIES: { id: GuideCategoryId; label: string }[] = [
  { id: 'puras', label: 'Posições Puras' },
  { id: 'com_acao', label: 'Com Ação (Stock)' },
  { id: 'spreads', label: 'Spreads (Travas)' },
  { id: 'volatilidade', label: 'Volatilidade' },
  { id: 'complexas', label: 'Complexas' },
  { id: 'razao', label: 'Razão / Backspread' },
  { id: 'borboletas', label: 'Borboletas & Condores' },
  { id: 'hibridas', label: 'Crédito & Híbridas' },
  { id: 'direcionais_vol', label: 'Direcionais (Vol)' },
  { id: 'sinteticas', label: 'Sintéticas / Arbitragem' },
];

export const STRATEGY_GUIDE_ITEMS: StrategyGuideItem[] = [
  // Posições Puras
  {
    chartId: 'longCall',
    name: 'Long Call',
    subtitle: 'Compra de Call',
    category: 'puras',
    bias: 'alta',
    flow: 'Débito (Pagando)',
    description:
      'Aposta direcional de alta. Risco limitado ao prêmio pago pela opção, com potencial de ganho ilimitado caso o ativo suba.',
    example:
      'Comprar Call de PETR4 strike R$35,00 quando a ação está R$34,00, esperando uma forte alta após o resultado trimestral.',
    s0: 34,
    strikes: [35],
  },
  {
    chartId: 'shortCall',
    name: 'Short Call',
    subtitle: 'Venda de Call',
    category: 'puras',
    bias: 'neutro',
    flow: 'Crédito (Recebendo)',
    risk: true,
    description:
      'Gera renda acreditando na lateralização ou queda do ativo. Carrega risco ilimitado se o ativo subir fortemente.',
    example:
      'Vender Call de VALE3 strike R$70,00 (recebendo taxa), apostando que a ação não terá forças para ultrapassar esse valor.',
    s0: 68,
    strikes: [70],
  },
  {
    chartId: 'longPut',
    name: 'Long Put',
    subtitle: 'Compra de Put',
    category: 'puras',
    bias: 'baixa',
    flow: 'Débito (Pagando)',
    description:
      'Aposta direcional de baixa. Risco limitado ao prêmio pago, lucrando com a desvalorização do ativo.',
    example:
      'Comprar Put de BOVA11 strike R$130,00 apostando em uma queda forte do Ibovespa devido a uma crise macroeconômica.',
    s0: 131,
    strikes: [130],
  },
  {
    chartId: 'shortPut',
    name: 'Short Put',
    subtitle: 'Venda de Put',
    category: 'puras',
    bias: 'alta',
    flow: 'Crédito (Recebendo)',
    description:
      'Gera renda ou serve para comprar o ativo mais barato. Lucra com estabilidade ou alta, mas assume a obrigação de comprar o ativo se cair.',
    example:
      'Vender Put de ITUB4 strike R$30,00 quando ela está R$32,00. Se cair abaixo de R$30, compra o papel com desconto; se subir, embolsa o prêmio.',
    s0: 32,
    strikes: [30],
  },

  // Com Ação (Stock)
  {
    chartId: 'coveredCall',
    name: 'Covered Call',
    subtitle: 'Venda Coberta',
    category: 'com_acao',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Rentabiliza uma carteira de ações através da venda de Calls. Protege levemente contra quedas, mas limita o ganho máximo na alta.',
    example:
      'Ter 1.000 ações BBAS3 a R$28,00 e vender 1.000 Calls strike R$30,00. Recebe taxa, mas se subir a R$35,00 entrega a R$30,00.',
    s0: 28,
    strikes: [30],
  },
  {
    chartId: 'protectivePut',
    name: 'Protective Put',
    subtitle: 'Put Protetora',
    category: 'com_acao',
    bias: 'hedge',
    flow: 'Débito (Pagando)',
    description:
      'Funciona como um seguro para quem possui a ação. Limita o risco de baixa preservando o potencial de alta, ao custo do prêmio da opção.',
    example:
      'Comprar WEGE3 a R$50,00 e comprar a Put de strike R$48,00 junto. Se cair para R$30,00, você tem o direito garantido de sair a R$48,00.',
    s0: 50,
    strikes: [48],
  },

  // Spreads (Travas)
  {
    chartId: 'bullCall',
    name: 'Bull Call Spread',
    subtitle: 'Trava de Alta com Call',
    category: 'spreads',
    bias: 'alta',
    flow: 'Débito (Pagando)',
    description:
      'Aposta direcional de alta com risco limitado. Compra-se uma Call mais próxima do dinheiro e vende-se uma Call mais OTM para reduzir o custo.',
    example:
      'BBDC4 a R$14,00. Compra Call R$14,00 e vende Call R$15,00. Mais barata que a compra seca, mirando alvo até R$15,00.',
    s0: 14,
    strikes: [14, 15],
  },
  {
    chartId: 'bearPut',
    name: 'Bear Put Spread',
    subtitle: 'Trava de Baixa com Put',
    category: 'spreads',
    bias: 'baixa',
    flow: 'Débito (Pagando)',
    description:
      'Aposta direcional de baixa. Compra-se uma Put e vende-se uma Put com strike menor, reduzindo o custo e limitando o lucro máximo.',
    example:
      'B3SA3 a R$11,00. Compra Put R$11,00 e vende Put R$10,00. Paga menos apostando no recuo até R$10,00.',
    s0: 11,
    strikes: [10, 11],
  },
  {
    chartId: 'bullPutSpread',
    name: 'Bull Put Spread',
    subtitle: 'Trava de Alta com Put',
    category: 'spreads',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Trava de alta recebendo crédito. Aposta que o ativo não cairá abaixo do strike vendido — lucra com alta, estabilidade ou leve queda.',
    example:
      'RENT3 a R$40,00. Vende Put R$38,00 e compra Put R$36,00. Lucro máximo se não fechar abaixo de R$38,00.',
    s0: 40,
    strikes: [36, 38],
  },
  {
    chartId: 'bearCallSpread',
    name: 'Bear Call Spread',
    subtitle: 'Trava de Baixa com Call',
    category: 'spreads',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Trava de baixa recebendo crédito. Aposta que o ativo não subirá acima do strike vendido — lucra com baixa, estabilidade ou leve alta.',
    example:
      'ABEV3 a R$12,00. Vende Call R$13,00 e compra Call R$14,00. Fica com o prêmio se o ativo não passar de R$13,00.',
    s0: 12,
    strikes: [13, 14],
  },

  // Volatilidade
  {
    chartId: 'straddle',
    name: 'Long Straddle',
    subtitle: 'Straddle Comprado',
    category: 'volatilidade',
    bias: 'neutro',
    flow: 'Débito (Pagando)',
    description:
      'Compra de volatilidade: compra Call e Put no mesmo strike. Lucra se o ativo se mover fortemente para qualquer direção.',
    example:
      'Prévia de balanço em PETR4. Compra Call R$36 e Put R$36 — ganha com movimento explosivo para R$40 ou R$32.',
    s0: 36,
    strikes: [36],
  },
  {
    chartId: 'strangle',
    name: 'Long Strangle',
    subtitle: 'Strangle Comprado',
    category: 'volatilidade',
    bias: 'neutro',
    flow: 'Débito (Pagando)',
    description:
      'Semelhante ao Straddle Comprado usando opções OTM. Mais barato de montar, porém exige movimento mais expressivo para lucrar.',
    example:
      'PETR4 a R$35,00. Compra Call R$37 e Put R$33, mirando rompimento forte para qualquer lado.',
    s0: 35,
    strikes: [33, 37],
  },
  {
    chartId: 'shortStraddle',
    name: 'Short Straddle',
    subtitle: 'Straddle Vendido',
    category: 'volatilidade',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    risk: true,
    description:
      'Aposta na lateralização e queda de volatilidade. Vende Call e Put no mesmo strike; renda alta com risco ilimitado em rompimentos.',
    example:
      'MGLU3 parada em R$4,50. Vende Call e Put R$4,50 para capturar o derretimento do Theta no miolo.',
    s0: 4.5,
    strikes: [4.5],
  },
  {
    chartId: 'shortStrangle',
    name: 'Short Strangle',
    subtitle: 'Strangle Vendido',
    category: 'volatilidade',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    risk: true,
    description:
      'Aposta na lateralização com margem de segurança maior que o Straddle (opções OTM). Recebe menos prêmio, mas tolera mais oscilação.',
    example:
      'BOVA11 a R$130. Vende Call R$135 e Put R$125 — lucra se o índice permanecer nessa faixa até o vencimento.',
    s0: 130,
    strikes: [125, 135],
  },
  {
    chartId: 'butterflyCall',
    name: 'Butterfly Spread',
    subtitle: 'Borboleta com Call',
    category: 'volatilidade',
    bias: 'neutro',
    flow: 'Débito (Pagando)',
    description:
      'Aposta em alvo específico e estabilidade. Lucro máximo se o ativo expirar exatamente no strike central (venda de 2 opções).',
    example:
      'VALE3 a R$60,00. Compra Call R$58, vende 2× Call R$60 e compra Call R$62 — ganho explosivo se estacionar em R$60.',
    s0: 60,
    strikes: [58, 60, 62],
  },

  // Complexas
  {
    chartId: 'ironCondor',
    name: 'Iron Condor',
    subtitle: 'Condor de Ferro',
    category: 'complexas',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Estratégia não-direcional de venda de volatilidade formada por Bull Put Spread + Bear Call Spread (4 pernas OTM). Risco e ganho definidos.',
    example:
      'BOVA11 entre R$125 e R$135. Monta Bull Put R$120/125 e Bear Call R$135/140 — lucro máximo dentro da faixa central.',
    s0: 130,
    strikes: [120, 125, 135, 140],
  },

  // Razão / Backspread
  {
    chartId: 'callRatioBackspread',
    name: 'Call Ratio Backspread',
    subtitle: 'Backspread de Call (1×2)',
    category: 'razao',
    bias: 'alta',
    flow: 'Crédito (Recebendo)',
    description:
      'Vende 1 Call e compra 2 Calls acima (geralmente por crédito). Viés de alta forte + long vol; ganho ilimitado na alta.',
    example:
      'PETR4 a R$36 — vende 1 Call R$36 e compra 2 Calls R$40 por crédito, mirando alta explosiva pós-balanço.',
    s0: 36,
    strikes: [36, 40],
  },
  {
    chartId: 'putRatioBackspread',
    name: 'Put Ratio Backspread',
    subtitle: 'Backspread de Put (1×2)',
    category: 'razao',
    bias: 'baixa',
    flow: 'Crédito (Recebendo)',
    description:
      'Compra 2 Puts e vende 1 Put acima. Baixa forte + long vol; grande lucro em quedas acentuadas.',
    example:
      'VALE3 a R$58 — compra 2 Puts R$54 e vende 1 Put R$58 (crédito), apostando em queda forte com proteção se subir.',
    s0: 58,
    strikes: [54, 58],
  },
  {
    chartId: 'callFrontRatioSpread',
    name: 'Call Front Ratio Spread',
    subtitle: 'Front Ratio de Call (1×2)',
    category: 'razao',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    risk: true,
    description:
      'Compra 1 Call e vende 2 Calls acima. Neutro/leve alta, short vol; carrega risco ilimitado na alta (Call descoberta).',
    example:
      'ABEV3 a R$12 — compra 1 Call R$12 e vende 2 Calls R$13 recebendo prêmio; lucro máximo em R$13.',
    s0: 12,
    strikes: [12, 13],
  },
  {
    chartId: 'putFrontRatioSpread',
    name: 'Put Front Ratio Spread',
    subtitle: 'Front Ratio de Put (1×2)',
    category: 'razao',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    risk: true,
    description:
      'Compra 1 Put e vende 2 Puts abaixo. Neutro/leve baixa, short vol; risco elevado se o ativo cair fortemente.',
    example:
      'BBDC4 a R$14 — compra 1 Put R$14 e vende 2 Puts R$13 (crédito); ganho máximo se fechar nos R$13.',
    s0: 14,
    strikes: [13, 14],
  },

  // Borboletas & Condores Avançados
  {
    chartId: 'ironButterfly',
    name: 'Iron Butterfly',
    subtitle: 'Borboleta de Ferro',
    category: 'borboletas',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Vende Straddle ATM e compra as asas (Put OTM + Call OTM). Neutro, short vol com risco travado e lucro máximo no miolo.',
    example:
      'VALE3 a R$60 — vende Call e Put R$60 e compra Put R$56 + Call R$64. Lucro máximo se expirar nos R$60.',
    s0: 60,
    strikes: [56, 60, 64],
  },
  {
    chartId: 'longCondor',
    name: 'Long Call Condor',
    subtitle: 'Condor de Call',
    category: 'borboletas',
    bias: 'neutro',
    flow: 'Débito (Pagando)',
    description:
      'Compra as pontas e vende o miolo (mesmo tipo). Lucro num intervalo mais amplo que a borboleta; risco limitado ao débito.',
    example:
      'BOVA11 a R$130 — compra Call R$120, vende R$127 e R$133, compra R$140. Lucra entre R$127 e R$133.',
    s0: 130,
    strikes: [120, 127, 133, 140],
  },
  {
    chartId: 'brokenWingButterfly',
    name: 'Broken Wing Butterfly',
    subtitle: 'Borboleta Asa Quebrada',
    category: 'borboletas',
    bias: 'neutro',
    flow: 'Misto',
    description:
      'Borboleta com asas de larguras diferentes (pula um strike); pode zerar o risco de um lado quando montada por crédito.',
    example:
      'PETR4 a R$36 — compra Call R$36, vende 2× Call R$38 e compra Call R$42 (asa direita mais larga), anulando o risco de baixa.',
    s0: 36,
    strikes: [36, 38, 42],
  },

  // Crédito & Híbridas
  {
    chartId: 'jadeLizard',
    name: 'Jade Lizard',
    subtitle: 'Put Vendida + Bear Call Spread',
    category: 'hibridas',
    bias: 'renda',
    flow: 'Crédito (Recebendo)',
    description:
      'Put OTM vendida + trava de baixa com Call. Neutro/alta, short vol; sem risco na alta se o crédito ≥ largura da trava.',
    example:
      'MGLU3 a R$4,50 — vende Put R$4,00 e Call spread R$5,00/R$5,50; se o crédito cobrir R$0,50, não há risco na alta.',
    s0: 4.5,
    strikes: [4, 5, 5.5],
  },
  {
    chartId: 'collar',
    name: 'Collar',
    subtitle: 'Colar (Ação + Put + Call)',
    category: 'hibridas',
    bias: 'hedge',
    flow: 'Misto',
    description:
      'Ação + Put protetora + Call vendida. Trava a posição numa banda (piso e teto), reduzindo ou zerando o custo do seguro.',
    example:
      'ITUB4 a R$32 — tem a ação, compra Put R$30 (piso) e vende Call R$34 (teto) para financiar a proteção.',
    s0: 32,
    strikes: [30, 34],
  },
  {
    chartId: 'seagull',
    name: 'Seagull',
    subtitle: 'Gaivota Altista',
    category: 'hibridas',
    bias: 'alta',
    flow: 'Misto',
    description:
      'Trava de alta com Call financiada pela venda de uma Put OTM. Aposta direcional de alta com baixo desembolso inicial.',
    example:
      'PETR4 a R$36 — compra Call spread R$36/R$40 financiado pela venda da Put R$32.',
    s0: 36,
    strikes: [32, 36, 40],
  },
  {
    chartId: 'riskReversal',
    name: 'Risk Reversal',
    subtitle: 'Combo (Put Vendida + Call Comprada)',
    category: 'hibridas',
    bias: 'alta',
    flow: 'Misto',
    description:
      'Vende Put OTM e compra Call OTM. Posição direcional sintética explorando o skew de volatilidade quase sem custo.',
    example:
      'VALE3 a R$58 — vende Put R$54 e compra Call R$62, montando exposição altista quase sem desembolso.',
    s0: 58,
    strikes: [54, 62],
  },
  {
    chartId: 'fence',
    name: 'Fence',
    subtitle: 'Cerca (Collar Financiado)',
    category: 'hibridas',
    bias: 'hedge',
    flow: 'Misto',
    risk: true,
    description:
      'Ação + trava de baixa com Put (compra Put OTM, vende Put mais OTM) + venda de Call OTM. Reduz ou zera o custo do hedge mantendo proteção parcial na queda.',
    example:
      'PETR4 a R$37 — compra Put R$35, vende Put R$32 e vende Call R$40 para financiar a proteção da carteira.',
    s0: 37,
    strikes: [32, 35, 40],
  },

  // Direcionais (Vol)
  {
    chartId: 'strap',
    name: 'Strap',
    subtitle: '2 Calls + 1 Put ATM',
    category: 'direcionais_vol',
    bias: 'alta',
    flow: 'Débito (Pagando)',
    description:
      'Compra 2 Calls e 1 Put no mesmo strike. Long volatilidade com viés de alta e ganho assimétrico para cima.',
    example:
      'BBAS3 a R$28 (pré-balanço) — compra 2 Calls R$28 e 1 Put R$28 apostando em movimento forte com viés altista.',
    s0: 28,
    strikes: [28],
  },
  {
    chartId: 'strip',
    name: 'Strip',
    subtitle: '1 Call + 2 Puts ATM',
    category: 'direcionais_vol',
    bias: 'baixa',
    flow: 'Débito (Pagando)',
    description:
      'Compra 2 Puts e 1 Call no mesmo strike. Long volatilidade com viés de baixa e ganho assimétrico para baixo.',
    example:
      'BOVA11 a R$130 (cenário de risco) — compra 2 Puts R$130 e 1 Call R$130 buscando queda forte sem abrir mão de alta.',
    s0: 130,
    strikes: [130],
  },

  // Sintéticas / Arbitragem
  {
    chartId: 'boxSpread',
    name: 'Box Spread',
    subtitle: 'Caixa (Arbitragem)',
    category: 'sinteticas',
    bias: 'neutro',
    flow: 'Travado',
    description:
      'Bull Call Spread + Bear Put Spread nos mesmos strikes. Renda fixa sintética com payoff travado igual à diferença entre strikes.',
    example:
      'BOVA11 — Bull Call R$125/135 + Bear Put R$125/135; payoff travado em R$10 equivalente a taxa pré-fixada.',
    s0: 130,
    strikes: [125, 135],
  },
  {
    chartId: 'conversion',
    name: 'Conversion',
    subtitle: 'Conversão',
    category: 'sinteticas',
    bias: 'neutro',
    flow: 'Travado',
    description:
      'Ação + Put comprada + Call vendida no mesmo strike. Captura desvios na paridade Put-Call sem risco direcional.',
    example:
      'PETR4 a R$36 — compra ação, compra Put R$36 e vende Call R$36 travando o resultado.',
    s0: 36,
    strikes: [36],
  },
  {
    chartId: 'reversal',
    name: 'Reversal',
    subtitle: 'Reversão',
    category: 'sinteticas',
    bias: 'neutro',
    flow: 'Travado',
    description:
      'Inverso da Conversão (vende ação + vende Put + compra Call no mesmo strike), capturando desvio de paridade no sentido oposto.',
    example:
      'VALE3 a R$58 — vende ação, vende Put R$58 e compra Call R$58.',
    s0: 58,
    strikes: [58],
  },
  {
    chartId: 'syntheticLong',
    name: 'Synthetic Long',
    subtitle: 'Sintético Comprado',
    category: 'sinteticas',
    bias: 'alta',
    flow: 'Misto',
    description:
      'Compra Call + vende Put no mesmo strike. Replica o comportamento linear da ação utilizando menos capital.',
    example:
      'ITUB4 a R$32 — compra Call R$32 e vende Put R$32, replicando a compra do papel.',
    s0: 32,
    strikes: [32],
  },
  {
    chartId: 'syntheticShort',
    name: 'Synthetic Short',
    subtitle: 'Sintético Vendido',
    category: 'sinteticas',
    bias: 'baixa',
    flow: 'Misto',
    risk: true,
    description:
      'Vende Call + compra Put no mesmo strike. Replica a venda a descoberto da ação com risco ilimitado na alta.',
    example:
      'ABEV3 a R$12 — vende Call R$12 e compra Put R$12 para lucrar na queda.',
    s0: 12,
    strikes: [12],
  },
];
