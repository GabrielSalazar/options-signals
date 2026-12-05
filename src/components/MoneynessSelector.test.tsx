import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MoneynessSelector from './MoneynessSelector';

describe('MoneynessSelector', () => {
  it('renderiza Todas, ITM, ATM e OTM marcando a série ativa', () => {
    render(<MoneynessSelector valor="ATM" onChange={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'ATM' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'ITM' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'OTM' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('dispara onChange com a série clicada', () => {
    const onChange = vi.fn();
    render(<MoneynessSelector valor="TODAS" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'ITM' }));
    expect(onChange).toHaveBeenCalledWith('ITM');
  });
});
