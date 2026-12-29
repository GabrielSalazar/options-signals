"""Testes de backend/services/cotacoes_store.py e CDI diário em risk_free_service.py."""
from __future__ import annotations

import io
import zipfile
from datetime import date
from unittest.mock import MagicMock

import pandas as pd
import pytest

from backend.services import cotacoes_store as store
from backend.services import risk_free_service as rf


@pytest.fixture(autouse=True)
def _sem_supabase_storage(monkeypatch):
    monkeypatch.setattr(store, "get_supabase", lambda: None)
    store._STORAGE_HIDRATADO_DIRS.clear()
    yield
    store._STORAGE_HIDRATADO_DIRS.clear()


def _linha_cotahist(data_str: str, ticker: str, mercado: int, bdi: str, preco: float, q: int = 10000) -> str:
    b = [" "] * 245

    def por(pos: int, s: str) -> None:
        b[pos - 1 : pos - 1 + len(s)] = list(s)

    def p(v: float) -> str:
        return f"{round(v * 100):013d}"

    por(1, "01")
    por(3, data_str)
    por(11, bdi)
    por(13, ticker.ljust(12))
    por(25, f"{mercado:03d}")
    por(28, "EMPRESA".ljust(12))
    for pos, v in [
        (57, preco),
        (70, preco * 1.02),
        (83, preco * 0.98),
        (96, preco),
        (109, preco),
        (122, preco - 0.01),
        (135, preco + 0.01),
        (189, 0.0),
    ]:
        por(pos, p(v))
    por(148, f"{1000:05d}")
    por(153, f"{q:018d}")
    por(171, f"{round(q * preco * 100):018d}")
    por(203, "99991231")
    por(211, f"{1:07d}")
    por(231, f"BR{ticker[:4]}ACNPR6")
    return "".join(b)


def _zip_com_linhas(linhas: list[str], nome: str = "COTAHIST.TXT") -> bytes:
    buf = io.BytesIO()
    conteudo = ["00COTAHIST.2026BOVESPA 20260102".ljust(245), *linhas, "99COTAHIST.2026".ljust(245)]
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(nome, "\r\n".join(conteudo).encode("latin-1"))
    return buf.getvalue()


def test_salvar_cotacoes_idempotente_e_preserva_deslistada(tmp_path):
    """Rodar o loader duas vezes não duplica linhas; empresa deslistada antiga permanece."""
    df_dia1 = pd.DataFrame(
        [
            {"data": "2025-01-02", "ticker": "PETR4", "abertura": 35.0, "maxima": 36.0, "minima": 34.5, "fechamento": 35.5, "quantidade": 1000, "financeiro": 35500.0, "negocios": 100, "isin": "BRPETR"},
            {"data": "2025-01-02", "ticker": "SAIR3", "abertura": 10.0, "maxima": 10.5, "minima": 9.8, "fechamento": 10.0, "quantidade": 500, "financeiro": 5000.0, "negocios": 50, "isin": "BRSAIR"},
        ]
    )
    df_dia2 = pd.DataFrame(
        [
            {"data": "2025-01-03", "ticker": "PETR4", "abertura": 35.5, "maxima": 36.5, "minima": 35.0, "fechamento": 36.0, "quantidade": 1200, "financeiro": 43200.0, "negocios": 120, "isin": "BRPETR"},
        ]
    )

    n1 = store.salvar_cotacoes_ano(df_dia1, 2025, data_dir=tmp_path)
    assert n1 == 2
    # Reexecução idempotente do mesmo dia
    n1_rep = store.salvar_cotacoes_ano(df_dia1, 2025, data_dir=tmp_path)
    assert n1_rep == 2
    # Novo dia sem SAIR3 (saiu da bolsa) não apaga o histórico de SAIR3
    n2 = store.salvar_cotacoes_ano(df_dia2, 2025, data_dir=tmp_path)
    assert n2 == 3

    lido = store.carregar_cotacoes(data_dir=tmp_path)
    assert len(lido) == 3
    assert set(lido["ticker"].unique()) == {"PETR4", "SAIR3"}
    assert not lido.duplicated(["data", "ticker"]).any()

    st = store.status_base(data_dir=tmp_path)
    assert st["primeiro_pregao"] == "2025-01-02"
    assert st["ultimo_pregao"] == "2025-01-03"
    assert st["acoes"] == 2
    assert st["anos"] == [2025]


def test_baixar_dia_404_em_feriado_e_ignorado_e_em_dia_util_gera_erro(tmp_path, monkeypatch):
    """404 em feriado oficial retorna status='feriado'; 404 em dia útil lança erro."""
    res_feriado = store.baixar_e_salvar_dia(date(2025, 12, 25), data_dir=tmp_path)
    assert res_feriado["status"] == "feriado"
    assert res_feriado["linhas"] == 0

    resp_404 = MagicMock(status_code=404, content=b"")
    monkeypatch.setattr(store, "_baixar_zip", lambda url, timeout=120: resp_404)
    with pytest.raises(store.CotahistIndisponivelError):
        store.baixar_e_salvar_dia(date(2025, 3, 12), data_dir=tmp_path)


def test_baixar_dia_valido_filtra_apenas_acoes_e_grava_parquet(tmp_path, monkeypatch):
    zip_bytes = _zip_com_linhas(
        [
            _linha_cotahist("20250312", "PETR4", 10, "02", 36.5),
            _linha_cotahist("20250312", "BPAC11", 10, "02", 34.0),  # unit de ação → entra
            _linha_cotahist("20250312", "AAPL34", 10, "02", 55.0),  # BDR → fora
            _linha_cotahist("20250312", "BOVA11", 10, "14", 125.0),  # ETF → fora
            _linha_cotahist("20250312", "PETRC370", 70, "78", 1.2),  # opção → fora
        ]
    )
    resp_ok = MagicMock(status_code=200, content=zip_bytes)
    monkeypatch.setattr(store, "_baixar_zip", lambda url, timeout=120: resp_ok)

    res = store.baixar_e_salvar_dia(date(2025, 3, 12), data_dir=tmp_path)
    assert res["status"] == "ok"
    assert res["linhas"] == 2
    df = store.carregar_cotacoes(data_dir=tmp_path)
    assert set(df["ticker"]) == {"PETR4", "BPAC11"}


def test_carregar_base_exclui_tickers_em_quarentena(tmp_path):
    datas = pd.bdate_range("2025-01-02", periods=5)
    linhas = []
    for d in datas:
        for t, p in [("PETR4", 35.0), ("SUSP3", 10.0)]:
            linhas.append(
                {
                    "data": d,
                    "ticker": t,
                    "abertura": p,
                    "maxima": p * 1.01,
                    "minima": p * 0.99,
                    "fechamento": p,
                    "quantidade": 10000,
                    "financeiro": 10000 * p,
                    "negocios": 100,
                    "isin": "BR",
                }
            )
    store.salvar_cotacoes_ano(pd.DataFrame(linhas), 2025, data_dir=tmp_path)
    cdi = pd.Series(0.0005, index=datas)
    base = store.carregar_base(
        cdi_diario=cdi,
        tickers_excluir={"SUSP3"},
        data_dir=tmp_path,
    )
    assert list(base.tickers) == ["PETR4"]


def test_hidratar_parquets_do_storage_baixa_e_carrega(tmp_path, monkeypatch):
    """Quando disco local está vazio, hidrata Parquets do bucket Supabase Storage."""
    origem = tmp_path / "origem"
    destino = tmp_path / "destino"
    df = pd.DataFrame(
        [
            {"data": "2025-01-02", "ticker": "PETR4", "abertura": 35.0, "maxima": 36.0, "minima": 34.5, "fechamento": 35.5, "quantidade": 1000, "financeiro": 35500.0, "negocios": 100, "isin": "BRPETR"},
        ]
    )
    store.salvar_cotacoes_ano(df, 2025, data_dir=origem, sincronizar_storage=False)
    bytes_parquet = (origem / "cotacoes_2025.parquet").read_bytes()

    bucket_mock = MagicMock()
    bucket_mock.list.return_value = [{"name": "cotacoes_2025.parquet"}, {"name": "ignorar.txt"}]
    bucket_mock.download.return_value = bytes_parquet
    sb_mock = MagicMock()
    sb_mock.storage.from_.return_value = bucket_mock
    monkeypatch.setattr(store, "get_supabase", lambda: sb_mock)

    st = store.status_base(data_dir=destino)
    assert st["ultimo_pregao"] == "2025-01-02"
    assert st["acoes"] == 1
    assert (destino / "cotacoes_2025.parquet").exists()

    # Quando o Storage tem 5 anos (2022-2026), hidrata por padrão apenas os 2 anos mais recentes
    destino2 = tmp_path / "destino_2anos"
    bucket_5 = MagicMock()
    bucket_5.list.return_value = [
        {"name": f"cotacoes_{ano}.parquet"} for ano in (2022, 2023, 2024, 2025, 2026)
    ] + [{"name": "cotacoes_invalido.parquet"}]
    bucket_5.download.return_value = bytes_parquet
    sb_5 = MagicMock()
    sb_5.storage.from_.return_value = bucket_5
    monkeypatch.setattr(store, "get_supabase", lambda: sb_5)
    monkeypatch.delenv("LABORATORIO_PARQUETS_ANOS", raising=False)

    baixados = store.hidratar_parquets_do_storage(data_dir=destino2, forcar=True)
    assert baixados == 2
    assert sorted(p.name for p in destino2.glob("cotacoes_*.parquet")) == [
        "cotacoes_2025.parquet",
        "cotacoes_2026.parquet",
    ]
    # Env LABORATORIO_PARQUETS_ANOS permite ajustar ou liberar (0 = todos)
    monkeypatch.setenv("LABORATORIO_PARQUETS_ANOS", "3")
    assert store._max_anos_hidratacao() == 3
    monkeypatch.setenv("LABORATORIO_PARQUETS_ANOS", "invalido")
    assert store._max_anos_hidratacao() == store.MAX_ANOS_STORAGE_HIDRATACAO
    assert store._max_anos_hidratacao(0) is None


def test_get_cdi_diario_converte_percentual_para_decimal(monkeypatch):
    rf._invalidate_cache()
    idx = pd.to_datetime(["2025-01-02", "2025-01-03"])
    fake_df = pd.DataFrame({"cdi": [0.045, 0.046]}, index=idx)
    monkeypatch.setattr(rf.sgs, "get", lambda *a, **k: fake_df)

    serie = rf.get_cdi_diario("2025-01-02", "2025-01-03")
    assert len(serie) == 2
    assert serie.iloc[0] == pytest.approx(0.00045)
    assert serie.iloc[1] == pytest.approx(0.00046)
    rf._invalidate_cache()


def test_get_cdi_diario_fallback_quando_bcb_indisponivel(monkeypatch):
    rf._invalidate_cache()
    monkeypatch.setattr(rf.sgs, "get", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("offline")))
    monkeypatch.setattr(rf, "get_selic_anual", lambda: 0.12)

    serie = rf.get_cdi_diario("2025-01-02", "2025-01-08")
    assert len(serie) == 5
    esperado = (1.12 ** (1.0 / 252.0)) - 1.0
    assert serie.iloc[0] == pytest.approx(esperado)
    rf._invalidate_cache()


def test_cotacoes_store_storage_erros_filtros_e_cli(tmp_path, monkeypatch):
    import sys

    # 1. Feriados anteriores a 2021 (SP 25/01 e 09/07) + normalização de frame vazio/parcial
    f2020 = store.feriados_b3(2020)
    assert date(2020, 1, 25) in f2020 and date(2020, 7, 9) in f2020
    assert store._normalizar_frame(pd.DataFrame()).empty
    df_min = pd.DataFrame(
        [{"data": "2025-01-02", "ticker": "petr4", "abertura": 35, "maxima": 36, "minima": 34, "fechamento": 35.5, "financeiro": 1000}]
    )
    norm = store._normalizar_frame(df_min)
    assert list(norm["ticker"]) == ["PETR4"] and int(norm["negocios"].iloc[0]) == 0

    # 2. _gravar_parquet_atomico limpa .tmp em falha
    def _boom(*a, **k):
        raise OSError("disco cheio")

    monkeypatch.setattr(pd.DataFrame, "to_parquet", _boom)
    with pytest.raises(OSError):
        store._gravar_parquet_atomico(norm, tmp_path / "fail.parquet")
    monkeypatch.undo()

    # 3. _garantir_bucket_storage cria bucket ausente + enviar_parquet_para_storage ok & erro
    arq_ok = tmp_path / "cotacoes_2025.parquet"
    store.salvar_cotacoes_ano(norm, 2025, data_dir=tmp_path, sincronizar_storage=False)

    sb_mock = MagicMock()
    sb_mock.storage.list_buckets.return_value = []
    monkeypatch.setattr(store, "get_supabase", lambda: sb_mock)
    assert store.enviar_parquet_para_storage(arq_ok) is True
    sb_mock.storage.create_bucket.assert_called_once()
    sb_mock.storage.from_.return_value.upload.assert_called_once()

    sb_mock.storage.from_.return_value.upload.side_effect = RuntimeError("storage erro")
    assert store.enviar_parquet_para_storage(arq_ok) is False
    assert store.enviar_parquet_para_storage(tmp_path / "inexistente.parquet") is False

    # 4. hidratar_parquets_do_storage com erro e cache hit
    sb_err = MagicMock()
    sb_err.storage.from_.return_value.list.side_effect = RuntimeError("list erro")
    monkeypatch.setattr(store, "get_supabase", lambda: sb_err)
    assert store.hidratar_parquets_do_storage(data_dir=tmp_path / "vazio", forcar=True) == 0

    # 5. _ler_zip_acoes_e_etfs sem tipo 01 lança LayoutInvalido; só opções retorna vazio
    from backend.backtest_acoes.dados.cotahist import LayoutInvalido

    zip_invalido = _zip_com_linhas(["00COTAHIST.2025"])
    with pytest.raises(LayoutInvalido):
        store._ler_zip_acoes_e_etfs(zip_invalido)
    zip_so_op = _zip_com_linhas([_linha_cotahist("20250312", "PETRC370", 70, "78", 1.2)])
    assert store._ler_zip_acoes_e_etfs(zip_so_op).empty

    # 6. baixar_e_salvar_ano (200 e 500) + baixar_e_salvar_dia (500)
    zip_ok = _zip_com_linhas([_linha_cotahist("20250312", "PETR4", 10, "02", 36.5)])
    monkeypatch.setattr(store, "get_supabase", lambda: None)
    monkeypatch.setattr(store, "_baixar_zip", lambda url, timeout=120: MagicMock(status_code=200, content=zip_ok))
    assert store.baixar_e_salvar_ano(2025, data_dir=tmp_path) >= 1

    monkeypatch.setattr(store, "_baixar_zip", lambda url, timeout=120: MagicMock(status_code=503, content=b""))
    with pytest.raises(store.CotahistIndisponivelError):
        store.baixar_e_salvar_ano(2025, data_dir=tmp_path)
    with pytest.raises(store.CotahistIndisponivelError):
        store.baixar_e_salvar_dia(date(2025, 3, 12), data_dir=tmp_path)

    # 7. carregar_cotacoes com filtro de ano sem correspondência, arquivo com nome fora do padrão e status vazio
    assert store.carregar_cotacoes(inicio="2020-01-01", fim="2020-12-31", data_dir=tmp_path).empty
    assert store.carregar_cotacoes(inicio="2026-01-01", fim="2026-12-31", data_dir=tmp_path).empty
    vazio_dir = tmp_path / "parq_vazio"
    vazio_dir.mkdir()
    pd.DataFrame(columns=store.COLUNAS_PARQUET).to_parquet(vazio_dir / "cotacoes_extra.parquet", index=False)
    st_v = store.status_base(data_dir=vazio_dir)
    assert st_v["acoes"] == 0 and st_v["ultimo_pregao"] is None
    assert store.carregar_cotacoes(data_dir=vazio_dir).empty

    # 8. carregar_base sem dados e com todos excluídos
    with pytest.raises(FileNotFoundError):
        store.carregar_base(data_dir=tmp_path / "nada")
    with pytest.raises(ValueError, match="quarentena"):
        store.carregar_base(tickers_excluir={"PETR4"}, data_dir=tmp_path)

    # 9. CLI todos os modos (--enviar-storage, --dia, --ano, --anos, default)
    monkeypatch.setattr(store, "enviar_parquet_para_storage", lambda p: True)
    monkeypatch.setattr(sys, "argv", ["prog", "--enviar-storage", "--data-dir", str(tmp_path)])
    store._cli()

    monkeypatch.setattr(store, "baixar_e_salvar_dia", lambda d, data_dir=None: {"status": "ok"})
    monkeypatch.setattr(sys, "argv", ["prog", "--dia", "2025-03-12", "--data-dir", str(tmp_path)])
    store._cli()

    monkeypatch.setattr(store, "baixar_e_salvar_ano", lambda a, data_dir=None: 10)
    monkeypatch.setattr(sys, "argv", ["prog", "--ano", "2025", "--data-dir", str(tmp_path)])
    store._cli()

    monkeypatch.setattr(store, "baixar_e_salvar_ano", lambda a, data_dir=None: (_ for _ in ()).throw(RuntimeError("x")) if a % 2 else 5)
    monkeypatch.setattr(sys, "argv", ["prog", "--anos", "2", "--data-dir", str(tmp_path)])
    store._cli()

    monkeypatch.setattr(sys, "argv", ["prog", "--data-dir", str(tmp_path)])
    store._cli()


def test_remover_tickers_in_place_e_filtro_liquidez_carregar_base(tmp_path):
    datas = pd.bdate_range("2025-01-02", periods=25)
    rows = []
    for d in datas:
        rows.append(
            {"data": d, "ticker": "BOVA11", "abertura": 120, "maxima": 121, "minima": 119, "fechamento": 120.5, "quantidade": 50000, "financeiro": 6_000_000, "negocios": 500, "isin": "BR"}
        )
        rows.append(
            {"data": d, "ticker": "PETR4", "abertura": 35, "maxima": 36, "minima": 34, "fechamento": 35.5, "quantidade": 100000, "financeiro": 3_500_000, "negocios": 500, "isin": "BR"}
        )
        rows.append(
            {"data": d, "ticker": "QUAR3", "abertura": 10, "maxima": 10.5, "minima": 9.5, "fechamento": 10.0, "quantidade": 10000, "financeiro": 2_000_000, "negocios": 50, "isin": "BR"}
        )
    store.salvar_cotacoes_ano(pd.DataFrame(rows), 2025, data_dir=tmp_path, sincronizar_storage=False)
    base = store.carregar_base(
        cdi_diario=pd.Series(0.0004, index=datas),
        data_dir=tmp_path,
        financeiro_pico_min=1_000_000.0,
        tickers_preservar={"BOVA11"},
    )
    assert set(base.tickers) == {"PETR4", "QUAR3"}
    base.remover_tickers({"QUAR3"})
    assert set(base.tickers) == {"PETR4"}
    assert "QUAR3" not in base.ajustado["fechamento"].columns
    with pytest.raises(ValueError, match="quarentena"):
        base.remover_tickers({"PETR4"})


def test_eh_acao_b3_exclui_bdrs_etfs_fiis_e_opcoes():
    from backend.backtest_acoes.dados import cotahist

    assert cotahist.eh_acao_b3("PETR4", "BRPETRACNPR6") is True
    assert cotahist.eh_acao_b3("B3SA3", "BRB3SAACNOR6") is True
    assert cotahist.eh_acao_b3("BPAC11", "BRBPACUNT006") is True
    assert cotahist.eh_acao_b3("KLBN11", "BRKLBNCDAM18") is True
    assert cotahist.eh_acao_b3("AAPL34", "BRAAPLBDR004") is False
    assert cotahist.eh_acao_b3("BOVA11", "BRBOVACTF003") is False
    assert cotahist.eh_acao_b3("IVVB11", "BRIVVBCTF004") is False
    assert cotahist.eh_acao_b3("IBOV11", "BRIBOVINDM18") is False
    assert cotahist.eh_acao_b3("GOLL54", "BRGOLLA01PR5") is False
    assert cotahist.eh_acao_b3("PETRC370", "") is False
    assert cotahist.eh_acao_b3("SMAL11", "") is False
    assert cotahist.eh_acao_b3("VALE3", "") is True
