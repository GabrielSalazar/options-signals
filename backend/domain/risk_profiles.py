"""Perfis de risco do scanner (Etapa 1 das melhorias do scanner — informativo).

Avalia se um sinal já emitido pelo motor se enquadra nos perfis CONSERVADOR,
MODERADO e AGRESSIVO, com o motivo de cada reprovação e as ressalvas.

Não altera score, classe nem emissão: é um filtro de exibição aplicado por cima
do motor. OI e spread vêm de option_liquidity e são agregados por raiz da opção
(ex.: PETR), não pela série específica.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, replace

VXBR_ELEVADO = 30.0


def _num(valor: float) -> str:
    """Número sem zeros supérfluos (8.0 → "8", 5.04 → "5.04") e sem arredondar a ponto de
    o valor observado parecer igual ao limite que ele violou."""
    return f"{valor:g}"


@dataclass(frozen=True)
class RegrasPerfil:
    spread_max: float
    oi_min: int
    dte_min: int
    dte_max: int
    delta_min: float
    delta_max: float
    evento_bloqueia: bool
    vxbr_bloqueia: bool
    exige_cotacao_real: bool
    exige_dados_liquidez: bool


PERFIS_RISCO: dict[str, RegrasPerfil] = {
    "CONSERVADOR": RegrasPerfil(
        spread_max=5.0, oi_min=5000, dte_min=10, dte_max=45, delta_min=0.25, delta_max=0.50,
        evento_bloqueia=True, vxbr_bloqueia=True, exige_cotacao_real=True,
        exige_dados_liquidez=True,
    ),
    "MODERADO": RegrasPerfil(
        spread_max=10.0, oi_min=1000, dte_min=5, dte_max=45, delta_min=0.15, delta_max=0.50,
        evento_bloqueia=False, vxbr_bloqueia=False, exige_cotacao_real=False,
        exige_dados_liquidez=False,
    ),
    "AGRESSIVO": RegrasPerfil(
        spread_max=15.0, oi_min=500, dte_min=1, dte_max=90, delta_min=0.05, delta_max=0.90,
        evento_bloqueia=False, vxbr_bloqueia=False, exige_cotacao_real=False,
        exige_dados_liquidez=False,
    ),
}

# Faixas de |delta| calibradas para ATM e ITM (OTM mantém exatamente os limites de PERFIS_RISCO)
FAIXA_DELTA_POR_MONEYNESS: dict[str, dict[str, tuple[float, float]]] = {
    "ATM": {
        "CONSERVADOR": (0.45, 0.58),
        "MODERADO": (0.40, 0.62),
        "AGRESSIVO": (0.35, 0.68),
    },
    "ITM": {
        "CONSERVADOR": (0.65, 0.82),
        "MODERADO": (0.60, 0.88),
        "AGRESSIVO": (0.55, 0.95),
    },
}

Checagem = Callable[[dict, RegrasPerfil], tuple[list[str], list[str]]]


def _checar_liquidez(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    spread = sinal.get("spread_pct")
    oi = sinal.get("oi")
    faltando = [nome for nome, valor in (("spread", spread), ("OI", oi)) if valor is None]
    if faltando:
        texto = f"liquidez desconhecida (sem {' e '.join(faltando)})"
        (motivos if regras.exige_dados_liquidez else ressalvas).append(texto)
    if spread is not None and spread > regras.spread_max:
        motivos.append(f"spread {_num(spread)}% acima de {_num(regras.spread_max)}%")
    if oi is not None and oi < regras.oi_min:
        motivos.append(f"OI {oi} abaixo de {regras.oi_min}")
    return motivos, ressalvas


def _checar_estrutura(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    dte = sinal.get("dte")
    if dte is not None and not regras.dte_min <= dte <= regras.dte_max:
        motivos.append(f"DTE {dte} fora de {regras.dte_min} a {regras.dte_max}")
    delta = (sinal.get("greeks") or {}).get("delta")
    if delta is None:
        ressalvas.append("delta ausente")
    elif not regras.delta_min <= abs(delta) <= regras.delta_max:
        motivos.append(
            f"|delta| {_num(abs(delta))} fora de {_num(regras.delta_min)} a {_num(regras.delta_max)}"
        )
    if sinal.get("preco_tela") is None:
        texto = "sem cotação real da opção (prêmio estimado)"
        (motivos if regras.exige_cotacao_real else ressalvas).append(texto)
    return motivos, ressalvas


def _checar_contexto(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    evento = sinal.get("evento_label")
    if evento:
        (motivos if regras.evento_bloqueia else ressalvas).append(f"evento {evento}")
    vxbr = sinal.get("vxbr")
    if vxbr is not None and vxbr > VXBR_ELEVADO:
        texto = f"VXBR {_num(vxbr)} acima de {_num(VXBR_ELEVADO)}"
        (motivos if regras.vxbr_bloqueia else ressalvas).append(texto)
    return motivos, ressalvas


_CHECAGENS: tuple[Checagem, ...] = (_checar_liquidez, _checar_estrutura, _checar_contexto)


def avaliar_perfil(sinal: dict, perfil: str) -> dict:
    """Retorna {"elegivel": bool, "motivos": [...], "ressalvas": [...]} para um perfil."""
    regras = PERFIS_RISCO.get(perfil)
    if regras is None:
        raise ValueError(f"perfil desconhecido: {perfil}")
    moneyness = (sinal.get("moneyness") or "OTM").upper()
    faixa_m = FAIXA_DELTA_POR_MONEYNESS.get(moneyness, {}).get(perfil)
    if faixa_m is not None:
        regras = replace(regras, delta_min=faixa_m[0], delta_max=faixa_m[1])
    resultados = [checar(sinal, regras) for checar in _CHECAGENS]
    motivos = [m for ms, _ in resultados for m in ms]
    ressalvas = [r for _, rs in resultados for r in rs]
    return {"elegivel": not motivos, "motivos": motivos, "ressalvas": ressalvas}


def avaliar_perfis_risco(sinal: dict) -> dict[str, dict]:
    """Avaliação do sinal em todos os perfis, na ordem de PERFIS_RISCO."""
    return {nome: avaliar_perfil(sinal, nome) for nome in PERFIS_RISCO}
