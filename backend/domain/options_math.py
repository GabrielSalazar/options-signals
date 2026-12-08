import calendar
import math
import re
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd

from backend.core.config import CONFIG
from backend.domain.greeks import RISK_FREE_RATE_DEFAULT, bs_call_price, bs_put_price, implied_volatility
from backend.domain.volatility import compute_log_returns

MESES_CALL = {"A":1,"B":2,"C":3,"D":4,"E":5,"F":6,"G":7,"H":8,"I":9,"J":10,"K":11,"L":12}
MESES_PUT  = {"M":1,"N":2,"O":3,"P":4,"Q":5,"R":6,"S":7,"T":8,"U":9,"V":10,"W":11,"X":12}

ETFS_B3 = {"BOVA11", "SMAL11", "IVVB11", "HASH11"}

_SUFIXO_SEMANAL = re.compile(r"^(\d+)(W[1-5])$")


def decodificar_opcao_b3(codigo: str) -> dict:
    """Decodifica um código de opção B3 (ex.: PETRL464, ou semanal PETRL464W2).

    Semanais usam a mesma letra de mês do vencimento, acrescida do sufixo W1..W5
    (retornado em `semana`; vazio para mensais)."""
    codigo = codigo.upper().strip()
    if len(codigo) < 7:
        return {}

    letra_tipo = codigo[4]
    acao_base_raw = codigo[:4]

    if letra_tipo in MESES_CALL:
        tipo, mes = "CALL", MESES_CALL[letra_tipo]
    elif letra_tipo in MESES_PUT:
        tipo, mes = "PUT", MESES_PUT[letra_tipo]
    else:
        return {}

    sufixo = codigo[5:]
    semana = ""
    if "W" in sufixo:
        m_semanal = _SUFIXO_SEMANAL.match(sufixo)
        if not m_semanal:
            return {}
        sufixo, semana = m_semanal.group(1), m_semanal.group(2)

    try:
        strike_raw = int(sufixo)
    except ValueError:
        return {}

    is_etf = any(acao_base_raw.startswith(etf[:4]) for etf in ETFS_B3)

    if is_etf:
        strike = float(strike_raw) if strike_raw >= 100 else strike_raw / 10.0
    elif strike_raw >= 10000:
        strike = strike_raw / 100.0
    elif strike_raw >= 1000:
        candidato = strike_raw / 100.0
        strike = strike_raw / 1000.0 if candidato < 2.0 else candidato
    elif strike_raw >= 100:
        candidato = strike_raw / 100.0
        strike = strike_raw / 1000.0 if candidato < 1.0 else candidato
    elif len(sufixo) == 2 and not sufixo.startswith("0"):
        # Convenção B3: sufixo de 2 dígitos sem zero à esquerda (ex.: BPACL57,
        # BPACL56, VALEL58, PETRL38) representa strike inteiro em R$.
        strike = float(strike_raw)
    else:
        strike = strike_raw / 10.0

    hoje = datetime.now(timezone.utc)
    ano_atual = hoje.year
    return {
        "codigo":     codigo,
        "acao_base":  acao_base_raw,
        "tipo":       tipo,
        "mes_venc":   mes,
        "ano_venc":   ano_atual if mes >= hoje.month else ano_atual + 1,
        "strike":     round(strike, 2),
        "semana":     semana,
    }

def _proximo_vencimento_b3(hoje: date | None = None, dte_min_mensal: int = 15) -> tuple:
    """Retorna (mes, ano, dte, tipo_venc) do próximo vencimento B3 no range [dte_min, dte_max].

    Prioriza o vencimento MENSAL líquido (3ª sexta-feira) com pelo menos `dte_min_mensal`
    dias úteis (padrão 15 — evita o penhasco de Theta dos últimos ~10-12 pregões,
    rolando automaticamente para o mês seguinte). Se nenhum mensal atender no range,
    faz fallback para o primeiro vencimento válido (mensal ou semanal) em [dte_min, dte_max]."""
    if hoje is None:
        hoje = datetime.now(timezone.utc).date()
    dte_min = CONFIG["dte_minimo"]
    dte_max = CONFIG["dte_maximo"]

    # Se hoje é sexta, começa a procurar a partir de amanhã; senão, a partir de hoje
    dias_adiante_inicio = 1 if hoje.weekday() == 4 else 0
    fallback_valido: tuple | None = None
    piso_mensal = max(dte_min, dte_min_mensal)

    # Procura próximas sextas (até 365 dias corridos)
    for dias_adiante in range(dias_adiante_inicio, 365):
        candidato = hoje + pd.Timedelta(days=dias_adiante)
        if candidato.weekday() != 4:  # 4 = sexta
            continue

        dias_corridos = (candidato - hoje).days
        dte = round(dias_corridos * 5 / 7)  # DTE em dias úteis

        if dte > dte_max:
            break
        if dte < dte_min:
            continue

        # É a 3ª sexta do mês? (mensal)
        cal = calendar.monthcalendar(candidato.year, candidato.month)
        sextas = [semana[4] for semana in cal if semana[4] != 0]
        eh_terceira_sexta = len(sextas) >= 3 and candidato.day == sextas[2]
        tipo = "mensal" if eh_terceira_sexta else "semanal"

        if fallback_valido is None:
            fallback_valido = (candidato.month, candidato.year, dte, tipo)

        if eh_terceira_sexta and dte >= piso_mensal:
            return candidato.month, candidato.year, dte, tipo

    if fallback_valido is not None:
        return fallback_valido

    # Fallback: não encontrou nada no range
    return hoje.month, hoje.year, 0, "nenhum"

def _data_terceira_sexta(ano: int, mes: int) -> date:
    """Retorna a data da 3ª sexta-feira (vencimento mensal padrão B3) de (ano, mes)."""
    cal = calendar.monthcalendar(ano, mes)
    sextas = [semana[4] for semana in cal if semana[4] != 0]
    return date(ano, mes, sextas[2])


def proximos_vencimentos_mensais_b3(
    hoje: date | None = None,
    n: int = 3,
    dte_min: int = 3,
    dte_max: int = 90,
) -> list[dict]:
    """Retorna os próximos `n` vencimentos MENSAIS (3ª sexta-feira) da B3 no range [dte_min, dte_max].

    Cada item: {"data": "YYYY-MM-DD", "mes": int, "ano": int, "dte": int,
                "tipo": "MENSAL", "codigo_semana": "", "origem": "calendario"}."""
    if hoje is None:
        hoje = datetime.now(timezone.utc).date()
    resultado: list[dict] = []
    ano, mes = hoje.year, hoje.month
    for _ in range(12):
        dt = _data_terceira_sexta(ano, mes)
        dias_corridos = (dt - hoje).days
        dte = round(dias_corridos * 5 / 7)
        if dias_corridos > 0 and dte_min <= dte <= dte_max:
            resultado.append({
                "data": dt.isoformat(),
                "mes": dt.month,
                "ano": dt.year,
                "dte": int(dte),
                "tipo": "MENSAL",
                "codigo_semana": "",
                "origem": "calendario",
            })
            if len(resultado) >= n:
                break
        if mes == 12:
            ano, mes = ano + 1, 1
        else:
            mes += 1
    return resultado


def mes_vencimento_ideal(hoje: date | None = None) -> tuple:
    """Retorna (mes, ano, dte) do próximo vencimento B3 no range [dte_min, dte_max]."""
    mes, ano, dte, _ = _proximo_vencimento_b3(hoje=hoje)
    return mes, ano, dte


def vencimento_ideal_detalhado(hoje: date | None = None) -> dict:
    """Retorna metadados completos do vencimento padrão (mensal com auto-roll DTE >= 15)."""
    mes, ano, dte, tipo = _proximo_vencimento_b3(hoje=hoje)
    dt = _data_terceira_sexta(ano, mes) if tipo == "mensal" else None
    return {
        "data": dt.isoformat() if dt else None,
        "mes": mes,
        "ano": ano,
        "dte": int(dte),
        "tipo": "MENSAL" if tipo == "mensal" else "SEMANAL",
        "codigo_semana": "",
        "origem": "calendario",
    }

def estimar_iv_historica(df: pd.DataFrame, janela: int = 20, interval: str = "1d") -> float:
    retornos = compute_log_returns(df["Close"])
    if len(retornos) < janela:
        return 0.40
    iv_periodo = retornos.tail(janela).std()

    # Anualização baseada no timeframe
    if interval == "1h":
        # Assumindo 7 horas de pregão B3 por dia
        fator_anualizacao = np.sqrt(252 * 7)
    else:
        fator_anualizacao = np.sqrt(252)

    return float(iv_periodo * fator_anualizacao)

def estimar_premio_otm(preco: float, strike: float, dte_du: int,
                       iv: float, tipo: str = "PUT",
                       r: float = RISK_FREE_RATE_DEFAULT) -> float:
    """Precifica via Black-Scholes com taxa livre de risco (Selic), delegando
    para os mesmos precificadores usados por `calculate_greeks` — antes desta
    correção a fórmula local ignorava `r`/desconto e divergia dos greeks.
    `r` é injetável (Selic dinâmica) e default para a constante fixa, mantendo
    compatibilidade retroativa com os chamadores existentes."""
    if dte_du <= 0 or iv <= 0:
        return max(0.01, round(preco * 0.015, 2))
    t = dte_du / 252
    try:
        pricer = bs_put_price if tipo == "PUT" else bs_call_price
        premio = pricer(preco, strike, t, r=r, sigma=iv)
        return max(0.01, round(float(premio), 2))
    except Exception:
        fator_otm = abs(preco - strike) / preco
        return max(0.01, round(preco * iv * math.sqrt(t) * max(0.1, 1 - fator_otm * 5), 2))

def resolver_iv(preco_tela: float | None, S: float, K: float, T: float, tipo: str,
                 hv_20d: float, ivs_strikes_vizinhos: list[float] | None = None) -> tuple[float, str]:
    """
    Fallback chain de IV implícita (Camada 1.1):
      1. tela            — IV implícita do prêmio real, validada contra no-arbitrage.
      2. strikes_vizinhos — mediana da IV implícita dos strikes líquidos vizinhos.
      3. hv_proxy         — HV 20d × 1.1 (prêmio de risco típico).
      4. default          — 0.40 (último recurso).
    Retorna (iv, fonte).
    """
    ivs_strikes_vizinhos = ivs_strikes_vizinhos or []

    if preco_tela and T > 0:
        intrinsico = max(S - K, 0.0) if tipo.upper() == "CALL" else max(K - S, 0.0)
        if preco_tela > intrinsico:
            iv = implied_volatility(S, K, T, preco_tela, tipo, sigma_init=hv_20d or 0.5)
            if 0.05 <= iv <= 3.0:
                return iv, "tela"

    validos = [v for v in ivs_strikes_vizinhos if v and 0.05 <= v <= 3.0]
    if validos:
        return float(np.median(validos)), "strikes_vizinhos"

    if hv_20d and hv_20d > 0:
        return float(hv_20d * 1.1), "hv_proxy"

    return 0.40, "default"
