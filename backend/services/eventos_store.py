"""Armazenamento e coleta de eventos corporativos (desdobramentos e proventos).

Regra crítica de integridade (Tarefa 3 do plano):
O `yfinance` devolve proventos antigos JÁ ajustados (divididos) pelos
desdobramentos ocorridos depois da data ex. Como `Base._ajustar()` e `rodar()`
esperam o valor efetivamente pago na data ex (em preço bruto da época), este
módulo desfaz o ajuste do Yahoo multiplicando cada provento pelo produto dos
fatores de desdobramento posteriores àquela data ex ANTES de gravar.

Suporta persistência no Supabase (`eventos_corporativos`) com fallback local em
Parquet (`data/laboratorio/eventos_corporativos.parquet`) e preserva correções
manuais (`origem='manual'`) sem sobrescrevê-las em coletas automáticas.
"""
from __future__ import annotations

import argparse
import logging
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
import pandas as pd

from backend.backtest_acoes.dados.base import Base
from backend.services.cotacoes_store import diretorio_dados
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

COLUNAS_EVENTOS = ["ticker", "data_ex", "tipo", "valor", "origem"]


def _arquivo_eventos(data_dir: Path | str | None = None) -> Path:
    return diretorio_dados(data_dir) / "eventos_corporativos.parquet"


def desajustar_proventos_yfinance(actions: pd.DataFrame, ticker: str) -> pd.DataFrame:
    """Converte `Ticker.actions` do yfinance para o formato bruto da época.

    - `Stock Splits`: gravado como `tipo='desdobramento'`, `valor=fator`
      (2.0 = desdobramento 2:1; 0.1 = grupamento 10:1).
    - `Dividends`: o Yahoo entrega `div_yahoo = div_pago / prod(splits_posteriores)`.
      Multiplicamos pelo produto dos splits com `data_split > data_div` para
      recuperar exatamente o valor em R$ pago na data ex.
    """
    ticker_limpo = ticker.upper().replace(".SA", "").strip()
    if actions is None or actions.empty:
        return pd.DataFrame(columns=COLUNAS_EVENTOS)

    df = actions.copy()
    idx = pd.to_datetime(df.index)
    if getattr(idx, "tz", None) is not None:
        idx = idx.tz_localize(None)
    df.index = idx.normalize()
    df = df.sort_index()

    splits_col = df["Stock Splits"] if "Stock Splits" in df.columns else pd.Series(0.0, index=df.index)
    divs_col = df["Dividends"] if "Dividends" in df.columns else pd.Series(0.0, index=df.index)

    splits_validos = splits_col[(splits_col.notna()) & (splits_col > 0) & (~np.isclose(splits_col, 1.0))]
    divs_validos = divs_col[(divs_col.notna()) & (divs_col > 0)]

    linhas: list[dict] = []
    for dt_split, fator in splits_validos.items():
        linhas.append(
            {
                "ticker": ticker_limpo,
                "data_ex": pd.Timestamp(dt_split).normalize(),
                "tipo": "desdobramento",
                "valor": float(fator),
                "origem": "yfinance",
            }
        )

    for dt_div, valor_yahoo in divs_validos.items():
        ts_div = pd.Timestamp(dt_div).normalize()
        posteriores = splits_validos[splits_validos.index > ts_div]
        fator_posterior = float(posteriores.prod()) if not posteriores.empty else 1.0
        valor_pago = float(valor_yahoo) * fator_posterior
        linhas.append(
            {
                "ticker": ticker_limpo,
                "data_ex": ts_div,
                "tipo": "provento",
                "valor": round(valor_pago, 6),
                "origem": "yfinance",
            }
        )

    if not linhas:
        return pd.DataFrame(columns=COLUNAS_EVENTOS)

    out = pd.DataFrame(linhas, columns=COLUNAS_EVENTOS)
    return out.sort_values(["ticker", "data_ex", "tipo"]).reset_index(drop=True)


def coletar_eventos_yfinance(tickers: list[str], max_workers: int = 8) -> pd.DataFrame:
    """Consulta `yfinance.Ticker(f'{t}.SA').actions` em paralelo para os tickers B3."""
    import yfinance as yf

    unicos = sorted({t.upper().replace(".SA", "").strip() for t in tickers if t and str(t).strip()})
    if not unicos:
        return pd.DataFrame(columns=COLUNAS_EVENTOS)

    def _buscar_um(limpo: str) -> pd.DataFrame | None:
        try:
            actions = yf.Ticker(f"{limpo}.SA").actions
            conv = desajustar_proventos_yfinance(actions, limpo)
            return conv if not conv.empty else None
        except Exception as e:
            logger.warning("Falha ao coletar eventos corporativos de %s: %s", limpo, e)
            return None

    partes: list[pd.DataFrame] = []
    if max_workers <= 1 or len(unicos) <= 1:
        for t in unicos:
            res = _buscar_um(t)
            if res is not None:
                partes.append(res)
    else:
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futs = [pool.submit(_buscar_um, t) for t in unicos]
            for fut in as_completed(futs):
                res = fut.result()
                if res is not None:
                    partes.append(res)

    if not partes:
        return pd.DataFrame(columns=COLUNAS_EVENTOS)
    return pd.concat(partes, ignore_index=True)


def _normalizar_eventos(df: pd.DataFrame) -> pd.DataFrame:
    if df is None or df.empty:
        return pd.DataFrame(columns=COLUNAS_EVENTOS)
    out = df.copy()
    out["ticker"] = out["ticker"].astype(str).str.upper().str.replace(".SA", "", regex=False).str.strip()
    out["data_ex"] = pd.to_datetime(out["data_ex"]).dt.normalize()
    out["tipo"] = out["tipo"].astype(str).str.strip().str.lower()
    out["valor"] = pd.to_numeric(out["valor"], errors="coerce")
    if "origem" not in out.columns:
        out["origem"] = "yfinance"
    out["origem"] = out["origem"].fillna("yfinance").astype(str)
    out = out.dropna(subset=["ticker", "data_ex", "tipo", "valor"])
    out = out[out["tipo"].isin(["desdobramento", "provento"])]
    return out[COLUNAS_EVENTOS].reset_index(drop=True)


def _mesclar_respeitando_manuais(existente: pd.DataFrame, novos: pd.DataFrame) -> pd.DataFrame:
    """Combina eventos preservando qualquer linha `origem='manual'` contra sobrescrita automática."""
    ex = _normalizar_eventos(existente)
    nv = _normalizar_eventos(novos)
    if ex.empty:
        return nv.drop_duplicates(["ticker", "data_ex", "tipo"], keep="last").reset_index(drop=True)
    if nv.empty:
        return ex.drop_duplicates(["ticker", "data_ex", "tipo"], keep="last").reset_index(drop=True)

    # Prioridade: manual > yfinance (se ambos manuais, vale o mais recente em `nv`).
    ex = ex.assign(_prio=np.where(ex["origem"] == "manual", 2, 0), _ordem=0)
    nv = nv.assign(_prio=np.where(nv["origem"] == "manual", 3, 1), _ordem=1)
    comb = pd.concat([ex, nv], ignore_index=True)
    comb = comb.sort_values(["ticker", "data_ex", "tipo", "_prio", "_ordem"])
    comb = comb.drop_duplicates(["ticker", "data_ex", "tipo"], keep="last")
    return comb[COLUNAS_EVENTOS].sort_values(["ticker", "data_ex", "tipo"]).reset_index(drop=True)


def _gravar_eventos_local(df: pd.DataFrame, data_dir: Path | str | None = None) -> None:
    destino = _arquivo_eventos(data_dir)
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(f".{destino.name}.{os.getpid()}.tmp")
    try:
        df.to_parquet(tmp, index=False)
        os.replace(tmp, destino)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise


def carregar_eventos(
    tickers: list[str] | None = None,
    data_dir: Path | str | None = None,
    usar_supabase: bool = True,
) -> pd.DataFrame:
    """Carrega eventos corporativos do Supabase (quando ativo) ou do Parquet local."""
    df_local = pd.DataFrame(columns=COLUNAS_EVENTOS)
    arq = _arquivo_eventos(data_dir)
    if arq.exists():
        df_local = _normalizar_eventos(pd.read_parquet(arq))

    df_remoto = pd.DataFrame(columns=COLUNAS_EVENTOS)
    if usar_supabase:
        sb = get_supabase()
        if sb is not None:
            try:
                query = sb.table("eventos_corporativos").select("ticker,data_ex,tipo,valor,origem")
                if tickers:
                    query = query.in_("ticker", [t.upper() for t in tickers])
                resp = query.execute()
                if resp.data:
                    df_remoto = _normalizar_eventos(pd.DataFrame(resp.data))
            except Exception as e:
                logger.warning("Falha ao ler eventos_corporativos do Supabase: %s", e)

    comb = _mesclar_respeitando_manuais(df_local, df_remoto)
    if tickers:
        conjunto = {t.upper().replace(".SA", "").strip() for t in tickers}
        comb = comb[comb["ticker"].isin(conjunto)].reset_index(drop=True)
    return comb


def salvar_eventos(
    novos: pd.DataFrame,
    data_dir: Path | str | None = None,
    usar_supabase: bool = True,
) -> pd.DataFrame:
    """Persiste eventos (local + Supabase quando configurado), preservando correções manuais."""
    existente = carregar_eventos(data_dir=data_dir, usar_supabase=False)
    mesclado = _mesclar_respeitando_manuais(existente, novos)
    _gravar_eventos_local(mesclado, data_dir=data_dir)

    if usar_supabase and not mesclado.empty:
        sb = get_supabase()
        if sb is not None:
            try:
                registros = [
                    {
                        "ticker": r.ticker,
                        "data_ex": r.data_ex.date().isoformat(),
                        "tipo": r.tipo,
                        "valor": float(r.valor),
                        "origem": r.origem,
                    }
                    for r in mesclado.itertuples(index=False)
                ]
                # Envia em lotes para evitar payloads gigantes.
                for i in range(0, len(registros), 500):
                    sb.table("eventos_corporativos").upsert(
                        registros[i : i + 500],
                        on_conflict="ticker,data_ex,tipo",
                    ).execute()
            except Exception as e:
                logger.warning("Falha ao sincronizar eventos_corporativos no Supabase: %s", e)

    return mesclado


def salvar_evento_manual(
    ticker: str,
    data_ex: str | pd.Timestamp,
    tipo: str,
    valor: float,
    data_dir: Path | str | None = None,
    usar_supabase: bool = True,
) -> pd.DataFrame:
    """Registra uma correção manual que nunca será sobrescrita pelo yfinance."""
    linha = pd.DataFrame(
        [
            {
                "ticker": ticker.upper().replace(".SA", "").strip(),
                "data_ex": pd.Timestamp(data_ex).normalize(),
                "tipo": tipo.strip().lower(),
                "valor": float(valor),
                "origem": "manual",
            }
        ]
    )
    return salvar_eventos(linha, data_dir=data_dir, usar_supabase=usar_supabase)


def verificar_suspeitas(
    base: Base,
    limite: float = 0.35,
    min_ativos_choque_sistemico: int = 8,
) -> pd.DataFrame:
    """Retorna saltos de preço ajustado acima de `limite` (possíveis eventos faltantes).

    Dias de choque sistêmico do mercado (quando `min_ativos_choque_sistemico` ou mais
    ações saltam acima do limite na mesma data, ex.: pós-eleição ou circuit breaker)
    são preservados como movimentos reais de mercado e não tratados como split faltante.
    """
    susp = base.suspeitas(limite=limite)
    if susp.empty or min_ativos_choque_sistemico <= 0:
        return susp
    contagem_por_dia = susp.groupby("data")["ticker"].transform("nunique")
    return susp[contagem_por_dia < min_ativos_choque_sistemico].reset_index(drop=True)


def tickers_em_quarentena(
    base: Base,
    limite: float = 0.35,
    min_ativos_choque_sistemico: int = 8,
) -> set[str]:
    """Tickers com saltos isolados não explicados que ficam fora do universo até revisão."""
    susp = verificar_suspeitas(
        base,
        limite=limite,
        min_ativos_choque_sistemico=min_ativos_choque_sistemico,
    )
    if susp.empty:
        return set()
    return set(susp["ticker"].astype(str).unique().tolist())


def sincronizar_eventos_da_base(
    *,
    data_dir: Path | str | None = None,
    top_liquidos: int = 150,
    incluir_suspeitos: bool = True,
    max_workers: int = 8,
    usar_supabase: bool = True,
) -> dict:
    """Sincroniza desdobramentos e proventos (desajustados) para ações líquidas e suspeitas.

    Grava no Parquet local e no Supabase (`eventos_corporativos`), preservando
    qualquer correção `origem='manual'`, e devolve o antes/depois da quarentena.
    """
    from backend.services import cotacoes_store

    eventos_antes = carregar_eventos(data_dir=data_dir, usar_supabase=usar_supabase)
    cot = cotacoes_store.carregar_cotacoes(data_dir=data_dir)
    if cot.empty:
        raise FileNotFoundError("Nenhuma cotação COTAHIST encontrada para sincronizar eventos.")

    base_antes = cotacoes_store.carregar_base(
        eventos=eventos_antes,
        cdi_diario=pd.Series(0.0, index=pd.to_datetime(sorted(cot["data"].unique()))),
        data_dir=data_dir,
    )
    susp_antes = verificar_suspeitas(base_antes)
    quar_antes = set(susp_antes["ticker"].unique().tolist()) if not susp_antes.empty else set()

    fin_med = base_antes.bruto["financeiro"].fillna(0).median().sort_values(ascending=False)
    alvos: set[str] = set(fin_med.head(top_liquidos).index.astype(str).tolist())
    if incluir_suspeitos:
        alvos.update(quar_antes)

    logger.info(
        "Sincronizando eventos corporativos para %d ativos (%d top líquidos + %d suspeitos)...",
        len(alvos),
        min(top_liquidos, len(fin_med)),
        len(quar_antes) if incluir_suspeitos else 0,
    )
    coletados = coletar_eventos_yfinance(sorted(alvos), max_workers=max_workers)
    salvos = salvar_eventos(coletados, data_dir=data_dir, usar_supabase=usar_supabase)

    base_depois = cotacoes_store.carregar_base(
        eventos=salvos,
        cdi_diario=base_antes.cdi_diario,
        data_dir=data_dir,
    )
    susp_depois = verificar_suspeitas(base_depois)
    quar_depois = set(susp_depois["ticker"].unique().tolist()) if not susp_depois.empty else set()

    # Quantos dos top líquidos (universo operável) ainda ficaram em quarentena
    top_set = set(fin_med.head(top_liquidos).index.astype(str).tolist())
    quar_liquidos_antes = len(quar_antes & top_set)
    quar_liquidos_depois = len(quar_depois & top_set)

    return {
        "tickers_consultados": len(alvos),
        "eventos_coletados": len(coletados),
        "total_eventos_salvos": len(salvos),
        "suspeitas_antes": len(susp_antes),
        "suspeitas_depois": len(susp_depois),
        "quarentena_antes": len(quar_antes),
        "quarentena_depois": len(quar_depois),
        "quarentena_liquidos_antes": quar_liquidos_antes,
        "quarentena_liquidos_depois": quar_liquidos_depois,
        "liquidos_ainda_suspeitos": sorted(quar_depois & top_set),
    }


def _cli() -> None:
    parser = argparse.ArgumentParser(description="Sincronização de eventos corporativos (B3 / yfinance).")
    parser.add_argument("--top-liquidos", type=int, default=150, help="Top N ações líquidas a sincronizar.")
    parser.add_argument("--workers", type=int, default=8, help="Threads paralelas para coleta.")
    parser.add_argument("--data-dir", type=str, default=None, help="Diretório dos Parquets.")
    args = parser.parse_args()

    from dotenv import load_dotenv

    load_dotenv(".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    res = sincronizar_eventos_da_base(
        data_dir=args.data_dir,
        top_liquidos=args.top_liquidos,
        max_workers=args.workers,
    )
    print(res)


if __name__ == "__main__":
    _cli()
