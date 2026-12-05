"""Perfis de risco do scanner (Etapa 1 das melhorias do scanner — informativo).

Avalia se um sinal já emitido pelo motor se enquadra nos perfis CONSERVADOR,
MODERADO e AGRESSIVO, com o motivo de cada reprovação e as ressalvas.

Não altera score, classe nem emissão: é um filtro de exibição aplicado por cima
do motor. OI e spread vêm de option_liquidity e são agregados por raiz da opção
(ex.: PETR), não pela série específica.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

VXBR_ELEVADO = 30.0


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
        motivos.append(f"spread {spread:.1f}% acima de {regras.spread_max:.1f}%")
    if oi is not None and oi < regras.oi_min:
        motivos.append(f"OI {oi} abaixo de {regras.oi_min}")
    return motivos, ressalvas


_CHECAGENS: tuple[Checagem, ...] = (_checar_liquidez,)


def avaliar_perfil(sinal: dict, perfil: str) -> dict:
    """Retorna {"elegivel": bool, "motivos": [...], "ressalvas": [...]} para um perfil."""
    regras = PERFIS_RISCO.get(perfil)
    if regras is None:
        raise ValueError(f"perfil desconhecido: {perfil}")
    resultados = [checar(sinal, regras) for checar in _CHECAGENS]
    motivos = [m for ms, _ in resultados for m in ms]
    ressalvas = [r for _, rs in resultados for r in rs]
    return {"elegivel": not motivos, "motivos": motivos, "ressalvas": ressalvas}


def avaliar_perfis_risco(sinal: dict) -> dict[str, dict]:
    """Avaliação do sinal em todos os perfis, na ordem de PERFIS_RISCO."""
    return {nome: avaliar_perfil(sinal, nome) for nome in PERFIS_RISCO}
