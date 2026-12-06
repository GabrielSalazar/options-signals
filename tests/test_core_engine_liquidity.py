"""Teste de integração: core_engine consulta option_liquidity e aplica vetos shadow."""
from datetime import date
from unittest.mock import MagicMock

import pandas as pd

import backend.services.core_engine as ce
from backend.domain.scoring import avaliar_filtro_liquidez_shadow
from backend.services.core_engine import obter_option_liquidity


def _mock_supabase_liquidity(rows):
    """Mock da cadeia select/eq/lte/gte/order/limit/execute de option_liquidity."""
    mock_supabase = MagicMock()
    (mock_supabase.table.return_value
     .select.return_value
     .eq.return_value
     .lte.return_value
     .gte.return_value
     .order.return_value
     .limit.return_value
     .execute.return_value) = MagicMock(data=rows)
    return mock_supabase


def test_obter_option_liquidity_sucesso(monkeypatch):
    """Consulta retorna a linha mais recente <= data (dado do pregão anterior)."""
    mock_supabase = _mock_supabase_liquidity(
        [{"oi": 5000, "bid": 1.43, "ask": 1.55, "spread_pct": 8.4,
          "vxbr": 18.5, "evento_label": None}]
    )
    monkeypatch.setattr(ce, "get_supabase", lambda: mock_supabase)

    resultado = obter_option_liquidity("PETR", date(2026, 7, 2))

    assert resultado["oi"] == 5000
    assert resultado["spread_pct"] == 8.4
    assert resultado["vxbr"] == 18.5


def test_obter_option_liquidity_sem_linhas_retorna_none(monkeypatch):
    """Sem linha na janela de max_idade_dias retorna None (desconhecido)."""
    mock_supabase = _mock_supabase_liquidity([])
    monkeypatch.setattr(ce, "get_supabase", lambda: mock_supabase)

    assert obter_option_liquidity("PETR", date(2026, 7, 2)) is None


def test_obter_option_liquidity_indisponivel(monkeypatch):
    """Consulta com erro (Supabase fora) retorna None."""
    mock_supabase = MagicMock()
    mock_supabase.table.side_effect = Exception("Not found")
    monkeypatch.setattr(ce, "get_supabase", lambda: mock_supabase)

    assert obter_option_liquidity("PETR", date(2026, 7, 2)) is None

    # Sem cliente Supabase configurado também retorna None (fail-safe)
    monkeypatch.setattr(ce, "get_supabase", lambda: None)
    assert obter_option_liquidity("PETR", date(2026, 7, 2)) is None


def test_avaliar_filtro_liquidez_shadow_normal():
    """Liquidez viável retorna 'normal'."""
    resultado = avaliar_filtro_liquidez_shadow(oi=5000, spread_pct=8.4, vxbr=18.5,
                                               evento_label=None, score=10)

    assert resultado["decisao"] == "normal"
    assert resultado["motivo"] == "execução viável"
    assert resultado["modo"] == "shadow"


def test_avaliar_filtro_liquidez_shadow_oi_baixo():
    """OI < 500 gera atenção."""
    resultado = avaliar_filtro_liquidez_shadow(oi=300, spread_pct=8.4, vxbr=18.5,
                                               evento_label=None, score=10)

    assert resultado["decisao"] == "atencao"
    assert "OI baixo" in resultado["motivo"]


def test_avaliar_filtro_liquidez_shadow_spread_alto():
    """Spread > 15% bloqueia."""
    resultado = avaliar_filtro_liquidez_shadow(oi=5000, spread_pct=16.0, vxbr=18.5,
                                               evento_label=None, score=10)

    assert resultado["decisao"] == "bloquear"
    assert "spread inviável" in resultado["motivo"]


def test_avaliar_filtro_liquidez_shadow_vxbr_elevado():
    """VXBR > 30 gera atenção."""
    resultado = avaliar_filtro_liquidez_shadow(oi=5000, spread_pct=8.4, vxbr=32.0,
                                               evento_label=None, score=10)

    assert resultado["decisao"] == "atencao"
    assert "VXBR elevado" in resultado["motivo"]


def test_avaliar_filtro_liquidez_shadow_evento():
    """Evento no DTE gera atenção."""
    resultado = avaliar_filtro_liquidez_shadow(oi=5000, spread_pct=8.4, vxbr=18.5,
                                               evento_label="COPOM", score=10)

    assert resultado["decisao"] == "atencao"
    assert "evento COPOM" in resultado["motivo"]


def _estrutura_minima(**extra) -> dict:
    """Estrutura no formato que _montar_estrutura_opcao + analisar_ativo produzem."""
    base = {
        "ticker_opcao": "PETRA30", "strike_ref": 30.0, "dist_otm": 0.05, "hv_20d": 0.30,
        "iv_mercado": None, "iv_impl": 0.30, "iv_source": "hv", "dte": 20,
        "mes_v": 1, "ano_v": 2027, "premio_est": 1.0, "preco_tela": None,
        "entrada_min": 0.95, "entrada_max": 1.05, "alvo1": 1.5, "alvo2": 2.0,
        "alvo_final": 3.0, "stop": 0.57, "book_until": "12/12",
        "greeks": {"delta": 0.4}, "rr_alvo1": 1, "rr_alvo2": 2, "rr_final": 3,
        "preco_base_calculo": 1.0,
    }
    return {**base, **extra}


def test_montar_sinal_propaga_campos_de_liquidez(monkeypatch):
    """Regressão: os campos de executabilidade da estrutura precisam chegar ao sinal,
    senão persist_signals/SignalCard/Telegram recebem None."""
    monkeypatch.setitem(ce.CONFIG, "scoring_mode", "classico")
    estrutura = _estrutura_minima(
        oi=1234, bid=0.90, ask=1.10, spread_pct=20.0, vxbr=25.0, evento_label="COPOM",
        filtro_liquidez_decisao="bloquear", filtro_liquidez_motivo="spread inviável 20.0%",
    )
    linha = pd.Series({"vol_media_20": 1.0})

    sinal = ce._montar_sinal("PETR4", "Petrobras", "CALL", "COMPRA DE CALL", "🟢", 6, [],
                             30.0, linha, linha, 50.0, 50.0, 1.0, estrutura, False)

    assert sinal["oi"] == 1234
    assert sinal["bid"] == 0.90
    assert sinal["ask"] == 1.10
    assert sinal["spread_pct"] == 20.0
    assert sinal["vxbr"] == 25.0
    assert sinal["evento_label"] == "COPOM"
    assert sinal["filtro_liquidez_decisao"] == "bloquear"
    assert sinal["filtro_liquidez_motivo"] == "spread inviável 20.0%"


def test_montar_sinal_sem_dados_de_liquidez_devolve_none(monkeypatch):
    """Backtest/fail-safe: estrutura sem as chaves de liquidez gera None, sem KeyError."""
    monkeypatch.setitem(ce.CONFIG, "scoring_mode", "classico")
    linha = pd.Series({"vol_media_20": 1.0})

    sinal = ce._montar_sinal("PETR4", "Petrobras", "CALL", "COMPRA DE CALL", "🟢", 6, [],
                             30.0, linha, linha, 50.0, 50.0, 1.0, _estrutura_minima(), False)

    assert sinal["oi"] is None
    assert sinal["spread_pct"] is None
    assert sinal["filtro_liquidez_decisao"] is None


# ── Engine: sem dado de liquidez o sinal NÃO carrega decisão "normal" (P-M1) ──

def _prepara_producao(monkeypatch, liquidez, evento=None):
    """analisar_ativo no caminho de produção (df_provided=None), com cooldown,
    registro de sinal e consultas de liquidez/evento mockados."""
    from tests.test_core_engine import _make_df, _relax_and_mock

    _relax_and_mock(monkeypatch)
    df = _make_df(0)
    monkeypatch.setattr(ce, "_carregar_ohlcv", lambda *a, **k: df)
    monkeypatch.setattr(ce, "is_reentrada_valida", lambda *a, **k: True)
    monkeypatch.setattr(ce, "registrar_sinal", lambda *a, **k: None)
    monkeypatch.setattr(ce, "obter_option_liquidity", lambda *a, **k: liquidez)
    monkeypatch.setattr(ce, "obter_evento_na_data", lambda *a, **k: evento)


def test_analisar_ativo_sem_dado_de_liquidez_nao_grava_decisao_normal(monkeypatch):
    _prepara_producao(monkeypatch, liquidez=None, evento=None)

    s = ce.analisar_ativo("TESTE3", "Teste SA")

    assert s is not None
    assert s["oi"] is None and s["spread_pct"] is None
    assert s["vxbr"] is None and s["evento_label"] is None
    assert s["filtro_liquidez_decisao"] is None
    assert s["filtro_liquidez_motivo"] is None


def test_analisar_ativo_sem_dado_de_liquidez_verbose_nao_quebra(monkeypatch):
    _prepara_producao(monkeypatch, liquidez=None, evento=None)

    s = ce.analisar_ativo("TESTE3", "Teste SA", verbose=True)

    assert s is not None
    assert s["filtro_liquidez_decisao"] is None


def test_analisar_ativo_com_liquidez_parcial_continua_avaliando(monkeypatch):
    _prepara_producao(monkeypatch, liquidez={"oi": 5000}, evento=None)

    s = ce.analisar_ativo("TESTE3", "Teste SA")

    assert s is not None
    assert s["oi"] == 5000
    assert s["filtro_liquidez_decisao"] == "normal"
    assert s["filtro_liquidez_motivo"] == "execução viável"


def test_analisar_ativo_evento_sem_liquidez_continua_avaliando_atencao(monkeypatch):
    """Só o calendário de eventos conhece algo → ainda é dado: avalia 'atencao'."""
    _prepara_producao(monkeypatch, liquidez=None, evento="COPOM")

    s = ce.analisar_ativo("TESTE3", "Teste SA")

    assert s is not None
    assert s["filtro_liquidez_decisao"] == "atencao"
    assert "COPOM" in s["filtro_liquidez_motivo"]
