import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BacktestPage from './page';
import { runBacktest } from '@/lib/api';

vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal<typeof import('recharts')>();
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 300 }}>{children}</div>
    ),
  };
});

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  runBacktest: vi.fn(),
}));

describe('BacktestPage (/backtest — regressão Tarefa 0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mostra aviso de prêmio teórico e não multiplica porcentagens por 100 duas vezes', async () => {
    vi.mocked(runBacktest).mockResolvedValue({
      sinais: 10,
      metrics: {
        win_rate: 50.0,
        total_return: 12.5,
        max_drawdown: 4.2,
        expectancy: 125.0,
        trades: 10,
      },
      equity_curve: [10000, 11250],
      data: [],
    });

    render(<BacktestPage />);

    // Aviso visível de prêmio teórico
    expect(screen.getByText(/prêmio teórico \(Black-Scholes\)/i)).toBeInTheDocument();
    // Seletor falso de estratégia foi removido
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Executar Backtest/i }));

    // 50.0 deve renderizar como 50.0% (jamais 5000.0%)
    const matchesWin = await screen.findAllByText('50.0%');
    expect(matchesWin.length).toBeGreaterThan(0);
    expect(screen.queryByText('5000.0%')).not.toBeInTheDocument();

    const matchesRet = screen.getAllByText('+12.5%');
    expect(matchesRet.length).toBeGreaterThan(0);
    expect(screen.queryByText('1250.0%')).not.toBeInTheDocument();
  });
});
