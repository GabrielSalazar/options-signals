import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PerfilSelector from './PerfilSelector';

describe('PerfilSelector', () => {
  it('mostra as quatro opções e marca a ativa', () => {
    render(<PerfilSelector valor="MODERADO" onChange={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Moderado' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('chama onChange com o perfil clicado', () => {
    const onChange = vi.fn();
    render(<PerfilSelector valor="TODOS" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Conservador' }));
    expect(onChange).toHaveBeenCalledWith('CONSERVADOR');
  });
});
