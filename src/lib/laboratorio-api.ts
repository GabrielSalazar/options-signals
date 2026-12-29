import api from '@/lib/api';
import type {
  CriarExecucaoPayload,
  EstrategiaDefinicao,
  ExecucaoResposta,
  IndicadorDefinicao,
  LaboratorioAprovadasResposta,
  LaboratorioMercado,
  LaboratorioStatus,
  OrigemAprovacao,
  ResultadoBacktest,
  ResultadoBacktestLote,
  ResultadoRobustez,
  ResultadoTriagem,
} from '@/types/laboratorio';

const BRL_FMT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL_COMPACTO_FMT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export async function fetchLaboratorioStatus(): Promise<LaboratorioStatus> {
  const { data } = await api.get<LaboratorioStatus>('/laboratorio/status');
  return data;
}

export async function fetchLaboratorioMercado(): Promise<LaboratorioMercado> {
  const { data } = await api.get<LaboratorioMercado>('/laboratorio/mercado');
  return data;
}

export async function fetchLaboratorioEstrategias(): Promise<EstrategiaDefinicao[]> {
  const { data } = await api.get<EstrategiaDefinicao[]>('/laboratorio/estrategias');
  return data;
}

export async function fetchLaboratorioIndicadores(): Promise<IndicadorDefinicao[]> {
  const { data } = await api.get<IndicadorDefinicao[]>('/laboratorio/indicadores');
  return data;
}

export async function fetchLaboratorioAprovadas(filtros?: {
  origem?: OrigemAprovacao;
  min_trades?: number;
  limite?: number;
}): Promise<LaboratorioAprovadasResposta> {
  const { data } = await api.get<LaboratorioAprovadasResposta>('/laboratorio/aprovadas', {
    params: filtros,
  });
  return data;
}

export async function criarExecucaoLaboratorio(
  payload: CriarExecucaoPayload
): Promise<{ id: string }> {
  const { data } = await api.post<{ id: string }>('/laboratorio/execucoes', payload);
  return data;
}

export async function fetchExecucaoLaboratorio<
  T = ResultadoBacktest | ResultadoBacktestLote | ResultadoRobustez | ResultadoTriagem,
>(id: string): Promise<ExecucaoResposta<T>> {
  const { data } = await api.get<ExecucaoResposta<T>>(
    `/laboratorio/execucoes/${encodeURIComponent(id)}`
  );
  return data;
}

/**
 * Formata uma FRAÇÃO DECIMAL vinda do backend (ex.: 0.123) em porcentagem PT-BR ("12,3%").
 * Ponto único de conversão fração -> porcentagem na interface (Decisão 5).
 */
export function fmtFracaoPct(
  fracao: number | null | undefined,
  casas = 1,
  comSinal = false
): string {
  if (fracao == null || !Number.isFinite(fracao)) return '—';
  const pct = fracao * 100;
  const sinal = comSinal && pct > 0 ? '+' : '';
  return `${sinal}${pct.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })}%`;
}

export function fmtNumeroBr(valor: number | null | undefined, casas = 2): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

export function fmtBrlBr(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return BRL_FMT.format(valor);
}

export function fmtBrlCompacto(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return BRL_COMPACTO_FMT.format(valor);
}

export function fmtDataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const partes = iso.slice(0, 10).split('-');
  if (partes.length !== 3) return iso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

/** Considera base desatualizada se o último pregão tiver mais de 5 dias corridos de defasagem. */
export function estaDesatualizado(
  ultimoPregao: string | null | undefined,
  agora: Date = new Date()
): boolean {
  if (!ultimoPregao) return false;
  const dt = new Date(`${ultimoPregao.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const diffDias = (agora.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24);
  return diffDias > 5;
}
