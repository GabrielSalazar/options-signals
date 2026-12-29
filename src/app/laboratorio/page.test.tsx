import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LaboratorioPage from './page';
import { gerarCsvTrades } from '@/components/laboratorio/TabelaTrades';
import * as labApi from '@/lib/laboratorio-api';
import type {
  EstrategiaDefinicao,
  ExecucaoResposta,
  LaboratorioMercado,
  LaboratorioStatus,
  ResultadoBacktest,
  ResultadoRobustez,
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
  criarExecucaoLaboratorio: vi.fn(),
  fetchExecucaoLaboratorio: vi.fn(),
}));

const ESTRATEGIAS_MOCK: EstrategiaDefinicao[] = [
  {
    id: 'tendencia',
    nome: 'Tendência (Rompimento Donchian)',
    descricao: 'Rompimento do canal acima da média longa.',
    parametros: [
      { nome: 'canal', label: 'Canal de entrada (pregões)', tipo: 'int', min: 5, max: 120, padrao: 20, passo: 1 },
      { nome: 'saida', label: 'Canal de saída (pregões)', tipo: 'int', min: 2, max: 60, padrao: 10, passo: 1 },
    ],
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

describe('LaboratorioPage (/laboratorio)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(labApi.fetchLaboratorioEstrategias).mockResolvedValue(ESTRATEGIAS_MOCK);
    vi.mocked(labApi.fetchLaboratorioMercado).mockResolvedValue(MERCADO_OK);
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
});
