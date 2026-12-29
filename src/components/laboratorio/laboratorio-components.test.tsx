import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AprovadasTab, { gerarCsvAprovadas } from '@/components/laboratorio/AprovadasTab';
import AvisoDados from '@/components/laboratorio/AvisoDados';
import BacktestTab from '@/components/laboratorio/BacktestTab';
import MercadoTab from '@/components/laboratorio/MercadoTab';
import ResultadoLotePanel, { gerarCsvLote } from '@/components/laboratorio/ResultadoLotePanel';
import RobustezTab from '@/components/laboratorio/RobustezTab';
import TabelaTrades from '@/components/laboratorio/TabelaTrades';
import TriagemTab from '@/components/laboratorio/TriagemTab';
import * as labApi from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioAprovadasResposta,
  LaboratorioMercado,
  LaboratorioStatus,
  OperacaoAprovadaItem,
  ResultadoBacktest,
  ResultadoBacktestLote,
  ResultadoRobustez,
  ResultadoTriagem,
  TradeRegistro,
} from '@/types/laboratorio';

vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal<typeof import('recharts')>();
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="chart-container" style={{ width: 600, height: 300 }}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/lib/laboratorio-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/laboratorio-api')>()),
  criarExecucaoLaboratorio: vi.fn(),
  fetchExecucaoLaboratorio: vi.fn(),
}));

const STATUS_OK: LaboratorioStatus = {
  primeiro_pregao: '2022-01-03',
  ultimo_pregao: '2026-12-28',
  acoes: 400,
  eventos_suspeitos: 0,
};

const CONFIG_BASE: ConfiguracaoSimulacao = {
  estrategia: 'tendencia',
  parametros: { canal: 20, stop_atr: 3.0, ticker: 'BOVA11' },
  inicio: '2025-12-28',
  fim: '2026-12-28',
  capital: 100_000,
  custos: { taxas_b3: 0.0003, corretagem: 0, slippage: 0.0005, participacao_max: 0.05 },
};

const SETE_ESTRATEGIAS: EstrategiaDefinicao[] = [
  {
    numero: 5,
    id: 'tendencia',
    nome: 'Rompimento de Donchian 20/10',
    familia: 'Seguir tendência',
    fase: 'Pronta',
    indicadores: [81, 1, 45],
    descricao: 'Rompimento acima da MM200.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [
      { nome: 'canal', label: 'Canal', tipo: 'int', min: 5, max: 120, padrao: 20, passo: 1 },
      { nome: 'stop_atr', label: 'Stop ATR', tipo: 'float', min: 1, max: 6, padrao: 3.0, passo: 0.5 },
      { nome: 'ticker', label: 'Ativo', tipo: 'str', min: null, max: null, padrao: 'BOVA11' },
    ],
  },
  {
    numero: 7,
    id: 'media_200',
    nome: 'Média de 200',
    familia: 'Seguir tendência',
    fase: 'B',
    indicadores: [1],
    descricao: 'Acima da MM200.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [],
  },
  {
    numero: 40,
    id: 'reversao_media',
    nome: 'RSI 2',
    familia: 'Reversão à média',
    fase: 'Pronta',
    indicadores: [25, 1],
    descricao: 'RSI 2 sobrevendido.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [],
  },
  {
    numero: 58,
    id: 'momentum',
    nome: 'Momentum 12-1',
    familia: 'Momentum entre ações',
    fase: 'Pronta',
    indicadores: [32, 80],
    descricao: 'Top 10 momentum.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [],
  },
  {
    numero: 72,
    id: 'obv_antes',
    nome: 'OBV antes do preço',
    familia: 'Volume e fluxo',
    fase: 'B',
    indicadores: [62],
    descricao: 'OBV rompe antes.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [],
  },
  {
    numero: 85,
    id: 'amplitude',
    nome: 'Amplitude de mercado',
    familia: 'Regime e volatilidade',
    fase: 'B',
    indicadores: [91],
    descricao: 'Amplitude > 50%.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [],
  },
  {
    numero: 79,
    id: 'vwap_balanco',
    nome: 'VWAP desde o balanço',
    familia: 'Volume e fluxo',
    fase: 'D',
    indicadores: [68],
    descricao: 'Aguarda balanços CVM.',
    disponivel: false,
    motivo_indisponivel: 'Requer calendário CVM.',
    parametros: [],
  },
];

describe('Componentes do Laboratório de Ações', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('AvisoDados exibe erroStatus, carregando e alterna Simplificações do motor', () => {
    const { rerender } = render(<AvisoDados status={null} carregando={true} erroStatus={null} />);
    expect(screen.getByText(/verificando base/i)).toBeInTheDocument();

    rerender(<AvisoDados status={STATUS_OK} carregando={false} erroStatus="Servidor offline" />);
    expect(screen.getByText('Servidor offline')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Simplificações do motor/i }));
    expect(
      screen.getByText(/Premissas e simplificações do motor de simulação/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Simplificações do motor/i }));
    expect(
      screen.queryByText(/Premissas e simplificações do motor de simulação/i)
    ).not.toBeInTheDocument();
  });

  it('MercadoTab cobre estados carregando, indisponível e todos os filtros de destaques', () => {
    const { rerender } = render(<MercadoTab mercado={null} carregando={true} />);
    expect(screen.getByText(/Carregando leitura do último pregão/i)).toBeInTheDocument();

    rerender(<MercadoTab mercado={null} carregando={false} />);
    expect(screen.getByText(/Leitura de mercado ainda indisponível/i)).toBeInTheDocument();

    const mkt: LaboratorioMercado = {
      data: '2026-12-28',
      amplitude_200: 0.55,
      altas: 2,
      baixas: 1,
      estaveis: 1,
      total_ativos: 4,
      destaques: [
        {
          ticker: 'PETR4',
          fechamento: 40,
          variacao_dia: 0.04,
          volume_relativo: 2.2,
          cmf: 0.25,
          nova_maxima_20d: true,
          acima_mm200: true,
          financeiro: 900_000_000,
        },
        {
          ticker: 'MGLU3',
          fechamento: 10,
          variacao_dia: -0.05,
          volume_relativo: 1.1,
          cmf: -0.25,
          nova_maxima_20d: false,
          acima_mm200: false,
          financeiro: 200_000_000,
        },
        {
          ticker: 'ITUB4',
          fechamento: 35,
          variacao_dia: 0,
          volume_relativo: null,
          cmf: 0.02,
          nova_maxima_20d: false,
          acima_mm200: true,
          financeiro: 500_000_000,
        },
      ],
    };

    rerender(<MercadoTab mercado={mkt} carregando={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Maiores altas' }));
    expect(screen.getByText('PETR4')).toBeInTheDocument();
    expect(screen.queryByText('MGLU3')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Maiores baixas' }));
    expect(screen.getByText('MGLU3')).toBeInTheDocument();
    expect(screen.queryByText('PETR4')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Volume ≥ 1,5×' }));
    expect(screen.getByText('PETR4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Novas máximas 20D' }));
    expect(screen.getByText('PETR4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Acima MM200' }));
    expect(screen.getByText('ITUB4')).toBeInTheDocument();

    // Sem itens compatíveis com filtro
    rerender(
      <MercadoTab
        mercado={{ ...mkt, destaques: [{ ...mkt.destaques[1] }] }}
        carregando={false}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Novas máximas 20D' }));
    expect(
      screen.getByText(/Nenhum ativo atende ao filtro selecionado/i)
    ).toBeInTheDocument();
  });

  it('TabelaTrades cobre lista vazia, ordenação, paginação e exportação CSV', () => {
    const { rerender } = render(<TabelaTrades trades={[]} estrategia="tendencia" />);
    expect(screen.queryByText(/Operações Encerradas/i)).not.toBeInTheDocument();

    const motivos = ['sinal', 'stop', 'saiu_da_bolsa', 'fracao', 'outro_motivo'];
    const trades25: TradeRegistro[] = Array.from({ length: 25 }, (_, i) => ({
      ticker: `TK${String(i + 1).padStart(2, '0')}3`,
      entrada: '2025-01-02',
      saida: `2025-02-${String((i % 28) + 1).padStart(2, '0')}`,
      quantidade: 100,
      preco_medio: 20,
      preco_saida: i % 2 === 0 ? 22 : 18,
      resultado: (i - 12) * 100,
      retorno: i === 0 ? null : (i - 12) * 0.01,
      motivo: motivos[i % motivos.length],
    }));

    rerender(<TabelaTrades trades={trades25} estrategia="tendencia" />);
    expect(screen.getByText(/Página/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ordenar operações'), {
      target: { value: 'resultado_desc' },
    });
    expect(screen.getByText('TK253')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ordenar operações'), {
      target: { value: 'resultado_asc' },
    });
    expect(screen.getByText('TK013')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Próxima/i }));
    fireEvent.click(screen.getByRole('button', { name: /Anterior/i }));

    fireEvent.click(screen.getByRole('button', { name: /Exportar CSV/i }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('BacktestTab cobre filtros de família/busca, edição de parâmetros/custos, atalhos de período, estado rodando e banner de aprovação', async () => {
    const onChangeConfig = vi.fn();
    const onSelecionar = vi.fn();
    const onIrRob = vi.fn();
    const onIrAprov = vi.fn();
    const onConcluida = vi.fn();

    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'bt-run' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'bt-run',
      tipo: 'backtest',
      estrategia: 'tendencia',
      status: 'rodando',
      progresso: 0.4,
      erro: null,
      resultado: null,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    const { rerender } = render(
      <BacktestTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onChangeConfig={onChangeConfig}
        onSelecionarEstrategia={onSelecionar}
        onIrParaRobustez={onIrRob}
        onIrParaAprovadas={onIrAprov}
        onExecucaoConcluida={onConcluida}
      />
    );

    // Filtros de família e busca (> 6 estratégias)
    fireEvent.change(screen.getByLabelText('Família'), {
      target: { value: 'Reversão à média' },
    });
    fireEvent.change(screen.getByLabelText('Buscar (# ou nome)'), {
      target: { value: 'RSI' },
    });
    fireEvent.change(screen.getByLabelText('Estratégia'), {
      target: { value: 'reversao_media' },
    });
    expect(onSelecionar).toHaveBeenCalledWith('reversao_media');

    // Parâmetros dinâmicos (int, float, str e vazio)
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Stop ATR'), { target: { value: '2.5' } });
    fireEvent.change(screen.getByLabelText('Ativo'), { target: { value: 'petr4' } });
    expect(onChangeConfig).toHaveBeenCalled();

    // Atalhos de período (1M, 3M, 6M, 1A), número de pregões, datas limitadas a 1 ano e capital
    fireEvent.click(screen.getByRole('button', { name: '1M' }));
    fireEvent.click(screen.getByRole('button', { name: '3M' }));
    fireEvent.click(screen.getByRole('button', { name: '6M' }));
    fireEvent.click(screen.getByRole('button', { name: '1A' }));
    fireEvent.change(screen.getByLabelText('Nº de pregões'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Nº de pregões'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '2024-01-02' } });
    fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2026-06-30' } });
    fireEvent.change(screen.getByLabelText('Capital Inicial (R$)'), {
      target: { value: '250000' },
    });
    // Garantir que 2024-01-02 foi clamped para no máximo 1 ano atrás (2025-12-28)
    expect(onChangeConfig).toHaveBeenCalledWith(
      expect.objectContaining({ inicio: '2025-12-28', fim: '2026-12-28' })
    );

    // Expande custos e edita todos os campos com valores dentro das faixas HTML5
    fireEvent.click(screen.getByRole('button', { name: /Custos operacionais e liquidez/i }));
    const inputsCustos = screen.getAllByRole('spinbutton').slice(-4);
    fireEvent.change(inputsCustos[0], { target: { value: '0.05' } });
    fireEvent.change(inputsCustos[1], { target: { value: '0.01' } });
    fireEvent.change(inputsCustos[2], { target: { value: '0.05' } });
    fireEvent.change(inputsCustos[3], { target: { value: '5' } });

    // Dispara backtest -> estado rodando
    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));
    expect(await screen.findByText(/Rodando backtest/i)).toBeInTheDocument();

    // Estratégia indisponível (Fase D) exibe aviso e desabilita botão
    rerender(
      <BacktestTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={{ ...CONFIG_BASE, estrategia: 'vwap_balanco', parametros: {} }}
        onChangeConfig={onChangeConfig}
        onSelecionarEstrategia={onSelecionar}
        onIrParaRobustez={onIrRob}
      />
    );
    expect(screen.getByText(/Indisponível no momento/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Simulação em andamento|Executar Backtest/i })
    ).toBeDisabled();
    rerender(<div />);

    // Novo render com backtest aprovado (< 30 trades) -> exibe banner verde + botões
    const resAprov: ResultadoBacktest = {
      tipo: 'backtest',
      estrategia: 'tendencia',
      parametros: { canal: 20 },
      capital_inicial: 100_000,
      patrimonio_final: 140_000,
      benchmark_nome: 'BOVA11',
      metricas: {
        retorno_anual: 0.22,
        retorno_total: 0.4,
        cdi_anual: 0.12,
        volatilidade: 0.15,
        sharpe: 0.9,
        sharpe_ic90: [0.1, 1.5],
        drawdown_max: -0.1,
        calmar: 2.2,
        trades: 15,
        acerto: 0.6,
        fator_lucro: 2.1,
        expectativa: 0.0185,
        expectativa_brl: 185.5,
        ganho_medio: 0.045,
        perda_media: -0.021,
        payoff: 2.14,
        giro_anual: 2.0,
        exposicao_media: 0.7,
        custos_totais: 450,
      },
      curva: [
        { data: '2025-01-02', patrimonio: 100000, cdi: 100000, benchmark: 100000, drawdown: 0 },
        { data: '2026-12-28', patrimonio: 140000, cdi: 120000, benchmark: 115000, drawdown: -0.05 },
      ],
      trades: [],
      simplificacoes: [],
      aviso: 'Resultado passado não garante resultado futuro.',
    };
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'bt-ok' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'bt-ok',
      tipo: 'backtest',
      estrategia: 'tendencia',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resAprov,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    render(
      <BacktestTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onChangeConfig={onChangeConfig}
        onSelecionarEstrategia={onSelecionar}
        onIrParaRobustez={onIrRob}
        onIrParaAprovadas={onIrAprov}
        onExecucaoConcluida={onConcluida}
      />
    );
    fireEvent.click(screen.getAllByRole('button', { name: /Executar Backtest/i })[0]);
    expect(await screen.findByText(/Aprovada no Backtest/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver na aba Aprovadas/i }));
    expect(onIrAprov).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Abrir teste de Robustez/i }));
    expect(onIrRob).toHaveBeenCalledTimes(1);
    expect(onConcluida).toHaveBeenCalled();
  });

  it('RobustezTab cobre na_fila, rodando, erro, veredicto Resistiu sem walk-forward e botão Ver na aba Aprovadas', async () => {
    const onIrAprov = vi.fn();
    const onConcluida = vi.fn();

    // 1. na_fila + cancelar
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'rob-fila' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'rob-fila',
      tipo: 'robustez',
      estrategia: 'tendencia',
      status: 'na_fila',
      progresso: 0,
      erro: null,
      resultado: null,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });
    const { unmount } = render(
      <RobustezTab estrategias={SETE_ESTRATEGIAS} status={STATUS_OK} config={CONFIG_BASE} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Executar Teste de Robustez/i }));
    expect(await screen.findByText(/Teste de robustez na fila/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Parar acompanhamento/i }));
    unmount();

    // 2. rodando
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'rob-run' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'rob-run',
      tipo: 'robustez',
      estrategia: 'tendencia',
      status: 'rodando',
      progresso: 0.6,
      erro: null,
      resultado: null,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });
    const r2 = render(
      <RobustezTab estrategias={SETE_ESTRATEGIAS} status={STATUS_OK} config={CONFIG_BASE} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Executar Teste de Robustez/i }));
    expect(await screen.findByText(/Calculando estresse/i)).toBeInTheDocument();
    r2.unmount();

    // 3. Resistiu + walk_forward nulo
    const resResistiu: ResultadoRobustez = {
      tipo: 'robustez',
      estrategia: 'tendencia',
      parametros: { canal: 20 },
      veredicto: { status: 'Resistiu', motivos: ['Sobreviveu a custos em dobro e IC 90% > 0.'] },
      metricas_base: {
        retorno_anual: 0.24,
        cdi_anual: 0.12,
        volatilidade: 0.16,
        sharpe: 1.1,
        sharpe_ic90: [0.3, 1.9],
        drawdown_max: -0.12,
        calmar: 2.0,
        trades: 45,
        acerto: 0.58,
        fator_lucro: 1.9,
        giro_anual: 2.1,
        exposicao_media: 0.8,
        custos_totais: 900,
      },
      estresse: [
        {
          cenario: 'custos em dobro',
          retorno_anual: 0.19,
          cdi_anual: 0.12,
          volatilidade: 0.16,
          sharpe: 0.75,
          sharpe_ic90: [0.1, 1.4],
          drawdown_max: -0.13,
          calmar: 1.5,
          trades: 45,
          acerto: 0.55,
          fator_lucro: 1.7,
          giro_anual: 2.1,
          exposicao_media: 0.8,
          custos_totais: 1800,
        },
      ],
      walk_forward: null,
      walk_forward_aviso: 'Período insuficiente para walk-forward.',
      simplificacoes: [],
      aviso: 'Resultado passado não garante resultado futuro.',
    };
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'rob-ok' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'rob-ok',
      tipo: 'robustez',
      estrategia: 'tendencia',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resResistiu,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });
    render(
      <RobustezTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onIrParaAprovadas={onIrAprov}
        onExecucaoConcluida={onConcluida}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Executar Teste de Robustez/i }));
    expect(await screen.findByText('Resistiu')).toBeInTheDocument();
    expect(screen.getByText(/Todo o intervalo de 90% permanece acima de zero/i)).toBeInTheDocument();
    expect(screen.getByText(/Período insuficiente para walk-forward/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver na aba Aprovadas/i }));
    expect(onIrAprov).toHaveBeenCalledTimes(1);
    expect(onConcluida).toHaveBeenCalledTimes(1);
  });

  it('TriagemTab cobre controles de fase/parâmetros, na_fila, rodando, erro, filtros, CSV e abrir Backtest', async () => {
    const onAbrir = vi.fn();

    // 1. erro
    vi.mocked(labApi.criarExecucaoLaboratorio).mockRejectedValueOnce(new Error('Falha triagem'));
    const t1 = render(
      <TriagemTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onAbrirNoBacktest={onAbrir}
      />
    );
    // Toggle fase e inputs
    fireEvent.click(screen.getByRole('button', { name: 'D' }));
    fireEvent.click(screen.getByRole('button', { name: 'D' }));
    fireEvent.change(screen.getByLabelText(/Janela de reserva/i), { target: { value: '252' } });
    fireEvent.change(screen.getByLabelText(/Mínimo de trades/i), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/DSR mínimo/i), { target: { value: '0.9' } });
    fireEvent.click(screen.getByRole('button', { name: /Executar Triagem/i }));
    expect(await screen.findByText('Falha triagem')).toBeInTheDocument();
    t1.unmount();

    // 2. na_fila + rodando
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'tri-fila' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'tri-fila',
      tipo: 'triagem',
      estrategia: 'catalogo_triagem',
      status: 'na_fila',
      progresso: 0,
      erro: null,
      resultado: null,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });
    const t2 = render(
      <TriagemTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onAbrirNoBacktest={onAbrir}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Executar Triagem/i }));
    expect(await screen.findByText(/Triagem na fila/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Parar acompanhamento/i }));
    t2.unmount();

    // 3. concluida com 0 aprovadas -> aviso honesto, filtro, CSV e botão Backtest
    const resZero: ResultadoTriagem = {
      tipo: 'triagem',
      periodo_selecao: { inicio: '2022-01-03', fim: '2024-12-13', pregoes: 740 },
      periodo_reserva: { inicio: '2024-12-16', fim: '2026-12-28', pregoes: 504 },
      parametros_triagem: {
        min_trades: 30,
        dsr_min: 0.95,
        correlacao_max: 0.7,
        tentativas_contabilizadas: 95,
        sharpe_nulo_esperado: 1.47,
      },
      referencias: {
        cdi_anual_selecao: 0.121,
        cdi_anual_reserva: 0.142,
        bova11_anual_selecao: 0.069,
        aleatoria_retorno_anual: -0.08,
        aleatoria_sharpe: -1.3,
      },
      resumo: {
        total_catalogo: 1,
        avaliadas: 1,
        indisponiveis: 0,
        passaram_selecao: 0,
        finalistas_pos_correlacao: 0,
        aprovadas_reserva: 0,
      },
      placar: [
        {
          numero: 5,
          id: 'tendencia',
          nome: 'Rompimento de Donchian 20/10',
          familia: 'Seguir tendência',
          fase: 'Pronta',
          status: 'reprovada_selecao',
          cluster: null,
          motivos: ['DSR abaixo do mínimo'],
          retorno_anual: 0.15,
          retorno_custos_dobro: null,
          sharpe: 0.4,
          sharpe_ic90: [-0.1, 0.9],
          dsr: 0.05,
          drawdown_max: -0.18,
          trades: 42,
          acerto: 0.48,
          estavel_vizinhos: null,
          reserva: null,
        },
      ],
      aviso: 'Resultado passado não garante resultado futuro.',
    };
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'tri-0' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce({
      id: 'tri-0',
      tipo: 'triagem',
      estrategia: 'catalogo_triagem',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resZero,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });
    render(
      <TriagemTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onAbrirNoBacktest={onAbrir}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Executar Triagem/i }));
    expect(
      await screen.findByText(/Nenhuma estratégia sobreviveu a todos os filtros/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reprov. seleção' }));
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(URL.createObjectURL).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Backtest$/i }));
    expect(onAbrir).toHaveBeenCalledWith('tendencia');
  });

  it('AprovadasTab cobre carregando, erro, filtros, ordenações, CSVs e detalhes sem trades', () => {
    const onAtualizar = vi.fn();
    const onAbrir = vi.fn();
    const onRob = vi.fn();
    const onIrBt = vi.fn();
    const onIrTri = vi.fn();

    // 1. carregando + erro
    const { rerender } = render(
      <AprovadasTab
        dados={null}
        carregando={true}
        erro="Erro de rede"
        onAtualizar={onAtualizar}
        onAbrirNoBacktest={onAbrir}
        onValidarRobustez={onRob}
        onIrParaBacktest={onIrBt}
        onIrParaTriagem={onIrTri}
      />
    );
    expect(screen.getByText('Erro de rede')).toBeInTheDocument();
    expect(screen.getByText(/Carregando operações aprovadas/i)).toBeInTheDocument();

    // 2. vazio com execuções rodadas + CTAs
    const vazioComExecs: LaboratorioAprovadasResposta = {
      resumo: {
        total_execucoes_concluidas: 3,
        total_aprovadas: 0,
        por_triagem: 0,
        por_robustez: 0,
        por_backtest: 0,
        estrategias_unicas: 0,
        melhor_sharpe: null,
        melhor_retorno_anual: null,
      },
      criterios: { triagem: 't', robustez: 'r', backtest: 'b' },
      itens: [],
      aviso: 'Resultado passado não garante resultado futuro.',
    };
    rerender(
      <AprovadasTab
        dados={vazioComExecs}
        carregando={false}
        erro={null}
        onAtualizar={onAtualizar}
        onAbrirNoBacktest={onAbrir}
        onValidarRobustez={onRob}
        onIrParaBacktest={onIrBt}
        onIrParaTriagem={onIrTri}
      />
    );
    expect(screen.getByText(/Foram analisadas 3 execução/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ir para Backtest/i }));
    fireEvent.click(screen.getByRole('button', { name: /Rodar Triagem \(100\)/i }));
    expect(onIrBt).toHaveBeenCalledTimes(1);
    expect(onIrTri).toHaveBeenCalledTimes(1);

    // 3. com itens de Triagem (sem trades) e Backtest (com trades)
    const itemTri: OperacaoAprovadaItem = {
      id: 'tri:mom',
      execucao_id: 'tri-1',
      origem: 'triagem',
      nivel_rigor: 'Triagem (Reserva)',
      estrategia_id: 'momentum',
      numero: 58,
      nome: 'Momentum 12-1',
      familia: 'Momentum entre ações',
      fase: 'Pronta',
      parametros: {},
      inicio: '2022-01-03',
      fim: '2026-12-28',
      capital: 100_000,
      concluida_em: '2026-12-28T13:00:00Z',
      amostra_reduzida: false,
      motivos_aprovacao: ['Passou na reserva fora da amostra.'],
      metricas: {
        retorno_anual: 0.25,
        retorno_total: null,
        cdi_anual: 0.12,
        excesso_cdi: 0.13,
        sharpe: 1.4,
        sharpe_ic90: [0.5, 2.2],
        drawdown_max: -0.15,
        calmar: null,
        trades: 60,
        acerto: 0.6,
        fator_lucro: null,
        dsr: 0.97,
        retorno_custos_dobro: 0.21,
        reserva_retorno_anual: 0.19,
        reserva_sharpe: 0.85,
      },
      total_operacoes_positivas: 0,
      total_operacoes_negativas: 0,
      top_ativos: [],
      ultimas_operacoes: [],
    };
    const itemBt: OperacaoAprovadaItem = {
      ...itemTri,
      id: 'bt:tend',
      execucao_id: 'bt-1',
      origem: 'backtest',
      nivel_rigor: 'Backtest (> CDI)',
      estrategia_id: 'tendencia',
      numero: 5,
      nome: 'Rompimento de Donchian 20/10',
      familia: 'Seguir tendência',
      parametros: { canal: 20 },
      concluida_em: '2026-12-28T10:00:00Z',
      metricas: {
        ...itemTri.metricas,
        retorno_anual: 0.18,
        sharpe: 0.7,
        fator_lucro: 2.15,
        expectativa: 0.0248,
        expectativa_brl: 106.7,
        payoff: 2.44,
        dsr: null,
      },
      total_operacoes_positivas: 1,
      total_operacoes_negativas: 1,
      top_ativos: [{ ticker: 'PRIO3', trades: 2, acerto: 0.5, resultado_total: -120 }],
      ultimas_operacoes: [
        {
          ticker: 'PRIO3',
          entrada: '2026-01-05',
          saida: '2026-02-10',
          quantidade: 100,
          preco_medio: 40,
          preco_saida: 38.8,
          resultado: -120,
          retorno: -0.03,
          motivo: 'stop',
        },
      ],
    };

    const dadosCheios: LaboratorioAprovadasResposta = {
      resumo: {
        total_execucoes_concluidas: 5,
        total_aprovadas: 2,
        por_triagem: 1,
        por_robustez: 0,
        por_backtest: 1,
        estrategias_unicas: 2,
        melhor_sharpe: 1.4,
        melhor_retorno_anual: 0.25,
        melhor_expectativa: 0.0248,
      },
      criterios: { triagem: 't', robustez: 'r', backtest: 'b' },
      itens: [itemTri, itemBt],
      aviso: 'Resultado passado não garante resultado futuro.',
    };

    rerender(
      <AprovadasTab
        dados={dadosCheios}
        carregando={false}
        erro={null}
        onAtualizar={onAtualizar}
        onAbrirNoBacktest={onAbrir}
        onValidarRobustez={onRob}
        onIrParaBacktest={onIrBt}
        onIrParaTriagem={onIrTri}
      />
    );

    // Exportar CSV global + Atualizar
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(onAtualizar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Exportar CSV/i }));
    const csvAprov = gerarCsvAprovadas([itemTri, itemBt]);
    expect(csvAprov).toContain('expectativa_pct;expectativa_brl;payoff');
    expect(csvAprov).toContain('momentum;Momentum 12-1');
    expect(csvAprov).toContain('2.48;106.70;2.44');
    expect(screen.getAllByText('+2,48%').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Payoff: 2,44×/i)).toBeInTheDocument();

    // Ordenações
    const ordSel = screen.getByLabelText('Ordenar aprovadas');
    fireEvent.change(ordSel, { target: { value: 'retorno' } });
    fireEvent.change(ordSel, { target: { value: 'sharpe' } });
    fireEvent.change(ordSel, { target: { value: 'expectativa' } });
    fireEvent.change(ordSel, { target: { value: 'recentes' } });
    fireEvent.change(ordSel, { target: { value: 'rigor' } });

    // Filtro origem, família e busca sem resultado
    fireEvent.click(screen.getByRole('button', { name: /Triagem \(1\)/i }));
    expect(screen.queryByText('Rompimento de Donchian 20/10')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Todas \(2\)/i }));

    fireEvent.change(screen.getByLabelText('Filtrar aprovadas por família'), {
      target: { value: 'Seguir tendência' },
    });
    expect(screen.queryByText('Momentum 12-1')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filtrar aprovadas por família'), {
      target: { value: 'Todas' },
    });

    fireEvent.change(screen.getByLabelText('Buscar aprovadas por estratégia ou ativo'), {
      target: { value: 'NAO_EXISTE' },
    });
    expect(
      screen.getByText(/Nenhuma operação aprovada corresponde aos filtros/i)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar aprovadas por estratégia ou ativo'), {
      target: { value: '' },
    });

    // Expande item de Triagem (sem trades individuais) -> link Abrir no Backtest →
    const botoesDetalhes = screen.getAllByRole('button', { name: /Ver operações/i });
    fireEvent.click(botoesDetalhes[0]);
    expect(screen.getByText(/Parâmetros padrão do catálogo/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Abrir no Backtest →/i }));
    expect(onAbrir).toHaveBeenCalledWith(itemTri);

    // Expande item de Backtest -> exporta CSV operações
    fireEvent.click(botoesDetalhes[1]);
    fireEvent.click(screen.getByRole('button', { name: /CSV operações/i }));
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('BacktestTab e ResultadoLotePanel cobrem modo Por Categoria, Backtest Inteiro (Todas), ranking, filtros, CSV e ações', async () => {
    const onChangeConfig = vi.fn();
    const onSelecionar = vi.fn();
    const onIrRob = vi.fn();
    const onAbrirRobEst = vi.fn();
    const onIrAprov = vi.fn();

    const resLote: ResultadoBacktestLote = {
      tipo: 'backtest_lote',
      modo: 'categorias',
      familias: ['Seguir tendência', 'Reversão à média'],
      periodo: { inicio: '2022-01-03', fim: '2026-12-28', pregoes: 1244 },
      capital_inicial: 100_000,
      resumo: {
        total_acoes_universo: 544,
        executadas: 3,
        aprovadas: 1,
        reprovadas: 1,
        erros: 1,
        cdi_anual: 0.125,
        melhor_retorno_anual: 0.214,
        melhor_sharpe: 0.88,
        melhor_estrategia: 'Rompimento de Donchian 20/10',
      },
      resumo_por_categoria: [
        {
          familia: 'Seguir tendência',
          executadas: 2,
          aprovadas: 1,
          melhor_estrategia: 'Rompimento de Donchian 20/10',
          melhor_retorno_anual: 0.214,
          melhor_sharpe: 0.88,
        },
        {
          familia: 'Reversão à média',
          executadas: 1,
          aprovadas: 0,
          melhor_estrategia: 'RSI 2',
          melhor_retorno_anual: 0.08,
          melhor_sharpe: -0.2,
        },
      ],
      resultados: [
        {
          numero: 5,
          id: 'tendencia',
          nome: 'Rompimento de Donchian 20/10',
          familia: 'Seguir tendência',
          fase: 'Pronta',
          parametros: { canal: 20 },
          status: 'aprovada',
          amostra_reduzida: false,
          motivos: ['Superou CDI'],
          retorno_anual: 0.214,
          retorno_total: 1.5,
          cdi_anual: 0.125,
          excesso_cdi: 0.089,
          sharpe: 0.88,
          sharpe_ic90: [0.2, 1.5],
          drawdown_max: -0.14,
          calmar: 1.52,
          trades: 42,
          acerto: 0.55,
          fator_lucro: 1.8,
          expectativa: 0.0142,
          expectativa_brl: 142.5,
          ganho_medio: 0.041,
          perda_media: -0.0185,
          payoff: 2.22,
          exposicao_media: 0.7,
          custos_totais: 850,
          total_operacoes_positivas: 23,
          total_operacoes_negativas: 19,
          top_ativos: [],
          ultimas_operacoes: [],
        },
        {
          numero: 40,
          id: 'reversao_media',
          nome: 'RSI 2',
          familia: 'Reversão à média',
          fase: 'Pronta',
          parametros: {},
          status: 'reprovada',
          amostra_reduzida: false,
          motivos: ['Retorno abaixo do CDI'],
          retorno_anual: 0.08,
          retorno_total: 0.4,
          cdi_anual: 0.125,
          excesso_cdi: -0.045,
          sharpe: -0.2,
          sharpe_ic90: [-0.8, 0.4],
          drawdown_max: -0.22,
          calmar: 0.36,
          trades: 50,
          acerto: 0.45,
          fator_lucro: 0.9,
          expectativa: -0.0035,
          expectativa_brl: -35.0,
          ganho_medio: 0.02,
          perda_media: -0.0227,
          payoff: 0.88,
          exposicao_media: 0.4,
          custos_totais: 1100,
          total_operacoes_positivas: 0,
          total_operacoes_negativas: 0,
          top_ativos: [],
          ultimas_operacoes: [],
        },
        {
          numero: 7,
          id: 'media_200',
          nome: 'Média de 200',
          familia: 'Seguir tendência',
          fase: 'B',
          parametros: {},
          status: 'erro',
          amostra_reduzida: true,
          motivos: ['Erro simulado'],
          retorno_anual: null,
          retorno_total: null,
          cdi_anual: 0.125,
          excesso_cdi: null,
          sharpe: null,
          sharpe_ic90: [null, null],
          drawdown_max: null,
          calmar: null,
          trades: 0,
          acerto: null,
          fator_lucro: null,
          expectativa: null,
          expectativa_brl: null,
          ganho_medio: null,
          perda_media: null,
          payoff: null,
          exposicao_media: null,
          custos_totais: null,
          total_operacoes_positivas: 0,
          total_operacoes_negativas: 0,
          top_ativos: [],
          ultimas_operacoes: [],
        },
      ],
      simplificacoes: [],
      aviso: 'Resultado passado não garante resultado futuro.',
    };

    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'lote-1' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue({
      id: 'lote-1',
      tipo: 'backtest_lote',
      estrategia: 'lote:categorias',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resLote,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    const { unmount } = render(
      <BacktestTab
        estrategias={SETE_ESTRATEGIAS}
        status={STATUS_OK}
        config={CONFIG_BASE}
        onChangeConfig={onChangeConfig}
        onSelecionarEstrategia={onSelecionar}
        onIrParaRobustez={onIrRob}
        onAbrirRobustezEstrategia={onAbrirRobEst}
        onIrParaAprovadas={onIrAprov}
      />
    );

    // 1. Modo Por Categoria: sem categoria selecionada botão fica desabilitado
    fireEvent.click(screen.getByRole('button', { name: 'Por Categoria' }));
    expect(screen.getByRole('button', { name: /Executar Categorias \(0\)/i })).toBeDisabled();

    // Marcar todas -> Limpar -> selecionar 1 categoria -> executar
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    fireEvent.click(screen.getByRole('button', { name: /Seguir tendência/i }));
    fireEvent.click(screen.getByRole('button', { name: /Executar Categorias/i }));

    expect(
      await screen.findByText(/1 estratégia\(s\) aprovada\(s\) no backtest em lote/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/544 ações brasileiras da B3/i)).toBeInTheDocument();

    // Testa banner -> Ver na aba Aprovadas
    fireEvent.click(screen.getByRole('button', { name: /Ver na aba Aprovadas/i }));
    expect(onIrAprov).toHaveBeenCalledTimes(1);

    // Testa filtros, busca, ordenações, card de categoria e CSV
    fireEvent.click(screen.getByRole('button', { name: /Aprovadas \(1\)/i }));
    expect(screen.getByText(/Ranking do Backtest em Lote \(1 de 3\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reprovadas \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Todas \(3\)/i }));

    fireEvent.change(screen.getByLabelText('Filtrar lote por categoria'), {
      target: { value: 'Seguir tendência' },
    });
    fireEvent.change(screen.getByLabelText('Filtrar lote por categoria'), {
      target: { value: 'Todas' },
    });
    fireEvent.change(screen.getByLabelText('Buscar estratégia no lote'), {
      target: { value: 'Donchian' },
    });
    fireEvent.change(screen.getByLabelText('Buscar estratégia no lote'), {
      target: { value: '' },
    });

    const ordSel = screen.getByLabelText('Ordenar ranking do lote');
    fireEvent.change(ordSel, { target: { value: 'retorno' } });
    fireEvent.change(ordSel, { target: { value: 'sharpe' } });
    fireEvent.change(ordSel, { target: { value: 'drawdown' } });
    fireEvent.change(ordSel, { target: { value: 'acerto' } });
    fireEvent.change(ordSel, { target: { value: 'expectativa' } });
    expect(screen.getByText('+1,42%')).toBeInTheDocument();
    expect(screen.getByText('-0,35%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    const csvLote = gerarCsvLote(resLote.resultados);
    expect(csvLote).toContain('expectativa_pct;expectativa_brl;payoff');
    expect(csvLote).toContain('tendencia;Rompimento de Donchian 20/10');
    expect(csvLote).toContain('1.42;142.50;2.22');

    // Ações por linha: Robustez e Abrir
    fireEvent.click(screen.getAllByRole('button', { name: /Robustez/i })[0]);
    expect(onAbrirRobEst).toHaveBeenCalledWith('tendencia');
    fireEvent.click(screen.getAllByRole('button', { name: /Abrir/i })[0]);
    expect(onSelecionar).toHaveBeenCalledWith('tendencia');

    // 2. Modo Inteiro (Todas)
    fireEvent.click(screen.getByRole('button', { name: 'Inteiro (Todas)' }));
    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest Inteiro/i }));
    expect(labApi.criarExecucaoLaboratorio).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'backtest_lote',
        parametros: { modo: 'todas', familias: [] },
      })
    );
    unmount();

    // Render direto de ResultadoLotePanel clicando no card de categoria
    const onAb = vi.fn();
    render(
      <ResultadoLotePanel
        resultado={resLote}
        onAbrirEstrategia={onAb}
        onValidarRobustez={vi.fn()}
      />
    );
    const catBtn = screen.getByRole('button', { name: /Reversão à média/i });
    fireEvent.click(catBtn);
    fireEvent.click(catBtn);
  });
});
