"""Registro oficial dos 100 indicadores do Laboratório de Ações (Seção 11 do plano).

Todos os 100 indicadores (nº 1 a 100) estão registrados com:
- número oficial, slug, nome, família, parâmetros padrão e aquecimento mínimo;
- função causal `calcular(base)` que devolve DataFrame `datas x tickers` ou Series `datas`.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

import pandas as pd

from backend.backtest_acoes.dados.base import Base

from . import indicadores_extras as ie
from . import preco_volume as pv


@dataclass(frozen=True)
class IndicadorSpec:
    numero: int
    id: str
    nome: str
    familia: str
    padrao: str
    aquecimento: int
    calcular: Callable[[Base], pd.DataFrame | pd.Series]

    def para_dict(self) -> dict[str, Any]:
        return {
            "numero": self.numero,
            "id": self.id,
            "nome": self.nome,
            "familia": self.familia,
            "padrao": self.padrao,
            "aquecimento": self.aquecimento,
        }


def _o(b: Base) -> pd.DataFrame: return b.ajustado["abertura"]
def _h(b: Base) -> pd.DataFrame: return b.ajustado["maxima"]
def _l(b: Base) -> pd.DataFrame: return b.ajustado["minima"]
def _c(b: Base) -> pd.DataFrame: return b.ajustado["fechamento"]
def _q(b: Base) -> pd.DataFrame: return b.ajustado["quantidade"]
def _fin(b: Base) -> pd.DataFrame: return b.bruto["financeiro"]


_LISTA_INDICADORES: tuple[IndicadorSpec, ...] = (
    # ── Tendência (1–24) ────────────────────────────────────────────────────
    IndicadorSpec(1, "sma", "Média móvel simples (SMA)", "Tendência", "20, 50, 200", 20, lambda b: ie.sma(_c(b), 20)),
    IndicadorSpec(2, "ema", "Média móvel exponencial (EMA)", "Tendência", "9, 21, 50, 200", 21, lambda b: ie.ema(_c(b), 21)),
    IndicadorSpec(3, "wma", "Média ponderada (WMA)", "Tendência", "20", 20, lambda b: ie.wma(_c(b), 20)),
    IndicadorSpec(4, "hma", "Média de Hull (HMA)", "Tendência", "20", 24, lambda b: ie.hma(_c(b), 20)),
    IndicadorSpec(5, "kama", "Média adaptativa de Kaufman (KAMA)", "Tendência", "10, 2, 30", 11, lambda b: ie.kama(_c(b), 10, 2, 30)),
    IndicadorSpec(6, "dema", "Média exponencial dupla (DEMA)", "Tendência", "20", 39, lambda b: ie.dema(_c(b), 20)),
    IndicadorSpec(7, "tema", "Média exponencial tripla (TEMA)", "Tendência", "20", 58, lambda b: ie.tema(_c(b), 20)),
    IndicadorSpec(8, "macd", "MACD", "Tendência", "12, 26, 9", 35, lambda b: ie.macd(_c(b))[2]),
    IndicadorSpec(9, "ppo", "Oscilador percentual de preço (PPO)", "Tendência", "12, 26, 9", 35, lambda b: ie.ppo(_c(b))[0]),
    IndicadorSpec(10, "trix", "TRIX", "Tendência", "15", 45, lambda b: ie.trix(_c(b), 15)),
    IndicadorSpec(11, "adx", "ADX", "Tendência", "14", 28, lambda b: ie.adx_di(_h(b), _l(b), _c(b), 14)[0]),
    IndicadorSpec(12, "di_diff", "Indicadores direcionais +DI e -DI", "Tendência", "14", 14, lambda b: (lambda r: r[1] - r[2])(ie.adx_di(_h(b), _l(b), _c(b), 14))),
    IndicadorSpec(13, "supertrend", "SuperTrend", "Tendência", "14, 3 ATR", 15, lambda b: ie.supertrend_dir(_h(b), _l(b), _c(b), 14, 3.0)),
    IndicadorSpec(14, "psar", "Parabolic SAR", "Tendência", "0,02 a 0,20", 3, lambda b: ie.parabolic_sar_dir(_h(b), _l(b), _c(b))),
    IndicadorSpec(15, "ichimoku", "Nuvem de Ichimoku", "Tendência", "9, 26, 52", 78, lambda b: ie.ichimoku_dir(_h(b), _l(b), _c(b))),
    IndicadorSpec(16, "aroon", "Aroon", "Tendência", "25", 25, lambda b: ie.aroon_osc(_h(b), _l(b), 25)),
    IndicadorSpec(17, "vortex", "Vortex", "Tendência", "14", 15, lambda b: (lambda r: r[0] - r[1])(ie.vortex(_h(b), _l(b), _c(b), 14))),
    IndicadorSpec(18, "regressao_inclinacao", "Inclinação da regressão linear", "Tendência", "60", 60, lambda b: ie.regressao_linear_stats(_c(b), 60)[0]),
    IndicadorSpec(19, "regressao_r2", "R² da regressão linear", "Tendência", "60", 60, lambda b: ie.regressao_linear_stats(_c(b), 60)[1]),
    IndicadorSpec(20, "ker", "Eficiência de Kaufman (KER)", "Tendência", "10", 11, lambda b: ie.ker(_c(b), 10)),
    IndicadorSpec(21, "choppiness", "Choppiness", "Tendência", "14", 15, lambda b: ie.choppiness(_h(b), _l(b), _c(b), 14)),
    IndicadorSpec(22, "distancia_media_atr", "Distância da média em ATR", "Tendência", "EMA 21", 21, lambda b: ie.distancia_media_atr(_h(b), _l(b), _c(b), 21, 14)),
    IndicadorSpec(23, "tendencia_semanal", "Tendência semanal", "Tendência", "EMAs semanais", 110, lambda b: ie.tendencia_semanal(_c(b))),
    IndicadorSpec(24, "fita_medias", "Fita de médias (alinhamento)", "Tendência", "10 a 60", 60, lambda b: ie.fita_medias(_c(b))),
    # ── Momento (25–44) ─────────────────────────────────────────────────────
    IndicadorSpec(25, "rsi", "RSI", "Momento", "2 e 14", 14, lambda b: pv.rsi(_c(b), 14)),
    IndicadorSpec(26, "estocastico", "Estocástico", "Momento", "14, 3", 17, lambda b: ie.estocastico(_h(b), _l(b), _c(b))[0]),
    IndicadorSpec(27, "stoch_rsi", "RSI estocástico", "Momento", "14", 28, lambda b: ie.stoch_rsi(_c(b), 14)),
    IndicadorSpec(28, "williams_r", "Williams %R", "Momento", "14", 14, lambda b: ie.williams_r(_h(b), _l(b), _c(b), 14)),
    IndicadorSpec(29, "cci", "CCI", "Momento", "20", 20, lambda b: ie.cci(_h(b), _l(b), _c(b), 20)),
    IndicadorSpec(30, "tsi", "True Strength Index (TSI)", "Momento", "25, 13", 38, lambda b: ie.tsi(_c(b), 25, 13)),
    IndicadorSpec(31, "roc", "Taxa de variação (ROC)", "Momento", "10", 10, lambda b: ie.roc(_c(b), 10)),
    IndicadorSpec(32, "retorno_12_1", "Retorno de 12 meses sem o último", "Momento", "252, 21", 252, lambda b: ie.retorno_12_1(_c(b), 252, 21)),
    IndicadorSpec(33, "retorno_6m", "Retorno de 6 meses", "Momento", "126", 126, lambda b: ie.retorno_n(_c(b), 126)),
    IndicadorSpec(34, "ultimate_osc", "Ultimate Oscillator", "Momento", "7, 14, 28", 29, lambda b: ie.ultimate_oscillator(_h(b), _l(b), _c(b))),
    IndicadorSpec(35, "awesome_osc", "Awesome Oscillator", "Momento", "5, 34", 34, lambda b: ie.awesome_oscillator(_h(b), _l(b))),
    IndicadorSpec(36, "cmo", "Chande Momentum (CMO)", "Momento", "14", 15, lambda b: ie.cmo(_c(b), 14)),
    IndicadorSpec(37, "coppock", "Curva de Coppock", "Momento", "mensal 11, 14, 10", 357, lambda b: ie.coppock(_c(b))),
    IndicadorSpec(38, "kst", "Know Sure Thing (KST)", "Momento", "padrão de Pring", 45, lambda b: ie.kst(_c(b))),
    IndicadorSpec(39, "dpo_causal", "Preço sem tendência (DPO), versão causal", "Momento", "20", 31, lambda b: ie.dpo_causal(_c(b), 20)),
    IndicadorSpec(40, "fisher", "Transformada de Fisher", "Momento", "10", 15, lambda b: ie.fisher_transform(_h(b), _l(b), 10)),
    IndicadorSpec(41, "connors_rsi", "Connors RSI", "Momento", "3, 2, 100", 100, lambda b: ie.connors_rsi(_c(b), 3, 2, 100)),
    IndicadorSpec(42, "ibs", "Posição do fechamento no dia (IBS)", "Momento", "1", 1, lambda b: ie.ibs(_h(b), _l(b), _c(b))),
    IndicadorSpec(43, "divergencia_rsi", "Divergência de RSI", "Momento", "pivôs confirmados", 20, lambda b: ie.divergencia_rsi(_l(b), _c(b), 14)),
    IndicadorSpec(44, "divergencia_macd", "Divergência de MACD", "Momento", "pivôs confirmados", 40, lambda b: ie.divergencia_macd(_l(b), _c(b))),
    # ── Volatilidade (45–60) ────────────────────────────────────────────────
    IndicadorSpec(45, "atr", "ATR", "Volatilidade", "14", 14, lambda b: pv.atr(_h(b), _l(b), _c(b), 14)),
    IndicadorSpec(46, "natr", "ATR percentual (NATR)", "Volatilidade", "14", 14, lambda b: ie.natr(_h(b), _l(b), _c(b), 14)),
    IndicadorSpec(47, "volatilidade", "Volatilidade histórica", "Volatilidade", "20", 21, lambda b: pv.volatilidade(_c(b), 20)),
    IndicadorSpec(48, "percentil_volatilidade", "Percentil da volatilidade", "Volatilidade", "252", 252, lambda b: ie.percentil_volatilidade(_c(b), 20, 252)),
    IndicadorSpec(49, "vol_parkinson", "Volatilidade de Parkinson", "Volatilidade", "20", 20, lambda b: ie.vol_parkinson(_h(b), _l(b), 20)),
    IndicadorSpec(50, "vol_garman_klass", "Volatilidade de Garman-Klass", "Volatilidade", "20", 20, lambda b: ie.vol_garman_klass(_o(b), _h(b), _l(b), _c(b), 20)),
    IndicadorSpec(51, "vol_yang_zhang", "Volatilidade de Yang-Zhang", "Volatilidade", "20", 21, lambda b: ie.vol_yang_zhang(_o(b), _h(b), _l(b), _c(b), 20)),
    IndicadorSpec(52, "bollinger_pctb", "Bandas de Bollinger (%B)", "Volatilidade", "20, 2", 20, lambda b: ie.bollinger(_c(b), 20, 2.0)[3]),
    IndicadorSpec(53, "bollinger_largura", "Largura de Bollinger", "Volatilidade", "20", 20, lambda b: ie.bollinger(_c(b), 20, 2.0)[4]),
    IndicadorSpec(54, "keltner_sup", "Canal de Keltner", "Volatilidade", "20, 14", 20, lambda b: ie.keltner(_h(b), _l(b), _c(b), 20, 14, 1.5)[1]),
    IndicadorSpec(55, "squeeze", "Squeeze (Bollinger dentro de Keltner)", "Volatilidade", "20", 20, lambda b: ie.squeeze_on(_h(b), _l(b), _c(b), 20)),
    IndicadorSpec(56, "ulcer_index", "Ulcer Index", "Volatilidade", "14", 27, lambda b: ie.ulcer_index(_c(b), 14)),
    IndicadorSpec(57, "razao_volatilidade", "Razão de volatilidade curta e longa", "Volatilidade", "10/60", 61, lambda b: ie.razao_volatilidade(_c(b), 10, 60)),
    IndicadorSpec(58, "semidesvio_negativo", "Semidesvio negativo", "Volatilidade", "60", 61, lambda b: ie.semidesvio_negativo(_c(b), 60)),
    IndicadorSpec(59, "garch_causal", "Volatilidade GARCH(1,1), causal", "Volatilidade", "500", 60, lambda b: ie.garch_causal(_c(b), 60)),
    IndicadorSpec(60, "volatilidade_chaikin", "Volatilidade de Chaikin", "Volatilidade", "10, 10", 20, lambda b: ie.volatilidade_chaikin(_h(b), _l(b), 10, 10)),
    # ── Volume e fluxo (61–80) ──────────────────────────────────────────────
    IndicadorSpec(61, "volume_relativo", "Volume relativo", "Volume e fluxo", "20", 21, lambda b: pv.volume_relativo(_q(b), 20)),
    IndicadorSpec(62, "obv", "On-Balance Volume (OBV)", "Volume e fluxo", "acumulado", 2, lambda b: ie.obv(_c(b), _q(b))),
    IndicadorSpec(63, "ad_slope", "Linha de acumulação e distribuição", "Volume e fluxo", "inclinação 5", 20, lambda b: ie.ad_slope(_h(b), _l(b), _c(b), _q(b), 5)),
    IndicadorSpec(64, "fluxo_chaikin", "Fluxo de Chaikin (CMF)", "Volume e fluxo", "20", 20, lambda b: pv.fluxo_chaikin(_h(b), _l(b), _c(b), _q(b), 20)),
    IndicadorSpec(65, "cmf_zscore", "Z-score do CMF", "Volume e fluxo", "21", 41, lambda b: ie.cmf_zscore(_h(b), _l(b), _c(b), _q(b), 20, 21)),
    IndicadorSpec(66, "mfi", "Money Flow Index (MFI)", "Volume e fluxo", "14", 15, lambda b: ie.mfi(_h(b), _l(b), _c(b), _q(b), 14)),
    IndicadorSpec(67, "vwap_movel", "VWAP móvel", "Volume e fluxo", "20", 20, lambda b: pv.vwap_movel(_fin(b), _q(b), 20)),
    IndicadorSpec(68, "vwap_ancorado", "VWAP ancorado", "Volume e fluxo", "mínima 60", 60, lambda b: ie.vwap_ancorado_minima(_l(b), _fin(b), _q(b), 60)),
    IndicadorSpec(69, "perfil_volume_poc", "Perfil de volume e preço mais negociado", "Volume e fluxo", "60", 60, lambda b: ie.perfil_volume_poc(_h(b), _l(b), _c(b), _q(b), 60)),
    IndicadorSpec(70, "force_index", "Force Index", "Volume e fluxo", "13", 14, lambda b: ie.force_index(_c(b), _q(b), 13)),
    IndicadorSpec(71, "ease_of_movement", "Ease of Movement", "Volume e fluxo", "14", 15, lambda b: ie.ease_of_movement(_h(b), _l(b), _q(b), 14)),
    IndicadorSpec(72, "vpt", "Volume Price Trend", "Volume e fluxo", "acumulado", 2, lambda b: ie.vpt(_c(b), _q(b))),
    IndicadorSpec(73, "klinger", "Klinger", "Volume e fluxo", "34, 55, 13", 55, lambda b: ie.klinger(_h(b), _l(b), _c(b), _q(b))),
    IndicadorSpec(74, "nvi", "Negative Volume Index", "Volume e fluxo", "EMA 255", 2, lambda b: ie.nvi(_c(b), _q(b))),
    IndicadorSpec(75, "oscilador_chaikin", "Oscilador de Chaikin", "Volume e fluxo", "3, 10", 10, lambda b: ie.oscilador_chaikin(_h(b), _l(b), _c(b), _q(b))),
    IndicadorSpec(76, "persistencia_fluxo", "Persistência de fluxo", "Volume e fluxo", "dias seguidos", 2, lambda b: ie.persistencia_fluxo(_h(b), _l(b), _c(b))),
    IndicadorSpec(77, "absorcao_topo", "Absorção no topo", "Volume e fluxo", "limiar 1,5x", 21, lambda b: ie.absorcao_topo(_h(b), _l(b), _c(b), _q(b))),
    IndicadorSpec(78, "amihud", "Iliquidez de Amihud", "Volume e fluxo", "20", 21, lambda b: ie.amihud(_c(b), _fin(b), 20)),
    IndicadorSpec(79, "valor_medio_negocio", "Valor médio por negócio", "Volume e fluxo", "20", 21, lambda b: ie.valor_medio_negocio(_fin(b), b.leituras.get("negocios"), _q(b), 20)),
    IndicadorSpec(80, "giro_financeiro_mediano", "Giro financeiro mediano", "Volume e fluxo", "60", 60, lambda b: ie.giro_financeiro_mediano(_fin(b), 60)),
    # ── Preço e estrutura (81–90) ───────────────────────────────────────────
    IndicadorSpec(81, "donchian_sup", "Canal de Donchian", "Preço e estrutura", "20 e 10", 21, lambda b: pv.canal_superior(_h(b), 20)),
    IndicadorSpec(82, "pivot_points", "Pontos de pivô", "Preço e estrutura", "barra anterior", 2, lambda b: ie.pivot_points_p(_h(b), _l(b), _c(b))),
    IndicadorSpec(83, "topos_confirmados", "Fundos e topos confirmados", "Preço e estrutura", "ordem 2", 5, lambda b: ie.pivots_confirmados_niveis(_h(b), _l(b), 2)[0]),
    IndicadorSpec(84, "resistencia_20", "Suporte e resistência", "Preço e estrutura", "20", 21, lambda b: ie.suporte_resistencia(_h(b), _l(b), 20)[1]),
    IndicadorSpec(85, "gap_abertura_atr", "Gap de abertura em ATR", "Preço e estrutura", "1", 15, lambda b: ie.gap_abertura_atr(_o(b), _h(b), _l(b), _c(b), 14)),
    IndicadorSpec(86, "distancia_maxima_52s", "Distância da máxima de 52 semanas", "Preço e estrutura", "252", 61, lambda b: ie.distancia_maxima_52s(_h(b), _c(b), 252)),
    IndicadorSpec(87, "zona_alto_volume", "Zona do candle de alto volume", "Preço e estrutura", "1,5x", 21, lambda b: ie.high_candle_zones(_h(b), _l(b), _q(b), 1.5, 20)[0]),
    IndicadorSpec(88, "canal_linear", "Canal linear", "Preço e estrutura", "20", 20, lambda b: ie.canal_linear(_c(b), 20)[1]),
    IndicadorSpec(89, "padroes_candle", "Padrões de candle (inside bar)", "Preço e estrutura", "inside bar", 2, lambda b: ie.inside_bar_flag(_h(b), _l(b))),
    IndicadorSpec(90, "nr7", "Menor amplitude em 7 pregões (NR7)", "Preço e estrutura", "7", 7, lambda b: ie.nr7_flag(_h(b), _l(b), 7)),
    # ── Mercado e força relativa (91–100) ───────────────────────────────────
    IndicadorSpec(91, "amplitude_mercado", "% de ações acima da média de 200", "Mercado e força relativa", "200", 200, lambda b: pv.amplitude_mercado(_c(b), 200)),
    IndicadorSpec(92, "linha_avancos_declinios", "Linha de avanços e declínios", "Mercado e força relativa", "acumulada", 2, lambda b: ie.linha_avancos_declinios(_c(b))),
    IndicadorSpec(93, "novas_max_min", "Novas máximas menos novas mínimas", "Mercado e força relativa", "252", 61, lambda b: ie.novas_maximas_menos_minimas(_h(b), _l(b), _c(b), 252)),
    IndicadorSpec(94, "mcclellan", "Oscilador de McClellan", "Mercado e força relativa", "19, 39", 39, lambda b: ie.oscilador_mcclellan(_c(b))),
    IndicadorSpec(95, "forca_relativa_bova11", "Força relativa contra BOVA11", "Mercado e força relativa", "60", 61, lambda b: ie.forca_relativa_indice(_c(b), 60)),
    IndicadorSpec(96, "beta_bova11", "Beta contra BOVA11", "Mercado e força relativa", "252", 61, lambda b: ie.beta_e_vol_idiossincratica(_c(b), 252)[0]),
    IndicadorSpec(97, "vol_idiossincratica", "Volatilidade não explicada pelo índice", "Mercado e força relativa", "252", 61, lambda b: ie.beta_e_vol_idiossincratica(_c(b), 252)[1]),
    IndicadorSpec(98, "correlacao_media", "Correlação média entre ações", "Mercado e força relativa", "60", 21, lambda b: ie.correlacao_media_mercado(_c(b), 60)),
    IndicadorSpec(99, "regime_bova11", "Regime do índice (BOVA11 e média de 200)", "Mercado e força relativa", "200", 200, lambda b: ie.regime_indice_mm200(_c(b), 200)),
    IndicadorSpec(100, "dispersao_retornos", "Dispersão de retornos entre ações", "Mercado e força relativa", "20", 21, lambda b: ie.dispersao_retornos(_c(b), 20)),
)

INDICADORES: dict[int, IndicadorSpec] = {spec.numero: spec for spec in _LISTA_INDICADORES}
INDICADORES_POR_ID: dict[str, IndicadorSpec] = {spec.id: spec for spec in _LISTA_INDICADORES}


def listar_indicadores() -> list[dict[str, Any]]:
    return [spec.para_dict() for spec in _LISTA_INDICADORES]
