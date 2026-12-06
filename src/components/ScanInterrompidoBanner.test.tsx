import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ScanInterrompidoBanner from './ScanInterrompidoBanner';

describe('ScanInterrompidoBanner', () => {
  it('avisa que o scan foi interrompido e que os resultados são parciais', () => {
    render(<ScanInterrompidoBanner concluidos={42} total={150} onRetry={() => {}} />);
    expect(
      screen.getByText(/Scan interrompido em 42 de 150 ativos/)
    ).toBeInTheDocument();
    expect(screen.getByText(/os resultados abaixo são parciais/)).toBeInTheDocument();
  });

  it('é anunciado como alerta para leitores de tela', () => {
    render(<ScanInterrompidoBanner concluidos={1} total={2} onRetry={() => {}} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('chama onRetry ao clicar em "Tentar novamente"', () => {
    const onRetry = vi.fn();
    render(<ScanInterrompidoBanner concluidos={10} total={20} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
