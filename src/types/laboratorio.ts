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
  id: string;
  nome: string;
  descricao: string;
  parametros: ParametroEstrategia[];
}

export interface CustosConfig {
  taxas_b3: number;
  corretagem: number;
  slippage: number;
  participacao_max: number;
}

export type TipoExecucao = 'backtest' | 'robustez';
export type StatusExecucao = 'na_fila' | 'rodando' | 'concluida' | 'falhou';

export interface CriarExecucaoPayload {
  tipo: TipoExecucao;
  estrategia: string;
  parametros: Record<string, number | string>;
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

export interface ExecucaoResposta<T = ResultadoBacktest | ResultadoRobustez> {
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
