// Matches exactly the dict returned by core_engine.analisar_ativo()
export type PerfilRisco = 'CONSERVADOR' | 'MODERADO' | 'AGRESSIVO'
export type Moneyness = 'ITM' | 'ATM' | 'OTM'
export type TipoVencimento = 'SEMANAL' | 'MENSAL'
export type NivelVolatilidade = 'BAIXISSIMA' | 'BAIXA' | 'ALTA' | 'ALTISSIMA'
export type NivelQualidade = 'ALTA' | 'MEDIA' | 'BAIXA'
export type LifecycleStatus = 'ACTIVE' | 'TARGET_1' | 'TARGET_2' | 'STOPPED' | 'EXPIRED'
export type SetupOperacional =
  | 'ROMPIMENTO_DONCHIAN'
  | 'IGNICAO_MOMENTUM'
  | 'PULLBACK_TENDENCIA'
  | 'TENDENCIA_ESTRUTURAL'
  | 'EXPLOSAO_SQUEEZE'
  | 'REVERSAO_EXAUSTAO'
  | 'MOMENTUM_CONTINUACAO'

export interface VetoTecnico {
  id: string
  modo: string
  motivo: string
}

export interface QualidadeSinal {
  nivel: NivelQualidade
  alertas: string[]
  confirmacoes: string[]
  sem_vetos: boolean
}

export interface AvaliacaoPerfil {
  elegivel: boolean
  motivos: string[]
  ressalvas: string[]
}

export interface ConfluenciaTecnica {
  estrategia: 'MOMENTUM' | 'REVERSAO' | 'EXPLOSAO'
  score_confluencia: number
  engines: {
    tendencia: number
    momentum: number
    reversao: number
    fluxo: number
    volatilidade: number
  }
  confirmadores: string[]
  pontos_atencao: string[]
}

export interface MetricasOpcoes {
  ev_brl: number | null
  ev_pct: number | null
  iv_skew_pp: number | null
  iv_hv_spread_pp: number | null
  iv_percentile: number | null
  iv_term_structure: 'CONTANGO' | 'BACKWARDATION' | 'FLAT'
  liquidity_score: number
}

export interface SerieComparativo {
  moneyness: Moneyness
  ticker_opcao: string
  strike_ref: number
  premio: number
  cotacao_real: boolean
  delta?: number | null
  stop_pct?: number | null
  alvo1?: number | null
  alvo2?: number | null
  stop?: number | null
}

export interface Signal {
  ticker: string
  nome: string
  tipo_sinal: 'CALL' | 'PUT'
  direcao: string
  preco_acao: number
  ticker_opcao: string
  moneyness?: Moneyness | null
  stop_pct?: number | null
  strike_ref: number
  dist_otm_pct: number
  hv_20d: number
  iv_mercado?: number | null
  iv_impl?: number | null
  iv_source?: string | null
  iv_rank?: number | null
  iv_premium?: number | null
  iv_filter_decisao?: string | null
  dte: number
  mes_venc: number
  ano_venc: number
  vencimento_data?: string | null
  tipo_vencimento?: TipoVencimento | null
  codigo_semana?: string | null
  premio_est: number
  preco_tela: number | null
  entrada_min: number
  entrada_max: number
  alvo1: number
  alvo2: number
  alvo_final: number
  stop: number
  rr_alvo1: number
  rr_alvo2: number
  rr_final: number
  score: number
  stoch_k: number
  rsi: number
  vol_ratio: number
  vol_media_20?: number
  gatilhos: string[]
  // v4.0: Greeks (Black-Scholes) + book + score ponderado
  book_until?: string
  greeks?: {
    delta: number
    gamma: number
    theta: number
    vega: number
    rho: number
    prob_profit: number
  }
  score_ponderado?: number | null
  ponderado_passou?: boolean | null
  ponderado_reasons?: string[]
  // Matriz v2 — Fase 2 (classe shadow / sizing)
  classe_v2?: 'A' | 'B' | 'C' | null
  razoes_downgrade_classe?: string[] | null
  divergencia_premio_pct?: number | null
  sizing_sugerido_pct?: number | null
  // Matriz v2 — gatilhos shadow (G12-G22, texto + IDs)
  gatilhos_v2?: string[] | null
  gatilhos_v2_ids?: string[] | null
  // Matriz v2 — Fase 3 (executabilidade, dados D-1 da B3)
  oi?: number | null
  bid?: number | null
  ask?: number | null
  spread_pct?: number | null
  vxbr?: number | null
  evento_label?: string | null
  filtro_liquidez_decisao?: 'normal' | 'atencao' | 'bloquear' | null
  filtro_liquidez_motivo?: string | null
  // Camada PUCK (níveis no ativo subjacente + telemetria, shadow)
  ativo_entrada?: number | null
  ativo_stop?: number | null
  // Ciclo de vida automático do sinal (Fase 3)
  lifecycle_status?: LifecycleStatus | null
  resultado_final_pct?: number | null
  status_updated_at?: string | null
  // Motor de Confluência em 5 Engines + 4 Métricas de Opções (Fase 4)
  confluencia?: ConfluenciaTecnica | null
  metricas_opcoes?: MetricasOpcoes | null
  ativo_tp1?: number | null
  ativo_tp2?: number | null
  absorcao?: boolean | null
  fluxo_persistencia_dias?: number | null
  cmf_z?: number | null
  cmf_norm?: number | null
  // Perfis de risco do scanner (Etapa 1 — informativo, não bloqueia)
  perfis_risco?: Record<PerfilRisco, AvaliacaoPerfil> | null
  // Pacote Anti-Ruído v1: qualidade do movimento, MTF semanal, Squeeze, Expected Move e vetos v2
  vetos_v2?: VetoTecnico[] | null
  ker?: number | null
  chop?: number | null
  atr_stretch?: number | null
  roc_10?: number | null
  rs_ibov_20d?: number | null
  rs_ibov_alinhado?: boolean | null
  squeeze_on?: boolean | null
  squeeze_release?: boolean | null
  mtf_tendencia?: 'ALTA' | 'BAIXA' | 'NEUTRO' | null
  mtf_alinhado?: boolean | null
  expected_move_pct?: number | null
  breakeven_preco?: number | null
  breakeven_dist_pct?: number | null
  breakeven_em_sigmas?: number | null
  qualidade_sinal?: QualidadeSinal | null
  setup_operacional?: SetupOperacional | null
  setup_operacional_label?: string | null
  premio_pct_spot?: number | null
  plano_gestao?: string | null
  alerta_rolagem?: boolean | null
  series_comparativo?: SerieComparativo[] | null
  // From Supabase rows
  id?: string
  timestamp?: string
  created_at?: string
}

export interface ScanResponse {
  sinal?: Signal          // Single-ticker scan: POST /signals/scan/{ticker}
  sinais?: Signal[]       // Single-ticker scan with moneyness=ALL (OTM, ATM, ITM)
  results?: Signal[]      // Batch scan legacy
  data?: Signal[]         // GET /signals (Supabase) and scan/all
  message?: string
}
