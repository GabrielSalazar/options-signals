"""Catálogo completo das 100 estratégias do Laboratório de Ações (Seção 12 do plano).

- Todas são somente compradas, gráfico diário: decisão no fechamento de `t`,
  execução na abertura de `t+1`. Sem sinal, o caixa rende CDI.
- Parâmetros padrão são pontos de partida travados ANTES da avaliação de resultados.
- Estratégias de Fase D que exigem dados externos ainda ausentes (balanços/CVM/data
  de anúncio) permanecem catalogadas com `disponivel=False` e motivo transparente.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

import numpy as np
import pandas as pd

from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.estrategias_base import (
    SETORES_B3,
    EstrategiaAleatoria,
    EstrategiaCarteiraRisco,
    EstrategiaIndice,
    EstrategiaMensal,
    EstrategiaSinal,
    EstrategiaTrocaRegime,
    _eh_ultimo_dia_util_mes,
    obter_cache_base,
)
from backend.backtest_acoes.leitura import indicadores_extras as ie
from backend.backtest_acoes.leitura import preco_volume as pv
from backend.backtest_acoes.motor import Decisao


@dataclass(frozen=True)
class ParamSpec:
    nome: str
    label: str
    tipo: str  # "int" | "float" | "str"
    min: float | int | None
    max: float | int | None
    padrao: Any
    passo: float | int | None = None

    def para_dict(self) -> dict[str, Any]:
        return {
            "nome": self.nome,
            "label": self.label,
            "tipo": self.tipo,
            "min": self.min,
            "max": self.max,
            "padrao": self.padrao,
            "passo": self.passo,
        }


@dataclass(frozen=True)
class CatalogoEstrategiaSpec:
    numero: int
    id: str
    nome: str
    familia: str
    fase: str  # "Pronta" | "B" | "C" | "D"
    indicadores: tuple[int, ...]
    descricao: str
    parametros: tuple[ParamSpec, ...]
    fabrica: Callable[[dict[str, Any]], Any] | None
    grade_wf: dict[str, list[Any]]
    disponivel: bool = True
    motivo_indisponivel: str | None = None

    def para_dict(self) -> dict[str, Any]:
        return {
            "numero": self.numero,
            "id": self.id,
            "nome": self.nome,
            "familia": self.familia,
            "fase": self.fase,
            "indicadores": list(self.indicadores),
            "descricao": self.descricao,
            "disponivel": self.disponivel,
            "motivo_indisponivel": self.motivo_indisponivel,
            "parametros": [p.para_dict() for p in self.parametros],
        }


# ── Helpers de acesso com cache por instância de Base ──────────────────────


def _c_sma(b: Base, n: int) -> pd.DataFrame:
    return obter_cache_base(b, ("sma", n), lambda: ie.sma(b.ajustado["fechamento"], n))


def _c_ema(b: Base, n: int) -> pd.DataFrame:
    return obter_cache_base(b, ("ema", n), lambda: ie.ema(b.ajustado["fechamento"], n))


def _c_atr(b: Base, n: int = 14) -> pd.DataFrame:
    return obter_cache_base(
        b,
        ("atr", n),
        lambda: pv.atr(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], n),
    )


def _c_rsi(b: Base, n: int = 14) -> pd.DataFrame:
    return obter_cache_base(b, ("rsi", n), lambda: pv.rsi(b.ajustado["fechamento"], n))


def _c_vol(b: Base, n: int = 20) -> pd.DataFrame:
    return obter_cache_base(b, ("vol", n), lambda: pv.volatilidade(b.ajustado["fechamento"], n))


def _c_cmf(b: Base, n: int = 20) -> pd.DataFrame:
    return obter_cache_base(
        b,
        ("cmf", n),
        lambda: pv.fluxo_chaikin(
            b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], b.ajustado["quantidade"], n
        ),
    )


def _c_vr(b: Base, n: int = 20) -> pd.DataFrame:
    return obter_cache_base(b, ("vr", n), lambda: pv.volume_relativo(b.ajustado["quantidade"], n))


def _c_vwap(b: Base, n: int = 20) -> pd.DataFrame:
    return obter_cache_base(
        b,
        ("vwap", n),
        lambda: pv.vwap_movel(b.bruto["financeiro"], b.ajustado["quantidade"], n),
    )


def _c_boll(b: Base, n: int = 20, k: float = 2.0):
    return obter_cache_base(b, ("boll", n, k), lambda: ie.bollinger(b.ajustado["fechamento"], n, k))


def _c_adx_di(b: Base, n: int = 14):
    return obter_cache_base(
        b,
        ("adx_di", n),
        lambda: ie.adx_di(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], n),
    )


def _c_amp200(b: Base, n: int = 200) -> pd.Series:
    return obter_cache_base(b, ("amp", n), lambda: pv.amplitude_mercado(b.ajustado["fechamento"], n))


def _c_ret(b: Base, n: int, pular: int = 0) -> pd.DataFrame:
    if pular > 0:
        return obter_cache_base(b, ("ret", n, pular), lambda: ie.retorno_12_1(b.ajustado["fechamento"], n, pular))
    return obter_cache_base(b, ("ret", n, 0), lambda: ie.retorno_n(b.ajustado["fechamento"], n))


def _pack(
    b: Base,
    ent: pd.DataFrame,
    sai: pd.DataFrame,
    *,
    rank: pd.DataFrame | None = None,
    atr: pd.DataFrame | None = None,
    stop_atr: float | None = None,
    trailing_atr: float | None = None,
    stop_nivel: pd.DataFrame | None = None,
    max_dias: int | None = None,
) -> dict[str, Any]:
    return {
        "col": {t: j for j, t in enumerate(b.tickers)},
        "ent": ent.fillna(False).to_numpy(dtype=bool),
        "sai": sai.fillna(False).to_numpy(dtype=bool),
        "rank": rank.to_numpy(dtype=float) if rank is not None else None,
        "atr": atr.to_numpy(dtype=float) if atr is not None else None,
        "stop_atr": stop_atr,
        "trailing_atr": trailing_atr,
        "stop_nivel": stop_nivel.to_numpy(dtype=float) if stop_nivel is not None else None,
        "max_dias": max_dias,
        "fech_aj": b.ajustado["fechamento"].to_numpy(dtype=float),
        "fech_br": b.bruto["fechamento"].to_numpy(dtype=float),
    }


def _sinal_factory(
    nome_chave: str,
    construtor: Callable[[Base, dict[str, Any]], dict[str, Any]],
) -> Callable[[dict[str, Any]], EstrategiaSinal]:
    def _mk(p: dict[str, Any]) -> EstrategiaSinal:
        return EstrategiaSinal(
            nome_chave=nome_chave,
            construtor=construtor,
            params=dict(p),
            max_posicoes=int(p.get("max_posicoes", 10)),
        )

    return _mk


def _cruza_acima(a: pd.DataFrame, b: pd.DataFrame | float) -> pd.DataFrame:
    if isinstance(b, (int, float)):
        return (a > b) & (a.shift(1) <= b)
    return (a > b) & (a.shift(1) <= b.shift(1))


def _cruza_abaixo(a: pd.DataFrame, b: pd.DataFrame | float) -> pd.DataFrame:
    if isinstance(b, (int, float)):
        return (a < b) & (a.shift(1) >= b)
    return (a < b) & (a.shift(1) >= b.shift(1))


P_MAX_POS = ParamSpec("max_posicoes", "Máx. posições simultâneas", "int", 1, 30, 10, 1)
P_N_ACOES = ParamSpec("n_acoes", "Quantidade de ações", "int", 1, 30, 10, 1)


# ── Construtores das estratégias (1 a 100) ─────────────────────────────────


def _m_tendencia_rapida(b: Base, p: dict[str, Any]):
    """Versão vetorizada equivalente a `est_orig.Tendencia` (~80x mais rápida em 1.800 ativos)."""
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    canal = int(p.get("canal", 20))
    saida = int(p.get("saida", 10))
    longa = int(p.get("longa", 200))
    ent = (f > pv.canal_superior(h, canal)) & (f > _c_sma(b, longa))
    vol_min = float(p.get("volume_min", 0.0) or 0.0)
    if vol_min > 0:
        ent = ent & (_c_vr(b, 20) >= vol_min)
    sai = f < l.shift(1).rolling(saida).min()
    return _pack(b, ent, sai, atr=_c_atr(b, 14), stop_atr=float(p.get("stop_atr", 3.0)))


def _m_reversao_rapida(b: Base, p: dict[str, Any]):
    """Versão vetorizada equivalente a `est_orig.ReversaoMedia` (~80x mais rápida em 1.800 ativos)."""
    f = b.ajustado["fechamento"]
    r = _c_rsi(b, int(p.get("n_rsi", 2)))
    m = _c_sma(b, int(p.get("longa", 200)))
    ent = (f > m) & (r < float(p.get("entrada", 10.0)))
    sai = r > float(p.get("saida", 60.0))
    return _pack(b, ent, sai, rank=-r)


def _sel_mom_12_1_rapido(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    janela = int(p.get("janela", 252))
    pular = int(p.get("pular", 21))
    n_acoes = int(p.get("n_acoes", 10))
    if i < janela:
        return None
    return _sel_mom_generico(b, i, univ, score_series=_c_ret(b, janela, pular).iloc[i], n_acoes=n_acoes)


def _sel_pesos_iguais(b: Base, i: int, univ: list[str], p: dict[str, Any]) -> dict[str, float]:
    n = min(len(univ), int(p.get("n_acoes", 20)))
    esc = univ[:n]
    return {t: 0.99 / len(esc) for t in esc} if esc else {}


def _sel_menor_vol(b: Base, i: int, univ: list[str], p: dict[str, Any]) -> dict[str, float] | None:
    vol = _c_vol(b, int(p.get("janela_vol", 20))).iloc[i].reindex(univ).dropna()
    if vol.empty:
        return None
    esc = vol.nsmallest(int(p.get("n_acoes", 20))).index.tolist()
    return {t: 0.99 / len(esc) for t in esc}


def _sel_perto_max_anual(b: Base, i: int, univ: list[str], p: dict[str, Any]) -> dict[str, float] | None:
    dist = obter_cache_base(
        b,
        ("dist52", 252),
        lambda: ie.distancia_maxima_52s(b.ajustado["maxima"], b.ajustado["fechamento"], 252),
    ).iloc[i].reindex(univ).dropna()
    lim = -float(p.get("distancia_max", 0.05))
    cand = dist[dist >= lim]
    if cand.empty:
        return {}
    esc = cand.nlargest(int(p.get("n_acoes", 10))).index.tolist()
    return {t: 0.99 / len(esc) for t in esc}


def _sel_mom_generico(
    b: Base,
    i: int,
    univ: list[str],
    *,
    score_series: pd.Series,
    n_acoes: int,
    min_score: float = 0.0,
) -> dict[str, float] | None:
    s = score_series.reindex(univ).dropna()
    if s.empty:
        return None
    esc = s[s > min_score].nlargest(n_acoes).index.tolist()
    return {t: 1.0 / max(n_acoes, 1) for t in esc} if esc else {}


def _sel_mom_6m(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    return _sel_mom_generico(b, i, univ, score_series=_c_ret(b, int(p.get("janela", 126))).iloc[i], n_acoes=int(p.get("n_acoes", 10)))


def _sel_mom_risco(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    ret = _c_ret(b, 252, 21).iloc[i]
    vol = _c_vol(b, 60).iloc[i].replace(0, np.nan)
    return _sel_mom_generico(b, i, univ, score_series=ret / vol, n_acoes=int(p.get("n_acoes", 10)))


def _sel_mom_consistente(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    sl, r2 = obter_cache_base(b, ("reg60", 60), lambda: ie.regressao_linear_stats(b.ajustado["fechamento"], 60))
    return _sel_mom_generico(b, i, univ, score_series=(sl.iloc[i] * r2.iloc[i]), n_acoes=int(p.get("n_acoes", 10)))


def _sel_mom_abs_rel(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    if i < 252:
        return None
    cdi_12m = float((1.0 + b.cdi_diario.iloc[i - 252 : i + 1]).prod() - 1.0)
    ret = _c_ret(b, 252, 21).iloc[i]
    return _sel_mom_generico(b, i, univ, score_series=ret, n_acoes=int(p.get("n_acoes", 10)), min_score=cdi_12m)


def _sel_mom_baixa_vol(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    vol = _c_vol(b, 60).iloc[i].reindex(univ).dropna()
    if len(vol) < 4:
        return None
    metade = vol[vol <= vol.median()].index.tolist()
    return _sel_mom_generico(b, i, metade, score_series=_c_ret(b, 252, 21).iloc[i], n_acoes=int(p.get("n_acoes", 10)))


def _sel_mom_sem_indice(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    if i < 252:
        return None
    beta_df, _ = obter_cache_base(b, ("beta252", 252), lambda: ie.beta_e_vol_idiossincratica(b.ajustado["fechamento"], 252))
    ind = ie._serie_indice(b.ajustado["fechamento"])
    ret_m = float(ind.iloc[i - 21] / ind.iloc[i - 252] - 1.0) if ind.iloc[i - 252] > 0 else 0.0
    resid = _c_ret(b, 252, 21).iloc[i] - beta_df.iloc[i] * ret_m
    return _sel_mom_generico(b, i, univ, score_series=resid, n_acoes=int(p.get("n_acoes", 10)))


def _sel_rev_1m(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    ret1m = _c_ret(b, int(p.get("janela", 21))).iloc[i].reindex(univ).dropna()
    if ret1m.empty:
        return None
    n = int(p.get("n_acoes", 10))
    esc = ret1m[ret1m < 0].nsmallest(n).index.tolist()
    return {t: 1.0 / max(n, 1) for t in esc} if esc else {}


def _sel_rotacao_setores(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    ret6 = _c_ret(b, 126).iloc[i].reindex(univ).dropna()
    if ret6.empty:
        return None
    por_setor: dict[str, list[tuple[str, float]]] = {}
    for t, val in ret6.items():
        setor = SETORES_B3.get(str(t))
        if setor:
            por_setor.setdefault(setor, []).append((str(t), float(val)))
    if not por_setor:
        return {}
    medias = sorted(((np.mean([v for _, v in arr]), s) for s, arr in por_setor.items()), reverse=True)
    top_setores = [s for m, s in medias[: int(p.get("n_setores", 3))] if m > 0]
    escolhidas: list[str] = []
    for s in top_setores:
        escolhidas.extend(t for t, _ in sorted(por_setor[s], key=lambda x: x[1], reverse=True)[:3])
    return {t: 0.99 / len(escolhidas) for t in escolhidas} if escolhidas else {}


def _sel_lider_setor(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    ret6 = _c_ret(b, 126).iloc[i].reindex(univ).dropna()
    if ret6.empty:
        return None
    por_setor: dict[str, list[tuple[str, float]]] = {}
    for t, val in ret6.items():
        setor = SETORES_B3.get(str(t))
        if setor:
            por_setor.setdefault(setor, []).append((str(t), float(val)))
    lideres = []
    for _, arr in por_setor.items():
        if np.mean([v for _, v in arr]) > 0:
            melhor = max(arr, key=lambda x: x[1])
            if melhor[1] > 0:
                lideres.append(melhor[0])
    return {t: 0.99 / len(lideres) for t in lideres} if lideres else {}


def _sel_mom_freio(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    amp = _c_amp200(b, 200).iloc[i]
    if pd.isna(amp) or float(amp) <= float(p.get("amplitude_min", 0.40)):
        return {}
    return _sel_mom_generico(b, i, univ, score_series=_c_ret(b, 252, 21).iloc[i], n_acoes=int(p.get("n_acoes", 10)))


def _sel_paridade_risco(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    vol = _c_vol(b, int(p.get("janela_vol", 20))).iloc[i].reindex(univ[: int(p.get("n_acoes", 20))]).dropna()
    vol = vol[vol > 1e-4]
    if vol.empty:
        return None
    inv = 1.0 / vol
    tot = float(inv.sum())
    return {str(t): float(0.99 * v / tot) for t, v in inv.items()}


def _sel_corr_baixa(b: Base, i: int, univ: list[str], p: dict[str, Any]):
    corr = obter_cache_base(b, ("corr60", 60), lambda: ie.correlacao_media_mercado(b.ajustado["fechamento"], 60)).iloc[i]
    if pd.isna(corr) or float(corr) > float(p.get("corr_max", 0.50)):
        return {}
    return _sel_mom_generico(b, i, univ, score_series=_c_ret(b, 252, 21).iloc[i], n_acoes=int(p.get("n_acoes", 10)))


# ── Construtores de Índice / Regime ────────────────────────────────────────


def _ind_bova_mm200(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    n = int(p.get("media", 200))
    ind = obter_cache_base(b, ("serie_indice",), lambda: ie._serie_indice(b.ajustado["fechamento"]))
    m = obter_cache_base(b, ("serie_indice_sma", n), lambda: ind.rolling(n, min_periods=n).mean()).iloc[i]
    f = ind.iloc[i]
    if pd.isna(m) or pd.isna(f):
        return None
    return 0.99 if f > m else 0.0


def _ind_amplitude_regime(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    amp = _c_amp200(b, 200).iloc[i]
    if pd.isna(amp):
        return None
    if float(amp) > float(p.get("entrada", 0.50)):
        return 0.99
    if float(amp) < float(p.get("saida", 0.40)):
        return 0.0
    return None


def _ind_mcclellan(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    mc = obter_cache_base(b, ("mcclellan",), lambda: ie.oscilador_mcclellan(b.ajustado["fechamento"]))
    if i < 40 or pd.isna(mc.iloc[i]) or pd.isna(mc.iloc[i - 1]):
        return None
    cur, prev = float(mc.iloc[i]), float(mc.iloc[i - 1])
    if prev < -30.0 and cur > prev:
        return 0.99
    if cur < 0.0 and prev >= 0.0:
        return 0.0
    return None


def _ind_nh_nl(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    nhnl = obter_cache_base(
        b,
        ("nhnl", 252),
        lambda: ie.novas_maximas_menos_minimas(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], 252),
    )
    janela = int(p.get("dias", 10))
    if i < janela + 60:
        return None
    ult = nhnl.iloc[i - janela + 1 : i + 1]
    if (ult > 0).all():
        return 0.99
    if (ult < 0).all():
        return 0.0
    return None


def _ind_alvo_vol(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    if i < 25:
        return None
    # Ajuste semanal (toda sexta ou mudança de semana)
    if i > 0 and b.datas[i].isocalendar().week == b.datas[i - 1].isocalendar().week:
        return None
    n_v = int(p.get("janela_vol", 20))
    ind = obter_cache_base(b, ("serie_indice",), lambda: ie._serie_indice(b.ajustado["fechamento"]))
    vol = obter_cache_base(
        b,
        ("serie_indice_vol", n_v),
        lambda: ind.pct_change(fill_method=None).rolling(n_v, min_periods=n_v).std() * np.sqrt(252.0),
    ).iloc[i]
    if pd.isna(vol) or float(vol) <= 1e-4:
        return None
    return float(min(0.99, float(p.get("vol_alvo", 0.12)) / float(vol)))


def _ind_virada_mes(b: Base, i: int, ticker: str, p: dict[str, Any]) -> float | None:
    dt = b.datas[i]
    if _eh_ultimo_dia_util_mes(dt):
        return 0.99
    # Conta pregões já transcorridos no mês corrente (estritamente <= i)
    mes_atual = dt.month
    ano_atual = dt.year
    cont = 0
    k = i
    while k >= 0 and b.datas[k].month == mes_atual and b.datas[k].year == ano_atual:
        cont += 1
        k -= 1
    if cont >= int(p.get("dia_saida", 4)):
        return 0.0
    return None


# ── Construtores de Matriz para Estratégias de Sinal ───────────────────────


def _m_donchian(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    ent = f > pv.canal_superior(h, int(p.get("canal", 55)))
    if int(p.get("longa", 0)) > 0:
        ent = ent & (f > _c_sma(b, int(p["longa"])))
    sai = f < l.shift(1).rolling(int(p.get("saida", 20))).min()
    return _pack(b, ent, sai, atr=_c_atr(b, 14), stop_atr=float(p.get("stop_atr", 2.0)))


def _m_media_simples(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    m = _c_sma(b, int(p.get("periodo", 200)))
    return _pack(b, f > m, f < m)


def _m_cruz_sma(b: Base, p: dict[str, Any]):
    curta = _c_sma(b, int(p.get("curta", 50)))
    longa = _c_sma(b, int(p.get("longa", 200)))
    return _pack(b, _cruza_acima(curta, longa), _cruza_abaixo(curta, longa))


def _m_cruz_ema_filtro(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    e1 = _c_ema(b, int(p.get("rapida", 9)))
    e2 = _c_ema(b, int(p.get("lenta", 21)))
    m200 = _c_sma(b, int(p.get("longa", 200)))
    return _pack(b, _cruza_acima(e1, e2) & (f > m200), _cruza_abaixo(e1, e2))


def _m_tres_medias(b: Base, p: dict[str, Any]):
    e9, e21, e50 = _c_ema(b, 9), _c_ema(b, 21), _c_ema(b, 50)
    return _pack(b, (e9 > e21) & (e21 > e50), e21 < e50)


def _m_macd_zero(b: Base, p: dict[str, Any]):
    linha, _, hist = obter_cache_base(b, ("macd",), lambda: ie.macd(b.ajustado["fechamento"]))
    return _pack(b, _cruza_acima(hist, 0.0) & (linha > 0.0), hist < 0.0)


def _m_supertrend(b: Base, p: dict[str, Any]):
    st = obter_cache_base(
        b,
        ("supertrend", int(p.get("n", 14)), float(p.get("mult", 3.0))),
        lambda: ie.supertrend_dir(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], int(p.get("n", 14)), float(p.get("mult", 3.0))),
    )
    return _pack(b, (st == 1.0) & (st.shift(1) == -1.0), st == -1.0)


def _m_psar_adx(b: Base, p: dict[str, Any]):
    psar = obter_cache_base(b, ("psar",), lambda: ie.parabolic_sar_dir(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"]))
    adx, _, _ = _c_adx_di(b, 14)
    return _pack(b, (psar == 1.0) & (psar.shift(1) == -1.0) & (adx > float(p.get("adx_min", 25.0))), psar == -1.0)


def _m_ichimoku(b: Base, p: dict[str, Any]):
    ic = obter_cache_base(b, ("ichimoku",), lambda: ie.ichimoku_dir(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"]))
    return _pack(b, ic == 1.0, ic == -1.0)


def _m_aroon(b: Base, p: dict[str, Any]):
    ar = obter_cache_base(b, ("aroon", int(p.get("n", 25))), lambda: ie.aroon_osc(b.ajustado["maxima"], b.ajustado["minima"], int(p.get("n", 25))))
    return _pack(b, _cruza_acima(ar, 50.0), _cruza_abaixo(ar, 0.0))


def _m_adx_di(b: Base, p: dict[str, Any]):
    adx, dip, din = _c_adx_di(b, int(p.get("n", 14)))
    return _pack(b, (dip > din) & (adx > float(p.get("adx_min", 25.0))), din > dip)


def _m_kama(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    k = obter_cache_base(b, ("kama", 10), lambda: ie.kama(f, 10, 2, 30))
    return _pack(b, (k > k.shift(1)) & (f > k), f < k)


def _m_hull(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    hm = obter_cache_base(b, ("hma", int(p.get("n", 20))), lambda: ie.hma(f, int(p.get("n", 20))))
    m200 = _c_sma(b, 200)
    sobe = (hm > hm.shift(1)) & (hm.shift(1) <= hm.shift(2))
    desce = hm < hm.shift(1)
    return _pack(b, sobe & (f > m200), desce)


def _m_trix(b: Base, p: dict[str, Any]):
    tx = obter_cache_base(b, ("trix", int(p.get("n", 15))), lambda: ie.trix(b.ajustado["fechamento"], int(p.get("n", 15))))
    return _pack(b, _cruza_acima(tx, 0.0), _cruza_abaixo(tx, 0.0))


def _m_regressao(b: Base, p: dict[str, Any]):
    sl, r2 = obter_cache_base(b, ("reg60", int(p.get("n", 60))), lambda: ie.regressao_linear_stats(b.ajustado["fechamento"], int(p.get("n", 60))))
    return _pack(b, (sl > 0.0) & (r2 > float(p.get("r2_min", 0.6))), sl < 0.0, rank=sl * r2)


def _m_ker(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    k = obter_cache_base(b, ("ker", 10), lambda: ie.ker(f, 10))
    e50 = _c_ema(b, 50)
    return _pack(b, (k > float(p.get("ker_entrada", 0.4))) & (f > e50), (k < float(p.get("ker_saida", 0.2))) | (f < e50))


def _m_vortex(b: Base, p: dict[str, Any]):
    vp, vn = obter_cache_base(b, ("vortex", int(p.get("n", 14))), lambda: ie.vortex(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], int(p.get("n", 14))))
    return _pack(b, _cruza_acima(vp, vn), _cruza_abaixo(vp, vn))


def _m_semanal_diaria(b: Base, p: dict[str, Any]):
    sem = obter_cache_base(b, ("tend_sem",), lambda: ie.tendencia_semanal(b.ajustado["fechamento"]))
    e9, e21 = _c_ema(b, 9), _c_ema(b, 21)
    return _pack(b, (sem == 1.0) & _cruza_acima(e9, e21), sem == -1.0)


def _m_fita_medias(b: Base, p: dict[str, Any]):
    fita = obter_cache_base(b, ("fita",), lambda: ie.fita_medias(b.ajustado["fechamento"]))
    return _pack(b, fita >= 0.999, fita < 0.5)


def _m_maxima_52s(b: Base, p: dict[str, Any]):
    f, h = b.ajustado["fechamento"], b.ajustado["maxima"]
    max52 = h.shift(1).rolling(252, min_periods=120).max()
    ent = f > max52
    sai = pd.DataFrame(False, index=f.index, columns=f.columns)
    return _pack(b, ent, sai, atr=_c_atr(b, 14), stop_atr=float(p.get("stop_atr", 3.0)), trailing_atr=float(p.get("stop_atr", 3.0)))


def _m_romp_volume(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    vr = _c_vr(b, 20)
    ent = (f > pv.canal_superior(h, 20)) & (vr >= float(p.get("vol_min", 1.5)))
    sai = f < l.shift(1).rolling(10).min()
    return _pack(b, ent, sai, rank=vr)


def _m_squeeze(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    sq = obter_cache_base(b, ("squeeze",), lambda: ie.squeeze_on(b.ajustado["maxima"], b.ajustado["minima"], f, 20))
    e21 = _c_ema(b, 21)
    liberou = (sq == 0.0) & (sq.shift(1) == 1.0)
    return _pack(b, liberou & (f > e21), f < e21)


def _m_boll_largura_min(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    mid, sup, _, _, larg = _c_boll(b, 20, 2.0)
    min120 = larg.rolling(120, min_periods=60).min()
    ent = (larg <= min120 * 1.05) & (f > sup)
    return _pack(b, ent, f < mid)


def _m_nr7(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    nr = obter_cache_base(b, ("nr7",), lambda: ie.nr7_flag(h, l, 7))
    ent = (nr.shift(1) == 1.0) & (f > h.shift(1))
    sai = pd.DataFrame(False, index=f.index, columns=f.columns)
    return _pack(b, ent, sai, stop_nivel=l.shift(1), max_dias=int(p.get("max_dias", 3)))


def _m_inside_bar(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    ib = obter_cache_base(b, ("inside_bar",), lambda: ie.inside_bar_flag(h, l))
    e21 = _c_ema(b, 21)
    ent = (ib.shift(1) == 1.0) & (f > h.shift(1)) & (f > e21)
    sai = pd.DataFrame(False, index=f.index, columns=f.columns)
    return _pack(b, ent, sai, stop_nivel=l.shift(1), max_dias=int(p.get("max_dias", 5)))


def _m_keltner(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    mid, sup, _ = obter_cache_base(b, ("keltner",), lambda: ie.keltner(b.ajustado["maxima"], b.ajustado["minima"], f, 20, 14, 1.5))
    return _pack(b, f > sup, f < mid)


def _m_romp_baixa_vol(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    pv_df = obter_cache_base(b, ("hv_pct", 252), lambda: ie.percentil_volatilidade(f, 20, 252))
    ent = (pv_df < float(p.get("percentil_max", 20.0))) & (f > pv.canal_superior(h, 20))
    sai = f < l.shift(1).rolling(10).min()
    return _pack(b, ent, sai)


def _m_gap_alta(b: Base, p: dict[str, Any]):
    o, f = b.ajustado["abertura"], b.ajustado["fechamento"]
    gap = obter_cache_base(b, ("gap_atr",), lambda: ie.gap_abertura_atr(o, b.ajustado["maxima"], b.ajustado["minima"], f, 14))
    ent = (gap > float(p.get("gap_min_atr", 1.0))) & (f > o)
    sai = f < f.shift(1)  # fechou o gap ou recuou abaixo do fechamento anterior
    return _pack(b, ent, sai, stop_nivel=f.shift(1), max_dias=int(p.get("max_dias", 10)))


def _m_zona_hc(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    hc_max, _ = obter_cache_base(b, ("hc_zones",), lambda: ie.high_candle_zones(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["quantidade"], 1.5, 20))
    return _pack(b, _cruza_acima(f, hc_max), f < hc_max)


def _m_topo_confirmado(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    topo, fundo = obter_cache_base(b, ("pivots_conf", 2), lambda: ie.pivots_confirmados_niveis(b.ajustado["maxima"], b.ajustado["minima"], 2))
    return _pack(b, _cruza_acima(f, topo), f < fundo)


def _m_canal_linear(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    centro, topo, _, incl = obter_cache_base(b, ("canal_lin", 20), lambda: ie.canal_linear(f, 20))
    return _pack(b, (incl > 0.0) & (f > topo), f < centro)


def _m_resistencia_fluxo(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    _, res = obter_cache_base(b, ("sup_res", 20), lambda: ie.suporte_resistencia(b.ajustado["maxima"], b.ajustado["minima"], 20))
    cmf = _c_cmf(b, 20)
    return _pack(b, (f > res) & (cmf > float(p.get("cmf_min", 0.1))), cmf < 0.0, rank=cmf)


def _m_poc_volume(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    poc = obter_cache_base(b, ("poc60", 60), lambda: ie.perfil_volume_poc(b.ajustado["maxima"], b.ajustado["minima"], f, b.ajustado["quantidade"], 60))
    return _pack(b, _cruza_acima(f, poc), f < poc)


def _m_rsi2_acum(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    r2 = _c_rsi(b, 2)
    m200 = _c_sma(b, 200)
    soma2 = r2 + r2.shift(1)
    return _pack(b, (soma2 < float(p.get("soma_entrada", 15.0))) & (f > m200), r2 > float(p.get("saida", 65.0)), rank=-soma2)


def _m_rsi14_sobrev(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    r14 = _c_rsi(b, 14)
    m200 = _c_sma(b, 200)
    return _pack(b, (r14 < float(p.get("entrada", 30.0))) & (f > m200), r14 > float(p.get("saida", 50.0)), rank=-r14)


def _m_boll_inferior(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    mid, _, _, pctb, _ = _c_boll(b, 20, 2.0)
    m200 = _c_sma(b, 200)
    return _pack(b, (pctb < 0.0) & (f > m200), f >= mid, rank=-pctb)


def _m_ibs(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    ib = obter_cache_base(b, ("ibs",), lambda: ie.ibs(b.ajustado["maxima"], b.ajustado["minima"], f))
    m200 = _c_sma(b, 200)
    return _pack(b, (ib < float(p.get("entrada", 0.2))) & (f > m200), ib > float(p.get("saida", 0.8)), rank=-ib)


def _m_connors_rsi(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    crsi = obter_cache_base(b, ("crsi",), lambda: ie.connors_rsi(f, 3, 2, 100))
    m200 = _c_sma(b, 200)
    return _pack(b, (crsi < float(p.get("entrada", 10.0))) & (f > m200), crsi > float(p.get("saida", 70.0)), rank=-crsi)


def _m_tres_quedas(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    m200 = _c_sma(b, 200)
    q3 = (f < f.shift(1)) & (f.shift(1) < f.shift(2)) & (f.shift(2) < f.shift(3))
    return _pack(b, q3 & (f > m200), f > f.shift(1))


def _m_estocastico(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    sk, sd = obter_cache_base(b, ("stoch",), lambda: ie.estocastico(b.ajustado["maxima"], b.ajustado["minima"], f, 14, 3))
    e50 = _c_ema(b, 50)
    return _pack(b, (sk < 20.0) & _cruza_acima(sk, sd) & (f > e50), sk > 80.0, rank=-sk)


def _m_williams(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    wr = obter_cache_base(b, ("willr",), lambda: ie.williams_r(b.ajustado["maxima"], b.ajustado["minima"], f, 14))
    m200 = _c_sma(b, 200)
    return _pack(b, (wr < -90.0) & (f > m200), wr > -30.0, rank=-wr)


def _m_cci(b: Base, p: dict[str, Any]):
    cc = obter_cache_base(b, ("cci",), lambda: ie.cci(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], 20))
    return _pack(b, _cruza_acima(cc, -100.0), cc > 100.0)


def _m_distancia_media(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    dist = obter_cache_base(b, ("dist_atr",), lambda: ie.distancia_media_atr(b.ajustado["maxima"], b.ajustado["minima"], f, 21, 14))
    e21 = _c_ema(b, 21)
    m200 = _c_sma(b, 200)
    return _pack(b, (dist < -float(p.get("atrs", 2.0))) & (f > m200), f >= e21, rank=-dist)


def _m_mfi(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    mf = obter_cache_base(b, ("mfi",), lambda: ie.mfi(b.ajustado["maxima"], b.ajustado["minima"], f, b.ajustado["quantidade"], 14))
    m200 = _c_sma(b, 200)
    return _pack(b, (mf < 20.0) & (f > m200), mf > 50.0, rank=-mf)


def _m_desvio_vwap(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    vw = _c_vwap(b, 20)
    a = _c_atr(b, 14)
    return _pack(b, f < (vw - float(p.get("atrs", 2.0)) * a), f >= vw, rank=(vw - f) / a.replace(0, np.nan))


def _m_recuo_ema21(b: Base, p: dict[str, Any]):
    f, l = b.ajustado["fechamento"], b.ajustado["minima"]
    e21, e50 = _c_ema(b, 21), _c_ema(b, 50)
    return _pack(b, (e21 > e50) & (l <= e21) & (f > e21), f < e50)


def _m_suporte_20(b: Base, p: dict[str, Any]):
    f, l = b.ajustado["fechamento"], b.ajustado["minima"]
    sup, res = obter_cache_base(b, ("sup_res", 20), lambda: ie.suporte_resistencia(b.ajustado["maxima"], l, 20))
    ib = obter_cache_base(b, ("ibs",), lambda: ie.ibs(b.ajustado["maxima"], l, f))
    ent = (l <= sup * 1.01) & (f > sup) & (ib > 0.5)
    sai = (f >= res) | (f < sup)
    return _pack(b, ent, sai)


def _m_gap_baixa_sem_evento(b: Base, p: dict[str, Any]):
    o, f = b.ajustado["abertura"], b.ajustado["fechamento"]
    gap = obter_cache_base(b, ("gap_atr",), lambda: ie.gap_abertura_atr(o, b.ajustado["maxima"], b.ajustado["minima"], f, 14))
    m200 = _c_sma(b, 200)
    # Máscara de dias COM evento corporativo (provento/desdobramento) para excluir falsos gaps
    ev_mask = pd.DataFrame(False, index=f.index, columns=f.columns)
    for ev in b.eventos.itertuples(index=False):
        if ev.ticker in ev_mask.columns and ev.data_ex in ev_mask.index:
            ev_mask.at[ev.data_ex, ev.ticker] = True
    ent = (gap < -float(p.get("gap_min_atr", 1.0))) & (~ev_mask) & (f > m200)
    sai = f >= f.shift(1)
    return _pack(b, ent, sai, max_dias=int(p.get("max_dias", 5)))


def _m_mercado_lateral(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    ch = obter_cache_base(b, ("chop",), lambda: ie.choppiness(b.ajustado["maxima"], b.ajustado["minima"], f, 14))
    _, _, _, pctb, _ = _c_boll(b, 20, 2.0)
    return _pack(b, (ch > 61.0) & (pctb < 0.1), pctb > 0.8, rank=-pctb)


def _m_fisher(b: Base, p: dict[str, Any]):
    fi = obter_cache_base(b, ("fisher",), lambda: ie.fisher_transform(b.ajustado["maxima"], b.ajustado["minima"], 10))
    ent = (fi < -1.5) & (fi > fi.shift(1)) & (fi.shift(1) <= fi.shift(2))
    sai = (fi < fi.shift(1)) & (fi.shift(1) >= fi.shift(2))
    return _pack(b, ent, sai, rank=-fi)


def _m_forca_relativa(b: Base, p: dict[str, Any]):
    rs = obter_cache_base(b, ("rs60", 60), lambda: ie.forca_relativa_indice(b.ajustado["fechamento"], 60))
    rk = rs.rank(axis=1, pct=True)
    return _pack(b, (rk >= 0.85) & (rs > 0.0), rk < 0.75, rank=rs)


def _m_forca_relativa_max(b: Base, p: dict[str, Any]):
    raz = obter_cache_base(b, ("raz_ind",), lambda: ie.razao_indice(b.ajustado["fechamento"]))
    max60 = raz.shift(1).rolling(60).max()
    mm20 = raz.rolling(20).mean()
    return _pack(b, raz > max60, raz < mm20, rank=raz / mm20.replace(0, np.nan))


def _m_coppock(b: Base, p: dict[str, Any]):
    cp = obter_cache_base(b, ("coppock",), lambda: ie.coppock(b.ajustado["fechamento"]))
    ent = (cp < 0.0) & (cp > cp.shift(1)) & (cp.shift(1) <= cp.shift(2))
    sai = cp < cp.shift(1)
    return _pack(b, ent, sai, rank=-cp)


def _m_obv_antes_preco(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    ob = obter_cache_base(b, ("obv",), lambda: ie.obv(f, b.ajustado["quantidade"]))
    ob_max60 = ob.shift(1).rolling(60).max()
    p_max60 = f.shift(1).rolling(60).max()
    ob_mm20 = ob.rolling(20).mean()
    return _pack(b, (ob > ob_max60) & (f <= p_max60), ob < ob_mm20)


def _m_cmf_persistente(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    cmf = _c_cmf(b, 20)
    e50 = _c_ema(b, 50)
    ok5 = (cmf > 0.1).rolling(5).min() == 1.0
    return _pack(b, ok5 & (f > e50), cmf < 0.0, rank=cmf)


def _m_fluxo_anormal(b: Base, p: dict[str, Any]):
    z = obter_cache_base(b, ("cmf_z",), lambda: ie.cmf_zscore(b.ajustado["maxima"], b.ajustado["minima"], b.ajustado["fechamento"], b.ajustado["quantidade"]))
    return _pack(b, z > float(p.get("z_min", 2.0)), z < 0.0, rank=z)


def _m_persist_compradora(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    pf = obter_cache_base(b, ("pers_fluxo",), lambda: ie.persistencia_fluxo(b.ajustado["maxima"], b.ajustado["minima"], f))
    vw = _c_vwap(b, 20)
    return _pack(b, (pf >= 3.0) & (f > vw), f < vw, rank=pf)


def _m_div_acumulacao(b: Base, p: dict[str, Any]):
    f, h = b.ajustado["fechamento"], b.ajustado["maxima"]
    ad = obter_cache_base(b, ("ad_line",), lambda: ie.ad_line(h, b.ajustado["minima"], f, b.ajustado["quantidade"]))
    ent = (ad > ad.shift(20)) & (f < f.shift(20))
    sai = f > pv.canal_superior(h, 20)
    return _pack(b, ent, sai, atr=_c_atr(b, 14), stop_atr=3.0)


def _m_climax_venda(b: Base, p: dict[str, Any]):
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    a = _c_atr(b, 14)
    vr = _c_vr(b, 20)
    ib = obter_cache_base(b, ("ibs",), lambda: ie.ibs(h, l, f))
    queda = (f.shift(1) - f) > 2.0 * a
    ent = queda & (vr >= 3.0) & (ib > 0.5)
    sai = pd.DataFrame(False, index=f.index, columns=f.columns)
    return _pack(b, ent, sai, stop_nivel=l, max_dias=10, rank=vr)


def _m_retomada_vwap(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    vw = _c_vwap(b, 20)
    vr = _c_vr(b, 20)
    return _pack(b, _cruza_acima(f, vw) & (vr >= 1.5), f < vw, rank=vr)


def _m_force_index(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    fi = obter_cache_base(b, ("force13",), lambda: ie.force_index(f, b.ajustado["quantidade"], 13))
    e50 = _c_ema(b, 50)
    return _pack(b, _cruza_acima(fi, 0.0) & (f > e50), _cruza_abaixo(fi, 0.0))


def _m_osc_chaikin(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    oc = obter_cache_base(b, ("osc_chaikin",), lambda: ie.oscilador_chaikin(b.ajustado["maxima"], b.ajustado["minima"], f, b.ajustado["quantidade"]))
    e50 = _c_ema(b, 50)
    return _pack(b, _cruza_acima(oc, 0.0) & (f > e50), _cruza_abaixo(oc, 0.0))


def _m_vol_seco_recuo(b: Base, p: dict[str, Any]):
    f, h = b.ajustado["fechamento"], b.ajustado["maxima"]
    vr = _c_vr(b, 20)
    e50 = _c_ema(b, 50)
    recuo3 = (f < f.shift(1)) & (f.shift(1) < f.shift(2)) & (f.shift(2) < f.shift(3))
    vol_seco = (vr < 0.7) & (vr.shift(1) < 0.7) & (vr.shift(2) < 0.7)
    ent = recuo3 & vol_seco & (f > e50)
    sai = f > pv.canal_superior(h, 10)
    return _pack(b, ent, sai, atr=_c_atr(b, 14), stop_atr=2.0)


def _m_valor_negocio(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    vn = obter_cache_base(b, ("val_neg",), lambda: ie.valor_medio_negocio(b.bruto["financeiro"], b.leituras.get("negocios"), b.ajustado["quantidade"], 20))
    e21 = _c_ema(b, 21)
    return _pack(b, (vn >= 1.5) & (f > f.shift(1)) & (f > e21), vn < 1.0, rank=vn)


def _m_vol_em_queda(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    rv = obter_cache_base(b, ("raz_vol",), lambda: ie.razao_volatilidade(f, 10, 60))
    m50 = _c_sma(b, 50)
    return _pack(b, (rv < 0.8) & (f > m50), rv > 1.2, rank=-rv)


def _m_score_projeto(b: Base, p: dict[str, Any]):
    """Estratégia #98: confluência dos gatilhos comprados do projeto (somente ações, sem opções)."""
    f, h, l = b.ajustado["fechamento"], b.ajustado["maxima"], b.ajustado["minima"]
    e9, e21, m200 = _c_ema(b, 9), _c_ema(b, 21), _c_sma(b, 200)
    _, _, hist = obter_cache_base(b, ("macd",), lambda: ie.macd(f))
    r14 = _c_rsi(b, 14)
    cmf = _c_cmf(b, 20)
    vr = _c_vr(b, 20)
    sk, _ = obter_cache_base(b, ("stoch",), lambda: ie.estocastico(h, l, f, 14, 3))

    score = (
        (f > e21).astype(float)
        + (e9 > e21).astype(float)
        + (f > m200).astype(float)
        + (hist > 0.0).astype(float)
        + ((r14 > 40.0) & (r14 < 70.0)).astype(float)
        + (sk < 75.0).astype(float)
        + (cmf > 0.0).astype(float)
        + (vr >= 1.2).astype(float)
    )
    limiar = float(p.get("score_min", 6))
    ent = score >= limiar
    sai = pd.DataFrame(False, index=f.index, columns=f.columns)
    return _pack(b, ent, sai, rank=score, atr=_c_atr(b, 14), stop_atr=float(p.get("stop_atr", 3.0)), max_dias=int(p.get("max_dias", 15)))


def _m_votacao_familias(b: Base, p: dict[str, Any]):
    f = b.ajustado["fechamento"]
    v_tend = (f > _c_sma(b, 200)).astype(float)
    v_mom = (_c_ret(b, 126) > 0.0).astype(float)
    v_flux = (_c_cmf(b, 20) > 0.0).astype(float)
    reg = obter_cache_base(b, ("reg_bova",), lambda: ie.regime_indice_mm200(f, 200))
    v_reg = pd.DataFrame(np.broadcast_to(reg.to_numpy()[:, None], f.shape), index=f.index, columns=f.columns).fillna(0.0)
    votos = v_tend + v_mom + v_flux + v_reg
    return _pack(b, votos >= 3.0, votos < 2.0, rank=votos)


def _fabrica_carteira_estrategias(p: dict[str, Any]) -> EstrategiaCarteiraRisco:
    subs = (
        lambda: _sinal_factory("tendencia_sub", _m_tendencia_rapida)({"canal": 20, "saida": 10, "longa": 200, "max_posicoes": 10, "stop_atr": 3.0}),
        lambda: _sinal_factory("reversao_sub", _m_reversao_rapida)({"n_rsi": 2, "entrada": 10.0, "saida": 60.0, "longa": 200, "max_posicoes": 10}),
        lambda: EstrategiaMensal("mom_sub", _sel_mom_12_1_rapido, {"janela": 252, "pular": 21, "n_acoes": 10}),
        lambda: EstrategiaIndice("alvo_vol_sub", _ind_alvo_vol, {"vol_alvo": 0.12}),
    )
    return EstrategiaCarteiraRisco(fabricas_sub=subs, janela_vol=int(p.get("janela_vol", 60)))


# ── Registro oficial das 100 estratégias (Seção 12) ────────────────────────

def _fabrica_comprar_e_manter(p: dict[str, Any]):
    alvo_pref = str(p.get("ticker", "PETR4")).upper()
    peso = float(p.get("peso", 0.99))

    class _ComprarEManterAcao:
        def decidir(self, v, posicoes):
            if posicoes:
                return None
            tk = alvo_pref if alvo_pref in v._b.tickers else str(v._b.tickers[0])
            if pd.isna(v._b.ajustado["fechamento"][tk].iloc[v._i]):
                return None
            return Decisao({tk: peso})

    return _ComprarEManterAcao()


_LISTA_ESTRATEGIAS: tuple[CatalogoEstrategiaSpec, ...] = (
    # ── Referência (1–4) ────────────────────────────────────────────────────
    CatalogoEstrategiaSpec(
        1, "comprar_e_manter", "Comprar e manter (ação única)", "Referência", "Pronta", (),
        "Mantém posição comprada contínua em uma única ação da B3 (ex.: PETR4, VALE3, ITUB4) como referência.",
        (
            ParamSpec("ticker", "Ação B3 (ex.: PETR4, VALE3)", "str", 4, 8, "PETR4", None),
            ParamSpec("peso", "Alocação do capital (fração)", "float", 0.1, 1.0, 0.99, 0.05),
        ),
        _fabrica_comprar_e_manter,
        {"peso": [0.99]},
    ),
    CatalogoEstrategiaSpec(
        2, "carteira_pesos_iguais", "Carteira de pesos iguais", "Referência", "B", (80,),
        "Divide o capital igualmente entre as ações mais líquidas do universo, rebalanceando todo mês.",
        (ParamSpec("n_acoes", "Quantidade de ações", "int", 5, 60, 20, 5),),
        lambda p: EstrategiaMensal("pesos_iguais", _sel_pesos_iguais, p),
        {"n_acoes": [10, 20, 30]},
    ),
    CatalogoEstrategiaSpec(
        3, "menor_volatilidade", "Menor volatilidade, pesos iguais", "Referência", "B", (47, 80),
        "Seleciona mensalmente as ações menos voláteis do universo líquido com pesos iguais.",
        (ParamSpec("n_acoes", "Quantidade de ações", "int", 5, 40, 20, 5), ParamSpec("janela_vol", "Janela de volatilidade", "int", 10, 120, 20, 10)),
        lambda p: EstrategiaMensal("menor_vol", _sel_menor_vol, p),
        {"n_acoes": [10, 20], "janela_vol": [20, 60]},
    ),
    CatalogoEstrategiaSpec(
        4, "entradas_aleatorias", "Entradas aleatórias", "Referência", "B", (80,),
        "Sorteio determinístico de entradas no universo líquido com duração média fixa (régua contra acaso).",
        (
            ParamSpec("semente", "Semente aleatória", "int", 1, 9999, 42, 1),
            ParamSpec("duracao_media", "Duração média (pregões)", "int", 3, 60, 15, 1),
            P_MAX_POS,
        ),
        lambda p: EstrategiaAleatoria(semente=int(p.get("semente", 42)), duracao_media=int(p.get("duracao_media", 15)), max_posicoes=int(p.get("max_posicoes", 10))),
        {"duracao_media": [10, 15, 20]},
    ),
    # ── Seguir tendência (5–24) ─────────────────────────────────────────────
    CatalogoEstrategiaSpec(
        5, "tendencia", "Rompimento de Donchian 20/10", "Seguir tendência", "Pronta", (81, 1, 45),
        "Compra rompimentos da máxima de 20 pregões acima da média de 200; sai na mínima de 10 ou stop de 3 ATR.",
        (
            ParamSpec("canal", "Canal de entrada (pregões)", "int", 5, 120, 20, 1),
            ParamSpec("saida", "Canal de saída (pregões)", "int", 2, 60, 10, 1),
            ParamSpec("longa", "Média longa (pregões)", "int", 50, 300, 200, 10),
            P_MAX_POS,
            ParamSpec("stop_atr", "Stop inicial (× ATR)", "float", 0.5, 10.0, 3.0, 0.5),
            ParamSpec("volume_min", "Volume relativo mínimo (0 = desativado)", "float", 0.0, 5.0, 0.0, 0.25),
        ),
        _sinal_factory("tendencia", _m_tendencia_rapida),
        {"canal": [15, 20, 40], "saida": [5, 10]},
    ),
    CatalogoEstrategiaSpec(
        6, "donchian_55_20", "Rompimento de Donchian 55/20", "Seguir tendência", "B", (81, 45),
        "Fecha acima da máxima de 55 pregões; sai na mínima de 20 ou stop inicial de 2 ATR.",
        (ParamSpec("canal", "Canal entrada", "int", 20, 120, 55, 5), ParamSpec("saida", "Canal saída", "int", 5, 60, 20, 5), ParamSpec("stop_atr", "Stop (× ATR)", "float", 0.5, 6.0, 2.0, 0.5), P_MAX_POS),
        _sinal_factory("donchian_55_20", _m_donchian),
        {"canal": [40, 55], "saida": [15, 20]},
    ),
    CatalogoEstrategiaSpec(
        7, "media_200", "Média de 200", "Seguir tendência", "B", (1,),
        "Entra quando o fechamento está acima da SMA 200; encerra quando fecha abaixo.",
        (ParamSpec("periodo", "Período SMA", "int", 50, 300, 200, 10), P_MAX_POS),
        _sinal_factory("media_200", _m_media_simples),
        {"periodo": [150, 200, 250]},
    ),
    CatalogoEstrategiaSpec(
        8, "cruzamento_50_200", "Cruzamento 50/200", "Seguir tendência", "B", (1,),
        "SMA 50 cruza acima da SMA 200 (golden cross); encerra no cruzamento inverso.",
        (ParamSpec("curta", "SMA curta", "int", 10, 100, 50, 5), ParamSpec("longa", "SMA longa", "int", 100, 300, 200, 10), P_MAX_POS),
        _sinal_factory("cruz_50_200", _m_cruz_sma),
        {"curta": [30, 50], "longa": [150, 200]},
    ),
    CatalogoEstrategiaSpec(
        9, "cruzamento_9_21_filtro", "Cruzamento 9/21 com filtro", "Seguir tendência", "B", (2,),
        "EMA 9 cruza acima da EMA 21 com fechamento acima da SMA 200; sai ao cruzar abaixo.",
        (ParamSpec("rapida", "EMA rápida", "int", 3, 20, 9, 1), ParamSpec("lenta", "EMA lenta", "int", 10, 60, 21, 1), P_MAX_POS),
        _sinal_factory("cruz_9_21", _m_cruz_ema_filtro),
        {"rapida": [7, 9], "lenta": [21, 30]},
    ),
    CatalogoEstrategiaSpec(
        10, "tres_medias_alinhadas", "Três médias alinhadas", "Seguir tendência", "B", (2,),
        "Entra quando EMA 9 > EMA 21 > EMA 50; sai quando a EMA 21 perde a EMA 50.",
        (P_MAX_POS,),
        _sinal_factory("tres_medias", _m_tres_medias),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        11, "macd_acima_zero", "MACD acima de zero", "Seguir tendência", "B", (8,),
        "Histograma MACD vira positivo com linha MACD > 0; sai quando o histograma vira negativo.",
        (P_MAX_POS,),
        _sinal_factory("macd_zero", _m_macd_zero),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        12, "supertrend", "SuperTrend", "Seguir tendência", "B", (13,),
        "Compra quando a direção do SuperTrend vira para alta; encerra ao virar para baixa.",
        (ParamSpec("n", "Período ATR", "int", 7, 30, 14, 1), ParamSpec("mult", "Multiplicador", "float", 1.5, 5.0, 3.0, 0.5), P_MAX_POS),
        _sinal_factory("supertrend", _m_supertrend),
        {"mult": [2.5, 3.0, 3.5]},
    ),
    CatalogoEstrategiaSpec(
        13, "psar_com_adx", "Parabolic SAR com ADX", "Seguir tendência", "B", (14, 11),
        "Parabolic SAR vira para alta com ADX > 25; encerra quando o SAR vira para baixa.",
        (ParamSpec("adx_min", "ADX mínimo", "float", 15.0, 40.0, 25.0, 2.5), P_MAX_POS),
        _sinal_factory("psar_adx", _m_psar_adx),
        {"adx_min": [20.0, 25.0, 30.0]},
    ),
    CatalogoEstrategiaSpec(
        14, "nuvem_ichimoku", "Nuvem de Ichimoku", "Seguir tendência", "B", (15,),
        "Compra quando o fechamento rompe acima da nuvem (Senkou A/B); sai abaixo da nuvem.",
        (P_MAX_POS,),
        _sinal_factory("ichimoku", _m_ichimoku),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        15, "aroon", "Aroon", "Seguir tendência", "B", (16,),
        "Oscilador Aroon cruza +50 para cima; encerra quando cruza 0 para baixo.",
        (ParamSpec("n", "Período Aroon", "int", 10, 50, 25, 5), P_MAX_POS),
        _sinal_factory("aroon", _m_aroon),
        {"n": [20, 25, 30]},
    ),
    CatalogoEstrategiaSpec(
        16, "adx_direcionais", "ADX com direcionais", "Seguir tendência", "C", (11, 12),
        "Compra com +DI > -DI e ADX > 25; encerra quando -DI supera +DI.",
        (ParamSpec("adx_min", "ADX mínimo", "float", 15.0, 40.0, 25.0, 2.5), P_MAX_POS),
        _sinal_factory("adx_di", _m_adx_di),
        {"adx_min": [20.0, 25.0, 30.0]},
    ),
    CatalogoEstrategiaSpec(
        17, "media_kama", "Média adaptativa KAMA", "Seguir tendência", "C", (5,),
        "Compra com KAMA subindo e preço acima da KAMA; sai quando o preço perde a KAMA.",
        (P_MAX_POS,),
        _sinal_factory("kama", _m_kama),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        18, "media_hull", "Média de Hull", "Seguir tendência", "C", (4, 1),
        "Média de Hull vira para cima acima da SMA 200; sai quando vira para baixo.",
        (ParamSpec("n", "Período HMA", "int", 9, 60, 20, 5), P_MAX_POS),
        _sinal_factory("hull", _m_hull),
        {"n": [16, 20, 30]},
    ),
    CatalogoEstrategiaSpec(
        19, "trix", "TRIX", "Seguir tendência", "C", (10,),
        "TRIX cruza zero para cima; sai quando cruza zero para baixo.",
        (ParamSpec("n", "Período TRIX", "int", 8, 30, 15, 1), P_MAX_POS),
        _sinal_factory("trix", _m_trix),
        {"n": [12, 15, 20]},
    ),
    CatalogoEstrategiaSpec(
        20, "regressao_qualidade", "Regressão com qualidade", "Seguir tendência", "C", (18, 19),
        "Inclinação linear positiva e R² > 0,6 em 60 pregões; sai quando a inclinação fica negativa.",
        (ParamSpec("r2_min", "R² mínimo", "float", 0.2, 0.9, 0.6, 0.1), P_MAX_POS),
        _sinal_factory("regressao", _m_regressao),
        {"r2_min": [0.5, 0.6, 0.7]},
    ),
    CatalogoEstrategiaSpec(
        21, "tendencia_eficiente", "Tendência eficiente", "Seguir tendência", "B", (20, 2),
        "KER > 0,4 e preço acima da EMA 50; sai com KER < 0,2 ou fechamento abaixo da EMA 50.",
        (ParamSpec("ker_entrada", "KER entrada", "float", 0.2, 0.8, 0.4, 0.05), P_MAX_POS),
        _sinal_factory("ker", _m_ker),
        {"ker_entrada": [0.3, 0.4, 0.5]},
    ),
    CatalogoEstrategiaSpec(
        22, "vortex", "Vortex", "Seguir tendência", "C", (17,),
        "VI+ cruza acima do VI-; encerra quando cruza abaixo.",
        (ParamSpec("n", "Período Vortex", "int", 7, 30, 14, 1), P_MAX_POS),
        _sinal_factory("vortex", _m_vortex),
        {"n": [14, 21]},
    ),
    CatalogoEstrategiaSpec(
        23, "tendencia_semanal_diaria", "Tendência semanal e diária", "Seguir tendência", "B", (23, 2),
        "Tendência semanal de alta (semanas fechadas) e EMA 9 cruza 21; sai quando semanal vira.",
        (P_MAX_POS,),
        _sinal_factory("semanal_diaria", _m_semanal_diaria),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        24, "fita_medias", "Fita de médias", "Seguir tendência", "C", (24,),
        "Todas as EMAs (10 a 60) alinhadas para cima; sai quando metade perde o alinhamento.",
        (P_MAX_POS,),
        _sinal_factory("fita_medias", _m_fita_medias),
        {"max_posicoes": [8, 10, 15]},
    ),
    # ── Rompimento (25–39) ──────────────────────────────────────────────────
    CatalogoEstrategiaSpec(
        25, "maxima_52_semanas", "Máxima de 52 semanas", "Rompimento", "C", (86, 45),
        "Compra quando o papel renova a máxima de 252 pregões; trailing stop de 3 ATR do topo.",
        (ParamSpec("stop_atr", "Trailing stop (× ATR)", "float", 1.5, 6.0, 3.0, 0.5), P_MAX_POS),
        _sinal_factory("max52s", _m_maxima_52s),
        {"stop_atr": [2.5, 3.0, 4.0]},
    ),
    CatalogoEstrategiaSpec(
        26, "perto_maxima_anual", "Perto da máxima anual", "Rompimento", "C", (86,),
        "Seleciona mensalmente as 10 ações mais próximas da máxima de 52 semanas (dentro de 5%).",
        (ParamSpec("distancia_max", "Distância máx. (fração)", "float", 0.02, 0.20, 0.05, 0.01), P_N_ACOES),
        lambda p: EstrategiaMensal("perto_max52", _sel_perto_max_anual, p),
        {"distancia_max": [0.05, 0.10], "n_acoes": [10, 15]},
    ),
    CatalogoEstrategiaSpec(
        27, "rompimento_com_volume", "Rompimento com volume", "Rompimento", "B", (81, 61),
        "Rompimento da máxima de 20 pregões com volume relativo ≥ 1,5x; sai na mínima de 10.",
        (ParamSpec("vol_min", "Volume relativo mínimo", "float", 1.1, 3.0, 1.5, 0.1), P_MAX_POS),
        _sinal_factory("romp_vol", _m_romp_volume),
        {"vol_min": [1.3, 1.5, 2.0]},
    ),
    CatalogoEstrategiaSpec(
        28, "squeeze_liberado", "Squeeze liberado", "Rompimento", "B", (55, 2),
        "Bollinger sai de dentro do Keltner (squeeze release) com fechamento > EMA 21; sai < EMA 21.",
        (P_MAX_POS,),
        _sinal_factory("squeeze", _m_squeeze),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        29, "bollinger_largura_minima", "Largura mínima de Bollinger", "Rompimento", "B", (53, 52),
        "Largura de Bollinger no menor nível de 120 pregões e rompe banda superior; sai na MM20.",
        (P_MAX_POS,),
        _sinal_factory("boll_larg_min", _m_boll_largura_min),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        30, "nr7", "NR7", "Rompimento", "C", (90,),
        "Rompe a máxima do candle NR7 (menor amplitude em 7 pregões); sai em 3 pregões ou na mínima do NR7.",
        (ParamSpec("max_dias", "Horizonte máximo (pregões)", "int", 2, 10, 3, 1), P_MAX_POS),
        _sinal_factory("nr7", _m_nr7),
        {"max_dias": [3, 5]},
    ),
    CatalogoEstrategiaSpec(
        31, "inside_bar", "Inside bar", "Rompimento", "B", (89, 2),
        "Rompe a máxima de um inside bar acima da EMA 21; sai na mínima do padrão ou após 5 pregões.",
        (ParamSpec("max_dias", "Horizonte máximo (pregões)", "int", 2, 15, 5, 1), P_MAX_POS),
        _sinal_factory("inside_bar", _m_inside_bar),
        {"max_dias": [3, 5, 8]},
    ),
    CatalogoEstrategiaSpec(
        32, "canal_keltner", "Canal de Keltner", "Rompimento", "B", (54,),
        "Fecha acima da banda superior de Keltner; encerra ao perder a linha central.",
        (P_MAX_POS,),
        _sinal_factory("keltner", _m_keltner),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        33, "rompimento_baixa_vol", "Rompimento de baixa volatilidade", "Rompimento", "B", (48, 81),
        "Percentil da volatilidade < 20% com rompimento da máxima de 20; sai na mínima de 10.",
        (ParamSpec("percentil_max", "Percentil máximo (%)", "float", 10.0, 40.0, 20.0, 5.0), P_MAX_POS),
        _sinal_factory("romp_bvol", _m_romp_baixa_vol),
        {"percentil_max": [15.0, 20.0, 30.0]},
    ),
    CatalogoEstrategiaSpec(
        34, "gap_alta_sustentado", "Gap de alta sustentado", "Rompimento", "C", (85, 45),
        "Gap de abertura > 1 ATR com fechamento acima da abertura; sai ao fechar o gap ou após 10 pregões.",
        (ParamSpec("gap_min_atr", "Gap mínimo (× ATR)", "float", 0.5, 3.0, 1.0, 0.25), ParamSpec("max_dias", "Horizonte (pregões)", "int", 3, 20, 10, 1), P_MAX_POS),
        _sinal_factory("gap_alta", _m_gap_alta),
        {"gap_min_atr": [0.75, 1.0, 1.5]},
    ),
    CatalogoEstrategiaSpec(
        35, "zona_alto_volume", "Zona de alto volume", "Rompimento", "B", (87,),
        "Fecha acima da máxima do último candle de alto volume (1,5x); sai ao voltar para dentro da zona.",
        (P_MAX_POS,),
        _sinal_factory("zona_hc", _m_zona_hc),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        36, "topo_confirmado", "Topo confirmado", "Rompimento", "B", (83,),
        "Supera o último topo confirmado (causal); encerra ao perder o último fundo confirmado.",
        (P_MAX_POS,),
        _sinal_factory("topo_conf", _m_topo_confirmado),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        37, "canal_linear", "Canal linear", "Rompimento", "B", (88,),
        "Rompe o topo do canal de regressão linear em alta; sai ao retornar ao centro do canal.",
        (P_MAX_POS,),
        _sinal_factory("canal_lin", _m_canal_linear),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        38, "resistencia_20_fluxo", "Resistência de 20 com fluxo", "Rompimento", "B", (84, 64),
        "Rompe a resistência de 20 pregões com CMF > 0,1; encerra quando CMF fica negativo.",
        (ParamSpec("cmf_min", "CMF mínimo", "float", 0.0, 0.4, 0.1, 0.05), P_MAX_POS),
        _sinal_factory("res20_fluxo", _m_resistencia_fluxo),
        {"cmf_min": [0.05, 0.1, 0.15]},
    ),
    CatalogoEstrategiaSpec(
        39, "preco_mais_negociado", "Preço mais negociado", "Rompimento", "B", (69,),
        "Cruza para cima da região de maior volume (POC 60 pregões); sai ao voltar abaixo.",
        (P_MAX_POS,),
        _sinal_factory("poc_vol", _m_poc_volume),
        {"max_posicoes": [8, 10, 15]},
    ),
    # ── Reversão à média (40–57) ────────────────────────────────────────────
    CatalogoEstrategiaSpec(
        40, "reversao_media", "RSI 2", "Reversão à média", "Pronta", (25, 1),
        "Compra ações acima da média de 200 com RSI 2 < 10; encerra quando RSI 2 > 60.",
        (
            ParamSpec("n_rsi", "Período do RSI", "int", 2, 14, 2, 1),
            ParamSpec("entrada", "RSI máximo de entrada", "float", 1.0, 40.0, 10.0, 1.0),
            ParamSpec("saida", "RSI de saída", "float", 40.0, 95.0, 60.0, 5.0),
            ParamSpec("longa", "Média longa (pregões)", "int", 50, 300, 200, 10),
            P_MAX_POS,
        ),
        _sinal_factory("reversao_media", _m_reversao_rapida),
        {"entrada": [5.0, 10.0, 15.0], "saida": [55.0, 70.0]},
    ),
    CatalogoEstrategiaSpec(
        41, "rsi_2_acumulado", "RSI 2 acumulado", "Reversão à média", "B", (25, 1),
        "Soma de 2 dias do RSI 2 < 15 acima da média de 200; sai com RSI 2 > 65.",
        (ParamSpec("soma_entrada", "Soma máx. 2 dias", "float", 5.0, 40.0, 15.0, 2.5), ParamSpec("saida", "RSI saída", "float", 50.0, 90.0, 65.0, 5.0), P_MAX_POS),
        _sinal_factory("rsi2_acum", _m_rsi2_acum),
        {"soma_entrada": [10.0, 15.0, 20.0]},
    ),
    CatalogoEstrategiaSpec(
        42, "rsi_14_sobrevendido", "RSI 14 sobrevendido", "Reversão à média", "B", (25, 1),
        "RSI 14 < 30 acima da média de 200; encerra quando RSI 14 > 50.",
        (ParamSpec("entrada", "RSI entrada", "float", 15.0, 40.0, 30.0, 2.5), ParamSpec("saida", "RSI saída", "float", 45.0, 80.0, 50.0, 5.0), P_MAX_POS),
        _sinal_factory("rsi14_sobrev", _m_rsi14_sobrev),
        {"entrada": [25.0, 30.0, 35.0]},
    ),
    CatalogoEstrategiaSpec(
        43, "bollinger_inferior", "Banda inferior de Bollinger", "Reversão à média", "B", (52, 1),
        "Fecha abaixo da banda inferior (%B < 0) acima da SMA 200; sai ao retornar à MM20.",
        (P_MAX_POS,),
        _sinal_factory("boll_inf", _m_boll_inferior),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        44, "ibs_baixo", "IBS baixo", "Reversão à média", "C", (42, 1),
        "Internal Bar Strength < 0,2 acima da média de 200; encerra com IBS > 0,8.",
        (ParamSpec("entrada", "IBS entrada", "float", 0.05, 0.35, 0.2, 0.05), ParamSpec("saida", "IBS saída", "float", 0.6, 0.95, 0.8, 0.05), P_MAX_POS),
        _sinal_factory("ibs", _m_ibs),
        {"entrada": [0.15, 0.2, 0.25]},
    ),
    CatalogoEstrategiaSpec(
        45, "connors_rsi", "Connors RSI", "Reversão à média", "C", (41, 1),
        "Connors RSI (3, 2, 100) < 10 acima da média de 200; encerra com CRSI > 70.",
        (ParamSpec("entrada", "CRSI entrada", "float", 5.0, 25.0, 10.0, 2.5), ParamSpec("saida", "CRSI saída", "float", 55.0, 90.0, 70.0, 5.0), P_MAX_POS),
        _sinal_factory("crsi", _m_connors_rsi),
        {"entrada": [10.0, 15.0]},
    ),
    CatalogoEstrategiaSpec(
        46, "tres_quedas_seguidas", "Três quedas seguidas", "Reversão à média", "B", (1,),
        "Três fechamentos consecutivos em queda acima da média de 200; sai no 1º fechamento em alta.",
        (P_MAX_POS,),
        _sinal_factory("tres_quedas", _m_tres_quedas),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        47, "estocastico", "Estocástico", "Reversão à média", "B", (26, 2),
        "%K < 20 cruza acima de %D em tendência (> EMA 50); encerra com %K > 80.",
        (P_MAX_POS,),
        _sinal_factory("estocastico", _m_estocastico),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        48, "williams_r", "Williams %R", "Reversão à média", "B", (28, 1),
        "Williams %R abaixo de -90 acima da SMA 200; encerra acima de -30.",
        (P_MAX_POS,),
        _sinal_factory("williams_r", _m_williams),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        49, "cci", "CCI", "Reversão à média", "B", (29,),
        "CCI volta a cruzar acima de -100; encerra quando supera +100.",
        (P_MAX_POS,),
        _sinal_factory("cci", _m_cci),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        50, "distancia_media_atr", "Distância da média", "Reversão à média", "B", (22, 1),
        "Preço 2 ATR abaixo da EMA 21 em tendência longa (> SMA 200); sai ao voltar à EMA 21.",
        (ParamSpec("atrs", "Distância (× ATR)", "float", 1.0, 4.0, 2.0, 0.25), P_MAX_POS),
        _sinal_factory("dist_media", _m_distancia_media),
        {"atrs": [1.5, 2.0, 2.5]},
    ),
    CatalogoEstrategiaSpec(
        51, "mfi_sobrevendido", "MFI sobrevendido", "Reversão à média", "B", (66, 1),
        "Money Flow Index < 20 acima da SMA 200; encerra com MFI > 50.",
        (P_MAX_POS,),
        _sinal_factory("mfi", _m_mfi),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        52, "desvio_vwap", "Desvio do VWAP", "Reversão à média", "B", (67, 45),
        "Fecha 2 ATR abaixo do VWAP móvel de 20; sai ao retornar ao VWAP.",
        (ParamSpec("atrs", "Desvio (× ATR)", "float", 1.0, 4.0, 2.0, 0.25), P_MAX_POS),
        _sinal_factory("desvio_vwap", _m_desvio_vwap),
        {"atrs": [1.5, 2.0, 2.5]},
    ),
    CatalogoEstrategiaSpec(
        53, "recuo_ema_21", "Recuo à EMA 21", "Reversão à média", "B", (2,),
        "Toca a EMA 21 e fecha acima em tendência (EMA 21 > EMA 50); sai abaixo da EMA 50.",
        (P_MAX_POS,),
        _sinal_factory("recuo_ema21", _m_recuo_ema21),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        54, "suporte_20", "Suporte de 20", "Reversão à média", "C", (84, 42),
        "Testa o suporte de 20 e fecha na metade superior (IBS > 0,5); sai na resistência ou perda do suporte.",
        (P_MAX_POS,),
        _sinal_factory("suporte_20", _m_suporte_20),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        55, "gap_baixa", "Gap de baixa", "Reversão à média", "D", (85, 45, 1),
        "Gap de baixa < -1 ATR sem evento corporativo na data ex, acima da SMA 200; sai ao fechar o gap ou em 5 pregões.",
        (ParamSpec("gap_min_atr", "Gap mínimo (× ATR)", "float", 0.5, 3.0, 1.0, 0.25), ParamSpec("max_dias", "Horizonte (pregões)", "int", 2, 15, 5, 1), P_MAX_POS),
        _sinal_factory("gap_baixa", _m_gap_baixa_sem_evento),
        {"gap_min_atr": [0.75, 1.0, 1.5]},
    ),
    CatalogoEstrategiaSpec(
        56, "mercado_lateral", "Mercado lateral", "Reversão à média", "B", (21, 52),
        "Choppiness > 61 e Bollinger %B < 0,1; encerra com %B > 0,8.",
        (P_MAX_POS,),
        _sinal_factory("merc_lateral", _m_mercado_lateral),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        57, "fisher", "Fisher", "Reversão à média", "C", (40,),
        "Transformada de Fisher vira para cima abaixo de -1,5; sai ao virar para baixo.",
        (P_MAX_POS,),
        _sinal_factory("fisher", _m_fisher),
        {"max_posicoes": [8, 10, 15]},
    ),
    # ── Momentum entre ações (58–71) ────────────────────────────────────────
    CatalogoEstrategiaSpec(
        58, "momentum", "Momentum 12-1", "Momentum entre ações", "Pronta", (32, 80),
        "Seleciona mensalmente as 10 ações com maior retorno de 12 meses, pulando o último mês.",
        (
            ParamSpec("janela", "Janela de retorno (pregões)", "int", 60, 300, 252, 21),
            ParamSpec("pular", "Pregões recentes a pular", "int", 0, 63, 21, 1),
            P_N_ACOES,
        ),
        lambda p: EstrategiaMensal("momentum", _sel_mom_12_1_rapido, p),
        {"janela": [126, 252], "n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        59, "momentum_6m", "Momentum de 6 meses", "Momentum entre ações", "C", (33, 80),
        "Seleciona mensalmente as 10 ações com maior retorno acumulado nos últimos 126 pregões.",
        (ParamSpec("janela", "Janela (pregões)", "int", 63, 189, 126, 21), P_N_ACOES),
        lambda p: EstrategiaMensal("mom_6m", _sel_mom_6m, p),
        {"janela": [105, 126, 147], "n_acoes": [10, 15]},
    ),
    CatalogoEstrategiaSpec(
        60, "momentum_ajustado_risco", "Momentum ajustado ao risco", "Momentum entre ações", "B", (32, 47),
        "Seleciona mensalmente as ações com maior razão retorno 12-1 / volatilidade.",
        (P_N_ACOES,),
        lambda p: EstrategiaMensal("mom_risco", _sel_mom_risco, p),
        {"n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        61, "momentum_consistente", "Momentum consistente", "Momentum entre ações", "C", (18, 19),
        "Seleciona mensalmente as ações com maior produto inclinação linear × R².",
        (P_N_ACOES,),
        lambda p: EstrategiaMensal("mom_cons", _sel_mom_consistente, p),
        {"n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        62, "momentum_absoluto_relativo", "Momentum absoluto e relativo", "Momentum entre ações", "B", (32,),
        "Dual momentum: top 10 em retorno 12-1 que também superaram o CDI acumulado no período.",
        (P_N_ACOES,),
        lambda p: EstrategiaMensal("mom_abs_rel", _sel_mom_abs_rel, p),
        {"n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        63, "forca_relativa", "Força relativa", "Momentum entre ações", "C", (95,),
        "Compra ações no topo de força relativa contra BOVA11 em 60 pregões; sai ao deixar o quartil superior.",
        (P_MAX_POS,),
        _sinal_factory("forca_rel", _m_forca_relativa),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        64, "forca_relativa_maxima", "Força relativa em nova máxima", "Momentum entre ações", "C", (95, 1),
        "Razão ativo/BOVA11 renova máxima de 60 pregões; sai ao perder a média de 20 da razão.",
        (P_MAX_POS,),
        _sinal_factory("forca_rel_max", _m_forca_relativa_max),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        65, "momentum_baixa_vol", "Momentum com baixa volatilidade", "Momentum entre ações", "B", (32, 47),
        "Filtra a metade menos volátil do universo e seleciona mensalmente os maiores retornos 12-1.",
        (P_N_ACOES,),
        lambda p: EstrategiaMensal("mom_bvol", _sel_mom_baixa_vol, p),
        {"n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        66, "momentum_sem_indice", "Momentum sem o índice", "Momentum entre ações", "C", (96, 97, 32),
        "Momentum residual: seleciona mensalmente os maiores retornos não explicados pelo beta contra BOVA11.",
        (P_N_ACOES,),
        lambda p: EstrategiaMensal("mom_resid", _sel_mom_sem_indice, p),
        {"n_acoes": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        67, "reversao_1_mes", "Reversão de 1 mês", "Momentum entre ações", "B", (31, 80),
        "Compra mensalmente as 10 maiores quedas dos últimos 21 pregões entre as ações líquidas.",
        (ParamSpec("janela", "Janela (pregões)", "int", 10, 42, 21, 5), P_N_ACOES),
        lambda p: EstrategiaMensal("rev_1m", _sel_rev_1m, p),
        {"janela": [15, 21], "n_acoes": [10, 15]},
    ),
    CatalogoEstrategiaSpec(
        68, "rotacao_setores", "Rotação de setores", "Momentum entre ações", "D", (33,),
        "Seleciona mensalmente os setores B3 de maior retorno em 6 meses (tabela setorial estática B3).",
        (ParamSpec("n_setores", "Quantidade de setores", "int", 1, 6, 3, 1),),
        lambda p: EstrategiaMensal("rot_setores", _sel_rotacao_setores, p),
        {"n_setores": [2, 3, 4]},
    ),
    CatalogoEstrategiaSpec(
        69, "lider_setor", "Líder do setor", "Momentum entre ações", "D", (33, 95),
        "Compra mensalmente a melhor ação de cada setor B3 com retorno de 6 meses positivo.",
        (),
        lambda p: EstrategiaMensal("lider_setor", _sel_lider_setor, p),
        {},
    ),
    CatalogoEstrategiaSpec(
        70, "curva_coppock", "Curva de Coppock", "Momentum entre ações", "C", (37,),
        "Compra quando a curva de Coppock vira para cima a partir de valor negativo; sai ao virar para baixo.",
        (P_MAX_POS,),
        _sinal_factory("coppock", _m_coppock),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        71, "momentum_com_freio", "Momentum com freio", "Momentum entre ações", "B", (32, 91),
        "Momentum 12-1 mensal ativado apenas quando mais de 40% das ações estão acima da MM200.",
        (ParamSpec("amplitude_min", "Amplitude mínima (fração)", "float", 0.2, 0.7, 0.4, 0.05), P_N_ACOES),
        lambda p: EstrategiaMensal("mom_freio", _sel_mom_freio, p),
        {"amplitude_min": [0.35, 0.40, 0.50]},
    ),
    # ── Volume e fluxo (72–83) ──────────────────────────────────────────────
    CatalogoEstrategiaSpec(
        72, "obv_antes_preco", "OBV antes do preço", "Volume e fluxo", "B", (62,),
        "OBV renova máxima de 60 pregões antes do preço; encerra quando OBV perde sua média de 20.",
        (P_MAX_POS,),
        _sinal_factory("obv_antes", _m_obv_antes_preco),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        73, "cmf_persistente", "CMF persistente", "Volume e fluxo", "B", (64, 2),
        "CMF > 0,1 por 5 pregões seguidos acima da EMA 50; encerra quando CMF fica negativo.",
        (P_MAX_POS,),
        _sinal_factory("cmf_pers", _m_cmf_persistente),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        74, "fluxo_fora_normal", "Fluxo fora do normal", "Volume e fluxo", "B", (65,),
        "Z-score do CMF acima de 2 desvios; encerra quando Z-score cai abaixo de 0.",
        (ParamSpec("z_min", "Z-score mínimo", "float", 1.0, 3.5, 2.0, 0.25), P_MAX_POS),
        _sinal_factory("fluxo_anorm", _m_fluxo_anormal),
        {"z_min": [1.5, 2.0, 2.5]},
    ),
    CatalogoEstrategiaSpec(
        75, "persistencia_compradora", "Persistência compradora", "Volume e fluxo", "B", (76, 67),
        "Três pregões consecutivos de fluxo comprador e preço acima do VWAP 20; sai ao perder o VWAP.",
        (P_MAX_POS,),
        _sinal_factory("pers_compr", _m_persist_compradora),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        76, "divergencia_acumulacao", "Divergência de acumulação", "Volume e fluxo", "B", (63, 45),
        "Linha A/D sobe em 20 pregões enquanto o preço cai; sai na máxima de 20 ou stop de 3 ATR.",
        (P_MAX_POS,),
        _sinal_factory("div_acum", _m_div_acumulacao),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        77, "climax_venda", "Clímax de venda", "Volume e fluxo", "C", (61, 45, 42),
        "Queda > 2 ATR com volume ≥ 3x e fechamento longe da mínima (IBS > 0,5); sai em 10 pregões ou mínima do dia.",
        (P_MAX_POS,),
        _sinal_factory("climax_venda", _m_climax_venda),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        78, "retomada_vwap", "Retomada do VWAP", "Volume e fluxo", "B", (67, 61),
        "Preço cruza acima do VWAP 20 com volume relativo ≥ 1,5x; encerra ao perder o VWAP.",
        (P_MAX_POS,),
        _sinal_factory("retom_vwap", _m_retomada_vwap),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        79, "vwap_balanco", "VWAP desde o balanço", "Volume e fluxo", "D", (68,),
        "Compra acima do VWAP ancorado na data do último balanço trimestral; sai ao perder o VWAP.",
        (),
        None,
        {},
        disponivel=False,
        motivo_indisponivel="Requer calendário histórico oficial de divulgação de balanços (ITR/DFP CVM).",
    ),
    CatalogoEstrategiaSpec(
        80, "force_index", "Force Index", "Volume e fluxo", "C", (70, 2),
        "Force Index (13) cruza zero para cima acima da EMA 50; encerra ao cruzar para baixo.",
        (P_MAX_POS,),
        _sinal_factory("force_idx", _m_force_index),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        81, "oscilador_chaikin", "Oscilador de Chaikin", "Volume e fluxo", "C", (75, 2),
        "Oscilador de Chaikin cruza zero para cima em tendência (> EMA 50); sai ao cruzar para baixo.",
        (P_MAX_POS,),
        _sinal_factory("osc_chaikin", _m_osc_chaikin),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        82, "volume_seco_recuo", "Volume seco no recuo", "Volume e fluxo", "B", (61, 2, 45),
        "Recuo de 3 dias com volume < 0,7x em tendência (> EMA 50); sai na máxima de 10 ou stop de 2 ATR.",
        (P_MAX_POS,),
        _sinal_factory("vol_seco", _m_vol_seco_recuo),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        83, "valor_por_negocio", "Valor por negócio crescente", "Volume e fluxo", "C", (79, 2),
        "Valor médio por negócio ≥ 1,5x o normal em alta acima da EMA 21; sai quando volta ao normal.",
        (P_MAX_POS,),
        _sinal_factory("val_neg", _m_valor_negocio),
        {"max_posicoes": [8, 10, 15]},
    ),
    # ── Regime e volatilidade (84–92) ───────────────────────────────────────
    CatalogoEstrategiaSpec(
        84, "bova11_media_200", "Índice de ações com média de 200", "Regime e volatilidade", "C", (99,),
        "Aloca nas 10 ações mais líquidas da B3 quando o índice de ações está acima da MM200; abaixo, fica 100% em CDI.",
        (ParamSpec("media", "Média móvel (pregões)", "int", 50, 300, 200, 10),),
        lambda p: EstrategiaIndice("bova_mm200", _ind_bova_mm200, p),
        {"media": [150, 200, 250]},
    ),
    CatalogoEstrategiaSpec(
        85, "amplitude_mercado_regime", "Amplitude de mercado", "Regime e volatilidade", "B", (91,),
        "Aloca nas 10 ações mais líquidas quando > 50% das ações estão acima da MM200; zera abaixo de 40%.",
        (ParamSpec("entrada", "Entrada (fração)", "float", 0.35, 0.75, 0.50, 0.05), ParamSpec("saida", "Saída (fração)", "float", 0.20, 0.60, 0.40, 0.05)),
        lambda p: EstrategiaIndice("amp_regime", _ind_amplitude_regime, p),
        {"entrada": [0.45, 0.50, 0.55]},
    ),
    CatalogoEstrategiaSpec(
        86, "impulso_amplitude", "Impulso de amplitude", "Regime e volatilidade", "C", (94,),
        "Aloca nas 10 ações mais líquidas quando o oscilador de McClellan sai de sobrevendido; sai ao cruzar zero para baixo.",
        (),
        lambda p: EstrategiaIndice("mcclellan", _ind_mcclellan, p),
        {},
    ),
    CatalogoEstrategiaSpec(
        87, "novas_maximas_minimas", "Novas máximas e mínimas", "Regime e volatilidade", "C", (93,),
        "Aloca nas 10 ações mais líquidas com saldo positivo de novas máximas menos mínimas por 10 pregões; sai após 10 negativos.",
        (ParamSpec("dias", "Pregões consecutivos", "int", 3, 20, 10, 1),),
        lambda p: EstrategiaIndice("nh_nl", _ind_nh_nl, p),
        {"dias": [5, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        88, "alvo_volatilidade", "Alvo de volatilidade", "Regime e volatilidade", "B", (47,),
        "Ajusta semanalmente o peso nas 10 ações mais líquidas para mirar volatilidade anual de 12% (excedente em CDI).",
        (ParamSpec("vol_alvo", "Volatilidade alvo (fração)", "float", 0.05, 0.30, 0.12, 0.02), ParamSpec("janela_vol", "Janela vol (pregões)", "int", 10, 60, 20, 5)),
        lambda p: EstrategiaIndice("alvo_vol", _ind_alvo_vol, p),
        {"vol_alvo": [0.10, 0.12, 0.15]},
    ),
    CatalogoEstrategiaSpec(
        89, "paridade_risco", "Paridade de risco", "Regime e volatilidade", "B", (47, 80),
        "Pondera mensalmente as ações líquidas de forma inversamente proporcional à volatilidade.",
        (ParamSpec("n_acoes", "Quantidade de ações", "int", 5, 40, 20, 5), ParamSpec("janela_vol", "Janela vol", "int", 10, 60, 20, 5)),
        lambda p: EstrategiaMensal("paridade_risco", _sel_paridade_risco, p),
        {"n_acoes": [15, 20, 30]},
    ),
    CatalogoEstrategiaSpec(
        90, "troca_regime", "Troca por regime", "Regime e volatilidade", "B", (11, 81, 25),
        "Opera tendência (Donchian) com ADX > 25 e reversão à média (RSI 2) com ADX < 20.",
        (ParamSpec("adx_tendencia", "ADX tendência", "float", 20.0, 35.0, 25.0, 2.5), ParamSpec("adx_reversao", "ADX reversão", "float", 10.0, 25.0, 20.0, 2.5), P_MAX_POS),
        lambda p: EstrategiaTrocaRegime(adx_tendencia=float(p.get("adx_tendencia", 25.0)), adx_reversao=float(p.get("adx_reversao", 20.0)), max_posicoes=int(p.get("max_posicoes", 10))),
        {"adx_tendencia": [22.0, 25.0, 28.0]},
    ),
    CatalogoEstrategiaSpec(
        91, "volatilidade_em_queda", "Volatilidade em queda", "Regime e volatilidade", "C", (57, 1),
        "Volatilidade curta < longa (razão < 0,8) acima da média de 50; sai quando razão > 1,2.",
        (P_MAX_POS,),
        _sinal_factory("vol_queda", _m_vol_em_queda),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        92, "correlacao_baixa", "Correlação baixa", "Regime e volatilidade", "C", (98, 32),
        "Momentum 12-1 mensal ativado apenas quando a correlação média entre ações está abaixo de 0,5.",
        (ParamSpec("corr_max", "Correlação máxima", "float", 0.25, 0.80, 0.50, 0.05), P_N_ACOES),
        lambda p: EstrategiaMensal("corr_baixa", _sel_corr_baixa, p),
        {"corr_max": [0.40, 0.50, 0.60]},
    ),
    # ── Calendário, eventos e combinações (93–100) ──────────────────────────
    CatalogoEstrategiaSpec(
        93, "virada_mes", "Virada do mês", "Calendário, eventos e combinações", "B", (),
        "Aloca nas 10 ações mais líquidas no último dia útil do mês e encerra no 4º pregão do mês seguinte.",
        (ParamSpec("dia_saida", "Pregão de saída no mês", "int", 2, 10, 4, 1),),
        lambda p: EstrategiaIndice("virada_mes", _ind_virada_mes, p),
        {"dia_saida": [3, 4, 5]},
    ),
    CatalogoEstrategiaSpec(
        94, "antes_data_ex", "Antes de data ex", "Calendário, eventos e combinações", "D", (),
        "Compra 10 pregões antes de provento já anunciado e sai na véspera da data ex.",
        (),
        None,
        {},
        disponivel=False,
        motivo_indisponivel="Requer histórico de datas de ANÚNCIO de proventos (yfinance fornece apenas a data ex).",
    ),
    CatalogoEstrategiaSpec(
        95, "apos_balanco", "Após o balanço", "Calendário, eventos e combinações", "D", (45,),
        "Post-earnings drift: sobe > 1 ATR no pregão após o balanço; sai em 40 pregões ou mínima do dia.",
        (),
        None,
        {},
        disponivel=False,
        motivo_indisponivel="Requer calendário histórico oficial de divulgação de balanços trimestrais (CVM).",
    ),
    CatalogoEstrategiaSpec(
        96, "dividendos_qualidade", "Dividendos com qualidade", "Calendário, eventos e combinações", "D", (),
        "Seleciona trimestralmente os maiores dividend yields passados filtrados por lucro líquido positivo.",
        (),
        None,
        {},
        disponivel=False,
        motivo_indisponivel="Requer série histórica de demonstrações financeiras / lucro líquido (DFP/ITR CVM).",
    ),
    CatalogoEstrategiaSpec(
        97, "valor_com_momentum", "Valor com momentum", "Calendário, eventos e combinações", "D", (32,),
        "Seleciona trimestralmente ações baratas por P/L e P/VP combinadas com momentum 12-1.",
        (),
        None,
        {},
        disponivel=False,
        motivo_indisponivel="Requer série histórica de lucro líquido e patrimônio líquido (DFP/ITR CVM).",
    ),
    CatalogoEstrategiaSpec(
        98, "score_projeto_acoes", "Score atual do projeto", "Calendário, eventos e combinações", "D", (45,),
        "Confluência comprada dos indicadores do projeto (sem opções); sai em stop 3 ATR ou 15 pregões.",
        (ParamSpec("score_min", "Score mínimo (de 8)", "int", 4, 8, 6, 1), ParamSpec("max_dias", "Horizonte (pregões)", "int", 5, 30, 15, 5), P_MAX_POS),
        _sinal_factory("score_proj", _m_score_projeto),
        {"score_min": [5, 6, 7]},
    ),
    CatalogoEstrategiaSpec(
        99, "votacao_familias", "Votação de famílias", "Calendário, eventos e combinações", "C", (1, 33, 64, 99),
        "Entra com ≥ 3 de 4 votos (tendência, momento 6M, fluxo CMF e regime BOVA11); sai com < 2.",
        (P_MAX_POS,),
        _sinal_factory("vot_familias", _m_votacao_familias),
        {"max_posicoes": [8, 10, 15]},
    ),
    CatalogoEstrategiaSpec(
        100, "carteira_estrategias", "Carteira de estratégias", "Calendário, eventos e combinações", "D", (47,),
        "Combina estratégias descorrelacionadas (Tendência, Reversão, Momentum e Alvo de Vol) por paridade de risco mensal.",
        (ParamSpec("janela_vol", "Janela vol por estratégia", "int", 20, 120, 60, 20),),
        _fabrica_carteira_estrategias,
        {"janela_vol": [40, 60, 90]},
    ),
)

CATALOGO_ESTRATEGIAS: dict[str, CatalogoEstrategiaSpec] = {s.id: s for s in _LISTA_ESTRATEGIAS}
CATALOGO_POR_NUMERO: dict[int, CatalogoEstrategiaSpec] = {s.numero: s for s in _LISTA_ESTRATEGIAS}


def listar_catalogo_estrategias() -> list[dict[str, Any]]:
    return [s.para_dict() for s in _LISTA_ESTRATEGIAS]


def parametros_padrao_estrategia(estrategia_id: str) -> dict[str, Any]:
    spec = CATALOGO_ESTRATEGIAS[estrategia_id]
    return {p.nome: p.padrao for p in spec.parametros}


def instanciar_estrategia(estrategia_id: str, params: dict[str, Any] | None = None):
    spec = CATALOGO_ESTRATEGIAS[estrategia_id]
    if not spec.disponivel or spec.fabrica is None:
        raise ValueError(
            f"Estratégia '{spec.nome}' ainda indisponível: {spec.motivo_indisponivel or 'dados externos ausentes'}."
        )
    merged = parametros_padrao_estrategia(estrategia_id)
    if params:
        merged.update(params)
    return spec.fabrica(merged)
