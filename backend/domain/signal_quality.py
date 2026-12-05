"""Qualidade anti-ruído do sinal, Expected Move e Breakeven (Pacote Anti-Ruído v1).

Funções puras sobre os dados já calculados pelo motor — não alteram o score
clássico nem bloqueiam a emissão; enriquecem o sinal com métricas objetivas de
ruído, viabilidade estatística do strike e confirmações.
"""
from __future__ import annotations

import math

CHOP_LATERAL = 61.8
KER_RUIDOSO = 0.25
KER_LIMPO = 0.45
CHOP_LIMPO = 45.0
ATR_ESTICADO = 2.5
BREAKEVEN_SIGMAS_ALTO = 1.5
IV_DESCONTADA_MAX = 0.90


def calcular_expected_move_e_breakeven(
    preco: float,
    strike: float,
    premio: float,
    dte: int,
    iv_impl: float,
    tipo_sinal: str,
) -> dict:
    """Calcula movimento esperado implícito (1σ até vencimento) e breakeven da opção.

    - `expected_move_pct`: movimento de 1 desvio-padrão implícito em % (`IV * sqrt(DTE/252) * 100`)
    - `breakeven_preco`: preço do ativo no vencimento para empatar (CALL: K+P; PUT: K-P)
    - `breakeven_dist_pct`: distância direcional em % até o breakeven (>0 exige movimento a favor)
    - `breakeven_em_sigmas`: razão `breakeven_dist_pct / expected_move_pct` (>1.5σ = aposta difícil)
    """
    if preco <= 0 or strike <= 0 or premio < 0:
        return {
            "expected_move_pct": None,
            "breakeven_preco": None,
            "breakeven_dist_pct": None,
            "breakeven_em_sigmas": None,
        }

    t = max(dte, 1) / 252.0
    em_pct = round(iv_impl * math.sqrt(t) * 100.0, 1) if iv_impl and iv_impl > 0 else None

    if tipo_sinal.upper() == "PUT":
        be_preco = round(max(0.01, strike - premio), 2)
        be_dist_pct = round(((preco - be_preco) / preco) * 100.0, 1)
    else:
        be_preco = round(strike + premio, 2)
        be_dist_pct = round(((be_preco - preco) / preco) * 100.0, 1)

    be_sigmas = (
        round(be_dist_pct / em_pct, 2)
        if em_pct is not None and em_pct > 0
        else None
    )
    return {
        "expected_move_pct": em_pct,
        "breakeven_preco": be_preco,
        "breakeven_dist_pct": be_dist_pct,
        "breakeven_em_sigmas": be_sigmas,
    }


def avaliar_qualidade_sinal(sinal: dict) -> dict:
    """Avalia alertas de ruído e confirmações estruturais do sinal.

    Retorna:
      {
        "nivel": "ALTA" | "MEDIA" | "BAIXA",
        "alertas": list[str],
        "confirmacoes": list[str],
        "sem_vetos": bool,
      }
    """
    alertas: list[str] = []
    confirmacoes: list[str] = []

    tipo = (sinal.get("tipo_sinal") or "CALL").upper()
    ker = sinal.get("ker")
    chop = sinal.get("chop")
    atr_stretch = sinal.get("atr_stretch")
    mtf_alinhado = sinal.get("mtf_alinhado")
    be_sigmas = sinal.get("breakeven_em_sigmas")
    squeeze_on = bool(sinal.get("squeeze_on"))
    squeeze_release = bool(sinal.get("squeeze_release"))
    iv_premium = sinal.get("iv_premium")
    vetos_v2 = sinal.get("vetos_v2") or []

    # 1. Ruído / Lateralidade (CHOP + KER)
    if (chop is not None and chop > CHOP_LATERAL) or (ker is not None and ker < KER_RUIDOSO):
        partes = []
        if chop is not None and chop > CHOP_LATERAL:
            partes.append(f"CHOP {chop:.0f}")
        if ker is not None and ker < KER_RUIDOSO:
            partes.append(f"KER {ker:.2f}")
        alertas.append(f"mercado lateral/ruidoso ({', '.join(partes)})")
    elif ker is not None and ker >= KER_LIMPO and (chop is None or chop < CHOP_LIMPO):
        confirmacoes.append(f"movimento direcional limpo (KER {ker:.2f})")

    # 2. Esticamento em ATR (anti-FOMO / pullback)
    if atr_stretch is not None:
        if tipo == "CALL" and atr_stretch > ATR_ESTICADO:
            alertas.append(f"preço esticado (+{atr_stretch:.1f}× ATR acima da EMA21)")
        elif tipo == "PUT" and atr_stretch < -ATR_ESTICADO:
            alertas.append(f"preço esticado ({atr_stretch:.1f}× ATR abaixo da EMA21)")

    # 3. Alinhamento Semanal (MTF)
    if mtf_alinhado is False:
        alertas.append("tendência semanal contra o sinal")
    elif mtf_alinhado is True:
        confirmacoes.append("alinhado à tendência semanal")

    # 4. Viabilidade estatística (Breakeven vs Expected Move)
    if be_sigmas is not None and be_sigmas > BREAKEVEN_SIGMAS_ALTO:
        alertas.append(f"breakeven exige {be_sigmas:.1f}σ do movimento esperado")

    # 5. Vetos técnicos (matriz v2)
    if vetos_v2:
        alertas.append(f"{len(vetos_v2)} veto(s) técnico(s) em alerta")

    # Confirmações extras: TTM Squeeze e IV descontada
    if squeeze_release:
        confirmacoes.append("TTM Squeeze disparado")
    elif squeeze_on:
        confirmacoes.append("TTM Squeeze em compressão")

    if iv_premium is not None and iv_premium < IV_DESCONTADA_MAX:
        confirmacoes.append(f"IV descontada vs HV ({iv_premium:.2f}×)")

    n_alertas = len(alertas)
    if n_alertas == 0:
        nivel = "ALTA"
    elif n_alertas == 1:
        nivel = "MEDIA"
    else:
        nivel = "BAIXA"

    return {
        "nivel": nivel,
        "alertas": alertas,
        "confirmacoes": confirmacoes,
        "sem_vetos": len(vetos_v2) == 0,
    }
