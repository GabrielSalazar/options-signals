import type { SimAsset } from './montagem-engine';

export type B3LiquidityTier = 'tier1' | 'tier2' | 'tier3';

export interface B3AssetMeta {
  ticker: string;
  name: string;
  sector: string;
  tier: B3LiquidityTier;
  spot: number;
  iv: number;
  hv: number;
  step: number;
}

export const B3_TIER_LABELS: Record<B3LiquidityTier, string> = {
  tier1: 'Altíssima liquidez em opções (Top B3)',
  tier2: 'Alta liquidez em opções',
  tier3: 'Liquidez média · Demais ativos B3',
};

export const B3_TIER_SHORT: Record<B3LiquidityTier, string> = {
  tier1: 'Altíssima liquidez',
  tier2: 'Alta liquidez',
  tier3: 'Demais B3',
};

/**
 * Universo de 65 ativos da B3 com maior liquidez histórica em ações e opções,
 * classificados por faixa de liquidez no mercado de derivativos.
 * Os valores de spot/IV/HV servem como referência offline e são atualizados
 * automaticamente via `/api/market/indicators/{ticker}` quando selecionados.
 */
export const B3_LIQUID_CATALOG: B3AssetMeta[] = [
  // ---- TIER 1: Altíssima liquidez em opções (Top 15 B3) ----
  { ticker: 'PETR4',  name: 'Petrobras PN',        sector: 'Petróleo',     tier: 'tier1', spot: 36.8,  iv: 0.31, hv: 0.28, step: 0.5 },
  { ticker: 'VALE3',  name: 'Vale',                sector: 'Mineração',    tier: 'tier1', spot: 58.1,  iv: 0.29, hv: 0.26, step: 1.0 },
  { ticker: 'BOVA11', name: 'ETF Ibovespa',        sector: 'ETF Índice',   tier: 'tier1', spot: 148.0, iv: 0.19, hv: 0.17, step: 1.0 },
  { ticker: 'BBAS3',  name: 'Banco do Brasil',     sector: 'Bancos',       tier: 'tier1', spot: 28.7,  iv: 0.27, hv: 0.24, step: 0.5 },
  { ticker: 'ITUB4',  name: 'Itaú Unibanco PN',    sector: 'Bancos',       tier: 'tier1', spot: 33.45, iv: 0.24, hv: 0.22, step: 0.5 },
  { ticker: 'BBDC4',  name: 'Bradesco PN',         sector: 'Bancos',       tier: 'tier1', spot: 14.8,  iv: 0.32, hv: 0.29, step: 0.25 },
  { ticker: 'B3SA3',  name: 'B3 S.A.',             sector: 'Financeiro',   tier: 'tier1', spot: 11.4,  iv: 0.35, hv: 0.32, step: 0.25 },
  { ticker: 'ABEV3',  name: 'Ambev',               sector: 'Consumo',      tier: 'tier1', spot: 11.95, iv: 0.24, hv: 0.22, step: 0.25 },
  { ticker: 'MGLU3',  name: 'Magazine Luiza',      sector: 'Varejo',       tier: 'tier1', spot: 9.9,   iv: 0.68, hv: 0.62, step: 0.25 },
  { ticker: 'WEGE3',  name: 'WEG',                 sector: 'Indústria',    tier: 'tier1', spot: 52.7,  iv: 0.30, hv: 0.27, step: 1.0 },
  { ticker: 'PRIO3',  name: 'PRIO',                sector: 'Petróleo',     tier: 'tier1', spot: 43.2,  iv: 0.38, hv: 0.35, step: 0.5 },
  { ticker: 'SUZB3',  name: 'Suzano',              sector: 'Papel/Celul.', tier: 'tier1', spot: 57.5,  iv: 0.31, hv: 0.28, step: 1.0 },
  { ticker: 'GGBR4',  name: 'Gerdau PN',           sector: 'Siderurgia',   tier: 'tier1', spot: 18.9,  iv: 0.34, hv: 0.31, step: 0.5 },
  { ticker: 'RENT3',  name: 'Localiza',            sector: 'Locação',      tier: 'tier1', spot: 41.5,  iv: 0.36, hv: 0.33, step: 0.5 },
  { ticker: 'EMBR3',  name: 'Embraer',             sector: 'Aviação',      tier: 'tier1', spot: 55.4,  iv: 0.37, hv: 0.34, step: 1.0 },

  // ---- TIER 2: Alta liquidez em opções (22 ativos) ----
  { ticker: 'BPAC11', name: 'BTG Pactual',         sector: 'Bancos',       tier: 'tier2', spot: 34.8,  iv: 0.30, hv: 0.27, step: 0.5 },
  { ticker: 'ITSA4',  name: 'Itaúsa PN',           sector: 'Holding',      tier: 'tier2', spot: 10.4,  iv: 0.24, hv: 0.21, step: 0.25 },
  { ticker: 'PETR3',  name: 'Petrobras ON',        sector: 'Petróleo',     tier: 'tier2', spot: 40.1,  iv: 0.31, hv: 0.28, step: 0.5 },
  { ticker: 'CSNA3',  name: 'CSN',                 sector: 'Siderurgia',   tier: 'tier2', spot: 12.2,  iv: 0.45, hv: 0.42, step: 0.25 },
  { ticker: 'USIM5',  name: 'Usiminas PNA',        sector: 'Siderurgia',   tier: 'tier2', spot: 6.4,   iv: 0.46, hv: 0.43, step: 0.25 },
  { ticker: 'GOAU4',  name: 'Metalúrgica Gerdau',  sector: 'Siderurgia',   tier: 'tier2', spot: 10.7,  iv: 0.35, hv: 0.32, step: 0.25 },
  { ticker: 'JBSS3',  name: 'JBS',                 sector: 'Alimentos',    tier: 'tier2', spot: 35.6,  iv: 0.34, hv: 0.31, step: 0.5 },
  { ticker: 'BRFS3',  name: 'BRF',                 sector: 'Alimentos',    tier: 'tier2', spot: 24.5,  iv: 0.38, hv: 0.35, step: 0.5 },
  { ticker: 'LREN3',  name: 'Lojas Renner',        sector: 'Varejo',       tier: 'tier2', spot: 16.8,  iv: 0.40, hv: 0.37, step: 0.5 },
  { ticker: 'COGN3',  name: 'Cogna Educação',      sector: 'Educação',     tier: 'tier2', spot: 1.85,  iv: 0.58, hv: 0.54, step: 0.1 },
  { ticker: 'CSAN3',  name: 'Cosan',               sector: 'Energia',      tier: 'tier2', spot: 12.6,  iv: 0.38, hv: 0.35, step: 0.25 },
  { ticker: 'BRAV3',  name: 'Brava Energia',       sector: 'Petróleo',     tier: 'tier2', spot: 19.4,  iv: 0.48, hv: 0.44, step: 0.5 },
  { ticker: 'RADL3',  name: 'RD Saúde',            sector: 'Saúde',        tier: 'tier2', spot: 25.3,  iv: 0.29, hv: 0.26, step: 0.5 },
  { ticker: 'EQTL3',  name: 'Equatorial',          sector: 'Energia',      tier: 'tier2', spot: 32.1,  iv: 0.25, hv: 0.22, step: 0.5 },
  { ticker: 'ELET3',  name: 'Eletrobras ON',       sector: 'Energia',      tier: 'tier2', spot: 39.2,  iv: 0.29, hv: 0.26, step: 0.5 },
  { ticker: 'CMIG4',  name: 'Cemig PN',            sector: 'Energia',      tier: 'tier2', spot: 11.3,  iv: 0.28, hv: 0.25, step: 0.25 },
  { ticker: 'CPLE6',  name: 'Copel PNB',           sector: 'Energia',      tier: 'tier2', spot: 10.2,  iv: 0.27, hv: 0.24, step: 0.25 },
  { ticker: 'SBSP3',  name: 'Sabesp',              sector: 'Saneamento',   tier: 'tier2', spot: 92.5,  iv: 0.28, hv: 0.25, step: 1.0 },
  { ticker: 'KLBN11', name: 'Klabin',              sector: 'Papel/Celul.', tier: 'tier2', spot: 21.8,  iv: 0.27, hv: 0.24, step: 0.5 },
  { ticker: 'BBSE3',  name: 'BB Seguridade',       sector: 'Seguros',      tier: 'tier2', spot: 35.9,  iv: 0.22, hv: 0.19, step: 0.5 },
  { ticker: 'SANB11', name: 'Santander Brasil',    sector: 'Bancos',       tier: 'tier2', spot: 28.4,  iv: 0.28, hv: 0.25, step: 0.5 },
  { ticker: 'SMAL11', name: 'ETF Small Caps',      sector: 'ETF Índice',   tier: 'tier2', spot: 101.0, iv: 0.25, hv: 0.22, step: 1.0 },

  // ---- TIER 3: Liquidez média · Demais ativos B3 (28 ativos) ----
  { ticker: 'ASAI3',  name: 'Assaí Atacadista',    sector: 'Varejo',       tier: 'tier3', spot: 7.9,   iv: 0.46, hv: 0.43, step: 0.25 },
  { ticker: 'BEEF3',  name: 'Minerva Foods',       sector: 'Alimentos',    tier: 'tier3', spot: 6.2,   iv: 0.48, hv: 0.44, step: 0.25 },
  { ticker: 'BRKM5',  name: 'Braskem PNA',         sector: 'Petroquímica', tier: 'tier3', spot: 16.5,  iv: 0.48, hv: 0.45, step: 0.5 },
  { ticker: 'CXSE3',  name: 'Caixa Seguridade',    sector: 'Seguros',      tier: 'tier3', spot: 15.2,  iv: 0.26, hv: 0.23, step: 0.5 },
  { ticker: 'CYRE3',  name: 'Cyrela',              sector: 'Construção',   tier: 'tier3', spot: 22.4,  iv: 0.39, hv: 0.36, step: 0.5 },
  { ticker: 'EGIE3',  name: 'Engie Brasil',        sector: 'Energia',      tier: 'tier3', spot: 41.8,  iv: 0.22, hv: 0.19, step: 0.5 },
  { ticker: 'ENEV3',  name: 'Eneva',               sector: 'Energia',      tier: 'tier3', spot: 12.9,  iv: 0.36, hv: 0.33, step: 0.25 },
  { ticker: 'HAPV3',  name: 'Hapvida',             sector: 'Saúde',        tier: 'tier3', spot: 3.4,   iv: 0.58, hv: 0.54, step: 0.1 },
  { ticker: 'HYPE3',  name: 'Hypera',              sector: 'Saúde',        tier: 'tier3', spot: 24.1,  iv: 0.34, hv: 0.31, step: 0.5 },
  { ticker: 'ITUB3',  name: 'Itaú Unibanco ON',    sector: 'Bancos',       tier: 'tier3', spot: 29.8,  iv: 0.24, hv: 0.21, step: 0.5 },
  { ticker: 'BBDC3',  name: 'Bradesco ON',         sector: 'Bancos',       tier: 'tier3', spot: 13.1,  iv: 0.32, hv: 0.29, step: 0.25 },
  { ticker: 'MRFG3',  name: 'Marfrig',             sector: 'Alimentos',    tier: 'tier3', spot: 14.7,  iv: 0.44, hv: 0.41, step: 0.25 },
  { ticker: 'MRVE3',  name: 'MRV Engenharia',      sector: 'Construção',   tier: 'tier3', spot: 7.1,   iv: 0.52, hv: 0.48, step: 0.25 },
  { ticker: 'MULT3',  name: 'Multiplan',           sector: 'Shoppings',    tier: 'tier3', spot: 25.6,  iv: 0.29, hv: 0.26, step: 0.5 },
  { ticker: 'NTCO3',  name: 'Natura',              sector: 'Consumo',      tier: 'tier3', spot: 13.8,  iv: 0.44, hv: 0.41, step: 0.25 },
  { ticker: 'PCAR3',  name: 'Pão de Açúcar',       sector: 'Varejo',       tier: 'tier3', spot: 3.2,   iv: 0.56, hv: 0.52, step: 0.1 },
  { ticker: 'RAIL3',  name: 'Rumo',                sector: 'Logística',    tier: 'tier3', spot: 20.5,  iv: 0.33, hv: 0.30, step: 0.5 },
  { ticker: 'RANI3',  name: 'Irani Papel',         sector: 'Papel/Celul.', tier: 'tier3', spot: 8.1,   iv: 0.34, hv: 0.31, step: 0.25 },
  { ticker: 'RDOR3',  name: "Rede D'Or",           sector: 'Saúde',        tier: 'tier3', spot: 30.2,  iv: 0.32, hv: 0.29, step: 0.5 },
  { ticker: 'SIMH3',  name: 'Simpar',              sector: 'Holding',      tier: 'tier3', spot: 5.4,   iv: 0.52, hv: 0.48, step: 0.25 },
  { ticker: 'TIMS3',  name: 'TIM',                 sector: 'Telecom',      tier: 'tier3', spot: 16.9,  iv: 0.26, hv: 0.23, step: 0.5 },
  { ticker: 'UGPA3',  name: 'Ultrapar',            sector: 'Energia',      tier: 'tier3', spot: 21.4,  iv: 0.34, hv: 0.31, step: 0.5 },
  { ticker: 'VBBR3',  name: 'Vibra Energia',       sector: 'Energia',      tier: 'tier3', spot: 22.9,  iv: 0.33, hv: 0.30, step: 0.5 },
  { ticker: 'VIVT3',  name: 'Vivo',                sector: 'Telecom',      tier: 'tier3', spot: 51.2,  iv: 0.22, hv: 0.19, step: 1.0 },
  { ticker: 'YDUQ3',  name: 'YDUQS',               sector: 'Educação',     tier: 'tier3', spot: 10.6,  iv: 0.50, hv: 0.46, step: 0.25 },
  { ticker: 'TOTS3',  name: 'TOTVS',               sector: 'Tecnologia',   tier: 'tier3', spot: 31.4,  iv: 0.31, hv: 0.28, step: 0.5 },
  { ticker: 'PSSA3',  name: 'Porto Seguro',        sector: 'Seguros',      tier: 'tier3', spot: 36.2,  iv: 0.24, hv: 0.21, step: 0.5 },
  { ticker: 'IVVB11', name: 'ETF S&P 500',         sector: 'ETF Índice',   tier: 'tier3', spot: 375.0, iv: 0.18, hv: 0.16, step: 2.0 },
];

export const B3_CATALOG_MAP: Record<string, B3AssetMeta> = Object.fromEntries(
  B3_LIQUID_CATALOG.map((item) => [item.ticker, item])
);

export const B3_INITIAL_SYNC_TICKERS = ['PETR4', 'BOVA11', 'VALE3', 'ITUB4', 'BBAS3'] as const;

export function buildDefaultB3Assets(): Record<string, SimAsset> {
  const out: Record<string, SimAsset> = {};
  for (const item of B3_LIQUID_CATALOG) {
    out[item.ticker] = {
      spot: item.spot,
      base: item.spot,
      iv: item.iv,
      iv0: item.iv,
      hv: item.hv,
      step: item.step,
    };
  }
  return out;
}
