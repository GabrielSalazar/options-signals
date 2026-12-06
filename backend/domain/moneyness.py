"""Seleção e calibração de séries de opções por moneyness (ITM, ATM, OTM).

Combina seleção guiada por |delta| na grade real do vencimento com fallback
determinístico por distância % do preço spot. OTM delega todos os limites ao
CONFIG global para manter compatibilidade total com o motor e a telemetria atual.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass

from backend.domain.greeks import calculate_greeks, implied_volatility

logger = logging.getLogger(__name__)

MONEYNESS_MODOS: tuple[str, ...] = ("ITM", "ATM", "OTM")


@dataclass(frozen=True)
class ConfigMoneyness:
    delta_alvo: float
    delta_min: float | None
    delta_max: float | None
    dist_spot_padrao: float | None
    alvo1_pct: float | None
    alvo2_pct: float | None
    alvo_final_pct: float | None
    stop_pct: float | None


CONFIG_MONEYNESS: dict[str, ConfigMoneyness] = {
    "OTM": ConfigMoneyness(
        delta_alvo=0.30,
        delta_min=None,
        delta_max=None,
        dist_spot_padrao=None,
        alvo1_pct=None,
        alvo2_pct=None,
        alvo_final_pct=None,
        stop_pct=None,
    ),
    "ATM": ConfigMoneyness(
        delta_alvo=0.50,
        delta_min=0.38,
        delta_max=0.65,
        dist_spot_padrao=0.0,
        alvo1_pct=0.20,
        alvo2_pct=0.60,
        alvo_final_pct=1.20,
        stop_pct=-0.30,
    ),
    "ITM": ConfigMoneyness(
        delta_alvo=0.72,
        delta_min=0.58,
        delta_max=0.95,
        dist_spot_padrao=-0.04,
        alvo1_pct=0.15,
        alvo2_pct=0.35,
        alvo_final_pct=0.70,
        stop_pct=-0.20,
    ),
}


def validar_moneyness(valor: str | None) -> str:
    """Normaliza e valida o modo de moneyness (default 'OTM')."""
    if valor is None:
        return "OTM"
    modo = valor.strip().upper()
    if modo not in CONFIG_MONEYNESS:
        raise ValueError(f"moneyness inválido: {valor!r} (esperado ITM, ATM ou OTM)")
    return modo


def calcular_strike_teorico(
    preco: float, tipo_sinal: str, moneyness: str, dist_otm_ativo: float
) -> tuple[float, float]:
    """Calcula (strike_ref, dist_signed) teórico para o moneyness pedido.

    `dist_signed` é > 0 para OTM, 0.0 para ATM e < 0 para ITM.
    Para CALL: strike = preco * (1 + dist). Para PUT: strike = preco * (1 - dist).
    """
    modo = validar_moneyness(moneyness)
    cfg = CONFIG_MONEYNESS[modo]
    dist = dist_otm_ativo if cfg.dist_spot_padrao is None else cfg.dist_spot_padrao
    fator = (1 - dist) if tipo_sinal.upper() == "PUT" else (1 + dist)
    return round(preco * fator, 2), dist


def classificar_moneyness_real(
    preco: float, strike: float, tipo_sinal: str, tol_atm: float = 0.02
) -> tuple[str, float]:
    """Classifica um strike real frente ao spot em ('ITM'|'ATM'|'OTM', dist_signed).

    `dist_signed` > 0 significa OTM; < 0 significa ITM.
    """
    if preco <= 0:
        return "OTM", 0.0
    if tipo_sinal.upper() == "PUT":
        dist = (preco - strike) / preco
    else:
        dist = (strike - preco) / preco
    if abs(dist) <= tol_atm:
        return "ATM", dist
    return ("ITM" if dist < 0 else "OTM"), dist


def _delta_candidato(
    op: dict, preco: float, tipo_sinal: str, T: float, hv_20d: float, r: float
) -> float | None:
    strike = op.get("strike_real")
    if not strike or strike <= 0 or preco <= 0 or T <= 0:
        return None
    iv = hv_20d if hv_20d and hv_20d > 0 else 0.40
    preco_tela = op.get("preco_tela")
    if preco_tela and preco_tela > 0:
        intrinsico = (
            max(preco - strike, 0.0) if tipo_sinal.upper() == "CALL" else max(strike - preco, 0.0)
        )
        if preco_tela > intrinsico:
            try:
                iv_tela = implied_volatility(
                    preco, strike, T, preco_tela, tipo_sinal, sigma_init=iv
                )
                if 0.05 <= iv_tela <= 3.0:
                    iv = iv_tela
            except Exception as exc:
                # Esperado: prêmio fora do intervalo do modelo; segue com a IV de HV.
                logger.debug(
                    "IV implícita não resolvida (strike=%s, preço_tela=%s): %s: %s",
                    strike, preco_tela, type(exc).__name__, exc,
                )
    try:
        greeks = calculate_greeks(preco, strike, T, iv, tipo_sinal, r=r)
        return abs(float(greeks["delta"]))
    except Exception as exc:
        logger.debug(
            "delta do candidato descartado (strike=%s, iv=%s): %s: %s",
            strike, iv, type(exc).__name__, exc,
        )
        return None


def selecionar_melhor_opcao_por_moneyness(
    candidatos: list[dict],
    preco: float,
    tipo_sinal: str,
    moneyness: str,
    dte: int,
    hv_20d: float,
    r: float,
    strike_teorico: float,
) -> dict | None:
    """Seleção híbrida: prioriza |delta| dentro da faixa do moneyness (mais próximo de
    `delta_alvo`), usando distância ao `strike_teorico` como desempate e fallback."""
    if not candidatos:
        return None

    modo = validar_moneyness(moneyness)
    cfg = CONFIG_MONEYNESS[modo]
    delta_min = cfg.delta_min if cfg.delta_min is not None else 0.10
    delta_max = cfg.delta_max if cfg.delta_max is not None else 0.50
    T = max(dte, 1) / 252

    na_faixa: list[tuple[tuple[float, float], dict]] = []
    todos: list[tuple[float, dict]] = []

    for op in candidatos:
        strike = float(op["strike_real"])
        dist_teorico = abs(strike - strike_teorico) / max(preco, 1e-9)
        todos.append((dist_teorico, op))

        delta_abs = _delta_candidato(op, preco, tipo_sinal, T, hv_20d, r)
        if delta_abs is not None and delta_min <= delta_abs <= delta_max:
            na_faixa.append(((abs(delta_abs - cfg.delta_alvo), dist_teorico), op))

    if na_faixa:
        na_faixa.sort(key=lambda item: item[0])
        return na_faixa[0][1]

    todos.sort(key=lambda item: item[0])
    return todos[0][1]
