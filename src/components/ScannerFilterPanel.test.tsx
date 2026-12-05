import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ScannerFilterPanel, {
  DEFAULT_SCANNER_FILTERS,
  contarFiltrosAtivos,
  type ScannerFiltersState,
} from './ScannerFilterPanel';
import type { Signal } from '@/types/signals';

const makeSignal = (overrides: Partial<Signal> = {}): Signal => ({
  ticker: 'PETR4',
  nome: 'Petrobras PN',
  tipo_sinal: 'CALL',
  direcao: 'COMPRA DE CALL',
  preco_acao: 38.5,
  ticker_opcao: 'PETRL390W2',
  moneyness: 'OTM',
  strike_ref: 39.0,
  dist_otm_pct: 2,
  hv_20d: 32.1,
  dte: 4,
  mes_venc: 12,
  ano_venc: 2026,
  vencimento_data: '2026-12-11',
  tipo_vencimento: 'SEMANAL',
  codigo_semana: 'W2',
  premio_est: 0.45,
  preco_tela: 0.45,
  entrada_min: 0.43,
  entrada_max: 0.47,
  alvo1: 0.56,
  alvo2: 1.12,
  alvo_final: 2.25,
  stop: 0.26,
  rr_alvo1: 0.6,
  rr_alvo2: 3.5,
  rr_final: 9.0,
  score: 8,
  stoch_k: 25,
  rsi: 45,
  vol_ratio: 1.6,
  gatilhos: ['Rompimento Donchian 20D'],
  ...overrides,
});

const sampleResults: Signal[] = [
  makeSignal(),
  makeSignal({
    ticker_opcao: 'PETRA400',
    dte: 25,
    mes_venc: 1,
    ano_venc: 2027,
    vencimento_data: '2027-01-15',
    tipo_vencimento: 'MENSAL',
    codigo_semana: '',
  }),
];

describe('ScannerFilterPanel', () => {
  it('exibe todos os grupos de filtro com títulos em destaque e chips de vencimento', () => {
    render(
      <ScannerFilterPanel
        results={sampleResults}
        visiveisCount={2}
        ativosUnicos={1}
        searchedTicker="PETR4"
        lastScanLabel="20:45"
        loading={false}
        isBatchScan={false}
        filters={DEFAULT_SCANNER_FILTERS}
        onChange={vi.fn()}
        onPatch={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.getByText('Vencimento')).toBeInTheDocument();
    expect(screen.getByText('Estratégia')).toBeInTheDocument();
    expect(screen.getByText('Direção (CALL / PUT)')).toBeInTheDocument();
    expect(screen.getByText('Moneyness')).toBeInTheDocument();
    expect(screen.getByText('Volatilidade')).toBeInTheDocument();
    expect(screen.getByText('Tendência & Setup')).toBeInTheDocument();
    expect(screen.getByText('Perfil do Investidor')).toBeInTheDocument();
    expect(screen.getByText('Anti-Ruído & Confirmações')).toBeInTheDocument();

    expect(screen.getByText('Semanais (1)')).toBeInTheDocument();
    expect(screen.getByText('Mensais (1)')).toBeInTheDocument();
    expect(screen.getByText('11/Dez')).toBeInTheDocument();
    expect(screen.getByText('15/Jan')).toBeInTheDocument();
  });

  it('filtra por data de vencimento ao clicar no chip e trata Filtros Avançados sem NaN', () => {
    const onChange = vi.fn();
    const onPatch = vi.fn();
    render(
      <ScannerFilterPanel
        results={sampleResults}
        visiveisCount={2}
        ativosUnicos={1}
        searchedTicker="PETR4"
        lastScanLabel="20:45"
        loading={false}
        isBatchScan={false}
        filters={DEFAULT_SCANNER_FILTERS}
        onChange={onChange}
        onPatch={onPatch}
        onReset={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('15/Jan'));
    expect(onChange).toHaveBeenCalledWith('vencimentoData', '2027-01-15');

    // Expande Filtros Avançados (Numéricos)
    fireEvent.click(screen.getByText(/Filtros Avançados \(Numéricos\)/i));
    expect(screen.getByText('Score Mínimo')).toBeInTheDocument();
    expect(screen.getByText('DTE (pregões)')).toBeInTheDocument();
    expect(screen.getByText('Faixa de Delta (|Δ|)')).toBeInTheDocument();
    expect(screen.getByText('Volume Médio da Ação')).toBeInTheDocument();
    expect(screen.getByText('Prêmio Máximo (R$)')).toBeInTheDocument();

    // Presets de DTE e Volume funcionam corretamente
    fireEvent.click(screen.getByText('Médio 15–35d'));
    expect(onPatch).toHaveBeenCalledWith({ minDTE: 15, maxDTE: 35 });

    fireEvent.click(screen.getByText('≥ 2M'));
    expect(onChange).toHaveBeenCalledWith('minVolumeK', 2000);

    fireEvent.click(screen.getByText('≤ R$ 1,00'));
    expect(onChange).toHaveBeenCalledWith('maxPremio', 1.0);
  });

  it('conta corretamente filtros ativos e avançados', () => {
    const f: ScannerFiltersState = {
      ...DEFAULT_SCANNER_FILTERS,
      tipoVencimento: 'SEMANAL',
      direcao: 'CALL',
      minScore: 65,
      maxPremio: 1.5,
    };
    expect(contarFiltrosAtivos(f)).toBe(4);
  });
});
