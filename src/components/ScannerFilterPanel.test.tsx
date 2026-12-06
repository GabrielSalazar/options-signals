import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ScannerFilterPanel, {
  DEFAULT_SCANNER_FILTERS,
  contarFiltrosAtivos,
  type ScannerFiltersState,
} from './ScannerFilterPanel';
import OpportunityInspector from './OpportunityInspector';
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
  greeks: { delta: 0.32, gamma: 0.05, theta: -0.04, vega: 0.03, rho: 0.01, prob_profit: 0.34 },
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
  it('exibe todas as categorias compactas de filtro e abre Vencimento com chips semanais/mensais', () => {
    const onChange = vi.fn();
    render(
      <ScannerFilterPanel
        results={sampleResults}
        visiveisCount={2}
        ativosUnicos={1}
        filters={DEFAULT_SCANNER_FILTERS}
        onChange={onChange}
        onPatch={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.getByText('Filtros do scanner')).toBeInTheDocument();
    expect(screen.getByText('Vencimento')).toBeInTheDocument();
    expect(screen.getByText('Estratégia')).toBeInTheDocument();
    expect(screen.getByText('Direção')).toBeInTheDocument();
    expect(screen.getByText('Moneyness')).toBeInTheDocument();
    expect(screen.getByText('Volatilidade')).toBeInTheDocument();
    expect(screen.getByText('Setup')).toBeInTheDocument();
    expect(screen.getByText('Risco')).toBeInTheDocument();

    // Abre a gaveta de Vencimento
    fireEvent.click(screen.getByText('Vencimento'));
    expect(screen.getByText('Semanais (1)')).toBeInTheDocument();
    expect(screen.getByText('Mensais (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('15/Jan'));
    expect(onChange).toHaveBeenCalledWith('vencimentoData', '2027-01-15');
  });

  it('exibe chips removíveis de filtros ativos e abre Filtros avançados', () => {
    const onChange = vi.fn();
    const onPatch = vi.fn();
    render(
      <ScannerFilterPanel
        results={sampleResults}
        visiveisCount={1}
        ativosUnicos={1}
        filters={{
          ...DEFAULT_SCANNER_FILTERS,
          moneyness: 'OTM',
          direcao: 'CALL',
          perfil: 'MODERADO',
        }}
        onChange={onChange}
        onPatch={onPatch}
        onReset={vi.fn()}
      />
    );

    // Chips removíveis aparecem na linha de Filtros ativos
    expect(screen.getByText('OTM')).toBeInTheDocument();
    expect(screen.getByText('CALL Alta')).toBeInTheDocument();
    expect(screen.getByText('Moderado')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Remover filtro OTM'));
    expect(onChange).toHaveBeenCalledWith('moneyness', 'TODAS');

    // Expande Filtros avançados
    fireEvent.click(screen.getByText(/Filtros avançados:/i));
    expect(screen.getByText('Score Mínimo')).toBeInTheDocument();
    expect(screen.getByText('DTE (pregões)')).toBeInTheDocument();
    expect(screen.getByText('Faixa de Delta (|Δ|)')).toBeInTheDocument();
    expect(screen.getByText('Volume Médio da Ação')).toBeInTheDocument();
    expect(screen.getByText('Prêmio Máximo (R$)')).toBeInTheDocument();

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

describe('ScannerFilterPanel — acessibilidade dos filtros avançados', () => {
  const renderAvancados = (filters: ScannerFiltersState = DEFAULT_SCANNER_FILTERS) => {
    const onChange = vi.fn();
    const onPatch = vi.fn();
    render(
      <ScannerFilterPanel
        results={sampleResults}
        visiveisCount={2}
        ativosUnicos={1}
        filters={filters}
        onChange={onChange}
        onPatch={onPatch}
        onReset={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText(/Filtros avançados:/i));
    return { onChange, onPatch };
  };

  it('dá nome acessível a cada campo numérico', () => {
    renderAvancados();
    // DTE/Delta usam aria-label completo (o rótulo visível é só "Mín"/"Máx");
    // Prêmio usa o próprio <label> visível, para o nome acessível conter o texto visível.
    for (const nome of ['DTE mínimo', 'DTE máximo', 'Delta mínimo', 'Delta máximo', 'Prêmio Máximo (R$)']) {
      const campo = screen.getByLabelText(nome);
      expect(campo).toHaveAttribute('type', 'number');
      expect(screen.getByRole('spinbutton', { name: nome })).toBe(campo);
    }
  });

  it('o campo nomeado continua editável', () => {
    const { onChange } = renderAvancados();
    fireEvent.change(screen.getByLabelText('DTE mínimo'), { target: { value: '7' } });
    expect(onChange).toHaveBeenCalledWith('minDTE', 7);
    fireEvent.change(screen.getByLabelText('Prêmio Máximo (R$)'), { target: { value: '1.5' } });
    expect(onChange).toHaveBeenCalledWith('maxPremio', 1.5);
  });

  it('dá nome acessível aos dois sliders', () => {
    renderAvancados({ ...DEFAULT_SCANNER_FILTERS, minScore: 65 });
    // O nome vem do título visível (aria-labelledby), conforme WCAG 2.5.3 (label in name).
    const score = screen.getByRole('slider', { name: 'Score Mínimo' });
    expect(score).toHaveAttribute('aria-valuenow', '65');
    expect(screen.getByRole('slider', { name: 'Volume Médio da Ação' })).toBeInTheDocument();
  });

  it('atalhos de valor indicam o estado ativo com aria-pressed', () => {
    renderAvancados({ ...DEFAULT_SCANNER_FILTERS, minScore: 65, minDTE: 15, maxDTE: 35, maxPremio: 1.0 });
    expect(screen.getByRole('button', { name: '≥ 65' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '≥ 75' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Médio 15–35d' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Curto ≤12d' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '≤ R$ 1,00' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '≥ 2M' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'ITM 0.65–0.95' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('OpportunityInspector', () => {
  it('renderiza indicadores técnicos, gregas, gatilhos e gestão da operação', () => {
    render(<OpportunityInspector signal={makeSignal()} />);
    expect(screen.getByText('Análise da oportunidade')).toBeInTheDocument();
    expect(screen.getByText('Indicadores técnicos')).toBeInTheDocument();
    expect(screen.getByText('Gregas e Black-Scholes')).toBeInTheDocument();
    expect(screen.getByText('Gatilhos identificados')).toBeInTheDocument();
    expect(screen.getByText('Gestão da operação')).toBeInTheDocument();
    expect(screen.getByText('Rompimento Donchian 20D')).toBeInTheDocument();
    expect(screen.getByText('Copiar PETRL390W2')).toBeInTheDocument();
  });
});
