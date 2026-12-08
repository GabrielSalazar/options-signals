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
    rs_ibov_20d = sinal.get("rs_ibov_20d")
    rs_ibov_alinhado = sinal.get("rs_ibov_alinhado")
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

    # 6. Força Relativa vs IBOV (BOVA11, 20 pregões)
    if rs_ibov_alinhado is False and rs_ibov_20d is not None:
        alertas.append(f"contra força relativa do IBOV (RS {rs_ibov_20d:+.1f}%)")
    elif rs_ibov_alinhado is True and rs_ibov_20d is not None:
        confirmacoes.append(f"força relativa a favor vs IBOV (RS {rs_ibov_20d:+.1f}%)")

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


SETUP_LABELS: dict[str, str] = {
    "ROMPIMENTO_DONCHIAN": "Rompimento 20D",
    "IGNICAO_MOMENTUM": "Ignição de Momentum",
    "PULLBACK_TENDENCIA": "Pullback Tendência",
    "TENDENCIA_ESTRUTURAL": "Tendência Estrutural",
    "EXPLOSAO_SQUEEZE": "Explosão Squeeze",
    "REVERSAO_EXAUSTAO": "Reversão de Exaustão",
    "MOMENTUM_CONTINUACAO": "Momentum / Continuação",
}

DTE_ALERTA_ROLAGEM = 12


def classificar_rs_ibov(
    ret_20_ativo: float | None,
    ret_20_ibov: float | None,
    tipo_sinal: str,
) -> tuple[float | None, bool | None]:
    """Retorna (rs_ibov_20d em p.p., rs_alinhado).
    CALL: >= +2.0% = líder (True), <= -3.0% = fraco contra o índice (False).
    PUT: <= -2.0% = fraco a favor da queda (True), >= +3.0% = líder contra PUT (False)."""
    if ret_20_ativo is None or ret_20_ibov is None:
        return None, None
    rs = round(float(ret_20_ativo) - float(ret_20_ibov), 1)
    if tipo_sinal.upper() == "PUT":
        if rs <= -2.0:
            return rs, True
        if rs >= 3.0:
            return rs, False
        return rs, None
    if rs >= 2.0:
        return rs, True
    if rs <= -3.0:
        return rs, False
    return rs, None


def classificar_setup_e_gestao(sinal: dict) -> dict:
    """Identifica o racional operacional do sinal (Rompimento, Pullback, Squeeze,
    Reversão ou Momentum), calcula o prêmio em % do preço da ação e sugere gestão."""
    tipo = (sinal.get("tipo_sinal") or "CALL").upper()
    moneyness = (sinal.get("moneyness") or "OTM").upper()
    # Setup é informativo (selo do card e filtro "Setup" do /scanner): considera
    # também a telemetria v2, onde ficam os G24-G28/B24-B28 com gatilhos_v3_mode
    # em shadow — assim o racional do sinal não depende do modo de pontuação.
    ids = set(sinal.get("gatilhos_ids") or []) | set(sinal.get("gatilhos_v2_ids") or [])
    rsi = sinal.get("rsi")
    stoch_k = sinal.get("stoch_k")
    atr_stretch = sinal.get("atr_stretch")
    vol_ratio = sinal.get("vol_ratio") or 0.0
    squeeze_on = bool(sinal.get("squeeze_on"))
    squeeze_release = bool(sinal.get("squeeze_release"))

    if "G24" in ids or "B24" in ids:
        setup_id = "ROMPIMENTO_DONCHIAN"
    elif "G29" in ids or "B29" in ids:
        setup_id = "IGNICAO_MOMENTUM"
    elif "G26" in ids or "B26" in ids or squeeze_release or (squeeze_on and vol_ratio >= 1.3):
        setup_id = "EXPLOSAO_SQUEEZE"
    elif "G25" in ids or "B25" in ids:
        setup_id = "PULLBACK_TENDENCIA"
    elif "G28" in ids or "B28" in ids:
        setup_id = "TENDENCIA_ESTRUTURAL"
    elif (
        (tipo == "CALL" and (
            (rsi is not None and rsi <= 35)
            or (stoch_k is not None and stoch_k <= 25)
            or (atr_stretch is not None and atr_stretch <= -1.8)
        ))
        or (tipo == "PUT" and (
            (rsi is not None and rsi >= 65)
            or (stoch_k is not None and stoch_k >= 75)
            or (atr_stretch is not None and atr_stretch >= 1.8)
        ))
    ):
        setup_id = "REVERSAO_EXAUSTAO"
    else:
        setup_id = "MOMENTUM_CONTINUACAO"

    preco = sinal.get("preco_acao") or 0.0
    premio = sinal.get("preco_tela") or sinal.get("premio_est") or 0.0
    premio_pct_spot = round((premio / preco) * 100.0, 1) if preco > 0 and premio > 0 else None

    dte = sinal.get("dte")
    alerta_rolagem = dte is not None and dte < DTE_ALERTA_ROLAGEM

    if moneyness in ("ATM", "ITM"):
        plano = "Parcial 25–50% no Alvo 1 · Escada 75% → 50% · Rolar se DTE < 12"
    else:
        plano = "Parcial 50% no Alvo 1 (+25%) · Deixar saldo correr no Alvo 2 · Stop rigoroso"

    return {
        "setup_operacional": setup_id,
        "setup_operacional_label": SETUP_LABELS[setup_id],
        "premio_pct_spot": premio_pct_spot,
        "plano_gestao": plano,
        "alerta_rolagem": alerta_rolagem,
    }
