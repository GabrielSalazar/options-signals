import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useExecucao } from './useExecucao';
import * as labApi from '@/lib/laboratorio-api';
import type { CriarExecucaoPayload, ExecucaoResposta, ResultadoBacktest } from '@/types/laboratorio';

vi.mock('@/lib/laboratorio-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/laboratorio-api')>()),
  criarExecucaoLaboratorio: vi.fn(),
  fetchExecucaoLaboratorio: vi.fn(),
}));

const PAYLOAD: CriarExecucaoPayload = {
  tipo: 'backtest',
  estrategia: 'tendencia',
  parametros: { canal: 20 },
  inicio: '2024-01-01',
  fim: '2025-12-31',
  capital: 100000,
  custos: { taxas_b3: 0.0003, corretagem: 0, slippage: 0.0005, participacao_max: 0.05 },
};

function makeResp(
  status: ExecucaoResposta<ResultadoBacktest>['status'],
  extra: Partial<ExecucaoResposta<ResultadoBacktest>> = {}
): ExecucaoResposta<ResultadoBacktest> {
  return {
    id: 'exec-1',
    tipo: 'backtest',
    estrategia: 'tendencia',
    status,
    progresso: status === 'concluida' ? 1 : status === 'rodando' ? 0.5 : 0,
    erro: null,
    resultado: null,
    criada_em: '2026-12-28T10:00:00Z',
    iniciada_em: null,
    concluida_em: null,
    ...extra,
  };
}

describe('useExecucao', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('percorre na_fila -> rodando -> concluida e encerra polling', async () => {
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-1' });
    vi.mocked(labApi.fetchExecucaoLaboratorio)
      .mockResolvedValueOnce(makeResp('na_fila'))
      .mockResolvedValueOnce(makeResp('rodando', { progresso: 0.45 }))
      .mockResolvedValueOnce(makeResp('concluida', { progresso: 1 }));

    const { result } = renderHook(() => useExecucao<ResultadoBacktest>({ pollIntervalMs: 500 }));

    await act(async () => {
      await result.current.iniciar(PAYLOAD);
    });
    expect(result.current.execucao?.status).toBe('na_fila');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.execucao?.status).toBe('rodando');
    expect(result.current.execucao?.progresso).toBe(0.45);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.execucao?.status).toBe('concluida');
    expect(result.current.emAndamento).toBe(false);

    // Polling parou após concluida
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(labApi.fetchExecucaoLaboratorio).toHaveBeenCalledTimes(3);
  });

  it('encerra polling e expõe erro quando execução falha', async () => {
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-err' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValueOnce(
      makeResp('falhou', { id: 'exec-err', erro: 'Base COTAHIST vazia.' })
    );

    const { result } = renderHook(() => useExecucao<ResultadoBacktest>({ pollIntervalMs: 500 }));

    await act(async () => {
      await result.current.iniciar(PAYLOAD);
    });
    expect(result.current.erro).toBe('Base COTAHIST vazia.');
    expect(result.current.emAndamento).toBe(false);
  });

  it('cancela polling ao desmontar o componente', async () => {
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValue({ id: 'exec-unmount' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue(makeResp('na_fila'));

    const { result, unmount } = renderHook(() =>
      useExecucao<ResultadoBacktest>({ pollIntervalMs: 500 })
    );

    await act(async () => {
      await result.current.iniciar(PAYLOAD);
    });
    expect(labApi.fetchExecucaoLaboratorio).toHaveBeenCalledTimes(1);

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(labApi.fetchExecucaoLaboratorio).toHaveBeenCalledTimes(1);
  });

  it('expõe erro quando polling falha após retentativas e suporta cancelar e resetar', async () => {
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'exec-poll-err' });
    vi.mocked(labApi.fetchExecucaoLaboratorio)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce(new Error('Network Error'));

    const { result } = renderHook(() => useExecucao<ResultadoBacktest>({ pollIntervalMs: 500 }));

    await act(async () => {
      await result.current.iniciar(PAYLOAD);
    });
    // Primeira falha de rede tenta novamente sem abortar imediatamente
    expect(result.current.erro).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.erro).toMatch(/Conexão interrompida/i);
    expect(result.current.emAndamento).toBe(false);

    // resetar limpa estado completamente
    act(() => {
      result.current.resetar();
    });
    expect(result.current.execucao).toBeNull();
    expect(result.current.erro).toBeNull();

    // cancelar interrompe polling ativo e limpa status pendente
    vi.mocked(labApi.criarExecucaoLaboratorio).mockResolvedValueOnce({ id: 'exec-cancel' });
    vi.mocked(labApi.fetchExecucaoLaboratorio).mockResolvedValue(makeResp('rodando'));
    await act(async () => {
      await result.current.iniciar(PAYLOAD);
    });
    expect(result.current.execucao?.status).toBe('rodando');

    act(() => {
      result.current.cancelar();
    });
    expect(result.current.execucao).toBeNull();
    expect(result.current.emAndamento).toBe(false);
  });
});
