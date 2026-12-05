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
    assert "spread 8.0% acima de 5.0%" in resultado["CONSERVADOR"]["motivos"]
    assert resultado["MODERADO"]["elegivel"] is True
    assert resultado["AGRESSIVO"]["elegivel"] is True


def test_spread_20pct_reprova_todos_os_perfis():
    resultado = avaliar_perfis_risco(_sinal(spread_pct=20.0))
    assert [a["elegivel"] for a in resultado.values()] == [False, False, False]
    assert "spread 20.0% acima de 15.0%" in resultado["AGRESSIVO"]["motivos"]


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
