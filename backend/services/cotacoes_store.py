"""Armazenamento local (Parquet por ano) das cotações históricas da B3 (COTAHIST).

Responsabilidades:
- Baixar arquivos anuais (`COTAHIST_A{AAAA}.ZIP`) e diários (`COTAHIST_D{DDMMAAAA}.ZIP`) da B3.
- Parsear com `backend.backtest_acoes.dados.cotahist` mantendo apenas ações e ETFs (`acoes_e_etfs`).
- Gravar um arquivo Parquet por ano de forma atômica (`*.tmp` + `os.replace`), sem duplicar
  `(data, ticker)` e preservando ações que saíram da bolsa em anos anteriores.
- Distinguir feriado oficial da B3 de falha real quando o arquivo diário retorna HTTP 404.
- Carregar a `Base` pronta para o motor `backtest_acoes`.
"""
from __future__ import annotations

import argparse
import io
import logging
import os
import threading
import zipfile
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import requests

from backend.backtest_acoes.dados import cotahist
from backend.backtest_acoes.dados.base import Base
from backend.services.risk_free_service import get_cdi_diario
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

COTAHIST_ANUAL_URL = "https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{ano}.ZIP"
COTAHIST_DIARIO_URL = "https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_D{ddmmyyyy}.ZIP"
STORAGE_BUCKET_PADRAO = "laboratorio-cotacoes"
MAX_ANOS_STORAGE_HIDRATACAO = 2  # ano atual + anterior: cobre janela móvel de 1 ano (-62% tráfego)
_STORAGE_LOCK = threading.Lock()
_STORAGE_HIDRATADO_DIRS: set[str] = set()
COLUNAS_PARQUET = [
    "data",
    "ticker",
    "abertura",
    "maxima",
    "minima",
    "fechamento",
    "quantidade",
    "financeiro",
    "negocios",
    "isin",
]
TIMEOUT_DOWNLOAD = 120


class CotahistIndisponivelError(RuntimeError):
    """Lançada quando o COTAHIST esperado em um dia útil de pregão não está disponível."""


def diretorio_dados(data_dir: Path | str | None = None) -> Path:
    if data_dir is not None:
        return Path(data_dir)
    return Path(os.getenv("LABORATORIO_DATA_DIR", "data/laboratorio"))


def _pascoa(ano: int) -> date:
    """Algoritmo de Meeus/Jones/Butcher para o domingo de Páscoa."""
    a = ano % 19
    b = ano // 100
    c = ano % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    el = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * el) // 451
    mes = (h + el - 7 * m + 114) // 31
    dia = ((h + el - 7 * m + 114) % 31) + 1
    return date(ano, mes, dia)


def feriados_b3(ano: int) -> set[date]:
    """Calendário oficial de dias sem pregão na B3 para o ano informado."""
    pascoa = _pascoa(ano)
    feriados = {
        date(ano, 1, 1),   # Confraternização Universal
        date(ano, 4, 21),  # Tiradentes
        date(ano, 5, 1),   # Dia do Trabalho
        date(ano, 9, 7),   # Independência
        date(ano, 10, 12), # Nossa Senhora Aparecida
        date(ano, 11, 2),  # Finados
        date(ano, 11, 15), # Proclamação da República
        date(ano, 12, 25), # Natal
        date(ano, 12, 31), # Véspera de Ano Novo (sem pregão na B3)
        pascoa - timedelta(days=48),  # Segunda de Carnaval
        pascoa - timedelta(days=47),  # Terça de Carnaval
        pascoa - timedelta(days=2),   # Sexta-Feira Santa
        pascoa + timedelta(days=60),  # Corpus Christi
    }
    # Consciência Negra passou a feriado nacional / B3 em 2024 (antes já era em SP).
    feriados.add(date(ano, 11, 20))
    # Aniversário de São Paulo e Revolução Constitucionalista fecharam a B3 até 2021.
    if ano <= 2021:
        feriados.add(date(ano, 1, 25))
        feriados.add(date(ano, 7, 9))
    return feriados


def eh_dia_sem_pregao(dia: date) -> bool:
    return dia.weekday() >= 5 or dia in feriados_b3(dia.year)


def _arquivo_ano(ano: int, base_dir: Path) -> Path:
    return base_dir / f"cotacoes_{ano}.parquet"


def _normalizar_frame(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame(columns=COLUNAS_PARQUET)
    out = df.copy()
    out["data"] = pd.to_datetime(out["data"]).dt.normalize()
    out["ticker"] = out["ticker"].astype(str).str.strip().str.upper()
    for col in ("abertura", "maxima", "minima", "fechamento", "financeiro"):
        out[col] = pd.to_numeric(out[col], errors="coerce").astype("float64")
    for col in ("quantidade", "negocios"):
        if col not in out.columns:
            out[col] = 0
        out[col] = pd.to_numeric(out[col], errors="coerce").fillna(0).astype("int64")
    if "isin" not in out.columns:
        out["isin"] = ""
    out["isin"] = out["isin"].fillna("").astype(str)
    out = out[COLUNAS_PARQUET].dropna(subset=["data", "ticker", "fechamento"])
    out = out.sort_values(["data", "ticker"]).drop_duplicates(["data", "ticker"], keep="last")
    return out.reset_index(drop=True)


def _gravar_parquet_atomico(df: pd.DataFrame, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(f".{destino.name}.{os.getpid()}.tmp")
    try:
        df.to_parquet(tmp, index=False)
        os.replace(tmp, destino)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise


def _bucket_storage() -> str:
    return os.getenv("LABORATORIO_STORAGE_BUCKET", STORAGE_BUCKET_PADRAO).strip() or STORAGE_BUCKET_PADRAO


def _garantir_bucket_storage(sb, bucket: str) -> None:
    try:
        buckets = sb.storage.list_buckets()
        existentes = {getattr(b, "name", None) or (b.get("name") if isinstance(b, dict) else None) for b in buckets}
        if bucket not in existentes:
            sb.storage.create_bucket(bucket, options={"public": False})
            logger.info("Bucket privado '%s' criado no Supabase Storage.", bucket)
    except Exception as e:
        logger.warning("Não foi possível verificar/criar bucket '%s': %s", bucket, e)


def enviar_parquet_para_storage(arquivo: Path, bucket: str | None = None) -> bool:
    """Envia um arquivo Parquet para o bucket privado no Supabase Storage (upsert)."""
    sb = get_supabase()
    if sb is None or not arquivo.exists():
        return False
    nome_bucket = bucket or _bucket_storage()
    try:
        _garantir_bucket_storage(sb, nome_bucket)
        conteudo = arquivo.read_bytes()
        sb.storage.from_(nome_bucket).upload(
            path=arquivo.name,
            file=conteudo,
            file_options={
                "content-type": "application/octet-stream",
                "upsert": "true",
            },
        )
        logger.info(
            "Parquet '%s' (%.2f MB) enviado ao Supabase Storage (%s).",
            arquivo.name,
            len(conteudo) / (1024 * 1024),
            nome_bucket,
        )
        return True
    except Exception as e:
        logger.warning("Falha ao enviar '%s' para Supabase Storage: %s", arquivo.name, e)
        return False


def _max_anos_hidratacao(max_anos: int | None = None) -> int | None:
    if max_anos is not None:
        return max_anos if max_anos > 0 else None
    raw = os.getenv("LABORATORIO_PARQUETS_ANOS", "").strip()
    if raw:
        try:
            v = int(raw)
            return v if v > 0 else None
        except ValueError:
            pass
    return MAX_ANOS_STORAGE_HIDRATACAO


def _ano_de_nome_parquet(nome: str) -> int:
    try:
        return int(nome.removeprefix("cotacoes_").removesuffix(".parquet"))
    except ValueError:
        return 0


def hidratar_parquets_do_storage(
    data_dir: Path | str | None = None,
    *,
    forcar: bool = False,
    bucket: str | None = None,
    max_anos: int | None = None,
) -> int:
    """Baixa os Parquets mais recentes `cotacoes_*.parquet` do Supabase Storage.

    Por padrão limita aos 2 anos mais recentes (ano atual + anterior), suficientes
    para qualquer janela móvel de 1 ano e para o snapshot de mercado (MM200),
    reduzindo tráfego de rede e consumo de memória no boot.
    """
    base_dir = diretorio_dados(data_dir)
    chave = str(base_dir.resolve())
    if not forcar and chave in _STORAGE_HIDRATADO_DIRS:
        return 0

    sb = get_supabase()
    if sb is None:
        return 0

    limite_anos = _max_anos_hidratacao(max_anos)

    with _STORAGE_LOCK:
        if not forcar and chave in _STORAGE_HIDRATADO_DIRS:
            return 0
        nome_bucket = bucket or _bucket_storage()
        baixados = 0
        try:
            itens = sb.storage.from_(nome_bucket).list() or []
            nomes = [
                nome
                for item in itens
                for nome in [item.get("name") if isinstance(item, dict) else getattr(item, "name", None)]
                if nome and nome.startswith("cotacoes_") and nome.endswith(".parquet")
            ]
            nomes.sort(key=_ano_de_nome_parquet, reverse=True)
            if limite_anos is not None:
                nomes = nomes[:limite_anos]

            base_dir.mkdir(parents=True, exist_ok=True)
            for nome in nomes:
                destino = base_dir / nome
                if destino.exists() and not forcar:
                    continue
                dados = sb.storage.from_(nome_bucket).download(nome)
                tmp = destino.with_name(f".{destino.name}.{os.getpid()}.tmp")
                try:
                    tmp.write_bytes(dados)
                    os.replace(tmp, destino)
                    baixados += 1
                except Exception:
                    if tmp.exists():
                        tmp.unlink(missing_ok=True)
                    raise
            if baixados > 0 or any(base_dir.glob("cotacoes_*.parquet")):
                _STORAGE_HIDRATADO_DIRS.add(chave)
            if baixados > 0:
                logger.info(
                    "Hidratados %d arquivo(s) COTAHIST mais recentes do Supabase Storage (%s).",
                    baixados,
                    nome_bucket,
                )
        except Exception as e:
            logger.warning("Falha ao hidratar Parquets do Supabase Storage (%s): %s", nome_bucket, e)
        return baixados


def salvar_cotacoes_ano(
    df_novo: pd.DataFrame,
    ano: int,
    data_dir: Path | str | None = None,
    sincronizar_storage: bool = True,
) -> int:
    """Mescla cotações novas no Parquet do ano, sem duplicatas, com escrita atômica."""
    base_dir = diretorio_dados(data_dir)
    destino = _arquivo_ano(ano, base_dir)
    novo = _normalizar_frame(df_novo)
    if not novo.empty:
        novo = novo[novo["data"].dt.year == ano]

    if destino.exists():
        existente = _normalizar_frame(pd.read_parquet(destino))
        combinado = pd.concat([existente, novo], ignore_index=True) if not novo.empty else existente
        combinado = (
            combinado.sort_values(["data", "ticker"])
            .drop_duplicates(["data", "ticker"], keep="last")
            .reset_index(drop=True)
        )
    else:
        combinado = novo

    if combinado.empty:
        return 0

    _gravar_parquet_atomico(combinado, destino)
    if sincronizar_storage:
        enviar_parquet_para_storage(destino)
    return len(combinado)


def _baixar_zip(url: str, timeout: int = TIMEOUT_DOWNLOAD) -> requests.Response:
    headers = {"User-Agent": "Mozilla/5.0 (compatible; options-signals-laboratorio/1.0)"}
    return requests.get(url, timeout=(15, timeout), headers=headers)


def _ler_zip_acoes_e_etfs(conteudo_zip: bytes) -> pd.DataFrame:
    """Lê um ZIP COTAHIST filtrando EXCLUSIVAMENTE ações brasileiras da B3 em bytes.

    Mantém apenas `TIPREG=01`, `TPMERC=010` (vista) e `CODBDI=02` (lote padrão),
    aplicando `cotahist.acoes(...)` para descartar BDRs, ETFs, FIIs, opções e recibos.
    """
    partes: list[pd.DataFrame] = []
    with zipfile.ZipFile(io.BytesIO(conteudo_zip)) as zf:
        for nome in zf.namelist():
            with zf.open(nome) as f:
                linhas_filtradas: list[str] = []
                total_tipo01 = 0
                for raw in f:
                    if not raw.startswith(b"01"):
                        continue
                    total_tipo01 += 1
                    if len(raw) >= 242 and raw[24:27] == b"010" and raw[10:12] == b"02":
                        linhas_filtradas.append(raw.decode("latin-1"))
                if linhas_filtradas:
                    partes.append(cotahist.acoes(cotahist.ler_linhas(linhas_filtradas)))
                elif total_tipo01 == 0:
                    raise cotahist.LayoutInvalido(
                        f"Arquivo '{nome}' sem registros tipo 01 de cotação COTAHIST."
                    )
    if not partes:
        return pd.DataFrame(columns=COLUNAS_PARQUET)
    return pd.concat(partes, ignore_index=True)


def baixar_e_salvar_ano(ano: int, data_dir: Path | str | None = None) -> int:
    """Baixa o COTAHIST anual da B3, filtra ações e ETFs e grava o Parquet do ano."""
    url = COTAHIST_ANUAL_URL.format(ano=ano)
    logger.info("Baixando COTAHIST anual %s de %s", ano, url)
    resp = _baixar_zip(url)
    if resp.status_code != 200:
        raise CotahistIndisponivelError(
            f"Falha ao baixar COTAHIST anual {ano}: HTTP {resp.status_code} ({url})"
        )
    logger.info(
        "COTAHIST %s baixado (%.1f MB); filtrando ações e ETFs...",
        ano,
        len(resp.content) / (1024 * 1024),
    )
    filtrado = _ler_zip_acoes_e_etfs(resp.content)
    total = salvar_cotacoes_ano(filtrado, ano, data_dir=data_dir)
    logger.info("COTAHIST %s salvo: %d linhas de ações/ETFs", ano, total)
    return total


def baixar_e_salvar_dia(dia: date, data_dir: Path | str | None = None) -> dict:
    """Baixa o COTAHIST diário da B3 e incorpora ao Parquet do ano.

    Regra de 404: só trata 404 como feriado quando a data está no calendário
    de dias sem pregão da B3; em dia útil normal, registra erro e lança exceção.
    """
    if eh_dia_sem_pregao(dia):
        logger.info("Data %s sem pregão na B3; download ignorado.", dia.isoformat())
        return {"status": "feriado", "data": dia.isoformat(), "linhas": 0}

    url = COTAHIST_DIARIO_URL.format(ddmmyyyy=dia.strftime("%d%m%Y"))
    resp = _baixar_zip(url)
    if resp.status_code == 404:
        msg = (
            f"COTAHIST diário ausente (HTTP 404) em dia útil de pregão {dia.isoformat()}: {url}. "
            "Verifique publicação tardia da B3 ou alteração de calendário."
        )
        logger.error(msg)
        raise CotahistIndisponivelError(msg)
    if resp.status_code != 200:
        msg = f"Erro HTTP {resp.status_code} ao baixar COTAHIST diário {dia.isoformat()}: {url}"
        logger.error(msg)
        raise CotahistIndisponivelError(msg)

    filtrado = _ler_zip_acoes_e_etfs(resp.content)
    linhas_dia = len(filtrado)
    salvar_cotacoes_ano(filtrado, dia.year, data_dir=data_dir)
    logger.info("COTAHIST diário %s salvo (%d registros).", dia.isoformat(), linhas_dia)
    return {"status": "ok", "data": dia.isoformat(), "linhas": linhas_dia}


def listar_arquivos_parquet(data_dir: Path | str | None = None, hidratar: bool = True) -> list[Path]:
    base_dir = diretorio_dados(data_dir)
    existentes = sorted(base_dir.glob("cotacoes_*.parquet")) if base_dir.exists() else []
    if not existentes and hidratar:
        hidratar_parquets_do_storage(data_dir=base_dir)
        existentes = sorted(base_dir.glob("cotacoes_*.parquet")) if base_dir.exists() else []
    return existentes


def carregar_cotacoes(
    inicio: str | date | pd.Timestamp | None = None,
    fim: str | date | pd.Timestamp | None = None,
    data_dir: Path | str | None = None,
    colunas: list[str] | None = None,
    tickers_permitidos: set[str] | None = None,
    apenas_acoes: bool = True,
) -> pd.DataFrame:
    """Lê os Parquets de cotações dentro da janela `[inicio, fim]`.

    Por padrão (`apenas_acoes=True`), exclui BDRs, ETFs, FIIs, opções e recibos,
    mantendo estritamente ações brasileiras da B3 (ON/PN e Units de ações).
    """
    cols_alvo = colunas or COLUNAS_PARQUET
    arquivos = listar_arquivos_parquet(data_dir)
    if not arquivos:
        return pd.DataFrame(columns=cols_alvo)

    ts_ini = pd.Timestamp(inicio).normalize() if inicio is not None else None
    ts_fim = pd.Timestamp(fim).normalize() if fim is not None else None

    selecionados: list[Path] = []
    for arq in arquivos:
        try:
            ano = int(arq.stem.split("_")[-1])
        except ValueError:
            selecionados.append(arq)
            continue
        if ts_ini is not None and ano < ts_ini.year:
            continue
        if ts_fim is not None and ano > ts_fim.year:
            continue
        selecionados.append(arq)

    if not selecionados:
        return pd.DataFrame(columns=cols_alvo)

    cols_leitura = None
    if colunas is not None:
        cols_leitura = list(colunas)
        if apenas_acoes and "isin" not in cols_leitura:
            cols_leitura.append("isin")

    partes: list[pd.DataFrame] = []
    for p in selecionados:
        chunk = pd.read_parquet(p, columns=cols_leitura) if cols_leitura else pd.read_parquet(p)
        if chunk.empty:
            continue
        if apenas_acoes:
            chunk = cotahist.filtrar_apenas_acoes(chunk)
            if chunk.empty:
                continue
        if tickers_permitidos is not None and "ticker" in chunk.columns:
            chunk = chunk[chunk["ticker"].isin(tickers_permitidos)]
            if chunk.empty:
                continue
        if "data" in chunk.columns:
            chunk["data"] = pd.to_datetime(chunk["data"]).dt.normalize()
            if ts_ini is not None:
                chunk = chunk[chunk["data"] >= ts_ini]
            if ts_fim is not None:
                chunk = chunk[chunk["data"] <= ts_fim]
            if chunk.empty:
                continue
        if colunas is not None:
            chunk = chunk[[c for c in colunas if c in chunk.columns]]
        partes.append(chunk)

    if not partes:
        return pd.DataFrame(columns=cols_alvo)

    df = pd.concat(partes, ignore_index=True)
    partes.clear()
    if "data" in df.columns and "ticker" in df.columns:
        df = df.sort_values(["data", "ticker"]).drop_duplicates(["data", "ticker"], keep="last")
    return df.reset_index(drop=True)


def status_base(data_dir: Path | str | None = None, apenas_acoes: bool = True) -> dict:
    """Resumo rápido dos dados carregados (contabilizando apenas ações da B3)."""
    arquivos = listar_arquivos_parquet(data_dir)
    if not arquivos:
        return {
            "primeiro_pregao": None,
            "ultimo_pregao": None,
            "acoes": 0,
            "anos": [],
        }

    datas_min: list[pd.Timestamp] = []
    datas_max: list[pd.Timestamp] = []
    tickers: set[str] = set()
    anos: list[int] = []

    for arq in arquivos:
        try:
            ano = int(arq.stem.split("_")[-1])
            anos.append(ano)
        except ValueError:
            pass
        parcial = pd.read_parquet(arq, columns=["data", "ticker", "isin"])
        if parcial.empty:
            continue
        if apenas_acoes:
            parcial = cotahist.filtrar_apenas_acoes(parcial)
            if parcial.empty:
                continue
        dt = pd.to_datetime(parcial["data"])
        datas_min.append(dt.min())
        datas_max.append(dt.max())
        tickers.update(parcial["ticker"].dropna().astype(str).unique().tolist())

    if not datas_min:
        return {
            "primeiro_pregao": None,
            "ultimo_pregao": None,
            "acoes": 0,
            "anos": sorted(anos),
        }

    return {
        "primeiro_pregao": min(datas_min).date().isoformat(),
        "ultimo_pregao": max(datas_max).date().isoformat(),
        "acoes": len(tickers),
        "anos": sorted(anos),
    }


def carregar_base(
    inicio: str | date | pd.Timestamp | None = None,
    fim: str | date | pd.Timestamp | None = None,
    eventos: pd.DataFrame | None = None,
    cdi_diario: pd.Series | None = None,
    tickers_excluir: set[str] | None = None,
    data_dir: Path | str | None = None,
    financeiro_pico_min: float | None = None,
    tickers_preservar: set[str] | None = None,
) -> Base:
    """Carrega a `Base` pronta para o motor `backtest_acoes`.

    Tickers em `tickers_excluir` (ex.: em quarentena por evento suspeito não
    resolvido) são removidos antes da construção da base. Quando `financeiro_pico_min`
    é definido sobre um universo grande (> 250 ativos), descarta papéis sem liquidez
    relevante antes do pivot para reduzir o pico de RAM (~4x menos memória).
    """
    tickers_permitidos: set[str] | None = None
    if financeiro_pico_min is not None and financeiro_pico_min > 0:
        # Varredura leve (apenas data, ticker, financeiro) para descartar ações sem liquidez ANTES de carregar OHLCV
        resumo_liq = carregar_cotacoes(
            inicio=inicio,
            fim=fim,
            data_dir=data_dir,
            colunas=["data", "ticker", "financeiro"],
        )
        if not resumo_liq.empty and resumo_liq["ticker"].nunique() > 250:
            preservar = {t.upper() for t in (tickers_preservar or set()) if t}
            dias_liq = resumo_liq.loc[
                resumo_liq["financeiro"] >= financeiro_pico_min, "ticker"
            ].value_counts()
            tickers_permitidos = set(dias_liq[dias_liq >= 20].index.tolist()) | preservar
        del resumo_liq

    cols_base = ["data", "ticker", "abertura", "maxima", "minima", "fechamento", "quantidade", "financeiro"]
    cot = carregar_cotacoes(
        inicio=inicio,
        fim=fim,
        data_dir=data_dir,
        colunas=cols_base,
        tickers_permitidos=tickers_permitidos,
    )
    if cot.empty:
        raise FileNotFoundError(
            "Nenhuma cotação COTAHIST encontrada. Execute a carga inicial em "
            "`python -m backend.services.cotacoes_store --anos 5`."
        )

    if tickers_excluir:
        cot = cot[~cot["ticker"].isin(tickers_excluir)]
        if cot.empty:
            raise ValueError("Nenhum ticker restante após exclusão dos ativos em quarentena.")

    if cdi_diario is None:
        cdi_diario = get_cdi_diario(cot["data"].min(), cot["data"].max())

    kw: dict = {"cdi_diario": cdi_diario}
    if eventos is not None and not eventos.empty:
        ev = eventos[["ticker", "data_ex", "tipo", "valor"]].copy()
        ev["data_ex"] = pd.to_datetime(ev["data_ex"])
        d_min = cot["data"].min()
        d_max = cot["data"].max()
        tickers_presentes = set(cot["ticker"].unique().tolist())
        ev = ev[
            (ev["data_ex"] > d_min)
            & (ev["data_ex"] <= d_max)
            & (ev["ticker"].isin(tickers_presentes))
        ].reset_index(drop=True)
        kw["eventos"] = ev

    base = Base.de_cotacoes(cot, **kw)
    del cot
    return base


def _cli() -> None:
    parser = argparse.ArgumentParser(description="Carga histórica e diária do COTAHIST da B3 (Parquet).")
    parser.add_argument("--anos", type=int, help="Baixar os últimos N anos completos (incluindo o ano atual).")
    parser.add_argument("--ano", type=int, help="Baixar um ano específico (ex.: 2025).")
    parser.add_argument("--dia", type=str, help="Baixar um pregão específico (YYYY-MM-DD).")
    parser.add_argument("--enviar-storage", action="store_true", help="Envia Parquets locais para Supabase Storage.")
    parser.add_argument("--data-dir", type=str, default=None, help="Diretório de saída dos Parquets.")
    args = parser.parse_args()

    from dotenv import load_dotenv

    load_dotenv(".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    if args.enviar_storage:
        for arq in listar_arquivos_parquet(data_dir=args.data_dir, hidratar=False):
            ok = enviar_parquet_para_storage(arq)
            print(f"{arq.name}: {'OK' if ok else 'FALHOU'}")
        return

    if args.dia:
        res = baixar_e_salvar_dia(date.fromisoformat(args.dia), data_dir=args.data_dir)
        print(res)
        return

    if args.ano:
        n = baixar_e_salvar_ano(args.ano, data_dir=args.data_dir)
        print(f"Ano {args.ano}: {n} registros salvos.")
        return

    if args.anos:
        hoje = date.today()
        inicio_ano = hoje.year - args.anos + 1
        for ano in range(inicio_ano, hoje.year + 1):
            try:
                n = baixar_e_salvar_ano(ano, data_dir=args.data_dir)
                print(f"Ano {ano}: {n} registros salvos.")
            except Exception as e:
                logger.error("Erro no ano %s: %s", ano, e)
        return

    print(status_base(data_dir=args.data_dir))


if __name__ == "__main__":
    _cli()
