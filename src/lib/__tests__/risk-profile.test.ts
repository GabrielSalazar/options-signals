import { describe, it, expect } from 'vitest';
import { FILTROS_PERFIL, descreverAvaliacao, passaNoPerfil } from '@/lib/risk-profile';
import type { Signal } from '@/types/signals';

const avaliado = {
  perfis_risco: {
    CONSERVADOR: { elegivel: false, motivos: ['spread 8.0% acima de 5.0%'], ressalvas: [] },
    MODERADO: { elegivel: true, motivos: [], ressalvas: ['evento COPOM'] },
    AGRESSIVO: { elegivel: true, motivos: [], ressalvas: [] },
  },
} as unknown as Signal;

const semAvaliacao = {} as unknown as Signal;

describe('FILTROS_PERFIL', () => {
  it('começa por TODOS e segue do mais ao menos restritivo', () => {
    expect(FILTROS_PERFIL).toEqual(['TODOS', 'CONSERVADOR', 'MODERADO', 'AGRESSIVO']);
  });
});

describe('passaNoPerfil', () => {
  it('TODOS mostra qualquer sinal, inclusive sem avaliação', () => {
    expect(passaNoPerfil(avaliado, 'TODOS')).toBe(true);
    expect(passaNoPerfil(semAvaliacao, 'TODOS')).toBe(true);
  });

  it('perfil específico mostra só sinais elegíveis', () => {
    expect(passaNoPerfil(avaliado, 'CONSERVADOR')).toBe(false);
    expect(passaNoPerfil(avaliado, 'MODERADO')).toBe(true);
  });

  it('sinal sem avaliação não aparece em perfil específico', () => {
    expect(passaNoPerfil(semAvaliacao, 'AGRESSIVO')).toBe(false);
  });
});

describe('descreverAvaliacao', () => {
  it('lista os motivos quando não enquadra', () => {
    expect(descreverAvaliacao(avaliado, 'CONSERVADOR')).toBe(
      'Não enquadra: spread 8.0% acima de 5.0%',
    );
  });

  it('lista as ressalvas quando enquadra com ressalva', () => {
    expect(descreverAvaliacao(avaliado, 'MODERADO')).toBe('Enquadra · Ressalvas: evento COPOM');
  });

  it('enquadra sem ressalvas', () => {
    expect(descreverAvaliacao(avaliado, 'AGRESSIVO')).toBe('Enquadra');
  });

  it('indica ausência de avaliação', () => {
    expect(descreverAvaliacao(semAvaliacao, 'MODERADO')).toBe('Sem avaliação de perfil');
  });
});
