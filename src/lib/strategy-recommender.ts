import type { NivelVolatilidade, Signal } from '@/types/signals';
import { STRATEGY_TEMPLATES, type TemplateKey } from '@/lib/montagem-engine';
import { classificarVolatilidade, VOLATILIDADE_LABEL } from '@/lib/volatility-filter';
import { getTickerSector } from '@/lib/tickers';

export type StrategyScenarioTag =
  | 'COMPRA_SECA'
  | 'TRAVA_DEBITO'
  | 'CREDITO_IV'
  | 'EXPLOSAO_VOL'
  | 'LATERAL_RENDA';

export interface StrategySuggestion {
  templateKey: TemplateKey;
  name: string;
  subtitle: string;
  riskProfile: 'Risco Definido' | 'Crédito Controlado' | 'Explosão de Vol';
  confidence: 'Alta' | 'Moderada';
  headline: string;
  reasons: string[];
  alternative: {
    templateKey: TemplateKey;
    name: string;
    subtitle: string;
    note: string;
  };
  volRegime: NivelVolatilidade | null;
  scenarioTag: StrategyScenarioTag;
}

export interface SessionTopPick {
  signal: Signal;
  suggestion: StrategySuggestion;
  score: number;
}

export interface SessionStrategySummary {
  total: number;
  calls: number;
  puts: number;
  callPct: number;
  marketBias: 'Altista' | 'Baixista' | 'Equilibrado';
  avgScore: number;
  dominantVol: NivelVolatilidade | null;
  dominantVolLabel: string;
  topSector: string | null;
  highVolOrEventCount: number;
  squeezeCount: number;
  sessionHeadline: string;
  tacticalHint: string;
  topPicks: SessionTopPick[];
}

function getScore100(signal: Signal): number {
  return Math.round(signal.score_ponderado ?? (signal.score ? signal.score * 10 : 0));
}

function makeAlt(templateKey: TemplateKey, note: string): StrategySuggestion['alternative'] {
  const tpl = STRATEGY_TEMPLATES[templateKey];
  return {
    templateKey,
    name: tpl.n,
    subtitle: tpl.sub,
    note,
  };
}

/**
 * Recomenda a melhor estratégia de opções (dentre os 33 templates do simulador /montagem)
 * a partir dos dados reais de cada sinal: direção, regime de IV/HV, setup, Squeeze,
 * CHOP/KER, DTE, eventos críticos (COPOM) e qualidade anti-ruído.
 */
export function recommendStrategyForSignal(signal: Signal): StrategySuggestion {
  const isCall = signal.tipo_sinal === 'CALL';
  const volInfo = classificarVolatilidade(signal);
  const volRegime = volInfo?.nivel ?? null;
  const isHighVol = volRegime === 'ALTA' || volRegime === 'ALTISSIMA';
  const isVeryHighVol = volRegime === 'ALTISSIMA';
  const isLowVol = volRegime === 'BAIXA' || volRegime === 'BAIXISSIMA';
  const isSqueeze = Boolean(
    signal.squeeze_release ||
      signal.squeeze_on ||
      signal.setup_operacional === 'EXPLOSAO_SQUEEZE'
  );
  const isChoppy = signal.chop != null && signal.chop > 61.8;
  const isShortDte = Boolean(signal.alerta_rolagem || (signal.dte != null && signal.dte < 12));
  const hasEvent = Boolean(signal.evento_label);
  const score100 = getScore100(signal);
  const cleanQuality = signal.qualidade_sinal?.nivel !== 'BAIXA' && (signal.vetos_v2?.length ?? 0) === 0;
  const mtfAgainst = signal.mtf_alinhado === false;

  const build = (
    templateKey: TemplateKey,
    riskProfile: StrategySuggestion['riskProfile'],
    confidence: StrategySuggestion['confidence'],
    headline: string,
    reasons: string[],
    alternative: StrategySuggestion['alternative'],
    scenarioTag: StrategyScenarioTag
  ): StrategySuggestion => {
    const tpl = STRATEGY_TEMPLATES[templateKey];
    return {
      templateKey,
      name: tpl.n,
      subtitle: tpl.sub,
      riskProfile,
      confidence,
      headline,
      reasons,
      alternative,
      volRegime,
      scenarioTag,
    };
  };

  // 1. Mercado lateral (CHOP > 61.8) + Volatilidade elevada -> estrutura de renda / lateralidade
  if (isChoppy && isHighVol) {
    const altKey: TemplateKey = isCall ? 'broken_wing_butterfly' : 'broken_wing_put_butterfly';
    return build(
      'iron_condor',
      'Crédito Controlado',
      'Alta',
      'Mercado lateral com IV elevada — capture Theta e queda de volatilidade',
      [
        `CHOP em ${signal.chop?.toFixed(0)} indica consolidação sem direção limpa.`,
        `Volatilidade ${volInfo?.label.toLowerCase()} favorece venda estruturada de prêmio com risco travado.`,
        'Evita pagar caro em compras secas sujeitas a corrosão de tempo.',
      ],
      makeAlt(altKey, `Mantém viés ${isCall ? 'altista' : 'baixista'} com custo reduzido`),
      'LATERAL_RENDA'
    );
  }

  // 2. TTM Squeeze com volatilidade baixa -> explosão de volatilidade com viés do sinal
  if (isSqueeze && !isHighVol) {
    const key: TemplateKey = isCall ? 'strap' : 'strip';
    const altKey: TemplateKey = signal.moneyness === 'ATM' ? 'long_straddle' : 'long_strangle';
    return build(
      key,
      'Explosão de Vol',
      signal.squeeze_release ? 'Alta' : 'Moderada',
      signal.squeeze_release
        ? 'Squeeze liberado com IV baixa — posicione-se para expansão forte'
        : 'Compressão de volatilidade (Squeeze) — prêmio barato antes do rompimento',
      [
        signal.squeeze_release
          ? 'Bollinger rompeu para fora do Keltner após compressão.'
          : 'Bandas comprimidas dentro do Keltner antecipam movimento explosivo.',
        `Viés ${signal.tipo_sinal} reforçado (2× ponta ${isCall ? 'Call' : 'Put'} + 1× proteção no lado oposto).`,
        volInfo ? `Volatilidade ${volInfo.label.toLowerCase()} mantém Vega favorável.` : 'Relação risco/retorno assimétrica na expansão.',
      ],
      makeAlt(altKey, 'Alternativa neutra caso prefira lucrar igual nos dois sentidos'),
      'EXPLOSAO_VOL'
    );
  }

  // 3. Evento crítico (COPOM) ou Volatilidade Altíssima -> Trava no débito / crédito contra IV Crush
  if (hasEvent || isVeryHighVol) {
    const key: TemplateKey = isCall ? 'bull_call' : 'bear_put';
    const altKey: TemplateKey = isCall ? 'bull_put' : 'bear_call';
    const reasons: string[] = [];
    if (hasEvent) reasons.push(`Evento de impacto na data (${signal.evento_label}) eleva risco de IV Crush.`);
    if (isVeryHighVol) reasons.push(`Volatilidade ${volInfo?.label.toLowerCase()} encarece compra seca.`);
    reasons.push(`Vender a ponta OTM financia parte do prêmio e reduz exposição a Vega e Theta.`);

    return build(
      key,
      'Risco Definido',
      'Alta',
      hasEvent
        ? 'Evento crítico na data — trava protege contra IV Crush'
        : 'IV muito cara — trava reduz desembolso e neutraliza Vega',
      reasons,
      makeAlt(altKey, 'Recebe crédito e lucra tanto com direção quanto com queda da IV'),
      'CREDITO_IV'
    );
  }

  // 4. Volatilidade Alta, DTE curto (<12d), MTF contra ou sinal com alertas -> Trava direcional no débito
  if (isHighVol || isShortDte || mtfAgainst || !cleanQuality) {
    const key: TemplateKey = isCall ? 'bull_call' : 'bear_put';
    const altKey: TemplateKey = isHighVol
      ? isCall
        ? 'bull_put'
        : 'bear_call'
      : isCall
        ? 'long_call'
        : 'long_put';

    const reasons: string[] = [];
    if (isHighVol && volInfo) {
      reasons.push(`Volatilidade ${volInfo.label.toLowerCase()} sugere financiar o prêmio via ponta vendida.`);
    }
    if (isShortDte) {
      reasons.push(`DTE curto (${signal.dte}d) acelera o Theta — a trava reduz o custo diário.`);
    }
    if (mtfAgainst) {
      reasons.push('Tendência semanal (MTF) está contra o sinal diário — trava limita a perda máxima.');
    }
    if (!cleanQuality) {
      reasons.push('Sinal possui ressalvas/vetos — prefira risco travado e menor desembolso.');
    }

    return build(
      key,
      'Risco Definido',
      cleanQuality ? 'Alta' : 'Moderada',
      isShortDte
        ? 'DTE curto — trava direcional reduz erosão do Theta'
        : 'Trava direcional equilibra custo, breakeven e proteção',
      reasons.slice(0, 3),
      makeAlt(
        altKey,
        isHighVol
          ? 'Alternativa no crédito para lucrar com a passagem do tempo'
          : 'Compra seca se aceitar maior volatilidade em busca de ganho ilimitado'
      ),
      'TRAVA_DEBITO'
    );
  }

  // 5. Cenário ideal para compra seca: Vol Baixa/Baixíssima (ou neutra), sinal limpo e DTE saudável
  const key: TemplateKey = isCall ? 'long_call' : 'long_put';
  const strongMomentum =
    score100 >= 75 ||
    signal.setup_operacional === 'ROMPIMENTO_DONCHIAN' ||
    signal.setup_operacional === 'IGNICAO_MOMENTUM' ||
    signal.setup_operacional === 'TENDENCIA_ESTRUTURAL';
  const altKey: TemplateKey = strongMomentum
    ? isCall
      ? 'call_ratio_backspread'
      : 'put_ratio_backspread'
    : isCall
      ? 'bull_call'
      : 'bear_put';

  const reasons: string[] = [];
  if (isLowVol && volInfo) {
    reasons.push(`Volatilidade ${volInfo.label.toLowerCase()} deixa o prêmio atrativo (Vega favorável).`);
  } else {
    reasons.push(`Prazo saudável (${signal.dte}d) sem distorção excessiva de volatilidade.`);
  }
  if (signal.mtf_alinhado === true) {
    reasons.push('Tendência semanal (MTF) alinhada reforça assimetria direcional.');
  }
  if (signal.rr_alvo2 >= 1.5) {
    reasons.push(`R/R projetado de ${signal.rr_alvo2.toFixed(1)}× no Alvo 2 com risco limitado ao prêmio pago.`);
  } else {
    reasons.push(`Score ${score100}/100 com perfil limpo favorece exposição convexa direta.`);
  }

  return build(
    key,
    'Risco Definido',
    score100 >= 70 ? 'Alta' : 'Moderada',
    isLowVol
      ? `Prêmio barato e viés ${signal.tipo_sinal} limpo — compra seca favorecida`
      : `Cenário direcional limpo para compra de ${signal.tipo_sinal}`,
    reasons.slice(0, 3),
    makeAlt(
      altKey,
      strongMomentum
        ? 'Backspread 1×2 para alavancar ainda mais em movimento explosivo'
        : 'Trava no débito para diminuir desembolso e aproximar o breakeven'
    ),
    'COMPRA_SECA'
  );
}

/**
 * Consolida todas as oportunidades visíveis no Scanner ou na tela de Sinais em um
 * resumo tático da sessão com viés predominante, regime de IV e Top 3 estratégias prontas.
 */
export function buildSessionStrategySummary(signals: Signal[]): SessionStrategySummary | null {
  if (!signals.length) return null;

  const total = signals.length;
  let calls = 0;
  let puts = 0;
  let scoreSum = 0;
  let highVolOrEventCount = 0;
  let squeezeCount = 0;

  const volCounts: Record<NivelVolatilidade, number> = {
    BAIXISSIMA: 0,
    BAIXA: 0,
    ALTA: 0,
    ALTISSIMA: 0,
  };
  const sectorCounts = new Map<string, number>();

  for (const s of signals) {
    if (s.tipo_sinal === 'CALL') calls += 1;
    else puts += 1;
    scoreSum += getScore100(s);

    const v = classificarVolatilidade(s);
    if (v) {
      volCounts[v.nivel] += 1;
      if (v.nivel === 'ALTA' || v.nivel === 'ALTISSIMA') highVolOrEventCount += 1;
    } else if (s.evento_label) {
      highVolOrEventCount += 1;
    }

    if (s.squeeze_on || s.squeeze_release || s.setup_operacional === 'EXPLOSAO_SQUEEZE') {
      squeezeCount += 1;
    }

    const sec = getTickerSector(s.ticker);
    if (sec && sec !== 'Outros') {
      sectorCounts.set(sec, (sectorCounts.get(sec) ?? 0) + 1);
    }
  }

  const callPct = Math.round((calls / total) * 100);
  const marketBias: SessionStrategySummary['marketBias'] =
    callPct >= 60 ? 'Altista' : callPct <= 40 ? 'Baixista' : 'Equilibrado';
  const avgScore = Math.round(scoreSum / total);

  let dominantVol: NivelVolatilidade | null = null;
  let bestVolCount = 0;
  for (const [lvl, cnt] of Object.entries(volCounts) as [NivelVolatilidade, number][]) {
    if (cnt > bestVolCount) {
      bestVolCount = cnt;
      dominantVol = lvl;
    }
  }
  const dominantVolLabel = dominantVol ? VOLATILIDADE_LABEL[dominantVol] : 'Mista';

  let topSector: string | null = null;
  let topSectorCnt = 0;
  for (const [sec, cnt] of sectorCounts.entries()) {
    if (cnt > topSectorCnt) {
      topSectorCnt = cnt;
      topSector = sec;
    }
  }

  // Top 3 melhores oportunidades (deduplicadas por ticker para diversificação)
  const sorted = [...signals].sort((a, b) => {
    const evA = a.metricas_opcoes?.ev_pct ?? 0;
    const evB = b.metricas_opcoes?.ev_pct ?? 0;
    return getScore100(b) + evB * 0.1 - (getScore100(a) + evA * 0.1);
  });

  const seenTickers = new Set<string>();
  const topPicks: SessionTopPick[] = [];
  for (const sig of sorted) {
    if (seenTickers.has(sig.ticker)) continue;
    seenTickers.add(sig.ticker);
    topPicks.push({
      signal: sig,
      suggestion: recommendStrategyForSignal(sig),
      score: getScore100(sig),
    });
    if (topPicks.length >= 3) break;
  }

  const biasText =
    marketBias === 'Altista'
      ? `Fluxo predominante em CALL (${callPct}%)`
      : marketBias === 'Baixista'
        ? `Fluxo predominante em PUT (${100 - callPct}%)`
        : `Fluxo dividido (${callPct}% CALL / ${100 - callPct}% PUT)`;

  const volActionText =
    dominantVol === 'ALTA' || dominantVol === 'ALTISSIMA'
      ? 'com volatilidade elevada — dê preferência a travas (Bull Call / Bear Put) ou crédito controlado.'
      : dominantVol === 'BAIXISSIMA' || dominantVol === 'BAIXA'
        ? 'com volatilidade baixa — cenário favorável para compras secas (Long Call/Put) e estruturas compradas em vol.'
        : 'com regime de volatilidade misto — adapte entre compra seca e travas por ativo.';

  const sessionHeadline = `${biasText} ${volActionText}`;

  const hints: string[] = [];
  if (highVolOrEventCount > 0) {
    hints.push(
      `${highVolOrEventCount} oportunidade(s) com IV alta ou evento crítico — priorize travas para mitigar IV Crush.`
    );
  }
  if (squeezeCount > 0) {
    hints.push(`${squeezeCount} ativo(s) em compressão TTM Squeeze — bom gatilho para Strap/Strip ou Straddle.`);
  }
  if (topSector) {
    hints.push(`Maior concentração setorial no momento: ${topSector}.`);
  }
  const tacticalHint =
    hints[0] ?? 'Use os filtros de perfil de risco e volatilidade para refinar as sugestões abaixo.';

  return {
    total,
    calls,
    puts,
    callPct,
    marketBias,
    avgScore,
    dominantVol,
    dominantVolLabel,
    topSector,
    highVolOrEventCount,
    squeezeCount,
    sessionHeadline,
    tacticalHint,
    topPicks,
  };
}
