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

export const MAX_DIAS_BACKTEST = 366;
export const MAX_PREGOES_BACKTEST = 252;
export const MIN_PREGOES_BACKTEST = 5;

const DIAS_UTEIS_ANO_CALENDARIO = 261;

export function diasCalendarioPeriodo(isoInicio: string, isoFim: string): number {
  const dIni = new Date(`${isoInicio.slice(0, 10)}T12:00:00Z`);
  const dFim = new Date(`${isoFim.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dIni.getTime()) || Number.isNaN(dFim.getTime())) return 0;
  return Math.round((dFim.getTime() - dIni.getTime()) / (1000 * 60 * 60 * 24));
}

export function subtrairAnosIso(
  isoFim: string,
  anos: number,
  isoMin?: string | null
): string {
  const d = new Date(`${isoFim.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoFim;
  d.setUTCFullYear(d.getUTCFullYear() - anos);
  const candidato = d.toISOString().slice(0, 10);
  if (isoMin && candidato < isoMin) return isoMin;
  return candidato;
}

export function subtrairMesesIso(
  isoFim: string,
  meses: number,
  isoMin?: string | null
): string {
  const d = new Date(`${isoFim.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoFim;
  d.setUTCMonth(d.getUTCMonth() - meses);
  const candidato = d.toISOString().slice(0, 10);
  if (isoMin && candidato < isoMin) return isoMin;
  return candidato;
}

/**
 * Retrocede aproximadamente `pregoes` pregões B3 a partir de `isoFim`,
 * respeitando sempre `MIN_PREGOES_BACKTEST` (5) e o teto de 1 ano (`MAX_PREGOES_BACKTEST` = 252).
 */
export function subtrairPregoesIso(
  isoFim: string,
  pregoes: number,
  isoMin?: string | null
): string {
  const alvo = Math.max(
    MIN_PREGOES_BACKTEST,
    Math.min(MAX_PREGOES_BACKTEST, Math.round(pregoes))
  );
  const limiteUmAno = subtrairAnosIso(isoFim, 1, isoMin);
  if (alvo >= MAX_PREGOES_BACKTEST) return limiteUmAno;

  const d = new Date(`${isoFim.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoFim;
  let passos = Math.max(1, Math.round(alvo * (DIAS_UTEIS_ANO_CALENDARIO / MAX_PREGOES_BACKTEST)) - 1);
  while (passos > 0) {
    d.setUTCDate(d.getUTCDate() - 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      passos -= 1;
    }
  }
  const candidato = d.toISOString().slice(0, 10);
  return candidato < limiteUmAno ? limiteUmAno : candidato;
}

/** Estima a quantidade de pregões B3 no intervalo `[isoInicio, isoFim]` (máx. 252 para 1 ano). */
export function estimarPregoesPeriodo(isoInicio: string, isoFim: string): number {
  const dIni = new Date(`${isoInicio.slice(0, 10)}T12:00:00Z`);
  const dFim = new Date(`${isoFim.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dIni.getTime()) || Number.isNaN(dFim.getTime()) || dFim < dIni) return 0;
  let diasUteis = 0;
  const cursor = new Date(dIni.getTime());
  while (cursor <= dFim && diasUteis <= 400) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) diasUteis += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const estimativa = Math.round(diasUteis * (MAX_PREGOES_BACKTEST / DIAS_UTEIS_ANO_CALENDARIO));
  return Math.max(1, Math.min(MAX_PREGOES_BACKTEST, estimativa));
}

/**
 * Garante que a janela `[inicio, fim]` fique estritamente dentro de no máximo 1 ano
 * para trás a partir de `isoUltimoPregao` (ou `fim`), nunca excedendo 1 ano de extensão.
 */
export function limitarJanelaUmAno(
  isoInicio: string,
  isoFim: string,
  isoPrimeiroPregao?: string | null,
  isoUltimoPregao?: string | null
): { inicio: string; fim: string; inicioMinimo: string } {
  const fimBase =
    isoUltimoPregao && isoFim > isoUltimoPregao ? isoUltimoPregao : isoFim;
  const limiteBase = subtrairAnosIso(isoUltimoPregao ?? fimBase, 1, isoPrimeiroPregao);
  const fim = fimBase < limiteBase ? (isoUltimoPregao ?? limiteBase) : fimBase;
  const limitePorFim = subtrairAnosIso(fim, 1, isoPrimeiroPregao);
  const inicioMinimo = limiteBase > limitePorFim ? limiteBase : limitePorFim;
  let inicio = isoInicio < inicioMinimo ? inicioMinimo : isoInicio;
  if (inicio > fim) inicio = inicioMinimo;
  return { inicio, fim, inicioMinimo };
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
