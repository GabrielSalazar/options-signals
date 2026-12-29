import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/lib/api';
import {
  criarExecucaoLaboratorio,
  estaDesatualizado,
  fetchExecucaoLaboratorio,
  fetchLaboratorioAprovadas,
  fetchLaboratorioEstrategias,
  fetchLaboratorioIndicadores,
  fetchLaboratorioMercado,
  fetchLaboratorioStatus,
  fmtBrlBr,
  fmtBrlCompacto,
  fmtDataBr,
  fmtFracaoPct,
  fmtNumeroBr,
} from '@/lib/laboratorio-api';

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('laboratorio-api', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('consulta todos os endpoints GET e POST do Laboratório com URLs e params corretos', async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: { acoes: 400 } })
      .mockResolvedValueOnce({ data: { data: '2026-12-28' } })
      .mockResolvedValueOnce({ data: [{ id: 'tendencia' }] })
      .mockResolvedValueOnce({ data: [{ id: 'sma' }] })
      .mockResolvedValueOnce({ data: { itens: [] } })
      .mockResolvedValueOnce({ data: { id: 'exec-1', status: 'concluida' } });
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 'exec-1' } });

    expect(await fetchLaboratorioStatus()).toEqual({ acoes: 400 });
    expect(api.get).toHaveBeenNthCalledWith(1, '/laboratorio/status');

    expect(await fetchLaboratorioMercado()).toEqual({ data: '2026-12-28' });
    expect(api.get).toHaveBeenNthCalledWith(2, '/laboratorio/mercado');

    expect(await fetchLaboratorioEstrategias()).toEqual([{ id: 'tendencia' }]);
    expect(api.get).toHaveBeenNthCalledWith(3, '/laboratorio/estrategias');

    expect(await fetchLaboratorioIndicadores()).toEqual([{ id: 'sma' }]);
    expect(api.get).toHaveBeenNthCalledWith(4, '/laboratorio/indicadores');

    expect(await fetchLaboratorioAprovadas({ origem: 'backtest', min_trades: 30 })).toEqual({
      itens: [],
    });
    expect(api.get).toHaveBeenNthCalledWith(5, '/laboratorio/aprovadas', {
      params: { origem: 'backtest', min_trades: 30 },
    });

    expect(await fetchExecucaoLaboratorio('exec/1')).toEqual({
      id: 'exec-1',
      status: 'concluida',
    });
    expect(api.get).toHaveBeenNthCalledWith(6, '/laboratorio/execucoes/exec%2F1');

    const payload = {
      tipo: 'backtest' as const,
      estrategia: 'tendencia',
      parametros: { canal: 20 },
      inicio: '2024-01-01',
      fim: '2026-12-28',
      capital: 100000,
      custos: { taxas_b3: 0.0003, corretagem: 0, slippage: 0.0005, participacao_max: 0.05 },
    };
    expect(await criarExecucaoLaboratorio(payload)).toEqual({ id: 'exec-1' });
    expect(api.post).toHaveBeenCalledWith('/laboratorio/execucoes', payload);
  });

  it('formata frações, números, moedas e datas corretamente (incluindo nulos e inválidos)', () => {
    expect(fmtFracaoPct(null)).toBe('—');
    expect(fmtFracaoPct(Number.NaN)).toBe('—');
    expect(fmtFracaoPct(0.1234, 1, true)).toBe('+12,3%');
    expect(fmtFracaoPct(-0.085, 1, true)).toBe('-8,5%');
    expect(fmtFracaoPct(0, 1, true)).toBe('0,0%');

    expect(fmtNumeroBr(null)).toBe('—');
    expect(fmtNumeroBr(Number.POSITIVE_INFINITY)).toBe('—');
    expect(fmtNumeroBr(1.456, 2)).toBe('1,46');

    expect(fmtBrlBr(null)).toBe('—');
    expect(fmtBrlBr(1234.5)).toContain('1.234,50');

    expect(fmtBrlCompacto(undefined)).toBe('—');
    expect(fmtBrlCompacto(1_500_000)).toMatch(/1,5/);

    expect(fmtDataBr(null)).toBe('—');
    expect(fmtDataBr('2026-12-28T10:00:00Z')).toBe('28/12/2026');
    expect(fmtDataBr('invalida')).toBe('invalida');
  });

  it('detecta base desatualizada apenas acima de 5 dias corridos', () => {
    const agora = new Date('2026-12-28T12:00:00Z');
    expect(estaDesatualizado(null, agora)).toBe(false);
    expect(estaDesatualizado('nao-e-data', agora)).toBe(false);
    expect(estaDesatualizado('2026-12-25', agora)).toBe(false);
    expect(estaDesatualizado('2026-12-20', agora)).toBe(true);
  });
});
