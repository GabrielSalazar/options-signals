"""Adaptador causal dos indicadores do projeto (`backend.domain.indicators`) para o motor.

Garantias da Tarefa 10:
- Converte colunas do motor (`abertura/maxima/minima/fechamento/quantidade`) para
  `Open/High/Low/Close/Volume`, sempre usando preços AJUSTADOS (`base.ajustado`).
- Chama `calcular_indicadores` por ativo e mascara quaisquer bordas de aquecimento
  onde `.bfill()` interno pudesse depender de barras futuras.
- Marcações de topo/fundo locais (`is_topo_local`, `is_fundo_local`) só são
  expostas NA DATA DE CONFIRMAÇÃO (`t + pivot_ordem`), eliminando look-ahead.
- Armazena o resultado em cache por `(versao_dados, VERSAO_CODIGO)` e expõe
  através de `base.leituras`, garantindo consumo exclusivo via `Visao.leitura()`.
"""
from __future__ import annotations

import hashlib
import threading
import time
from collections import OrderedDict

import numpy as np
import pandas as pd

from backend.backtest_acoes.dados.base import Base
from backend.core.config import CONFIG
from backend.domain.indicators import calcular_indicadores

VERSAO_CODIGO = "adaptador-v1.0"
_MAX_CACHE_ENTRIES = 8
_CACHE_LOCK = threading.Lock()
_CACHE: OrderedDict[tuple[str, str], dict[str, pd.DataFrame]] = OrderedDict()

# Colunas causais entregues pelo adaptador e seus períodos mínimos de aquecimento
# para zerar qualquer artefato de `.bfill()` do módulo legado de indicadores.
AQUECIMENTO_COLUNAS: dict[str, int] = {
    "ema9": 9,
    "ema21": 21,
    "ema50": 50,
    "ema200": 200,
    "macd": 26,
    "macd_signal": 35,
    "macd_diff": 35,
    "ppo": 26,
    "ppo_signal": 35,
    "adx": 28,
    "supertrend_dir": 15,
    "psar_dir": 3,
    "ichimoku_cloud_dir": 78,
    "aroon_osc": 25,
    "ker": 11,
    "chop": 15,
    "atr_stretch": 21,
    "rsi": 14,
    "stoch_k": 14,
    "stoch_d": 17,
    "stoch_rsi": 28,
    "williams_r": 14,
    "cci": 20,
    "tsi": 38,
    "roc_10": 10,
    "atr": 14,
    "hv_percentile": 252,
    "bb_pct": 20,
    "bb_width": 20,
    "kc_upper": 21,
    "kc_lower": 21,
    "kc_mid": 21,
    "squeeze_on": 21,
    "squeeze_release": 23,
    "obv": 2,
    "ad_line": 2,
    "ad_slope": 20,
    "cmf": 20,
    "cmf_z": 41,
    "mfi": 14,
    "fluxo_persist_pos": 2,
    "absorcao": 20,
    "hc_max": 20,
    "hc_min": 20,
    "pivot_p": 2,
    "suporte_20": 20,
    "resistencia_20": 20,
    "is_fundo_confirmado": 3,
    "is_topo_confirmado": 3,
    "ultimo_fundo_confirmado": 3,
    "ultimo_topo_confirmado": 3,
}

COLUNAS_ADAPTADOR: tuple[str, ...] = tuple(AQUECIMENTO_COLUNAS.keys())


def limpar_cache() -> None:
    """Uso em testes: limpa o cache em memória do adaptador."""
    with _CACHE_LOCK:
        _CACHE.clear()


def _assinatura_base(base: Base, colunas: tuple[str, ...]) -> str:
    h = hashlib.sha256()
    h.update(VERSAO_CODIGO.encode())
    h.update(f"|{len(base.datas)}|{len(base.tickers)}|".encode())
    if len(base.datas) > 0:
        h.update(str(base.datas[0]).encode())
        h.update(str(base.datas[-1]).encode())
    h.update(",".join(map(str, base.tickers)).encode())
    h.update(",".join(colunas).encode())
    fech = base.ajustado["fechamento"]
    if not fech.empty:
        amostra = np.nan_to_num(fech.iloc[[0, len(fech) // 2, -1]].values, nan=0.0)
        h.update(amostra.tobytes())
    return h.hexdigest()


def calcular_por_ativo(df_ativo: pd.DataFrame) -> pd.DataFrame:
    """Calcula os indicadores causais do projeto para UM ativo (compatível com `indicador_ve_futuro`).

    Aceita DataFrame indexado por data com colunas do motor
    (`abertura`, `maxima`, `minima`, `fechamento`, `quantidade`) ou já em
    `Open/High/Low/Close/Volume`.
    """
    if df_ativo.empty:
        return pd.DataFrame(index=df_ativo.index, columns=list(COLUNAS_ADAPTADOR), dtype=float)

    if "Close" in df_ativo.columns:
        ohlcv = df_ativo[["Open", "High", "Low", "Close", "Volume"]].copy()
    else:
        ohlcv = pd.DataFrame(
            {
                "Open": df_ativo["abertura"],
                "High": df_ativo["maxima"],
                "Low": df_ativo["minima"],
                "Close": df_ativo["fechamento"],
                "Volume": df_ativo["quantidade"],
            },
            index=df_ativo.index,
        )

    validas = ohlcv["Close"].notna() & ohlcv["High"].notna() & ohlcv["Low"].notna()
    if int(validas.sum()) < 30:
        return pd.DataFrame(np.nan, index=df_ativo.index, columns=list(COLUNAS_ADAPTADOR))

    limpo = ohlcv.loc[validas].copy()
    limpo["Open"] = limpo["Open"].fillna(limpo["Close"])
    limpo["Volume"] = limpo["Volume"].fillna(0.0)

    calc = calcular_indicadores(limpo)
    ordem = int(CONFIG.get("pivot_ordem", 1))

    # Recalcula Ichimoku sem .bfill() (no módulo legado shift(26).bfill() olha futuro no início)
    h, l, c = calc["High"], calc["Low"], calc["Close"]
    tenkan = (h.rolling(9).max() + l.rolling(9).min()) / 2.0
    kijun = (h.rolling(26).max() + l.rolling(26).min()) / 2.0
    senkou_a = ((tenkan + kijun) / 2.0).shift(26)
    senkou_b = ((h.rolling(52).max() + l.rolling(52).min()) / 2.0).shift(26)
    cloud_top = np.maximum(senkou_a, senkou_b)
    cloud_bot = np.minimum(senkou_a, senkou_b)
    ichi_dir = pd.Series(
        np.where(c > cloud_top, 1.0, np.where(c < cloud_bot, -1.0, 0.0)),
        index=calc.index,
        dtype=float,
    )
    ichi_dir[senkou_a.isna() | senkou_b.isna()] = np.nan
    calc["ichimoku_cloud_dir"] = ichi_dir

    # Marcações de fundo/topo SÓ ficam disponíveis na data de confirmação (t = pivot + ordem)
    fundo_conf = calc["is_fundo_local"].astype(bool).shift(ordem, fill_value=False)
    topo_conf = calc["is_topo_local"].astype(bool).shift(ordem, fill_value=False)
    calc["is_fundo_confirmado"] = fundo_conf.astype(float)
    calc["is_topo_confirmado"] = topo_conf.astype(float)
    calc["ultimo_fundo_confirmado"] = calc["Low"].shift(ordem).where(fundo_conf).ffill()
    calc["ultimo_topo_confirmado"] = calc["High"].shift(ordem).where(topo_conf).ffill()

    # Converte booleanos para float e aplica máscara estrita de aquecimento
    out = pd.DataFrame(index=calc.index)
    for col in COLUNAS_ADAPTADOR:
        if col not in calc.columns:
            out[col] = np.nan
            continue
        serie = pd.to_numeric(calc[col].astype(float) if calc[col].dtype == bool else calc[col], errors="coerce")
        warm = AQUECIMENTO_COLUNAS[col]
        if warm > 0 and len(serie) > 0:
            serie = serie.copy()
            serie.iloc[: min(warm, len(serie))] = np.nan
        out[col] = serie

    return out.reindex(df_ativo.index)


def enriquecer_base(
    base: Base,
    colunas: tuple[str, ...] | list[str] | None = None,
    usar_cache: bool = True,
) -> tuple[Base, dict[str, float]]:
    """Preenche `base.leituras` com os indicadores causais do projeto para todos os ativos.

    Devolve `(base, stats)` com tempo de cálculo e uso estimado de memória (MB).
    """
    cols = tuple(colunas) if colunas is not None else COLUNAS_ADAPTADOR
    chave = (_assinatura_base(base, cols), VERSAO_CODIGO)

    t0 = time.perf_counter()
    if usar_cache:
        with _CACHE_LOCK:
            hit = _CACHE.get(chave)
            if hit is not None:
                _CACHE.move_to_end(chave)
                for c in cols:
                    base.leituras[c] = hit[c]
                return base, {
                    "cache_hit": 1.0,
                    "tempo_s": round(time.perf_counter() - t0, 4),
                    "memoria_mb": round(sum(df.memory_usage(deep=True).sum() for df in hit.values()) / (1024 * 1024), 2),
                }

    ab = base.ajustado["abertura"]
    mx = base.ajustado["maxima"]
    mn = base.ajustado["minima"]
    fe = base.ajustado["fechamento"]
    qt = base.ajustado["quantidade"]

    tabelas: dict[str, dict[str, pd.Series]] = {c: {} for c in cols}
    for tk in base.tickers:
        df_tk = pd.DataFrame(
            {
                "abertura": ab[tk],
                "maxima": mx[tk],
                "minima": mn[tk],
                "fechamento": fe[tk],
                "quantidade": qt[tk],
            },
            index=base.datas,
        )
        res_tk = calcular_por_ativo(df_tk)
        for c in cols:
            tabelas[c][tk] = res_tk[c]

    leituras_calc = {c: pd.DataFrame(tabelas[c], index=base.datas, columns=base.tickers) for c in cols}
    for c, df_c in leituras_calc.items():
        base.leituras[c] = df_c

    if usar_cache:
        with _CACHE_LOCK:
            _CACHE[chave] = leituras_calc
            while len(_CACHE) > _MAX_CACHE_ENTRIES:
                _CACHE.popitem(last=False)

    mem_mb = sum(df.memory_usage(deep=True).sum() for df in leituras_calc.values()) / (1024 * 1024)
    return base, {
        "cache_hit": 0.0,
        "tempo_s": round(time.perf_counter() - t0, 4),
        "memoria_mb": round(mem_mb, 2),
    }
