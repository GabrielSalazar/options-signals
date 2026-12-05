import type { Signal } from '@/types/signals';

export type PresetEstrategia = 'TODOS' | 'TENDENCIA_ATM_ITM' | 'EXPLOSAO_OTM';

export const PRESETS_ESTRATEGIA: readonly {
  id: PresetEstrategia;
  label: string;
  descricao: string;
}[] = [
  {
    id: 'TODOS',
    label: 'Todos os sinais',
    descricao: 'Sem preset de estratégia — mostra todos os sinais filtrados',
  },
  {
    id: 'TENDENCIA_ATM_ITM',
    label: 'Tendência (ATM/ITM)',
    descricao: 'Séries ATM/ITM, DTE ≥ 15 pregões, prêmio 3%–20% da ação, sem ruído forte (parciais 75% → 50%)',
  },
  {
    id: 'EXPLOSAO_OTM',
    label: 'Explosão (OTM)',
    descricao: 'Séries OTM com |delta| 0,18–0,45 e sem vetos técnicos — foco em assimetria (Alvo 1 +25% + Alvo 2 aberto)',
  },
];

export function passaNoPreset(signal: Signal, preset: PresetEstrategia): boolean {
  if (preset === 'TODOS') return true;

  const moneyness = signal.moneyness ?? 'OTM';

  if (preset === 'TENDENCIA_ATM_ITM') {
    if (moneyness !== 'ATM' && moneyness !== 'ITM') return false;
    if (signal.dte < 15) return false;
    if (signal.qualidade_sinal?.nivel === 'BAIXA') return false;
    if (signal.premio_pct_spot != null && (signal.premio_pct_spot < 3 || signal.premio_pct_spot > 20)) {
      return false;
    }
    return true;
  }

  // EXPLOSAO_OTM
  if (moneyness !== 'OTM') return false;
  if ((signal.vetos_v2?.length ?? 0) > 0) return false;
  if (signal.greeks?.delta != null) {
    const d = Math.abs(signal.greeks.delta);
    if (d < 0.18 || d > 0.45) return false;
  }
  return true;
}
