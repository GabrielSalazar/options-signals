/** Contratos TypeScript da API do Laboratório de Ações (/laboratorio/*).
 *
 * Invariante de unidades (Decisão 5 do plano):
 * Todas as métricas percentuais vindas do backend são FRAÇÕES DECIMAIS
 * (ex.: 0.123 = 12,3%, -0.085 = -8,5%). A multiplicação por 100 ocorre
 * exclusivamente nas funções de formatação da interface.
 */

export interface LaboratorioStatus {
  ultimo_pregao: string | null;
  primeiro_pregao: string | null;
  acoes: number;
  eventos_suspeitos: number;
  limite_dias_backtest?: number;
  max_pregoes_backtest?: number;
}

export interface MercadoDestaque {
  ticker: string;
  fechamento: number | null;
  variacao_dia: number | null; // fração decimal
  volume_relativo: number | null; // múltiplo (1.0 = normal)
  cmf: number | null; // -1 a +1
  nova_maxima_20d: boolean;
  acima_mm200: boolean;
  financeiro: number | null; // R$
}

export interface LaboratorioMercado {
  data: string | null;
  amplitude_200: number | null; // fração decimal (0 a 1)
  altas: number;
  baixas: number;
  estaveis: number;
  total_ativos: number;
  destaques: MercadoDestaque[];
}

export interface ParametroEstrategia {
  nome: string;
  label: string;
  tipo: 'int' | 'float' | 'str';
  min: number | null;
  max: number | null;
  padrao: number | string;
  passo?: number | null;
}

export interface EstrategiaDefinicao {
  numero: number;
  id: string;
  nome: string;
  familia: string;
  fase: 'Pronta' | 'B' | 'C' | 'D';
  indicadores: number[];
  descricao: string;
  disponivel: boolean;
  motivo_indisponivel: string | null;
  parametros: ParametroEstrategia[];
}

export interface IndicadorDefinicao {
  numero: number;
  id: string;
  nome: string;
  familia: string;
  padrao: string;
  aquecimento: number;
}

export interface CustosConfig {
  taxas_b3: number;
  corretagem: number;
  slippage: number;
  participacao_max: number;
}

export type TipoExecucao = 'backtest' | 'backtest_lote' | 'robustez' | 'triagem';
export type StatusExecucao = 'na_fila' | 'rodando' | 'concluida' | 'falhou';

export interface CriarExecucaoPayload {
  tipo: TipoExecucao;
  estrategia: string;
  parametros: Record<string, unknown>;
  inicio: string;
  fim: string;
  capital: number;
  custos: CustosConfig;
}

export interface BacktestMetricas {
  retorno_anual: number | null;
  retorno_total?: number | null;
  cdi_anual: number | null;
  volatilidade: number | null;
  sharpe: number | null;
  sharpe_ic90: [number | null, number | null];
  drawdown_max: number | null;
  calmar: number | null;
  trades: number;
  acerto: number | null;
  fator_lucro: number | null;
  expectativa?: number | null;
  expectativa_brl?: number | null;
  ganho_medio?: number | null;
  perda_media?: number | null;
  payoff?: number | null;
  giro_anual: number | null;
  exposicao_media: number | null;
  custos_totais: number | null;
}

export interface CurvaPonto {
  data: string;
  patrimonio: number;
  cdi: number;
  benchmark: number | null;
  drawdown: number | null;
}

export interface TradeRegistro {
  ticker: string;
  entrada: string;
  saida: string;
  quantidade: number;
  preco_medio: number;
  preco_saida: number;
  resultado: number;
  retorno: number | null; // fração decimal
  motivo: string;
}

export interface ResultadoBacktest {
  tipo: 'backtest';
  estrategia: string;
  parametros: Record<string, number | string>;
  capital_inicial: number;
  patrimonio_final: number;
  benchmark_nome: string | null;
  metricas: BacktestMetricas;
  curva: CurvaPonto[];
  trades: TradeRegistro[];
  ativos_quarentena?: string[];
  simplificacoes: string[];
  aviso: string;
}

export interface ResultadoBacktestLoteItem {
  numero: number;
  id: string;
  nome: string;
  familia: string;
  fase: string;
  parametros: Record<string, number | string>;
  status: 'aprovada' | 'reprovada' | 'erro';
  amostra_reduzida: boolean;
  motivos: string[];
  retorno_anual: number | null;
  retorno_total: number | null;
  cdi_anual: number | null;
  excesso_cdi: number | null;
  sharpe: number | null;
  sharpe_ic90: [number | null, number | null];
  drawdown_max: number | null;
  calmar: number | null;
  trades: number;
  acerto: number | null;
  fator_lucro: number | null;
  expectativa?: number | null;
  expectativa_brl?: number | null;
  ganho_medio?: number | null;
  perda_media?: number | null;
  payoff?: number | null;
  exposicao_media: number | null;
  custos_totais: number | null;
  total_operacoes_positivas: number;
  total_operacoes_negativas: number;
  top_ativos: AtivoDestaqueAprovada[];
  ultimas_operacoes: TradeRegistro[];
}

export interface ResumoCategoriaLote {
  familia: string;
  executadas: number;
  aprovadas: number;
  melhor_estrategia: string | null;
  melhor_retorno_anual: number | null;
  melhor_sharpe: number | null;
}

export interface ResultadoBacktestLote {
  tipo: 'backtest_lote';
  modo: 'todas' | 'categorias';
  familias: string[];
  periodo: { inicio: string; fim: string; pregoes: number };
  capital_inicial: number;
  resumo: {
    total_acoes_universo: number;
    executadas: number;
    aprovadas: number;
    reprovadas: number;
    erros: number;
    cdi_anual: number | null;
    melhor_retorno_anual: number | null;
    melhor_sharpe: number | null;
    melhor_expectativa?: number | null;
    melhor_estrategia: string | null;
  };
  resumo_por_categoria: ResumoCategoriaLote[];
  resultados: ResultadoBacktestLoteItem[];
  ativos_quarentena?: string[];
  simplificacoes: string[];
  aviso: string;
}

export interface CenarioEstresse extends BacktestMetricas {
  cenario: string;
}

export interface WalkForwardCurvaPonto {
  data: string;
  patrimonio: number;
  cdi: number;
}

export interface WalkForwardResultado {
  treino_pregoes: number;
  teste_pregoes: number;
  metricas_fora_amostra: {
    retorno_anual: number | null;
    cdi_anual: number | null;
    sharpe: number | null;
    drawdown_max: number | null;
  };
  curva: WalkForwardCurvaPonto[];
  janelas: Array<Record<string, string | number | null>>;
}

export interface VeredictoRobustez {
  status: 'Resistiu' | 'Frágil' | 'Inconclusivo';
  motivos: string[];
}

export interface ResultadoRobustez {
  tipo: 'robustez';
  estrategia: string;
  parametros: Record<string, number | string>;
  veredicto: VeredictoRobustez;
  metricas_base: BacktestMetricas;
  estresse: CenarioEstresse[];
  walk_forward: WalkForwardResultado | null;
  walk_forward_aviso: string | null;
  ativos_quarentena?: string[];
  simplificacoes: string[];
  aviso: string;
}

export type StatusPlacarTriagem =
  | 'aprovada'
  | 'reprovada_reserva'
  | 'eliminada_correlacao'
  | 'reprovada_selecao'
  | 'indisponivel';

export interface PlacarTriagemItem {
  numero: number;
  id: string;
  nome: string;
  familia: string;
  fase: string;
  status: StatusPlacarTriagem;
  cluster: number | null;
  motivos: string[];
  retorno_anual: number | null;
  retorno_custos_dobro: number | null;
  sharpe: number | null;
  sharpe_ic90: [number | null, number | null];
  dsr: number | null;
  drawdown_max: number | null;
  trades: number;
  acerto: number | null;
  estavel_vizinhos: boolean | null;
  reserva: {
    retorno_anual: number | null;
    cdi_anual: number | null;
    sharpe: number | null;
    drawdown_max: number | null;
    trades: number;
  } | null;
}

export interface ResultadoTriagem {
  tipo: 'triagem';
  periodo_selecao: { inicio: string; fim: string; pregoes: number };
  periodo_reserva: { inicio: string; fim: string; pregoes: number };
  parametros_triagem: {
    min_trades: number;
    dsr_min: number;
    correlacao_max: number;
    tentativas_contabilizadas: number;
    sharpe_nulo_esperado: number | null;
  };
  referencias: {
    cdi_anual_selecao: number | null;
    cdi_anual_reserva: number | null;
    bova11_anual_selecao: number | null;
    aleatoria_retorno_anual: number | null;
    aleatoria_sharpe: number | null;
  };
  resumo: {
    total_catalogo: number;
    avaliadas: number;
    indisponiveis: number;
    passaram_selecao: number;
    finalistas_pos_correlacao: number;
    aprovadas_reserva: number;
  };
  placar: PlacarTriagemItem[];
  ativos_quarentena?: string[];
  aviso: string;
}

export interface ExecucaoResposta<
  T = ResultadoBacktest | ResultadoBacktestLote | ResultadoRobustez | ResultadoTriagem,
> {
  id: string;
  tipo: TipoExecucao;
  estrategia: string;
  status: StatusExecucao;
  progresso: number;
  erro: string | null;
  resultado: T | null;
  criada_em: string | null;
  iniciada_em: string | null;
  concluida_em: string | null;
}

export interface ConfiguracaoSimulacao {
  estrategia: string;
  parametros: Record<string, number | string>;
  inicio: string;
  fim: string;
  capital: number;
  custos: CustosConfig;
}

export type OrigemAprovacao = 'triagem' | 'robustez' | 'backtest';

export interface AtivoDestaqueAprovada {
  ticker: string;
  trades: number;
  acerto: number | null; // fração decimal
  resultado_total: number | null; // R$
}

export interface MetricasOperacaoAprovada {
  retorno_anual: number | null; // fração decimal
  retorno_total: number | null; // fração decimal
  cdi_anual: number | null; // fração decimal
  excesso_cdi: number | null; // fração decimal
  sharpe: number | null;
  sharpe_ic90: [number | null, number | null];
  drawdown_max: number | null; // fração decimal
  calmar: number | null;
  trades: number;
  acerto: number | null; // fração decimal
  fator_lucro: number | null;
  expectativa?: number | null; // fração decimal por operação
  expectativa_brl?: number | null; // R$ médio por operação
  payoff?: number | null;
  dsr: number | null;
  retorno_custos_dobro: number | null; // fração decimal
  reserva_retorno_anual: number | null; // fração decimal
  reserva_sharpe: number | null;
}

export interface OperacaoAprovadaItem {
  id: string;
  execucao_id: string;
  origem: OrigemAprovacao;
  nivel_rigor: string;
  estrategia_id: string;
  numero: number;
  nome: string;
  familia: string;
  fase: string;
  parametros: Record<string, number | string>;
  inicio: string;
  fim: string;
  capital: number;
  concluida_em: string | null;
  amostra_reduzida: boolean;
  motivos_aprovacao: string[];
  metricas: MetricasOperacaoAprovada;
  total_operacoes_positivas: number;
  total_operacoes_negativas: number;
  top_ativos: AtivoDestaqueAprovada[];
  ultimas_operacoes: TradeRegistro[];
}

export interface LaboratorioAprovadasResumo {
  total_execucoes_concluidas: number;
  total_aprovadas: number;
  por_triagem: number;
  por_robustez: number;
  por_backtest: number;
  estrategias_unicas: number;
  melhor_sharpe: number | null;
  melhor_retorno_anual: number | null;
  melhor_expectativa?: number | null;
}

export interface LaboratorioAprovadasResposta {
  resumo: LaboratorioAprovadasResumo;
  criterios: {
    triagem: string;
    robustez: string;
    backtest: string;
  };
  itens: OperacaoAprovadaItem[];
  aviso: string;
}
