"""Leitura do COTAHIST (arquivo oficial de cotações diárias da B3).

Registro tipo 01, 245 caracteres, posições fixas. As fatias abaixo são 0-based
(posição oficial - 1). Preços têm duas casas implícitas e valem por FATCOT unidades.
Os preços são os NEGOCIADOS: sem ajuste por provento ou desdobramento.
"""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pandas as pd

VISTA = 10
LOTE_PADRAO, FUNDOS_DE_INDICE = "02", "14"  # CODBDI
_CAMPOS = {
    "data": (2, 10), "codbdi": (10, 12), "ticker": (12, 24), "mercado": (24, 27), "nome": (27, 39),
    "abertura": (56, 69), "maxima": (69, 82), "minima": (82, 95), "medio": (95, 108),
    "fechamento": (108, 121), "melhor_compra": (121, 134), "melhor_venda": (134, 147),
    "negocios": (147, 152), "quantidade": (152, 170), "financeiro": (170, 188),
    "strike": (188, 201), "vencimento": (202, 210), "fator": (210, 217), "isin": (230, 242),
}
_PRECOS = ["abertura", "maxima", "minima", "medio", "fechamento", "melhor_compra", "melhor_venda", "strike"]


class LayoutInvalido(ValueError):
    """O arquivo não parece um COTAHIST. Falhar aqui é melhor que devolver vazio em silêncio."""


def ler_linhas(linhas) -> pd.DataFrame:
    registros, tipo01, invalidos = [], 0, 0
    for linha in linhas:
        linha = linha.rstrip("\r\n")
        if not linha.startswith("01"):
            continue
        tipo01 += 1
        if len(linha) < 242:
            invalidos += 1
            continue
        registros.append([linha[a:b].strip() for a, b in _CAMPOS.values()])
    if not registros:
        raise LayoutInvalido(f"nenhum registro de cotação válido ({tipo01} linhas tipo 01, {invalidos} curtas)")
    df = pd.DataFrame(registros, columns=list(_CAMPOS))
    df["data"] = pd.to_datetime(df["data"], format="%Y%m%d", errors="coerce")
    df["vencimento"] = pd.to_datetime(df["vencimento"].replace("99991231", None), format="%Y%m%d", errors="coerce")
    for c in [*_PRECOS, "mercado", "negocios", "quantidade", "financeiro", "fator"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    ruins = df["data"].isna() | df["fechamento"].isna() | (df["fator"].fillna(0) <= 0)
    if ruins.mean() > 0.01:
        raise LayoutInvalido(f"{ruins.mean():.1%} dos registros ilegíveis: layout diferente do esperado")
    df = df[~ruins].copy()
    for c in _PRECOS:
        df[c] = df[c] / 100.0 / df["fator"]
    df["financeiro"] = df["financeiro"] / 100.0
    df["mercado"] = df["mercado"].astype(int)
    return df.reset_index(drop=True)


def ler_zip(origem: str | Path | bytes) -> pd.DataFrame:
    fonte = io.BytesIO(origem) if isinstance(origem, bytes) else origem
    with zipfile.ZipFile(fonte) as z:
        partes = []
        for nome in z.namelist():
            with z.open(nome) as f:
                partes.append(ler_linhas(io.TextIOWrapper(f, encoding="latin-1", newline="")))
    return pd.concat(partes, ignore_index=True)


def acoes(df: pd.DataFrame) -> pd.DataFrame:
    return df[(df["mercado"] == VISTA) & (df["codbdi"] == LOTE_PADRAO)].reset_index(drop=True)


def acoes_e_etfs(df: pd.DataFrame) -> pd.DataFrame:
    """Inclui ETFs, para usar BOVA11 como referência."""
    return df[(df["mercado"] == VISTA) & df["codbdi"].isin([LOTE_PADRAO, FUNDOS_DE_INDICE])].reset_index(drop=True)
