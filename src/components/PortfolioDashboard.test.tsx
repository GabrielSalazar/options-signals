import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createSimState, openOperation } from '@/lib/montagem-state';
import { listExpiries } from '@/lib/montagem-engine';
import { loadMontagemState, saveMontagemState } from '@/lib/montagem-link';
import PortfolioDashboard from './PortfolioDashboard';

// Mock Recharts ResponsiveContainer para jsdom sem layout real
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="recharts-mock">{children}</div>
    ),
  };
});

describe('PortfolioDashboard', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    // Evita chamadas reais de rede durante os testes
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('offline in test'))
    );
  });

  function seedFiveOperations() {
    const state = createSimState(Date.UTC(2026, 11, 7));
    const exps = listExpiries(state.simDate, 4);
    openOperation(state, 'VALE3', 'Personalizada', [[1, 'C', 58, 100, exps[1]]]);
    openOperation(state, 'MGLU3', 'Bull Call Spread', [
      [1, 'C', 10, 100, exps[0]],
      [-1, 'C', 11, 100, exps[0]],
    ]);
    openOperation(state, 'ITUB4', 'Bull Call Spread', [
      [1, 'C', 40, 100, exps[0]],
      [-1, 'C', 42, 100, exps[0]],
    ]);
    saveMontagemState(state);
    return state;
  }

  it('carrega todas as operações montadas do localStorage e sincroniza contadores', async () => {
    seedFiveOperations();
    render(<PortfolioDashboard />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Abertas (5)' })).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'Encerradas (0)' })).toBeInTheDocument();
    expect(screen.getByText('Long Straddle')).toBeInTheDocument();
    expect(screen.getByText('Iron Condor')).toBeInTheDocument();
    expect(screen.getByText('Personalizada')).toBeInTheDocument();
    expect(screen.getAllByText('Bull Call Spread')).toHaveLength(2);
    expect(screen.getByText(/Sincronizado com sua carteira da Montagem/i)).toBeInTheDocument();
  });

  it('permite renomear, armar alvo TP/SL e encerrar uma operação sincronizando com a Montagem', async () => {
    seedFiveOperations();
    render(<PortfolioDashboard />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Abertas (5)' })).toBeInTheDocument();
    });

    // Filtra apenas VALE3 para isolar o card Personalizada
    fireEvent.click(screen.getByRole('button', { name: 'VALE3 (1)' }));
    expect(screen.getByText('Personalizada')).toBeInTheDocument();

    // Expande o card
    fireEvent.click(screen.getByText('Personalizada'));

    // Renomeia a operação
    fireEvent.click(screen.getByRole('button', { name: /Renomear/i }));
    const renameInput = screen.getByLabelText(/Nome da operação/i);
    fireEvent.change(renameInput, { target: { value: 'Call Direcional VALE3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(screen.getByText('Call Direcional VALE3')).toBeInTheDocument();
    expect(
      loadMontagemState()?.ops.some((o) => o.tk === 'VALE3' && o.name === 'Call Direcional VALE3')
    ).toBe(true);

    // Arma alvo TP/SL
    fireEvent.click(screen.getByRole('button', { name: /Armar Alvo TP\/SL/i }));
    fireEvent.click(screen.getByRole('button', { name: /Salvar alvo/i }));
    expect(
      loadMontagemState()?.ops.find((o) => o.tk === 'VALE3')?.trigger
    ).toEqual({ tp: 30, sl: 35 });

    // Encerra a operação a mercado
    fireEvent.click(screen.getByRole('button', { name: /Encerrar a mercado/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirmar encerramento/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Abertas (4)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Encerradas (1)' })).toBeInTheDocument();
    });

    const persisted = loadMontagemState();
    const closedVale = persisted?.ops.find((o) => o.tk === 'VALE3');
    expect(closedVale?.status).toBe('closed');
    expect(closedVale?.realized).not.toBeNull();
  });
});
