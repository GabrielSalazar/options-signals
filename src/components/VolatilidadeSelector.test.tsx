import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import VolatilidadeSelector from './VolatilidadeSelector';

describe('VolatilidadeSelector', () => {
  it('renderiza as cinco opções (Todas + 4 níveis) marcando a ativa', () => {
    render(<VolatilidadeSelector valor="BAIXISSIMA" onChange={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Baixíssima' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Baixa' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Alta' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Altíssima' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('chama onChange com o nível clicado', () => {
    const onChange = vi.fn();
    render(<VolatilidadeSelector valor="TODAS" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Altíssima' }));
    expect(onChange).toHaveBeenCalledWith('ALTISSIMA');
  });
});
