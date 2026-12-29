"""Taxa livre de risco (SELIC meta anual e CDI diário) via BCB/SGS com cache e fallback.

- Série SGS 432 = meta Selic definida pelo Copom (% a.a.). Convertida para decimal.
- Série SGS 12  = taxa CDI diária (% a.d.). Convertida para decimal diário (ex.: 0.0005).
Mantém a camada de domínio pura: a taxa é injetada nos call sites.
"""
from __future__ import annotations

import logging
import time
from datetime import date, timedelta

import pandas as pd
from bcb import sgs

from backend.domain.greeks import RISK_FREE_RATE_DEFAULT

logger = logging.getLogger("b3_api")

_SGS_SELIC_META = 432
_SGS_CDI_DIARIO = 12
_TTL_SEGUNDOS = 24 * 3600

_cache_valor: float | None = None
_cache_ts: float = 0.0
_cache_cdi: dict[tuple[str, str], tuple[float, pd.Series]] = {}


def _invalidate_cache() -> None:
    """Uso em testes: zera os caches em memória."""
    global _cache_valor, _cache_ts
    _cache_valor = None
    _cache_ts = 0.0
    _cache_cdi.clear()


def get_selic_anual() -> float:
    """Retorna a SELIC meta anual em decimal (ex.: 0.15). Fallback: RISK_FREE_RATE_DEFAULT."""
    global _cache_valor, _cache_ts
    agora = time.time()
    if _cache_valor is not None and (agora - _cache_ts) < _TTL_SEGUNDOS:
        return _cache_valor
    try:
        df = sgs.get({"selic": _SGS_SELIC_META}, last=1)
        valor_percent = float(df["selic"].iloc[-1])
        taxa = valor_percent / 100.0
        _cache_valor = taxa
        _cache_ts = agora
        return taxa
    except Exception as e:
        logger.warning(f"SELIC via BCB indisponível ({e}); usando fallback {RISK_FREE_RATE_DEFAULT}")
        return RISK_FREE_RATE_DEFAULT


def _como_data(valor: str | date | pd.Timestamp) -> date:
    if isinstance(valor, pd.Timestamp):
        return valor.date()
    if isinstance(valor, date):
        return valor
    return pd.Timestamp(valor).date()


def get_cdi_diario(inicio: str | date | pd.Timestamp, fim: str | date | pd.Timestamp) -> pd.Series:
    """Retorna série diária do CDI em fração decimal (ex.: 0.00052) via BCB SGS 12.

    O BCB limita consultas diárias a janelas de 10 anos; intervalos maiores são
    divididos automaticamente. Em caso de indisponibilidade, gera série constante
    equivalente à SELIC anual (ou fallback padrão).
    """
    d_ini = _como_data(inicio)
    d_fim = _como_data(fim)
    if d_fim < d_ini:
        return pd.Series(dtype=float, name="cdi_diario")

    chave = (d_ini.isoformat(), d_fim.isoformat())
    agora = time.time()
    cached = _cache_cdi.get(chave)
    if cached is not None and (agora - cached[0]) < _TTL_SEGUNDOS:
        return cached[1].copy()

    partes: list[pd.Series] = []
    try:
        cursor = d_ini
        # Janelas de ~9 anos (~3285 dias) para ficar com folga abaixo do limite de 10 anos da API SGS.
        while cursor <= d_fim:
            bloco_fim = min(d_fim, cursor + timedelta(days=3285))
            df = sgs.get(
                {"cdi": _SGS_CDI_DIARIO},
                start=cursor.isoformat(),
                end=bloco_fim.isoformat(),
            )
            if df is not None and not df.empty and "cdi" in df.columns:
                serie = pd.to_numeric(df["cdi"], errors="coerce").dropna() / 100.0
                serie.index = pd.to_datetime(serie.index).normalize()
                partes.append(serie)
            cursor = bloco_fim + timedelta(days=1)

        if partes:
            completa = pd.concat(partes).sort_index()
            completa = completa[~completa.index.duplicated(keep="last")]
            completa.name = "cdi_diario"
            _cache_cdi[chave] = (agora, completa)
            return completa.copy()
    except Exception as e:
        logger.warning(f"CDI diário via BCB indisponível ({e}); usando taxa diária equivalente à SELIC")

    selic = get_selic_anual()
    diaria = (1.0 + selic) ** (1.0 / 252.0) - 1.0
    datas = pd.bdate_range(d_ini, d_fim)
    fallback = pd.Series(diaria, index=datas, name="cdi_diario")
    return fallback
