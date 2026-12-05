"""Perfis de risco do scanner (Etapa 1) — regras puras sobre o dict do sinal."""
import copy

import pytest

from backend.domain.risk_profiles import PERFIS_RISCO, avaliar_perfil, avaliar_perfis_risco


def _sinal(**over) -> dict:
    """Sinal que passa em todos os perfis; cada teste altera só o que importa."""
    base = {
        "ticker": "PETR4", "tipo_sinal": "CALL", "dte": 20,
        "greeks": {"delta": 0.35}, "preco_tela": 1.20,
        "spread_pct": 3.0, "oi": 20000, "vxbr": 20.0, "evento_label": None,
    }
    return {**base, **over}


def test_avaliar_perfis_risco_retorna_os_tres_perfis():
    resultado = avaliar_perfis_risco(_sinal())
    assert set(resultado) == {"CONSERVADOR", "MODERADO", "AGRESSIVO"}
    assert set(resultado) == set(PERFIS_RISCO)


def test_sinal_liquido_passa_em_todos_os_perfis_sem_ressalvas():
    for avaliacao in avaliar_perfis_risco(_sinal()).values():
        assert avaliacao == {"elegivel": True, "motivos": [], "ressalvas": []}


def test_spread_8pct_reprova_conservador_e_passa_moderado():
    resultado = avaliar_perfis_risco(_sinal(spread_pct=8.0))
    assert resultado["CONSERVADOR"]["elegivel"] is False
    assert "spread 8% acima de 5%" in resultado["CONSERVADOR"]["motivos"]
    assert resultado["MODERADO"]["elegivel"] is True
    assert resultado["AGRESSIVO"]["elegivel"] is True


def test_spread_20pct_reprova_todos_os_perfis():
    resultado = avaliar_perfis_risco(_sinal(spread_pct=20.0))
    assert [a["elegivel"] for a in resultado.values()] == [False, False, False]
    assert "spread 20% acima de 15%" in resultado["AGRESSIVO"]["motivos"]


def test_oi_800_reprova_conservador_e_moderado_e_passa_agressivo():
    resultado = avaliar_perfis_risco(_sinal(oi=800))
    assert "OI 800 abaixo de 5000" in resultado["CONSERVADOR"]["motivos"]
    assert "OI 800 abaixo de 1000" in resultado["MODERADO"]["motivos"]
    assert resultado["AGRESSIVO"]["elegivel"] is True


def test_liquidez_desconhecida_reprova_conservador_e_vira_ressalva_nos_demais():
    resultado = avaliar_perfis_risco(_sinal(spread_pct=None, oi=None))
    texto = "liquidez desconhecida (sem spread e OI)"
    assert resultado["CONSERVADOR"]["motivos"] == [texto]
    assert resultado["MODERADO"] == {"elegivel": True, "motivos": [], "ressalvas": [texto]}
    assert resultado["AGRESSIVO"]["ressalvas"] == [texto]


def test_so_oi_ausente_cita_apenas_oi():
    resultado = avaliar_perfil(_sinal(oi=None), "MODERADO")
    assert resultado["ressalvas"] == ["liquidez desconhecida (sem OI)"]


def test_perfil_desconhecido_levanta_erro():
    with pytest.raises(ValueError, match="perfil desconhecido: TURBO"):
        avaliar_perfil(_sinal(), "TURBO")


def test_nao_altera_o_sinal_de_entrada():
    sinal = _sinal(spread_pct=None, oi=None)
    copia = copy.deepcopy(sinal)
    avaliar_perfis_risco(sinal)
    assert sinal == copia


def test_dte_7_reprova_conservador_e_passa_moderado():
    resultado = avaliar_perfis_risco(_sinal(dte=7))
    assert "DTE 7 fora de 10 a 45" in resultado["CONSERVADOR"]["motivos"]
    assert resultado["MODERADO"]["elegivel"] is True


def test_delta_020_reprova_conservador_e_passa_moderado():
    resultado = avaliar_perfis_risco(_sinal(greeks={"delta": 0.20}))
    assert "|delta| 0.2 fora de 0.25 a 0.5" in resultado["CONSERVADOR"]["motivos"]
    assert resultado["MODERADO"]["elegivel"] is True


def test_delta_de_put_usa_valor_absoluto():
    resultado = avaliar_perfis_risco(_sinal(tipo_sinal="PUT", greeks={"delta": -0.35}))
    assert all(a["elegivel"] for a in resultado.values())


def test_delta_ausente_vira_ressalva_sem_reprovar():
    resultado = avaliar_perfis_risco(_sinal(greeks=None))
    for avaliacao in resultado.values():
        assert avaliacao["elegivel"] is True
        assert "delta ausente" in avaliacao["ressalvas"]


def test_sem_cotacao_real_reprova_so_conservador():
    resultado = avaliar_perfis_risco(_sinal(preco_tela=None))
    texto = "sem cotação real da opção (prêmio estimado)"
    assert resultado["CONSERVADOR"]["motivos"] == [texto]
    assert resultado["MODERADO"]["ressalvas"] == [texto]
    assert resultado["AGRESSIVO"]["elegivel"] is True


def test_evento_reprova_conservador_e_vira_ressalva_nos_demais():
    resultado = avaliar_perfis_risco(_sinal(evento_label="COPOM"))
    assert resultado["CONSERVADOR"]["motivos"] == ["evento COPOM"]
    assert resultado["MODERADO"] == {"elegivel": True, "motivos": [], "ressalvas": ["evento COPOM"]}


def test_vxbr_35_reprova_conservador_e_vira_ressalva_nos_demais():
    resultado = avaliar_perfis_risco(_sinal(vxbr=35.0))
    assert resultado["CONSERVADOR"]["motivos"] == ["VXBR 35 acima de 30"]
    assert resultado["AGRESSIVO"]["ressalvas"] == ["VXBR 35 acima de 30"]


def test_varios_motivos_sao_todos_listados():
    resultado = avaliar_perfil(_sinal(spread_pct=8.0, dte=7, evento_label="COPOM"), "CONSERVADOR")
    assert resultado["motivos"] == [
        "spread 8% acima de 5%",
        "DTE 7 fora de 10 a 45",
        "evento COPOM",
    ]


def test_valor_no_limite_passa_e_mensagem_nao_arredonda_para_o_limite():
    no_limite = avaliar_perfil(_sinal(spread_pct=5.0, oi=5000, greeks={"delta": 0.25}), "CONSERVADOR")
    assert no_limite["elegivel"] is True

    logo_acima = avaliar_perfil(_sinal(spread_pct=5.04, greeks={"delta": 0.2496}), "CONSERVADOR")
    assert logo_acima["motivos"] == [
        "spread 5.04% acima de 5%",
        "|delta| 0.2496 fora de 0.25 a 0.5",
    ]


def test_moneyness_itm_e_atm_calibram_faixa_de_delta():
    # Delta 0.72 reprovaria no conservador OTM (0.25-0.50), mas passa em ITM (0.65-0.82)
    itm_ok = avaliar_perfis_risco(_sinal(moneyness="ITM", greeks={"delta": 0.72}))
    assert all(a["elegivel"] for a in itm_ok.values())

    # Delta 0.62 em ITM reprova conservador (0.65-0.82) e passa moderado (0.60-0.88)
    itm_mod = avaliar_perfis_risco(_sinal(moneyness="ITM", greeks={"delta": 0.62}))
    assert itm_mod["CONSERVADOR"]["elegivel"] is False
    assert "|delta| 0.62 fora de 0.65 a 0.82" in itm_mod["CONSERVADOR"]["motivos"]
    assert itm_mod["MODERADO"]["elegivel"] is True

    # Delta 0.52 em ATM passa todos os perfis
    atm_ok = avaliar_perfis_risco(_sinal(moneyness="ATM", greeks={"delta": 0.52}))
    assert all(a["elegivel"] for a in atm_ok.values())

    # Delta 0.42 em ATM reprova conservador (0.45-0.58) e passa moderado (0.40-0.62)
    atm_mod = avaliar_perfis_risco(_sinal(moneyness="ATM", greeks={"delta": 0.42}))
    assert atm_mod["CONSERVADOR"]["elegivel"] is False
    assert "|delta| 0.42 fora de 0.45 a 0.58" in atm_mod["CONSERVADOR"]["motivos"]
    assert atm_mod["MODERADO"]["elegivel"] is True
