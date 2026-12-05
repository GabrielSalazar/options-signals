import type { PerfilRisco, Signal } from '@/types/signals';

export type FiltroPerfil = PerfilRisco | 'TODOS';

export const PERFIS: readonly PerfilRisco[] = ['CONSERVADOR', 'MODERADO', 'AGRESSIVO'];

export const FILTROS_PERFIL: readonly FiltroPerfil[] = ['TODOS', ...PERFIS];

export const FILTRO_LABEL: Record<FiltroPerfil, string> = {
  TODOS: 'Todos',
  CONSERVADOR: 'Conservador',
  MODERADO: 'Moderado',
  AGRESSIVO: 'Agressivo',
};

/** Sinal sem avaliação (anterior à Etapa 1) só aparece no filtro "TODOS". */
export function passaNoPerfil(signal: Signal, filtro: FiltroPerfil): boolean {
  if (filtro === 'TODOS') return true;
  return signal.perfis_risco?.[filtro]?.elegivel === true;
}

/** Texto do tooltip do selo: motivos da reprovação e ressalvas. */
export function descreverAvaliacao(signal: Signal, perfil: PerfilRisco): string {
  const avaliacao = signal.perfis_risco?.[perfil];
  if (!avaliacao) return 'Sem avaliação de perfil';
  const partes = [
    avaliacao.elegivel ? 'Enquadra' : `Não enquadra: ${avaliacao.motivos.join('; ')}`,
  ];
  if (avaliacao.ressalvas.length > 0) partes.push(`Ressalvas: ${avaliacao.ressalvas.join('; ')}`);
  return partes.join(' · ');
}
