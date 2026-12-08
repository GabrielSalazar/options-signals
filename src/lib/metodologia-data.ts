/**
 * Catálogo estruturado e 100% fiel à lógica atual do motor B3 Option Signals
 * (core_engine.py, scoring.py, indicators.py, moneyness.py, risk_profiles.py).
 */

export type TriggerDirection = 'CALL' | 'PUT';
export type TriggerFamily = 'OSCILADOR' | 'MOMENTUM' | 'TENDENCIA' | 'ESTRUTURA' | 'LIQUIDEZ';
export type TriggerLayer = 'principal' | 'v2' | 'puck' | 'v3';

export interface PipelineStage {
  step: string;
  title: string;
  tag: string;
  summary: string;
  details: string[];
  output: string;
}

export interface IndicatorSpec {
  name: string;
  family: 'Tendência' | 'Osciladores' | 'Momentum & Fluxo' | 'Estrutura & Preço' | 'Volatilidade & Opções';
  params: string;
  measures: string;
  feeds: string;
}

export interface TriggerSpec {
  id: string;
  direction: TriggerDirection;
  points: number;
  family: TriggerFamily;
  layer: TriggerLayer;
  label: string;
  condition: string;
  rationale: string;
}

export interface ScoreWeight {
  criterion: string;
  maxPoints: number;
  rule: string;
}

export interface TechnicalVeto {
  id: string;
  condition: string;
  effect: string;
  rationale: string;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    step: '01',
    title: 'Universo B3 & Cooldown Anti-Overtrading',
    tag: 'Pré-filtro',
    summary:
      'Seleciona os ativos líquidos da B3 (ações e ETFs como PETR4, VALE3, BOVA11, MGLU3) e verifica se já houve sinal recente no mesmo papel.',
    details: [
      'Bloqueia reentrada no mesmo ticker por 3 dias úteis após um sinal emitido.',
      'Filtra papéis com volume médio diário abaixo de 1.000.000 (evita spreads destrutivos em opções ilíquidas).',
    ],
    output: 'Ativos elegíveis para análise técnica',
  },
  {
    step: '02',
    title: 'Ingestão OHLCV (6 meses) com Fallback Resiliente',
    tag: 'Dados de mercado',
    summary:
      'Baixa ~126 pregões diários (abertura, máxima, mínima, fechamento e volume) com cache para garantir estabilidade e velocidade.',
    details: [
      'Ordem de fontes: brapi.dev (primária) → yfinance ({TICKER}.SA) → Yahoo Finance HTTP direto.',
      'Janela mínima de 60 a 126 pregões para alimentar EMA200, HV 20D/60D e zonas de demanda de 60 dias.',
    ],
    output: 'Série histórica OHLCV validada',
  },
  {
    step: '03',
    title: 'Cálculo Vetorial de 35 Indicadores & 5 Engines de Confluência',
    tag: 'Motor de indicadores',
    summary:
      'Calcula em uma passagem todos os 35 indicadores de tendência, momentum, reversão, fluxo institucional e volatilidade, consolidando-os em 5 engines normalizadas (0–100).',
    details: [
      'Tendência: EMA 9/21/50/200, SuperTrend, ADX(14), Ichimoku Cloud, Aroon(25), Parabolic SAR e Regressão Linear 20D.',
      'Momentum & Reversão: Estocástico (14,3), RSI(14), Stoch RSI, Williams %R, CCI(20), MACD + Divergência MACD, TSI, PPO e Pivot Points (S1/S2/R1/R2).',
      'Fluxo & Volatilidade: MFI(14), OBV, CMF(20) + Z-Fluxo, A/D Line, Donchian 20D, HC (PUCK), VWAP 20D, Bollinger, Keltner/Squeeze, ATR(14), IV Percentile e IV–HV Spread.',
      'Confluência Adaptativa: pondera as 5 engines conforme a estratégia (Momentum, Reversão ou Explosão) e calcula EV, IV Skew, Term Structure e Liquidity Score.',
    ],
    output: 'Matriz completa de indicadores + Confluência (0–100)',
  },
  {
    step: '04',
    title: 'Avaliação Paralela de Gatilhos (CALL vs PUT)',
    tag: '54 gatilhos',
    summary:
      'Avalia simultaneamente 27 gatilhos de alta (G1–G28) e 27 gatilhos de baixa (B1–B28), divididos em 5 famílias independentes.',
    details: [
      'Camada Principal (G1–G11 / B1–B11): gatilhos âncora de reversão, tendência, estrutura e liquidez.',
      'Matriz v2 (G12–G19 / B12–B19), PUCK Institucional (G20–G22 / B20–B22) e Cobertura v3 (G24–G28 / B24–B28): monitorados em modo shadow ou ativo via configuração, registrando telemetria completa.',
    ],
    output: 'Lista de gatilhos disparados e pontos por família',
  },
  {
    step: '05',
    title: 'Teto por Família, Vetos Técnicos & Filtro de IV',
    tag: 'Qualidade & Confluência',
    summary:
      'Impede dupla contagem de indicadores correlacionados, checa vetos de mercado lateral/contra-tendência e avalia se a volatilidade está cara.',
    details: [
      'Teto por família (Camada 2.1): OSCILADOR ≤ 4, MOMENTUM ≤ 4, TENDENCIA ≤ 4, ESTRUTURA ≤ 4, LIQUIDEZ ≤ 3.',
      'Vetos técnicos: ADX < 15 (lateral), SuperTrend contra, Bollinger aberto no meio (%B 0,35–0,65) e preço contra EMA200.',
      'Filtro de IV Rank: banda ideal 10–70; acima de 80 bloqueia compra a seco (risco de IV crush).',
    ],
    output: 'Direção vencedora (CALL/PUT) + Setup (REVERSÃO / CONTINUAÇÃO / HÍBRIDO)',
  },
  {
    step: '06',
    title: 'Grade Real B3, Multi-vencimentos & Moneyness',
    tag: 'opcoes.net.br',
    summary:
      'Consulta a cadeia real de opções da B3 para os próximos vencimentos (2 semanais W1–W5 + 3 mensais) e seleciona o contrato ideal por moneyness.',
    details: [
      'Modos ITM (Δ ~0,72), ATM (Δ ~0,50) e OTM (Δ ~0,30) com seleção guiada por |delta| real e fallback determinístico por distância % do spot.',
      'Captura série real B3 (ex.: PETRE385), strike real, último prêmio de tela, negócios, OI e spread bid-ask quando disponíveis.',
    ],
    output: 'Contrato real B3 selecionado para cada vencimento',
  },
  {
    step: '07',
    title: 'Black-Scholes (252 DU), Gregas & Score 0–100',
    tag: 'Precificação Quant',
    summary:
      'Calcula prêmio teórico, IV implícita (quando há preço de tela), Delta, Gamma, Theta, Vega, POP estimada e o Score Ponderado final (0–100).',
    details: [
      'Score Ponderado combina faixa de prêmio (12), DTE (8), |Delta| (10), Tendência (20), MACD (18), RSI (14), Estocástico (9), ADX (5), Volume (8) e bônus Bollinger/VWAP/Squeeze (+14), capado em 100.',
      'Emite sinal operacional quando o score atinge o limiar mínimo configurado.',
    ],
    output: 'Score 0–100, Gregas completas e POP estimada',
  },
  {
    step: '08',
    title: 'Plano Operacional, Perfis de Risco & Card no Scanner',
    tag: 'Entrega Final',
    summary:
      'Monta a zona de entrada, alvos parciais/finais, stop, relação Risco/Retorno e classifica nos perfis Conservador, Moderado e Agressivo.',
    details: [
      'Zona de entrada (±3,5% sobre o prêmio), Alvo 1 (parcial 50%), Alvo 2, Alvo Final e Stop calibrados por moneyness (OTM/ATM/ITM).',
      'Renderiza o Card completo no Scanner (com comparação de vencimentos e painel inspetor), persiste no Supabase e envia alerta no Telegram.',
    ],
    output: 'Card Operacional pronto para execução ou simulação em /montagem',
  },
];

export const INDICATORS_CATALOG: IndicatorSpec[] = [
  // Tendência
  {
    name: 'EMA 9 / 21 / 50 / 200',
    family: 'Tendência',
    params: '9, 21, 50 e 200 períodos',
    measures: 'Direção e alinhamento da tendência do curto ao longo prazo.',
    feeds: 'G4/B4, G17/B17, G25/B25, G28/B28, EMA200_CONTRA',
  },
  {
    name: 'SuperTrend',
    family: 'Tendência',
    params: 'ATR(10), mult 3.0',
    measures: 'Regime direcional dinâmico ajustado pela volatilidade (bullish +1 / bearish -1).',
    feeds: 'G16/B16, G25/B25, G28/B28, VETO_SUPERTREND',
  },
  {
    name: 'ADX (14)',
    family: 'Tendência',
    params: '14 períodos',
    measures: 'Força da tendência (independente da direção): < 15 indica lateralidade, ≥ 25 tendência forte.',
    feeds: 'G18/B18, G28/B28, VETO_ADX, Score Ponderado',
  },
  {
    name: 'Regressão Linear (Canal 20D)',
    family: 'Tendência',
    params: 'Slope de máximas e mínimas (20 candles)',
    measures: 'Inclinação geométrica contínua do canal de preços.',
    feeds: 'G11/B9',
  },
  {
    name: 'Fundos & Topos Locais (Dow)',
    family: 'Tendência',
    params: 'Janela de pivô ±5 candles',
    measures: 'Sequência de 3 fundos ascendentes ou 3 topos descendentes.',
    feeds: 'G7/B5',
  },
  // Osciladores
  {
    name: 'Estocástico (%K / %D)',
    family: 'Osciladores',
    params: '14 períodos, média %D de 3',
    measures: 'Posição do fechamento no range recente e virada de momentum em sobrevenda (<35) ou sobrecompra (>65).',
    feeds: 'G1/B1, G19/B19, Score Ponderado',
  },
  {
    name: 'RSI (14) & Divergência 5D',
    family: 'Osciladores',
    params: '14 períodos · divergência em 5 barras',
    measures: 'Velocidade e magnitude dos ganhos vs perdas; divergências revelam absorção antes do preço virar.',
    feeds: 'G2/B2, G9/B7, G19/B19, Score Ponderado',
  },
  {
    name: 'CCI (20)',
    family: 'Osciladores',
    params: '20 períodos (±100)',
    measures: 'Desvio estatístico do preço típico em relação à média móvel.',
    feeds: 'G12/B12',
  },
  // Momentum & Fluxo
  {
    name: 'MACD & Histograma',
    family: 'Momentum & Fluxo',
    params: 'EMA 12 / 26 · Signal 9',
    measures: 'Aceleração do impulso direcional e cruzamento de zero.',
    feeds: 'G6/B6, G26/B26, Score Ponderado',
  },
  {
    name: 'MFI (14)',
    family: 'Momentum & Fluxo',
    params: '14 períodos (≤30 / ≥70)',
    measures: 'RSI ponderado por volume financeiro — mede pressão compradora/vendedora com dinheiro real.',
    feeds: 'G13/B13',
  },
  {
    name: 'OBV (On-Balance Volume)',
    family: 'Momentum & Fluxo',
    params: 'Inclinação em 5 candles',
    measures: 'Acumulação ou distribuição institucional contínua pelo volume direcional.',
    feeds: 'G14/B14, G28/B28',
  },
  {
    name: 'CMF (20) & Z-Fluxo',
    family: 'Momentum & Fluxo',
    params: 'Chaikin Money Flow 20D + Z-score',
    measures: 'Fluxo líquido de capital (fechamento dentro do range × volume) e anomalias institucionais.',
    feeds: 'G15/B15, G20/B20, G21/B21, G22/B22, G27/B27',
  },
  {
    name: 'Volume Relativo (Vol Ratio)',
    family: 'Momentum & Fluxo',
    params: 'Volume atual / Média 20D',
    measures: 'Participação acima da média (≥ 1,5×) confirmando interesse institucional.',
    feeds: 'G5/B10, G24/B24, Score Ponderado',
  },
  // Estrutura & Preço
  {
    name: 'Suporte & Resistência 20D',
    family: 'Estrutura & Preço',
    params: 'Mínima/Máxima 20D ± 1×ATR',
    measures: 'Proximidade de zonas imediatas de absorção ou rejeição.',
    feeds: 'G3/B3',
  },
  {
    name: 'Zonas de Demanda / Oferta 60D',
    family: 'Estrutura & Preço',
    params: 'Swing lows/highs em 60D ± 1×ATR',
    measures: 'Regiões históricas onde grandes players defenderam posição.',
    feeds: 'G10/B8',
  },
  {
    name: 'Canal Donchian 20D',
    family: 'Estrutura & Preço',
    params: 'Rompimento de máxima/mínima 20D',
    measures: 'Breakout direcional confirmado com volume acima da média.',
    feeds: 'G24/B24',
  },
  {
    name: 'HC Institucional (PUCK)',
    family: 'Estrutura & Preço',
    params: 'Canal horizontal + Z-Fluxo',
    measures: 'Rompimento ou teste defendido de consolidações institucionais.',
    feeds: 'G20/B20, G22/B22',
  },
  {
    name: 'VWAP 20D',
    family: 'Estrutura & Preço',
    params: 'Preço médio ponderado por volume',
    measures: 'Preço justo institucional do período; defesa ou perda com CMF confirma direção.',
    feeds: 'G27/B27, Score Ponderado',
  },
  // Volatilidade & Opções
  {
    name: 'Bollinger (20, 2) & Bandwidth',
    family: 'Volatilidade & Opções',
    params: 'SMA 20 ± 2σ · %B e BW%',
    measures: 'Extremos estatísticos e compressão de volatilidade pré-expansão (BW < 10%).',
    feeds: 'G8/B11, G19/B19, VETO_BW, Score Ponderado',
  },
  {
    name: 'Canais de Keltner & TTM Squeeze',
    family: 'Volatilidade & Opções',
    params: 'EMA 20 ± 1,5×ATR vs Bollinger',
    measures: 'Detecta quando Bollinger entra dentro do Keltner (squeeze) e dispara na liberação.',
    feeds: 'G26/B26, Score Ponderado',
  },
  {
    name: 'ATR (14)',
    family: 'Volatilidade & Opções',
    params: 'Average True Range 14D',
    measures: 'Volatilidade absoluta em R$ usada para tolerâncias de suporte/resistência e níveis no ativo.',
    feeds: 'G3/B3, G10/B8, Níveis no Ativo (Card)',
  },
  {
    name: 'HV 20D / 60D, IV ATM & IV Rank',
    family: 'Volatilidade & Opções',
    params: 'Log-returns 20/60D + inversão BS',
    measures: 'Compara volatilidade implícita da opção com a realizada para evitar compra de prêmio caro.',
    feeds: 'Filtro de IV (Camada 1.3), Precificação BS',
  },
  {
    name: 'Black-Scholes (252 DU) & Gregas',
    family: 'Volatilidade & Opções',
    params: 'Spot, Strike, DTE/252, IV, Selic',
    measures: 'Calcula prêmio teórico, Delta, Gamma, Theta/dia, Vega e POP estimada.',
    feeds: 'Seleção ITM/ATM/OTM, Score Ponderado, Card & Montagem',
  },
  {
    name: 'Ichimoku Cloud, Aroon (25) & Parabolic SAR',
    family: 'Tendência',
    params: 'Tenkan 9 / Kijun 26 / Senkou 52 · Aroon 25 · SAR (0.02–0.20)',
    measures: 'Confirmação estrutural de tendência, nuvem de equilíbrio e pontos dinâmicos de reversão.',
    feeds: 'Engine Tendência (Confluência 0–100)',
  },
  {
    name: 'Stoch RSI, Williams %R, TSI & PPO',
    family: 'Osciladores',
    params: 'StochRSI(14) · W%R(14) · TSI(25,13) · PPO(12,26,9)',
    measures: 'Osciladores de velocidade e exaustão normalizados para medir impulso real sem viés de preço.',
    feeds: 'Engine Momentum (Confluência 0–100)',
  },
  {
    name: 'Divergência MACD & Pivot Points Clássicos',
    family: 'Estrutura & Preço',
    params: 'Pivôs confirmados 20D · P, R1/R2, S1/S2',
    measures: 'Detecta exaustão de momentum entre pivôs sem look-ahead e níveis objetivos de suporte/resistência.',
    feeds: 'Engine Reversão (Confluência 0–100)',
  },
  {
    name: 'Accumulation/Distribution (A/D Line)',
    family: 'Momentum & Fluxo',
    params: 'CLV × Volume acumulado · Inclinação 5D',
    measures: 'Mede acumulação ou distribuição institucional contínua ao longo das sessões.',
    feeds: 'Engine Fluxo (Confluência 0–100)',
  },
  {
    name: 'EV, IV Skew, Term Structure, IV–HV Spread & Liquidity Score',
    family: 'Volatilidade & Opções',
    params: 'POP × Alvo1 − (1−POP) × Stop · IV−HV · OI/Spread',
    measures: 'Avalia valor esperado positivo do contrato, distorção de volatilidade e executabilidade real na B3.',
    feeds: 'Engine Volatilidade, Bloco Confluência Técnica (Card & Inspetor)',
  },
];

export const TRIGGERS_CATALOG: TriggerSpec[] = [
  // ── PRINCIPAL CALL (G1–G11) ──
  {
    id: 'G1', direction: 'CALL', points: 3, family: 'OSCILADOR', layer: 'principal',
    label: 'Cruzamento Estocástico em Sobrevenda',
    condition: '%K cruza acima de %D com %K < 35',
    rationale: 'Capta o momento exato em que a pressão vendedora no fundo do range recente perde força e vira para compra.',
  },
  {
    id: 'G2', direction: 'CALL', points: 2, family: 'OSCILADOR', layer: 'principal',
    label: 'RSI(14) em Sobrevenda Extrema',
    condition: 'RSI(14) < 35',
    rationale: 'Confirma exaustão estatística na magnitude das quedas recentes, antecipando repiques na B3.',
  },
  {
    id: 'G3', direction: 'CALL', points: 2, family: 'ESTRUTURA', layer: 'principal',
    label: 'Preço Próximo do Suporte 20D',
    condition: 'Close ≤ Mínima_20D + 1×ATR',
    rationale: 'Ativo encostando na zona recente de defesa compradora, com tolerância proporcional à volatilidade.',
  },
  {
    id: 'G4', direction: 'CALL', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Cruzamento EMA9 > EMA21',
    condition: 'EMA9 cruza acima da EMA21',
    rationale: 'Confirmação estrutural de curto prazo de que a reversão ou retomada altista já se materializou.',
  },
  {
    id: 'G5', direction: 'CALL', points: 1, family: 'LIQUIDEZ', layer: 'principal',
    label: 'Volume Institucional Acima da Média',
    condition: 'Volume ≥ 1,5× Média 20D',
    rationale: 'Sinaliza entrada de fluxo financeiro relevante validando a reação do preço.',
  },
  {
    id: 'G6', direction: 'CALL', points: 2, family: 'MOMENTUM', layer: 'principal',
    label: 'MACD Histogram Cruza Zero p/ Cima',
    condition: 'MACD_diff > 0 e anterior ≤ 0',
    rationale: 'Confirma aceleração independente de momentum positivo após virada de curto prazo.',
  },
  {
    id: 'G7', direction: 'CALL', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Três Fundos Locais Ascendentes',
    condition: '3 pivôs de mínima consecutivos crescentes',
    rationale: 'Estrutura clássica de Dow indicando vendedores recuando a cada correção.',
  },
  {
    id: 'G8', direction: 'CALL', points: 1, family: 'ESTRUTURA', layer: 'principal',
    label: 'Toque na Banda Inferior de Bollinger',
    condition: 'Close ≤ Banda Inferior (20, 2σ)',
    rationale: 'Preço em extremo estatístico de desvio negativo, frequentemente seguido de retorno à média.',
  },
  {
    id: 'G9', direction: 'CALL', points: 3, family: 'MOMENTUM', layer: 'principal',
    label: 'Divergência Altista de RSI (5D)',
    condition: 'Preço faz fundo mais baixo enquanto RSI faz fundo mais alto',
    rationale: 'Revela absorção compradora oculta ("hidden buying") antes mesmo de o preço romper para cima.',
  },
  {
    id: 'G10', direction: 'CALL', points: 3, family: 'LIQUIDEZ', layer: 'principal',
    label: 'Zona de Demanda Histórica (60D)',
    condition: 'Preço dentro de ±1×ATR de um swing low dos últimos 60D',
    rationale: 'Retorno a regiões onde grandes players acumularam posição historicamente.',
  },
  {
    id: 'G11', direction: 'CALL', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Canal Linear Altista (20D)',
    condition: 'Slope das máximas > 0 e slope das mínimas > 0',
    rationale: 'Confirma geometria contínua de alta sustentada nos últimos 20 pregões.',
  },

  // ── MATRIZ V2 CALL (G12–G19) ──
  {
    id: 'G12', direction: 'CALL', points: 2, family: 'OSCILADOR', layer: 'v2',
    label: 'CCI em Zona Extrema Negativa',
    condition: 'CCI(20) < -100',
    rationale: 'Mede afastamento estatístico acentuado abaixo da média típica, reforçando sobrevenda.',
  },
  {
    id: 'G13', direction: 'CALL', points: 2, family: 'MOMENTUM', layer: 'v2',
    label: 'MFI em Sobrevenda com Volume',
    condition: 'MFI(14) ≤ 30',
    rationale: 'Combina preço e volume financeiro mostrando exaustão do fluxo vendedor.',
  },
  {
    id: 'G14', direction: 'CALL', points: 1, family: 'MOMENTUM', layer: 'v2',
    label: 'OBV em Ascensão (5 candles)',
    condition: 'OBV atual > OBV de 5 pregões atrás',
    rationale: 'Fluxo acumulado de volume está entrando no ativo de forma consistente.',
  },
  {
    id: 'G15', direction: 'CALL', points: 1, family: 'MOMENTUM', layer: 'v2',
    label: 'Chaikin Money Flow Positivo',
    condition: 'CMF(20) > 0',
    rationale: 'Fechamentos consistentemente na metade superior do range com volume comprador.',
  },
  {
    id: 'G16', direction: 'CALL', points: 1, family: 'TENDENCIA', layer: 'v2',
    label: 'SuperTrend Bullish',
    condition: 'supertrend_dir == +1',
    rationale: 'Regime de volatilidade direcional alinhado a favor de altas.',
  },
  {
    id: 'G17', direction: 'CALL', points: 1, family: 'TENDENCIA', layer: 'v2',
    label: 'Preço Acima da EMA21',
    condition: 'Close > EMA21',
    rationale: 'Mantém o ativo operando acima do eixo médio de curto/médio prazo.',
  },
  {
    id: 'G18', direction: 'CALL', points: 2, family: 'TENDENCIA', layer: 'v2',
    label: 'ADX Forte (Tendência Ativa)',
    condition: 'ADX(14) ≥ 25',
    rationale: 'Confirma ambiente direcional favorável para compra de opções direcionais.',
  },
  {
    id: 'G19', direction: 'CALL', points: 2, family: 'ESTRUTURA', layer: 'v2',
    label: 'Compressão Bollinger + Oscilador Extremo',
    condition: 'BW < 10% e (%K < 35 ou RSI < 35)',
    rationale: 'Volatilidade comprimida em extremo de sobrevenda costuma preceder explosão direcional.',
  },

  // ── PUCK CALL (G20–G22) ──
  {
    id: 'G20', direction: 'CALL', points: 3, family: 'ESTRUTURA', layer: 'puck',
    label: 'Rompimento do HC Institucional',
    condition: 'Low > HC_max, Z-Fluxo ≥ limiar e Close > EMA21 > EMA50',
    rationale: 'Saída limpa de consolidação institucional com fluxo estatisticamente anômalo.',
  },
  {
    id: 'G21', direction: 'CALL', points: 2, family: 'MOMENTUM', layer: 'puck',
    label: 'Divergência de Fluxo (Absorção Compradora)',
    condition: 'CMF < 0 mas Close > Close anterior',
    rationale: 'Mesmo sob pressão vendedora no fluxo, o preço fechou positivo — sinal de absorção.',
  },
  {
    id: 'G22', direction: 'CALL', points: 3, family: 'ESTRUTURA', layer: 'puck',
    label: 'Teste do HC Defendido (Pullback Institucional)',
    condition: 'Reteste na borda superior do HC + aceleração positiva + Close > EMA21',
    rationale: 'Pullback clássico em resistência rompida agora defendida como suporte institucional.',
  },

  // ── COBERTURA V3 CALL (G24–G29) ──
  {
    id: 'G24', direction: 'CALL', points: 4, family: 'ESTRUTURA', layer: 'v3',
    label: 'Rompimento Donchian 20D Confirmado',
    condition: 'Close rompe máxima de 20D com volume elevado',
    rationale: 'Captura breakouts de continuação que osciladores de sobrevenda deixariam passar.',
  },
  {
    id: 'G25', direction: 'CALL', points: 3, family: 'TENDENCIA', layer: 'v3',
    label: 'Pullback na Tendência de Alta',
    condition: 'Tendência bullish (SuperTrend) + correção à EMA21 + retomada',
    rationale: 'Entrada de alta relação risco/retorno a favor da tendência principal após respiro.',
  },
  {
    id: 'G26', direction: 'CALL', points: 3, family: 'ESTRUTURA', layer: 'v3',
    label: 'Disparo TTM Squeeze Altista',
    condition: 'Liberação do Squeeze + Close > EMA9 + MACD > 0 + candle positivo',
    rationale: 'Expansão imediata de volatilidade após compressão Bollinger dentro de Keltner.',
  },
  {
    id: 'G27', direction: 'CALL', points: 2, family: 'LIQUIDEZ', layer: 'v3',
    label: 'Defesa / Rompimento VWAP 20D + Fluxo',
    condition: 'Close > VWAP 20D com CMF > 0,03 ou (OBV subindo + CLV ≥ 0,50 + Vol ≥ 1,15×)',
    rationale: 'Compradores assumem o controle acima do preço médio ponderado por volume mesmo logo após viradas de fundo.',
  },
  {
    id: 'G28', direction: 'CALL', points: 4, family: 'TENDENCIA', layer: 'v3',
    label: 'Tendência Estrutural Altista Alinhada',
    condition: 'Close > EMA9/21/50/200 + SuperTrend + OBV + impulso ≥ 1,2% + ADX ≥ 18 (fora de exaustão)',
    rationale: 'Alinhamento total de médias, fluxo e impulso direcional — captura rompimentos limpos em tendência.',
  },
  {
    id: 'G29', direction: 'CALL', points: 4, family: 'MOMENTUM', layer: 'v3',
    label: 'Ignição de Momentum Altista',
    condition: 'Candle forte (var ≥ +2,5% ou corpo ≥ +2%) + CLV ≥ 0,65 + MACD > 0 acelerando + OBV > 0 + Vol ≥ 1,1× + virada (MACD/SuperTrend/VWAP)',
    rationale: 'Captura viradas fortes saindo de correções antes das médias longas acompanharem e suprime contra-sinais cegos (B3/B11).',
  },

  // ── PRINCIPAL PUT (B1–B11) ──
  {
    id: 'B1', direction: 'PUT', points: 3, family: 'OSCILADOR', layer: 'principal',
    label: 'Cruzamento Estocástico em Sobrecompra',
    condition: '%K cruza abaixo de %D com %K > 65',
    rationale: 'Sinaliza perda de tração compradora no topo do range recente e início de realização.',
  },
  {
    id: 'B2', direction: 'PUT', points: 2, family: 'OSCILADOR', layer: 'principal',
    label: 'RSI(14) em Sobrecompra Extrema',
    condition: 'RSI(14) > 65',
    rationale: 'Indica esticamento comprador elevado com risco crescente de correção.',
  },
  {
    id: 'B3', direction: 'PUT', points: 2, family: 'ESTRUTURA', layer: 'principal',
    label: 'Preço Próximo da Resistência 20D',
    condition: 'Close ≥ Máxima_20D − 1×ATR',
    rationale: 'Região onde vendedores defenderam o ativo recentemente.',
  },
  {
    id: 'B4', direction: 'PUT', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Cruzamento EMA9 < EMA21',
    condition: 'EMA9 cruza abaixo da EMA21',
    rationale: 'Confirmação de virada baixista na tendência de curto prazo.',
  },
  {
    id: 'B5', direction: 'PUT', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Três Topos Locais Descendentes',
    condition: '3 pivôs de máxima consecutivos decrescentes',
    rationale: 'Estrutura clássica de baixa: compradores não conseguem renovar topos.',
  },
  {
    id: 'B6', direction: 'PUT', points: 2, family: 'MOMENTUM', layer: 'principal',
    label: 'MACD Histogram Cruza Zero p/ Baixo',
    condition: 'MACD_diff < 0 e anterior ≥ 0',
    rationale: 'Confirma aceleração negativa do momentum de curto prazo.',
  },
  {
    id: 'B7', direction: 'PUT', points: 3, family: 'MOMENTUM', layer: 'principal',
    label: 'Divergência Baixista de RSI (5D)',
    condition: 'Preço faz topo mais alto enquanto RSI faz topo mais baixo',
    rationale: 'Distribuição oculta no topo — cada nova máxima tem menos força compradora.',
  },
  {
    id: 'B8', direction: 'PUT', points: 3, family: 'LIQUIDEZ', layer: 'principal',
    label: 'Zona de Oferta Histórica (60D)',
    condition: 'Preço dentro de ±1×ATR de um swing high dos últimos 60D',
    rationale: 'Retorno a zona histórica de venda institucional.',
  },
  {
    id: 'B9', direction: 'PUT', points: 2, family: 'TENDENCIA', layer: 'principal',
    label: 'Canal Linear Baixista (20D)',
    condition: 'Slope das máximas < 0 e slope das mínimas < 0',
    rationale: 'Tendência geométrica descendente bem definida ao longo de 20 pregões.',
  },
  {
    id: 'B10', direction: 'PUT', points: 1, family: 'LIQUIDEZ', layer: 'principal',
    label: 'Volume Institucional Acima da Média',
    condition: 'Volume ≥ 1,5× Média 20D',
    rationale: 'Confirma pressão vendedora ou distribuição com participação institucional.',
  },
  {
    id: 'B11', direction: 'PUT', points: 1, family: 'ESTRUTURA', layer: 'principal',
    label: 'Toque na Banda Superior de Bollinger',
    condition: 'Close ≥ Banda Superior (20, 2σ)',
    rationale: 'Extremo estatístico de alta propenso a reversão à média.',
  },

  // ── MATRIZ V2 PUT (B12–B19) ──
  {
    id: 'B12', direction: 'PUT', points: 2, family: 'OSCILADOR', layer: 'v2',
    label: 'CCI em Zona Extrema Positiva',
    condition: 'CCI(20) > +100',
    rationale: 'Preço muito esticado acima da média típica, reforçando sobrecompra.',
  },
  {
    id: 'B13', direction: 'PUT', points: 2, family: 'MOMENTUM', layer: 'v2',
    label: 'MFI em Sobrecompra com Volume',
    condition: 'MFI(14) ≥ 70',
    rationale: 'Fluxo financeiro em zona de exaustão compradora.',
  },
  {
    id: 'B14', direction: 'PUT', points: 1, family: 'MOMENTUM', layer: 'v2',
    label: 'OBV em Queda (5 candles)',
    condition: 'OBV atual < OBV de 5 pregões atrás',
    rationale: 'Saída contínua de volume confirmando distribuição.',
  },
  {
    id: 'B15', direction: 'PUT', points: 1, family: 'MOMENTUM', layer: 'v2',
    label: 'Chaikin Money Flow Negativo',
    condition: 'CMF(20) < 0',
    rationale: 'Pressão vendedora predominante nos fechamentos dos últimos 20 dias.',
  },
  {
    id: 'B16', direction: 'PUT', points: 1, family: 'TENDENCIA', layer: 'v2',
    label: 'SuperTrend Bearish',
    condition: 'supertrend_dir == -1',
    rationale: 'Regime de tendência direcional alinhado para quedas.',
  },
  {
    id: 'B17', direction: 'PUT', points: 1, family: 'TENDENCIA', layer: 'v2',
    label: 'Preço Abaixo da EMA21',
    condition: 'Close < EMA21',
    rationale: 'Ativo negociando sob o eixo médio de curto/médio prazo.',
  },
  {
    id: 'B18', direction: 'PUT', points: 2, family: 'TENDENCIA', layer: 'v2',
    label: 'ADX Forte (Tendência Ativa)',
    condition: 'ADX(14) ≥ 25',
    rationale: 'Força direcional suficiente para sustentar movimento de queda.',
  },
  {
    id: 'B19', direction: 'PUT', points: 2, family: 'ESTRUTURA', layer: 'v2',
    label: 'Compressão Bollinger + Oscilador Extremo',
    condition: 'BW < 10% e (%K > 65 ou RSI > 65)',
    rationale: 'Compressão de volatilidade em sobrecompra precedendo rompimento para baixo.',
  },

  // ── PUCK PUT (B20–B22) ──
  {
    id: 'B20', direction: 'PUT', points: 3, family: 'ESTRUTURA', layer: 'puck',
    label: 'Rompimento Baixista do HC Institucional',
    condition: 'High < HC_min, Z-Fluxo ≤ -limiar e Close < EMA21 < EMA50',
    rationale: 'Perda limpa de consolidação institucional com forte fluxo vendedor.',
  },
  {
    id: 'B21', direction: 'PUT', points: 2, family: 'MOMENTUM', layer: 'puck',
    label: 'Divergência de Fluxo (Absorção Vendedora)',
    condition: 'CMF > 0 mas Close < Close anterior',
    rationale: 'Compra absorvida no book resultando em fechamento negativo.',
  },
  {
    id: 'B22', direction: 'PUT', points: 3, family: 'ESTRUTURA', layer: 'puck',
    label: 'Teste Baixista do HC (Pullback Rejeitado)',
    condition: 'Reteste na borda inferior do HC + aceleração negativa + Close < EMA21',
    rationale: 'Suporte perdido testado como resistência e rejeitado por vendedores.',
  },

  // ── COBERTURA V3 PUT (B24–B28) ──
  {
    id: 'B24', direction: 'PUT', points: 4, family: 'ESTRUTURA', layer: 'v3',
    label: 'Rompimento Baixista Donchian 20D',
    condition: 'Close perde mínima de 20D com volume elevado',
    rationale: 'Captura rompimentos direcionais de fundo com aceleração vendedora.',
  },
  {
    id: 'B25', direction: 'PUT', points: 3, family: 'TENDENCIA', layer: 'v3',
    label: 'Pullback na Tendência de Baixa',
    condition: 'Tendência bearish (SuperTrend) + repique à EMA21 + rejeição',
    rationale: 'Entrada a favor da tendência principal de queda após repique técnico.',
  },
  {
    id: 'B26', direction: 'PUT', points: 3, family: 'ESTRUTURA', layer: 'v3',
    label: 'Disparo TTM Squeeze Baixista',
    condition: 'Liberação do Squeeze + Close < EMA9 + MACD < 0 + candle negativo',
    rationale: 'Expansão de volatilidade para baixo após compressão extrema.',
  },
  {
    id: 'B27', direction: 'PUT', points: 2, family: 'LIQUIDEZ', layer: 'v3',
    label: 'Perda da VWAP 20D + Fluxo Vendedor',
    condition: 'Close < VWAP 20D com CMF < −0,03 ou (OBV caindo + CLV ≤ −0,50 + Vol ≥ 1,15×)',
    rationale: 'Vendedores dominam abaixo do preço médio ponderado por volume mesmo logo após topos.',
  },
  {
    id: 'B28', direction: 'PUT', points: 4, family: 'TENDENCIA', layer: 'v3',
    label: 'Tendência Estrutural Baixista Alinhada',
    condition: 'Close < EMA9/21/50/200 + SuperTrend + OBV + queda ≥ 1,2% + ADX ≥ 18 (fora de sobrevenda extrema)',
    rationale: 'Alinhamento completo de médias, fluxo e impulso baixista sem vender fundos em exaustão.',
  },
  {
    id: 'B29', direction: 'PUT', points: 4, family: 'MOMENTUM', layer: 'v3',
    label: 'Ignição de Momentum Baixista',
    condition: 'Candle forte de queda (var ≤ −2,5% ou corpo ≤ −2%) + CLV ≤ −0,65 + MACD < 0 acelerando + OBV < 0 + Vol ≥ 1,1× + virada (MACD/SuperTrend/VWAP)',
    rationale: 'Captura viradas fortes de topo antes das médias longas acompanharem e suprime contra-sinais cegos (G3/G8).',
  },
];

export const SCORE_WEIGHTS: ScoreWeight[] = [
  { criterion: 'Tendência direcional (0/1/2/3)', maxPoints: 20, rule: '0 pts (0) · 8 pts (1) · 16 pts (2) · 20 pts (3/3 alinhado)' },
  { criterion: 'MACD (cruzamento / aceleração)', maxPoints: 18, rule: '18 pts cruzamento · 12 pts a favor acelerando · 7 pts estável' },
  { criterion: 'RSI (14) na zona ideal', maxPoints: 14, rule: '14 pts recuperação/perda de força · 10 pts extremo · 6 pts esticando' },
  { criterion: 'Prêmio na faixa operável', maxPoints: 12, rule: '12 pts se prêmio entre R$ 0,10 e R$ 3,00' },
  { criterion: '|Delta| na faixa ideal', maxPoints: 10, rule: '10 pts em 0,15–0,45 (OTM) · 5 pts ATM/ITM' },
  { criterion: 'Estocástico (%K / %D)', maxPoints: 9, rule: '9 pts sobrevendido/sobrecomprado ou cruzamento favorável' },
  { criterion: 'DTE (dias úteis ao vencimento)', maxPoints: 8, rule: '8 pts dentro da janela ideal [10 a 60 DU]' },
  { criterion: 'Volume relativo (Vol Ratio)', maxPoints: 8, rule: '8 pts se ≥ 1,5× média · 4 pts se ≥ 1,0×' },
  { criterion: 'ADX (14) força direcional', maxPoints: 5, rule: '5 pts se ADX ≥ 25' },
  { criterion: 'Bônus VWAP', maxPoints: 5, rule: '5 pts preço acima (CALL) ou abaixo (PUT) do VWAP' },
  { criterion: 'Bônus Volatility Squeeze', maxPoints: 5, rule: '5 pts se Bollinger estiver contido no canal de Keltner' },
  { criterion: 'Bônus Bollinger extremo', maxPoints: 4, rule: '4 pts se %B < 0,25 (CALL) ou %B > 0,75 (PUT)' },
];

export const FAMILY_CAPS = [
  { family: 'OSCILADOR', cap: 4, role: 'Evita somar Estocástico + RSI + CCI como 3 sinais independentes' },
  { family: 'MOMENTUM', cap: 4, role: 'Limita sobreposição entre MACD, Divergência, MFI, OBV e CMF' },
  { family: 'TENDENCIA', cap: 4, role: 'Agrupa EMAs, SuperTrend, ADX, Dow e Canal Linear' },
  { family: 'ESTRUTURA', cap: 4, role: 'Agrupa Suporte/Resistência, Bollinger, Donchian, HC e Squeeze' },
  { family: 'LIQUIDEZ', cap: 3, role: 'Consolida Volume Relativo, Zonas 60D e VWAP' },
] as const;

export const TECHNICAL_VETOS: TechnicalVeto[] = [
  {
    id: 'VETO_ADX',
    condition: 'ADX(14) < 15',
    effect: 'Reporta / Bloqueia mercado lateral',
    rationale: 'Sem tendência definida, o theta corrói o prêmio da opção antes de qualquer deslocamento.',
  },
  {
    id: 'VETO_SUPERTREND',
    condition: 'SuperTrend oposto à direção do sinal',
    effect: 'Reporta / Bloqueia contra-tendência',
    rationale: 'Evita comprar CALL contra tendência de queda firme (ou PUT em alta forte).',
  },
  {
    id: 'VETO_BW',
    condition: 'BW > 25% e 0,35 < %B < 0,65',
    effect: 'Reporta / Bloqueia mercado errático',
    rationale: 'Bandas muito abertas com preço no meio indicam ruído sem direção clara.',
  },
  {
    id: 'EMA200_CONTRA',
    condition: 'Sinal contra a EMA200',
    effect: 'Exige score técnico ≥ min_score + 2',
    rationale: 'Operar contra a tendência primária exige confluência extra para compensar o risco.',
  },
];

export const MONEYNESS_TABLE = [
  {
    mode: 'ITM',
    label: 'Dentro do dinheiro',
    deltaTarget: '0,72',
    deltaRange: '0,58 – 0,95',
    spotDist: '−4%',
    alvo1: '+15%',
    alvo2: '+35%',
    alvoFinal: '+70%',
    stop: '−20%',
    profile: 'Menor alavancagem, menor impacto de theta, alta sensibilidade ao ativo.',
  },
  {
    mode: 'ATM',
    label: 'No dinheiro',
    deltaTarget: '0,50',
    deltaRange: '0,38 – 0,65',
    spotDist: '0%',
    alvo1: '+20%',
    alvo2: '+60%',
    alvoFinal: '+120%',
    stop: '−30%',
    profile: 'Equilíbrio entre custo do prêmio, gamma e probabilidade de lucro.',
  },
  {
    mode: 'OTM',
    label: 'Fora do dinheiro',
    deltaTarget: '0,30',
    deltaRange: '0,15 – 0,45',
    spotDist: '4% – 12% (por ativo)',
    alvo1: '+25%',
    alvo2: '+250%',
    alvoFinal: '+700%',
    stop: '−43%',
    profile: 'Maior alavancagem e gamma explosivo; exige movimento direcional mais rápido.',
  },
] as const;

export const RISK_PROFILES_TABLE = [
  {
    name: 'CONSERVADOR',
    spreadMax: '≤ 5%',
    oiMin: '≥ 5.000',
    dte: '10 – 45 DU',
    deltaOtm: '0,25 – 0,50',
    extra: 'Exige cotação real + liquidez; bloqueia evento corporativo e VXBR > 30.',
  },
  {
    name: 'MODERADO',
    spreadMax: '≤ 10%',
    oiMin: '≥ 1.000',
    dte: '5 – 45 DU',
    deltaOtm: '0,15 – 0,50',
    extra: 'Aceita ressalvas informativas para evento, VXBR e prêmio estimado.',
  },
  {
    name: 'AGRESSIVO',
    spreadMax: '≤ 15%',
    oiMin: '≥ 500',
    dte: '1 – 90 DU',
    deltaOtm: '0,05 – 0,90',
    extra: 'Máxima amplitude de DTE e delta para operações táticas de curto prazo.',
  },
] as const;
