import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LaboratorioPage from './page';
import { gerarCsvTrades } from '@/components/laboratorio/TabelaTrades';
import * as labApi from '@/lib/laboratorio-api';
import type {
  EstrategiaDefinicao,
  ExecucaoResposta,
  LaboratorioAprovadasResposta,
  LaboratorioMercado,
  LaboratorioStatus,
  ResultadoBacktest,
  ResultadoRobustez,
  ResultadoTriagem,
} from '@/types/laboratorio';

// Mock Recharts ResponsiveContainer em happy-dom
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
  fetchLaboratorioStatus: vi.fn(),
  fetchLaboratorioMercado: vi.fn(),
  fetchLaboratorioEstrategias: vi.fn(),
  fetchLaboratorioAprovadas: vi.fn(),
  criarExecucaoLaboratorio: vi.fn(),
  fetchExecucaoLaboratorio: vi.fn(),
}));

const ESTRATEGIAS_MOCK: EstrategiaDefinicao[] = [
  {
    numero: 5,
    id: 'tendencia',
    nome: 'Rompimento de Donchian 20/10',
    familia: 'Seguir tendência',
    fase: 'Pronta',
    indicadores: [81, 1, 45],
    descricao: 'Rompimento do canal acima da média longa.',
    disponivel: true,
    motivo_indisponivel: null,
    parametros: [
      { nome: 'canal', label: 'Canal de entrada (pregões)', tipo: 'int', min: 5, max: 120, padrao: 20, passo: 1 },
      { nome: 'saida', label: 'Canal de saída (pregões)', tipo: 'int', min: 2, max: 60, padrao: 10, passo: 1 },
    ],
  },
  {
    numero: 79,
    id: 'vwap_balanco',
    nome: 'VWAP desde o balanço',
    familia: 'Volume e fluxo',
    fase: 'D',
    indicadores: [68],
    descricao: 'Compra acima do VWAP ancorado no balanço.',
    disponivel: false,
    motivo_indisponivel: 'Requer calendário histórico oficial de divulgação de balanços (ITR/DFP CVM).',
    parametros: [],
  },
];

const STATUS_OK: LaboratorioStatus = {
  primeiro_pregao: '2022-01-03',
  ultimo_pregao: new Date().toISOString().slice(0, 10),
  acoes: 412,
  eventos_suspeitos: 0,
};

const MERCADO_OK: LaboratorioMercado = {
  data: STATUS_OK.ultimo_pregao,
  amplitude_200: 0.625, // fração -> deve formatar como 62,5%
  altas: 240,
  baixas: 150,
  estaveis: 22,
  total_ativos: 412,
  destaques: [
    {
      ticker: 'PETR4',
      fechamento: 38.5,
      variacao_dia: 0.0425, // fração -> +4,25%
      volume_relativo: 2.1,
      cmf: 0.28,
      nova_maxima_20d: true,
      acima_mm200: true,
      financeiro: 1_200_000_000,
    },
  ],
};

function resultadoBacktestMock(tradesCount = 45): ResultadoBacktest {
  return {
    tipo: 'backtest',
    estrategia: 'tendencia',
    parametros: { canal: 20, saida: 10 },
    capital_inicial: 100000,
    patrimonio_final: 138500,
    benchmark_nome: 'BOVA11',
    metricas: {
      retorno_anual: 0.142, // fração -> +14,2%
      retorno_total: 0.385, // fração -> +38,5%
      cdi_anual: 0.118, // fração -> 11,8%
      volatilidade: 0.184,
      sharpe: 0.42,
      sharpe_ic90: [-0.15, 0.98],
      drawdown_max: -0.165, // fração -> -16,5%
      calmar: 0.86,
      trades: tradesCount,
      acerto: tradesCount > 0 ? 0.54 : null, // fração -> 54,0%
      fator_lucro: tradesCount > 0 ? 1.48 : null,
      giro_anual: 2.4,
      exposicao_media: 0.78,
      custos_totais: 842.5,
    },
    curva: [
      { data: '2024-01-02', patrimonio: 100000, cdi: 100000, benchmark: 100000, drawdown: 0 },
      { data: '2024-12-30', patrimonio: 138500, cdi: 111800, benchmark: 115000, drawdown: -0.05 },
    ],
    trades:
      tradesCount > 0
        ? [
            {
              ticker: 'VALE3',
              entrada: '2024-02-01',
              saida: '2024-03-10',
              quantidade: 100,
              preco_medio: 62.5,
              preco_saida: 68.75,
              resultado: 620.0,
              retorno: 0.1,
              motivo: 'sinal',
            },
          ]
        : [],
    simplificacoes: ['Apenas posições compradas.'],
    aviso: 'Resultado passado não garante resultado futuro.',
  };
}

function resultadoRobustezMock(): ResultadoRobustez {
  return {
    tipo: 'robustez',
    estrategia: 'tendencia',
    parametros: { canal: 20, saida: 10 },
    veredicto: {
      status: 'Frágil',
      motivos: ['O intervalo de 90% do Sharpe inclui zero — o resultado pode ser explicado por acaso.'],
    },
    metricas_base: resultadoBacktestMock(45).metricas,
    estresse: [
      { cenario: 'base', ...resultadoBacktestMock(45).metricas },
      {
        cenario: 'custos em dobro',
        ...resultadoBacktestMock(45).metricas,
        retorno_anual: 0.092,
      },
      {
        cenario: 'um pregão de atraso',
        ...resultadoBacktestMock(45).metricas,
        retorno_anual: 0.105,
      },
    ],
    walk_forward: {
      treino_pregoes: 252,
      teste_pregoes: 63,
      metricas_fora_amostra: {
        retorno_anual: 0.112,
        cdi_anual: 0.118,
        sharpe: -0.05,
        drawdown_max: -0.14,
      },
      curva: [
        { data: '2025-01-02', patrimonio: 100000, cdi: 100000 },
        { data: '2025-06-30', patrimonio: 105400, cdi: 105900 },
      ],
      janelas: [{ inicio_teste: '2025-01-02', canal: 20, saida: 10, sharpe_treino: 0.65 }],
    },
    walk_forward_aviso: null,
    simplificacoes: ['Apenas posições compradas.'],
    aviso: 'Resultado passado não garante resultado futuro.',
  };
}

const APROVADAS_VAZIA: LaboratorioAprovadasResposta = {
  resumo: {
    total_execucoes_concluidas: 0,
    total_aprovadas: 0,
    por_triagem: 0,
    por_robustez: 0,
    por_backtest: 0,
    estrategias_unicas: 0,
    melhor_sharpe: null,
    melhor_retorno_anual: null,
  },
  criterios: {
    triagem: 'Aprovada na janela de reserva fora da amostra.',
    robustez: 'Veredicto Resistiu.',
    backtest: 'Retorno anual > CDI anual e Sharpe > 0.',
  },
  itens: [],
  aviso: 'Resultado passado não garante resultado futuro.',
};

const APROVADAS_MOCK: LaboratorioAprovadasResposta = {
  resumo: {
    total_execucoes_concluidas: 4,
    total_aprovadas: 2,
    por_triagem: 0,
    por_robustez: 1,
    por_backtest: 1,
    estrategias_unicas: 1,
    melhor_sharpe: 0.92,
    melhor_retorno_anual: 0.194,
  },
  criterios: APROVADAS_VAZIA.criterios,
  itens: [
    {
      id: 'rob-1:tendencia',
      execucao_id: 'rob-1',
      origem: 'robustez',
      nivel_rigor: 'Robustez (Resistiu)',
      estrategia_id: 'tendencia',
      numero: 5,
      nome: 'Rompimento de Donchian 20/10',
      familia: 'Seguir tendência',
      fase: 'Pronta',
      parametros: { canal: 20, saida: 10 },
      inicio: '2022-01-03',
      fim: '2026-12-28',
      capital: 100000,
      concluida_em: '2026-12-28T12:00:00Z',
      amostra_reduzida: false,
      motivos_aprovacao: ['Resistiu a custos em dobro e IC 90% acima de zero.'],
      metricas: {
        retorno_anual: 0.194,
        retorno_total: null,
        cdi_anual: 0.12,
        excesso_cdi: 0.074,
        sharpe: 0.92,
        sharpe_ic90: [0.25, 1.55],
        drawdown_max: -0.145,
        calmar: 1.33,
        trades: 48,
        acerto: 0.56,
        fator_lucro: 1.72,
        dsr: null,
        retorno_custos_dobro: 0.168,
        reserva_retorno_anual: 0.152,
        reserva_sharpe: 0.61,
      },
      total_operacoes_positivas: 0,
      total_operacoes_negativas: 0,
      top_ativos: [],
      ultimas_operacoes: [],
    },
    {
      id: 'bt-1:tendencia',
      execucao_id: 'bt-1',
      origem: 'backtest',
      nivel_rigor: 'Backtest (> CDI)',
      estrategia_id: 'tendencia',
      numero: 5,
      nome: 'Rompimento de Donchian 20/10',
      familia: 'Seguir tendência',
      fase: 'Pronta',
      parametros: { canal: 25, saida: 12 },
      inicio: '2024-01-02',
      fim: '2026-12-28',
      capital: 100000,
      concluida_em: '2026-12-28T11:00:00Z',
      amostra_reduzida: true,
      motivos_aprovacao: ['Retorno anual superou o CDI com Sharpe positivo.'],
      metricas: {
        retorno_anual: 0.162,
        retorno_total: 0.34,
        cdi_anual: 0.12,
        excesso_cdi: 0.042,
        sharpe: 0.58,
        sharpe_ic90: [-0.05, 1.15],
        drawdown_max: -0.11,
        calmar: 1.47,
        trades: 18,
        acerto: 0.611,
        fator_lucro: 1.85,
        dsr: null,
        retorno_custos_dobro: null,
        reserva_retorno_anual: null,
        reserva_sharpe: null,
      },
      total_operacoes_positivas: 11,
      total_operacoes_negativas: 7,
      top_ativos: [
        { ticker: 'WEGE3', trades: 4, acerto: 0.75, resultado_total: 4250.0 },
      ],
      ultimas_operacoes: [
        {
          ticker: 'WEGE3',
          entrada: '2026-08-05',
          saida: '2026-09-12',
          quantidade: 100,
          preco_medio: 48.0,
          preco_saida: 54.0,
          resultado: 595.0,
          retorno: 0.124,
          motivo: 'sinal',
        },
      ],
    },
  ],
  aviso: 'Resultado passado não garante resultado futuro.',
};

describe('LaboratorioPage (/laboratorio)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(labApi.fetchLaboratorioEstrategias).mockResolvedValue(ESTRATEGIAS_MOCK);
    vi.mocked(labApi.fetchLaboratorioMercado).mockResolvedValue(MERCADO_OK);
    vi.mocked(labApi.fetchLaboratorioAprovadas).mockResolvedValue(APROVADAS_VAZIA);
  });

  it('exibe estado obrigatório "sem dados" e desabilita execução quando base está vazia', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue({
      ultimo_pregao: null,
      primeiro_pregao: null,
      acoes: 0,
      eventos_suspeitos: 0,
    });

    render(<LaboratorioPage />);

    expect(
      await screen.findByText(/Nenhuma cotação COTAHIST carregada ainda neste ambiente/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Executar Backtest/i })).toBeDisabled();
  });

  it('exibe alerta de "dados desatualizados" quando último pregão tem mais de 5 dias', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue({
      primeiro_pregao: '2020-01-02',
      ultimo_pregao: '2020-06-15',
      acoes: 300,
      eventos_suspeitos: 2,
    });

    render(<LaboratorioPage />);

    expect(await screen.findByText('Dados desatualizados')).toBeInTheDocument();
    expect(screen.getByText(/2 evento\(s\) suspeito\(s\) em quarentena/i)).toBeInTheDocument();
  });

  it('formata corretamente frações decimais na aba Mercado e na aba Backtest', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-ok' });
    const respConcluida: ExecucaoResposta<ResultadoBacktest> = {
      id: 'exec-ok',
      tipo: 'backtest',
      estrategia: 'tendencia',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resultadoBacktestMock(45),
      criada_em: '2026-12-28T10:00:00Z',
      iniciada_em: '2026-12-28T10:00:01Z',
      concluida_em: '2026-12-28T10:00:03Z',
    };
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue(respConcluida);

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    // 1. Executa Backtest e valida formatação de frações (0.142 -> +14,2%, -0.165 -> -16,5%, 0.54 -> 54,0%)
    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));

    expect(await screen.findByText('+14,2%')).toBeInTheDocument();
    expect(screen.getByText('-16,5%')).toBeInTheDocument();
    expect(screen.getByText(/54,0%/)).toBeInTheDocument();
    expect(screen.getByText('VALE3')).toBeInTheDocument();
    expect(screen.getByText('Resultado passado não garante resultado futuro.')).toBeInTheDocument();

    // 2. Muda para aba Mercado e valida frações (0.625 -> 62,5%, 0.0425 -> +4,25%)
    fireEvent.click(screen.getByRole('tab', { name: /Mercado/i }));
    expect(await screen.findByText('62,5%')).toBeInTheDocument();
    expect(screen.getByText('PETR4')).toBeInTheDocument();
    expect(screen.getByText('+4,25%')).toBeInTheDocument();
  });

  it('exibe estado "zero trades" quando backtest termina sem operações', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-zero' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue({
      id: 'exec-zero',
      tipo: 'backtest',
      estrategia: 'tendencia',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resultadoBacktestMock(0),
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));
    expect(await screen.findByText(/Nenhuma operação encerrada no período/i)).toBeInTheDocument();
  });

  it('exibe estado "na fila" e estado "erro" no ciclo de execução', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-fila' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue({
      id: 'exec-fila',
      tipo: 'backtest',
      estrategia: 'tendencia',
      status: 'na_fila',
      progresso: 0,
      erro: null,
      resultado: null,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));
    expect(await screen.findByText('Simulação na fila')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Parar acompanhamento/i }));

    // Agora simula erro
    vi.mocked(labApi.criarExecucaoLaboratorio).mockRejectedValueOnce(new Error('Fila cheia'));
    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));
    expect(await screen.findByText('Fila cheia')).toBeInTheDocument();
  });

  it('exibe veredicto, IC 90% incluindo zero, estresse e aviso fixo na aba Robustez', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-rob' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue({
      id: 'exec-rob',
      tipo: 'robustez',
      estrategia: 'tendencia',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resultadoRobustezMock(),
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('tab', { name: /Robustez/i }));
    fireEvent.click(screen.getByRole('button', { name: /Executar Teste de Robustez/i }));

    await waitFor(() => {
      expect(screen.getByText('Frágil')).toBeInTheDocument();
    });
    expect(screen.getByText(/O limite inferior do intervalo inclui zero/i)).toBeInTheDocument();
    expect(screen.getByText('custos em dobro')).toBeInTheDocument();
    expect(screen.getByText('um pregão de atraso')).toBeInTheDocument();
    expect(screen.getByText('Resultado passado não garante resultado futuro.')).toBeInTheDocument();
  });

  it('gera CSV válido com cabeçalho e dados das operações', () => {
    const csv = gerarCsvTrades(resultadoBacktestMock(1).trades);
    expect(csv).toContain('ticker;entrada;saida;quantidade');
    expect(csv).toContain('VALE3;2024-02-01;2024-03-10;100;62.5000;68.7500;10.00;620.00;sinal');
  });

  it('executa Triagem (100), exibe placar completo e permite abrir estratégia no Backtest', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-tri' });
    const resTriagem: ResultadoTriagem = {
      tipo: 'triagem',
      periodo_selecao: { inicio: '2022-01-03', fim: '2024-12-30', pregoes: 750 },
      periodo_reserva: { inicio: '2025-01-02', fim: '2026-12-28', pregoes: 500 },
      parametros_triagem: {
        min_trades: 30,
        dsr_min: 0.95,
        correlacao_max: 0.7,
        tentativas_contabilizadas: 95,
        sharpe_nulo_esperado: 0.81,
      },
      referencias: {
        cdi_anual_selecao: 0.12,
        cdi_anual_reserva: 0.14,
        bova11_anual_selecao: 0.08,
        aleatoria_retorno_anual: 0.09,
        aleatoria_sharpe: -0.1,
      },
      resumo: {
        total_catalogo: 2,
        avaliadas: 1,
        indisponiveis: 1,
        passaram_selecao: 1,
        finalistas_pos_correlacao: 1,
        aprovadas_reserva: 1,
      },
      placar: [
        {
          numero: 5,
          id: 'tendencia',
          nome: 'Rompimento de Donchian 20/10',
          familia: 'Seguir tendência',
          fase: 'Pronta',
          status: 'aprovada',
          cluster: 1,
          motivos: [],
          retorno_anual: 0.215,
          retorno_custos_dobro: 0.182,
          sharpe: 1.15,
          sharpe_ic90: [0.35, 1.9],
          dsr: 0.98,
          drawdown_max: -0.14,
          trades: 62,
          acerto: 0.52,
          estavel_vizinhos: true,
          reserva: {
            retorno_anual: 0.19,
            cdi_anual: 0.14,
            sharpe: 0.65,
            drawdown_max: -0.11,
            trades: 34,
          },
        },
        {
          numero: 79,
          id: 'vwap_balanco',
          nome: 'VWAP desde o balanço',
          familia: 'Volume e fluxo',
          fase: 'D',
          status: 'indisponivel',
          cluster: null,
          motivos: ['Requer calendário histórico oficial de divulgação de balanços (ITR/DFP CVM).'],
          retorno_anual: null,
          retorno_custos_dobro: null,
          sharpe: null,
          sharpe_ic90: [null, null],
          dsr: null,
          drawdown_max: null,
          trades: 0,
          acerto: null,
          estavel_vizinhos: null,
          reserva: null,
        },
      ],
      aviso: 'Resultado passado não garante resultado futuro.',
    };
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue({
      id: 'exec-tri',
      tipo: 'triagem',
      estrategia: 'catalogo_triagem',
      status: 'concluida',
      progresso: 1,
      erro: null,
      resultado: resTriagem,
      criada_em: null,
      iniciada_em: null,
      concluida_em: null,
    });

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('tab', { name: /Triagem \(100\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Executar Triagem/i }));

    expect(await screen.findByText('Aprovada (Reserva)')).toBeInTheDocument();
    expect(screen.getByText('+21,5%')).toBeInTheDocument();
    expect(screen.getByText('+19,0%')).toBeInTheDocument();
    expect(screen.getByText('VWAP desde o balanço')).toBeInTheDocument();
  });

  it('exibe aba Aprovadas com operações que passaram no backtest, filtro >= 30 trades e detalhes dos trades', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.fetchLaboratorioAprovadas).mockResolvedValue(APROVADAS_MOCK);

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    // Abre a 5ª aba (Aprovadas)
    fireEvent.click(screen.getByRole('tab', { name: /Aprovadas/i }));

    expect(
      await screen.findByText('Operações e Estratégias Aprovadas no Backtest')
    ).toBeInTheDocument();
    expect(screen.getByText('Robustez (Resistiu)')).toBeInTheDocument();
    expect(screen.getByText('Backtest (> CDI)')).toBeInTheDocument();
    expect(screen.getAllByText('+19,4%').length).toBeGreaterThan(0);
    expect(screen.getByText('+16,2%')).toBeInTheDocument();

    // Expande operações do item de backtest e valida ticker/retorno
    fireEvent.click(screen.getByRole('button', { name: /Ver operações \(18\)/i }));
    expect(await screen.findByText(/Operações recentes do backtest/i)).toBeInTheDocument();
    expect(screen.getAllByText('WEGE3').length).toBeGreaterThan(0);
    expect(screen.getByText('+12,40%')).toBeInTheDocument();

    // Ativa filtro "Exigir >= 30 trades" -> oculta o item de 18 trades, mantém o de 48
    fireEvent.click(screen.getByLabelText(/Exigir ≥ 30 trades/i));
    expect(screen.queryByText('Backtest (> CDI)')).not.toBeInTheDocument();
    expect(screen.getByText('Robustez (Resistiu)')).toBeInTheDocument();

    // Desmarca filtro e clica em "Validar Robustez" no item de backtest -> navega para aba Robustez
    fireEvent.click(screen.getByLabelText(/Exigir ≥ 30 trades/i));
    fireEvent.click(screen.getByRole('button', { name: /Validar Robustez/i }));
    expect(await screen.findByText(/Bateria de Robustez/i)).toBeInTheDocument();
  });

  it('exibe estado vazio orientativo na aba Aprovadas quando nenhuma execução passou ainda', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.fetchLaboratorioAprovadas).mockResolvedValue(APROVADAS_VAZIA);

    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('tab', { name: /Aprovadas/i }));
    expect(
      await screen.findByText('Nenhuma operação aprovada registrada ainda')
    ).toBeInTheDocument();
  });

  it('trata erros iniciais de status/aprovadas e permite abrir estratégia da aba Aprovadas no Backtest', async () => {
    vi.mocked(labApi.fetchLaboratorioStatus).mockRejectedValueOnce(new Error('API fora do ar'));
    vi.mocked(labApi.fetchLaboratorioAprovadas).mockRejectedValue(new Error('Falha aprovadas'));

    const { unmount } = render(<LaboratorioPage />);
    expect(await screen.findByText('API fora do ar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Aprovadas/i }));
    expect(await screen.findByText('Falha aprovadas')).toBeInTheDocument();
    unmount();

    vi.mocked(labApi.fetchLaboratorioStatus).mockResolvedValue(STATUS_OK);
    vi.mocked(labApi.fetchLaboratorioAprovadas).mockResolvedValue(APROVADAS_MOCK);
    render(<LaboratorioPage />);
    await screen.findByText(/412 ativos/i);

    fireEvent.click(screen.getByRole('tab', { name: /Aprovadas/i }));
    const btnsBacktest = await screen.findAllByRole('button', { name: /Abrir no Backtest/i });
    fireEvent.click(btnsBacktest[0]);
    expect(await screen.findByText(/Configuração do Backtest/i)).toBeInTheDocument();
  });
});
