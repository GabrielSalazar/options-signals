import type { NivelVolatilidade, Signal } from '@/types/signals';

export type FiltroVolatilidade = NivelVolatilidade | 'TODAS';

export const NIVEIS_VOLATILIDADE: readonly NivelVolatilidade[] = [
  'BAIXISSIMA',
  'BAIXA',
  'ALTA',
  'ALTISSIMA',
];

export const FILTROS_VOLATILIDADE: readonly FiltroVolatilidade[] = [
  'TODAS',
  ...NIVEIS_VOLATILIDADE,
];

export const VOLATILIDADE_LABEL: Record<FiltroVolatilidade, string> = {
  TODAS: 'Todas',
  BAIXISSIMA: 'Baixíssima',
  BAIXA: 'Baixa',
  ALTA: 'Alta',
  ALTISSIMA: 'Altíssima',
};

export interface InfoVolatilidade {
  nivel: NivelVolatilidade;
  label: string;
  base: 'iv_rank' | 'vol_anual';
  valorBase: number;
  volPct: number | null;
  tooltip: string;
}

const RESUMO_NIVEL: Record<NivelVolatilidade, string> = {
  BAIXISSIMA: 'opções muito baratas',
  BAIXA: 'volatilidade abaixo da média',
  ALTA: 'volatilidade acima da média',
  ALTISSIMA: 'prêmios caros, atenção a IV crush',
};

function nivelPorIvRank(ivRank: number): NivelVolatilidade {
  if (ivRank <= 20) return 'BAIXISSIMA';
  if (ivRank <= 45) return 'BAIXA';
  if (ivRank <= 75) return 'ALTA';
  return 'ALTISSIMA';
}

function nivelPorVolAnual(volPct: number): NivelVolatilidade {
  if (volPct < 22) return 'BAIXISSIMA';
  if (volPct < 35) return 'BAIXA';
  if (volPct < 55) return 'ALTA';
  return 'ALTISSIMA';
}

/**
 * Classifica o regime de volatilidade do sinal em 4 níveis:
 * Baixíssima, Baixa, Alta ou Altíssima.
 *
 * Usa `iv_rank` (0-100) quando disponível; faz fallback para a volatilidade
 * anualizada em % (`iv_mercado ?? iv_impl ?? hv_20d`) para cobrir sinais sem
 * histórico de IV e sinais legados.
 */
export function classificarVolatilidade(signal: Signal): InfoVolatilidade | null {
  const volCandidata = signal.iv_mercado ?? signal.iv_impl ?? signal.hv_20d;
  const volPct = typeof volCandidata === 'number' && Number.isFinite(volCandidata)
    ? volCandidata
    : null;

  if (typeof signal.iv_rank === 'number' && Number.isFinite(signal.iv_rank)) {
    const nivel = nivelPorIvRank(signal.iv_rank);
    const detalhes: string[] = [`IV Rank ${signal.iv_rank.toFixed(0)}`];
    if (signal.iv_impl != null && Number.isFinite(signal.iv_impl)) {
      detalhes.push(`IV ${signal.iv_impl.toFixed(1)}%`);
    }
    if (typeof signal.hv_20d === 'number' && Number.isFinite(signal.hv_20d)) {
      detalhes.push(`HV 20d ${signal.hv_20d.toFixed(1)}%`);
    }
    return {
      nivel,
      label: VOLATILIDADE_LABEL[nivel],
      base: 'iv_rank',
      valorBase: signal.iv_rank,
      volPct,
      tooltip: `Volatilidade ${VOLATILIDADE_LABEL[nivel]} · ${detalhes.join(' · ')} — ${RESUMO_NIVEL[nivel]}`,
    };
  }

  if (volPct == null) return null;

  const nivel = nivelPorVolAnual(volPct);
  const fonteVol = signal.iv_mercado != null ? 'IV mercado' : signal.iv_impl != null ? 'IV impl.' : 'HV 20d';
  return {
    nivel,
    label: VOLATILIDADE_LABEL[nivel],
    base: 'vol_anual',
    valorBase: volPct,
    volPct,
    tooltip: `Volatilidade ${VOLATILIDADE_LABEL[nivel]} · ${fonteVol} ${volPct.toFixed(1)}% — ${RESUMO_NIVEL[nivel]}`,
  };
}

export function passaNaVolatilidade(signal: Signal, filtro: FiltroVolatilidade): boolean {
  if (filtro === 'TODAS') return true;
  return classificarVolatilidade(signal)?.nivel === filtro;
}
