"""Leitura do COTAHIST (arquivo oficial de cotações diárias da B3).

Registro tipo 01, 245 caracteres, posições fixas. As fatias abaixo são 0-based
(posição oficial - 1). Preços têm duas casas implícitas e valem por FATCOT unidades.
Os preços são os NEGOCIADOS: sem ajuste por provento ou desdobramento.
"""
from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import pandas as pd

VISTA = 10
LOTE_PADRAO, FUNDOS_DE_INDICE = "02", "14"  # CODBDI
_ISIN_TIPOS_ACOES = frozenset({"ACN", "CDA", "UNT"})
_TICKER_ACAO_RE = re.compile(r"^[A-Z][A-Z0-9]{3}(3|4|5|6|7|8|11)B?$")
_TICKER_BDR_RE = re.compile(r"^[A-Z0-9]{4}(3[1-9]|39)$")
_ETFS_CONHECIDOS = frozenset({
    "BOVA11", "BOVV11", "BOVB11", "BOVX11", "SMAL11", "SMAC11", "IVVB11", "SPXI11", "SPXR11",
    "HASH11", "BITH11", "ETHE11", "QBTC11", "QETH11", "DIVO11", "NDIV11", "NASD11", "GOLD11",
    "WRLD11", "TECK11", "CDII11", "IMAB11", "IRFM11", "FIXA11", "B5P211", "IB5M11", "XFIX11",
    "FIND11", "MATB11", "PIBB11", "ECOO11", "ISUS11", "BRAX11", "GOVE11", "IBOV11", "LFTB11",
    "LFTS11", "AUPO11", "UTEC11", "ACWI11", "EURP11", "ASIA11", "XINA11", "USTK11", "USDB11",
})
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


def eh_acao_b3(ticker: str, isin: str = "") -> bool:
    """Identifica se o ativo é estritamente uma Ação (ON/PN) ou Unit de ação brasileira.

    Exclui BDRs (`BDR` / sufixos 31–39), ETFs (`CTF` / `CODBDI=14`), FIIs (`CODBDI=12`),
    opções, recibos (`A01`), títulos (`TRV`) e índices (`IND`).
    """
    tk = str(ticker or "").strip().upper()
    if not tk or _TICKER_BDR_RE.match(tk):
        return False

    cod_isin = str(isin or "").strip().upper()
    # Quando há ISIN oficial da B3 (12 caracteres BR..., exceto placeholders de testes), usa a classe oficial
    if len(cod_isin) >= 9 and cod_isin.startswith("BR") and not cod_isin.startswith("BRTESTE"):
        return cod_isin[6:9] in _ISIN_TIPOS_ACOES

    if tk in _ETFS_CONHECIDOS:
        return False
    return bool(_TICKER_ACAO_RE.match(tk))


def filtrar_apenas_acoes(df: pd.DataFrame) -> pd.DataFrame:
    """Filtra um DataFrame de cotações mantendo exclusivamente ações brasileiras da B3."""
    if df is None or df.empty or "ticker" not in df.columns:
        return df.reset_index(drop=True) if df is not None else pd.DataFrame()

    tks = df["ticker"].astype(str).str.strip().str.upper()
    eh_bdr = tks.str.match(_TICKER_BDR_RE)

    if "isin" in df.columns:
        isins = df["isin"].fillna("").astype(str).str.strip().str.upper()
        tem_isin_oficial = (isins.str.len() >= 9) & isins.str.startswith("BR") & (~isins.str.startswith("BRTESTE"))
        ok_por_isin = isins.str.slice(6, 9).isin(_ISIN_TIPOS_ACOES)
        ok_sem_isin = (~tks.isin(_ETFS_CONHECIDOS)) & tks.str.match(_TICKER_ACAO_RE)
        mask = (~eh_bdr) & ((tem_isin_oficial & ok_por_isin) | ((~tem_isin_oficial) & ok_sem_isin))
    else:
        mask = (~eh_bdr) & (~tks.isin(_ETFS_CONHECIDOS)) & tks.str.match(_TICKER_ACAO_RE)

    return df.loc[mask].reset_index(drop=True)


def acoes(df: pd.DataFrame) -> pd.DataFrame:
    """Retorna exclusivamente ações brasileiras da B3 (mercado à vista, lote padrão, sem BDRs/ETFs/opções)."""
    base = df[(df["mercado"] == VISTA) & (df["codbdi"] == LOTE_PADRAO)]
    return filtrar_apenas_acoes(base)


def acoes_e_etfs(df: pd.DataFrame) -> pd.DataFrame:
    """Inclui ETFs além de ações (uso opcional/legado)."""
    return df[(df["mercado"] == VISTA) & df["codbdi"].isin([LOTE_PADRAO, FUNDOS_DE_INDICE])].reset_index(drop=True)
