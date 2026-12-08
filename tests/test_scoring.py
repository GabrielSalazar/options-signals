"""
Testes unitários para o módulo scoring.py — score ponderado de sinais.

Cobre:
  - Score perfeito (todos os indicadores favoráveis)
  - Score mínimo (tudo contra)
  - Componentes individuais (preço, DTE, delta, tendência, MACD, RSI, etc.)
  - Limite do score em [0, 100]
  - Sinal passando ou não com base no limiar
"""
import inspect
import re

from backend.domain.scoring import (
    GATILHOS,
    avaliar_filtro_iv,
    avaliar_filtro_liquidez_shadow,
    calcular_classe_v2,
    calcular_familias,
    classificar_setup,
    divergencia_premio_pct,
    parametros_setup_shadow,
    score_ponderado,
    sizing_sugerido_pct,
)
from backend.services import core_engine


def _make_row(**overrides):
    """Cria um dict simulando uma linha de indicadores (último candle)."""
    defaults = {
        "Close": 100.0,
        "Volume": 5_000_000,
        "stoch_k": 50.0,
        "stoch_d": 50.0,
        "rsi": 50.0,
        "ema9": 100.0,
        "ema21": 99.0,
        "ema200": 95.0,
        "macd_diff": 0.5,
        "atr": 2.0,
        "bb_lower": 96.0,
        "bb_upper": 104.0,
        "bb_mid": 100.0,
        "bb_pct": 0.5,
        "bb_width": 0.08,
        "vol_ratio": 1.0,
        "vol_media_20": 5_000_000,
        "suporte_20": 95.0,
        "resistencia_20": 105.0,
        "trend_up": 3,
        "trend_down": 0,
        "adx": 30.0,
        "williams_r": -50.0,
        "cci": 0.0,
    }
    defaults.update(overrides)

    class Row:
        def __init__(self, d):
            self._d = d
        def get(self, key, default=None):
            return self._d.get(key, default)
        def __getitem__(self, key):
            return self._d[key]

    return Row(defaults)


class TestScorePonderadoCall:
    """Testes do score ponderado para CALL."""

    def _call_score(self, last_kw=None, prev_kw=None, price=1.00, dte=30, greeks=None):
        last = _make_row(**(last_kw or {}))
        prev = _make_row(**(prev_kw or {}))
        greeks = greeks or {"delta": 0.30}
        return score_ponderado(last, prev, price, dte, greeks, "CALL")

    def test_score_returns_dict_with_keys(self):
        result = self._call_score()
        assert "score" in result
        assert "signal" in result
        assert "reasons" in result
        assert isinstance(result["reasons"], list)

    def test_score_capped_at_100(self):
        """Score nunca deve ultrapassar 100."""
        result = self._call_score()
        assert result["score"] <= 100

    def test_score_non_negative(self):
        result = self._call_score()
        assert result["score"] >= 0

    def test_price_in_range_gives_12(self):
        """Preço na faixa [0.10, 3.00] → +12 pontos."""
        result = self._call_score(price=1.50)
        assert any("Preço" in r and "✅" in r for r in result["reasons"])

    def test_price_out_of_range(self):
        """Preço fora da faixa → 0 pontos para preço."""
        result = self._call_score(price=10.00)
        assert any("Preço fora" in r for r in result["reasons"])

    def test_dte_in_range_gives_8(self):
        """DTE entre 10 e 60 → +8 pontos."""
        result = self._call_score(dte=30)
        assert any("Vencimento" in r and "✅" in r for r in result["reasons"])

    def test_dte_out_of_range(self):
        result = self._call_score(dte=90)
        assert any("DTE fora" in r for r in result["reasons"])

    def test_delta_otm_ideal(self):
        """Delta |0.30| na faixa [0.15, 0.45] → +10."""
        result = self._call_score(greeks={"delta": 0.30})
        assert any("Delta" in r and "OTM ideal" in r for r in result["reasons"])

    def test_delta_too_otm(self):
        result = self._call_score(greeks={"delta": 0.04})
        assert any("muito OTM" in r for r in result["reasons"])

    def test_strong_trend_gives_20(self):
        """Tendência 3/3 → +20 pontos."""
        result = self._call_score(last_kw={"trend_up": 3})
        assert any("Tendência" in r and "✅" in r for r in result["reasons"])

    def test_weak_trend(self):
        result = self._call_score(last_kw={"trend_up": 1})
        assert any("fraca" in r for r in result["reasons"])

    def test_macd_cross_bullish(self):
        """MACD cruzamento bullish → +18."""
        result = self._call_score(
            last_kw={"macd_diff": 0.5},
            prev_kw={"macd_diff": -0.1},
        )
        assert any("cruzamento" in r and "bullish" in r for r in result["reasons"])

    def test_rsi_recovery_zone(self):
        """RSI entre 35-60 para CALL → +14."""
        result = self._call_score(last_kw={"rsi": 45.0})
        assert any("RSI" in r and "recuperação" in r for r in result["reasons"])

    def test_rsi_overbought_penalizes(self):
        """RSI > 68 para CALL → 0 pontos."""
        result = self._call_score(last_kw={"rsi": 80.0})
        assert any("RSI" in r and "sobrecomprado" in r for r in result["reasons"])

    def test_stoch_oversold_gives_9(self):
        """Estocástico K < 25 → +9."""
        result = self._call_score(last_kw={"stoch_k": 15.0, "stoch_d": 20.0})
        assert any("sobrevendido" in r for r in result["reasons"])

    def test_adx_strong(self):
        """ADX >= 25 → +5."""
        result = self._call_score(last_kw={"adx": 30.0})
        assert any("ADX forte" in r for r in result["reasons"])

    def test_adx_weak(self):
        result = self._call_score(last_kw={"adx": 15.0})
        assert any("ADX fraco" in r for r in result["reasons"])

    def test_volume_high(self):
        """Volume >= 1.5x → +8."""
        result = self._call_score(last_kw={"vol_ratio": 2.0})
        assert any("Volume" in r and "✅" in r for r in result["reasons"])

    def test_bollinger_lower_bonus(self):
        """bb_pct < 0.25 para CALL → +4 bônus."""
        result = self._call_score(last_kw={"bb_pct": 0.10})
        assert any("Bollinger" in r and "inferior" in r for r in result["reasons"])

    def test_vwap_bonus_call(self):
        """Preço acima do VWAP para CALL → +5."""
        result = self._call_score(last_kw={"Close": 105.0, "vwap": 100.0})
        assert any("VWAP" in r for r in result["reasons"])

    def test_volatility_squeeze_bonus(self):
        """Bollinger dentro de Keltner → +5 (Volatility Squeeze)."""
        result = self._call_score(last_kw={
            "bb_upper": 102.0, "bb_lower": 98.0,
            "kc_upper": 105.0, "kc_lower": 95.0
        })
        assert any("Squeeze" in r for r in result["reasons"])


class TestScorePonderadoPut:
    """Testes do score ponderado para PUT."""

    def _put_score(self, last_kw=None, prev_kw=None, price=1.00, dte=30, greeks=None):
        last = _make_row(**(last_kw or {}))
        prev = _make_row(**(prev_kw or {}))
        greeks = greeks or {"delta": -0.30}
        return score_ponderado(last, prev, price, dte, greeks, "PUT")

    def test_rsi_losing_force(self):
        """RSI entre 40-65 para PUT → +14."""
        result = self._put_score(last_kw={"rsi": 55.0})
        assert any("RSI" in r and "perdendo força" in r for r in result["reasons"])

    def test_stoch_overbought_for_put(self):
        """Estocástico K > 75 → +9."""
        result = self._put_score(last_kw={"stoch_k": 85.0, "stoch_d": 80.0})
        assert any("sobrecomprado" in r for r in result["reasons"])

    def test_bollinger_upper_bonus(self):
        """bb_pct > 0.75 para PUT → +4."""
        result = self._put_score(last_kw={"bb_pct": 0.90})
        assert any("Bollinger" in r and "superior" in r for r in result["reasons"])

    def test_macd_cross_bearish(self):
        result = self._put_score(
            last_kw={"macd_diff": -0.5},
            prev_kw={"macd_diff": 0.1},
        )
        assert any("cruzamento" in r and "bearish" in r for r in result["reasons"])


class TestScoreSignalThreshold:
    """Testes do limiar de sinal (min_score_ponderado)."""

    def test_high_score_passes(self):
        """Score alto com todos os indicadores favoráveis deve gerar signal=True."""
        last = _make_row(
            trend_up=3, rsi=45.0, stoch_k=15.0, stoch_d=20.0,
            adx=30.0, vol_ratio=2.0, bb_pct=0.10, macd_diff=0.5,
        )
        prev = _make_row(macd_diff=-0.1, stoch_k=22.0, stoch_d=21.0)
        result = score_ponderado(last, prev, 1.00, 30, {"delta": 0.30}, "CALL")
        assert result["signal"] is True, f"Score={result['score']} deveria passar"

    def test_low_score_fails(self):
        """Score baixo deve gerar signal=False."""
        last = _make_row(
            trend_up=0, rsi=80.0, stoch_k=80.0, stoch_d=75.0,
            adx=15.0, vol_ratio=0.5, bb_pct=0.90, macd_diff=-0.5,
        )
        prev = _make_row(macd_diff=-0.3)
        result = score_ponderado(last, prev, 10.00, 90, {"delta": 0.05}, "CALL")
        assert result["signal"] is False, f"Score={result['score']} não deveria passar"


def test_avaliar_filtro_iv_normal_com_rank_na_banda_operavel():
    r = avaliar_filtro_iv(iv_rank=30, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_exige_score_alto_na_faixa_media():
    """Faixa de atenção da matriz v2: rank > 70 (era > 50)."""
    r = avaliar_filtro_iv(iv_rank=75, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "exige_score_7"


def test_avaliar_filtro_iv_normal_na_faixa_media_se_score_compensa():
    r = avaliar_filtro_iv(iv_rank=75, iv_premium=None, iv_rank_confiavel=True, score_tecnico=8)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_bloqueia_rank_alto():
    """Veto da matriz v2: rank > 80 (era > 75)."""
    r = avaliar_filtro_iv(iv_rank=85, iv_premium=None, iv_rank_confiavel=True, score_tecnico=9)
    assert r["decisao"] == "bloquear"


def test_avaliar_filtro_iv_piso_rank_muito_baixo_exige_score_7():
    """Matriz v2 §2.5: rank < 10 = movimento tende a ser lento demais."""
    r = avaliar_filtro_iv(iv_rank=5, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "exige_score_7"


def test_avaliar_filtro_iv_piso_compensado_por_score_alto():
    r = avaliar_filtro_iv(iv_rank=5, iv_premium=None, iv_rank_confiavel=True, score_tecnico=8)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_usa_proxy_premium_sem_rank_confiavel():
    r = avaliar_filtro_iv(iv_rank=None, iv_premium=1.6, iv_rank_confiavel=False, score_tecnico=9)
    assert r["decisao"] == "bloquear"


def test_avaliar_filtro_iv_normal_sem_nenhum_dado():
    r = avaliar_filtro_iv(iv_rank=None, iv_premium=None, iv_rank_confiavel=False, score_tecnico=5)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_rank_exatamente_70_e_normal():
    """Limite de atenção usa > estrito: o valor exato (70) ainda é normal."""
    r = avaliar_filtro_iv(iv_rank=70, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_rank_exatamente_80_exige_score_7():
    """Limite de bloqueio usa > estrito: o valor exato (80) cai na faixa de atenção."""
    r = avaliar_filtro_iv(iv_rank=80, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "exige_score_7"


def test_avaliar_filtro_iv_rank_exatamente_10_e_normal():
    """Piso usa < estrito: o valor exato (10) já está na banda operável."""
    r = avaliar_filtro_iv(iv_rank=10, iv_premium=None, iv_rank_confiavel=True, score_tecnico=5)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_premium_exatamente_1_2_e_normal():
    r = avaliar_filtro_iv(iv_rank=None, iv_premium=1.2, iv_rank_confiavel=False, score_tecnico=5)
    assert r["decisao"] == "normal"


def test_avaliar_filtro_iv_premium_exatamente_1_5_exige_score_7():
    r = avaliar_filtro_iv(iv_rank=None, iv_premium=1.5, iv_rank_confiavel=False, score_tecnico=5)
    assert r["decisao"] == "exige_score_7"


def test_avaliar_filtro_iv_score_tecnico_exatamente_7_compensa_faixa_media():
    r = avaliar_filtro_iv(iv_rank=75, iv_premium=None, iv_rank_confiavel=True, score_tecnico=7)
    assert r["decisao"] == "normal"


def test_gatilhos_alta_somam_63_pontos():
    """23 clássicos + 12 da matriz v2 (G12-G19) + 8 PUCK (G20-G22) + 20 cobertura v3 (G24-G29)."""
    soma = sum(v["pontos"] for k, v in GATILHOS.items() if k.startswith("G"))
    assert soma == 63


def test_gatilhos_baixa_somam_63_pontos():
    """Simetria CALL×PUT preservada também nos gatilhos PUCK e cobertura v3 (inclui G24-G29/B24-B29)."""
    soma = sum(v["pontos"] for k, v in GATILHOS.items() if k.startswith("B"))
    assert soma == 63


def test_gatilhos_v2_sao_simetricos_em_familia_e_pontos():
    """Cada Gxx novo tem o Bxx espelho com mesma família e pontos."""
    for n in range(12, 20):
        g, b = GATILHOS[f"G{n}"], GATILHOS[f"B{n}"]
        assert g == b, f"G{n} e B{n} divergem: {g} vs {b}"


def test_classe_v2_a_requer_score_12_e_5_familias():
    classe, razoes = calcular_classe_v2(12, {"OSCILADOR": 2, "MOMENTUM": 2, "TENDENCIA": 3,
                                              "ESTRUTURA": 3, "LIQUIDEZ": 2}, 6)
    assert classe == "A"
    assert razoes == []


def test_classe_v2_b_requer_score_8_e_4_familias():
    classe, razoes = calcular_classe_v2(8, {"OSCILADOR": 2, "MOMENTUM": 2,
                                            "TENDENCIA": 3, "ESTRUTURA": 1}, 5)
    assert classe == "B"
    assert razoes == []


def test_classe_v2_c_se_score_baixo():
    classe, razoes = calcular_classe_v2(4, {"OSCILADOR": 2, "TENDENCIA": 2}, 3)
    assert classe == "C"
    assert "score" in razoes[0].lower()


def test_classe_v2_downgrade_por_regra_60_pct():
    # Score 12, 5 famílias, mas OSCILADOR com 13 pts em 20 = 65% (>60%)
    classe, razoes = calcular_classe_v2(
        12,
        {"OSCILADOR": 13, "MOMENTUM": 2, "TENDENCIA": 2, "ESTRUTURA": 1, "LIQUIDEZ": 2},
        6
    )
    assert classe == "B"  # A→B downgrade por regra 60%
    assert "60" in razoes[0]


def test_divergencia_premio_pct_normal():
    # Prêmio real 5% acima do modelado
    pct = divergencia_premio_pct(1.05, 1.00)
    assert abs(pct - 5.0) < 0.1


def test_divergencia_premio_pct_modelado_zero():
    pct = divergencia_premio_pct(1.0, 0.0)
    assert pct is None


def test_sizing_sugerido_pct_calcula_corretamente():
    # ATR 2 em preço 100 = 2% de stop; risco 1% → 1%/2% = 0.5% do capital
    pct = sizing_sugerido_pct(100.0, 2.0, risco_pct=1.0)
    assert abs(pct - 0.5) < 0.01


def test_calcular_familias_sem_teto_quando_dentro_do_cap():
    r = calcular_familias(["G2", "G3", "G7", "G10"])
    assert r["breakdown"] == {"OSCILADOR": 2, "ESTRUTURA": 2, "TENDENCIA": 2, "LIQUIDEZ": 3}
    assert r["score_capped"] == 9
    assert r["familias_ativas"] == 4


def test_calcular_familias_aplica_teto_quando_familia_excede_cap():
    # G1(+3) + G2(+2) = 5 pts em OSCILADOR, mas o cap é 4
    r = calcular_familias(["G1", "G2"])
    assert r["breakdown"] == {"OSCILADOR": 4}
    assert r["score_capped"] == 4
    assert r["familias_ativas"] == 1


def test_calcular_familias_ignora_ids_desconhecidos():
    r = calcular_familias(["G1", "ZZZ"])
    assert r["breakdown"] == {"OSCILADOR": 3}


def test_calcular_familias_lista_vazia():
    r = calcular_familias([])
    assert r == {"score_capped": 0, "familias_ativas": 0, "breakdown": {}}


def test_classificar_setup_reversao_quando_familias_de_reversao_dominam():
    breakdown = {"OSCILADOR": 2, "ESTRUTURA": 2, "TENDENCIA": 2, "LIQUIDEZ": 3}
    assert classificar_setup(breakdown) == "REVERSAO"


def test_classificar_setup_continuacao_quando_tendencia_domina():
    breakdown = {"TENDENCIA": 6}
    assert classificar_setup(breakdown) == "CONTINUACAO"


def test_classificar_setup_hibrido_em_empate():
    assert classificar_setup({"OSCILADOR": 2, "TENDENCIA": 2}) == "HIBRIDO"


def test_classificar_setup_hibrido_sem_nenhuma_familia():
    assert classificar_setup({}) == "HIBRIDO"


def test_parametros_setup_shadow_reversao():
    p = parametros_setup_shadow("REVERSAO")
    assert p == {"otm_mult": 0.7, "dte_min": 10, "dte_max": 25,
                 "alvo2_pct": 1.50, "stop_pct": -0.35}


def test_parametros_setup_shadow_continuacao():
    p = parametros_setup_shadow("CONTINUACAO")
    assert p == {"otm_mult": 1.0, "dte_min": 5, "dte_max": 20,
                 "alvo2_pct": 2.50, "stop_pct": -0.43}


def test_parametros_setup_shadow_hibrido_usa_valores_de_continuacao():
    assert parametros_setup_shadow("HIBRIDO") == parametros_setup_shadow("CONTINUACAO")


def test_paridade_ids_avaliar_gatilhos_vs_registro_gatilhos():
    """Todo ID disparado em _avaliar_gatilhos precisa existir como chave em
    GATILHOS — senão calcular_familias() o ignora silenciosamente
    (scoring.py: "if not info: continue").

    Dois caminhos de disparo são cobertos: `ids_alta/ids_baixa.append("Gx")`
    (gatilhos clássicos/v2/PUCK) e `_fire_v3("alta"|"baixa", "G24", texto, pts)`
    (gatilhos v3 G24-G28/B24-B28, em shadow via gatilhos_v3_mode)."""
    codigo = inspect.getsource(core_engine._avaliar_gatilhos)
    ids_append = set(re.findall(r'ids_(?:alta|baixa)\.append\("([GB]\d+)"\)', codigo))
    ids_v3 = set(re.findall(r'_fire_v3\(\s*"(?:alta|baixa)",\s*"([GB]\d+)"', codigo))

    assert ids_append, (
        "Regex não encontrou nenhum ID — _avaliar_gatilhos pode ter mudado de "
        "formato (ex.: append deixou de usar string literal direta). Ajustar a regex."
    )
    assert ids_v3, (
        "Regex não encontrou nenhuma chamada _fire_v3 — _avaliar_gatilhos pode ter "
        "mudado de formato (ex.: _fire_v3 renomeada ou gid deixou de ser literal). "
        "Ajustar a regex."
    )
    ids_no_codigo = ids_append | ids_v3
    faltando_no_registro = ids_no_codigo - set(GATILHOS.keys())
    assert not faltando_no_registro, (
        f"IDs disparados em _avaliar_gatilhos mas ausentes do registro GATILHOS: "
        f"{faltando_no_registro}. Adicione-os em backend/domain/scoring.py::GATILHOS "
        f"com sua família e pontuação."
    )


def test_paridade_pontos_fire_v3_vs_registro_gatilhos():
    """O literal de pontos passado a _fire_v3(lado, gid, texto, pontos) deve ser
    igual a GATILHOS[gid]["pontos"] — em modo "ativo" _fire_v3 soma o literal
    direto no score, enquanto famílias/classe leem o registro: divergência faria
    o score e o teto por família discordarem."""
    codigo = inspect.getsource(core_engine._avaliar_gatilhos)
    ids_v3 = set(re.findall(r'_fire_v3\(\s*"(?:alta|baixa)",\s*"([GB]\d+)"', codigo))
    # Cada chamada ocupa uma linha; pontos é o último argumento literal antes do ")".
    pontos_no_codigo = {
        gid: int(pts)
        for gid, pts in re.findall(
            r'_fire_v3\(\s*"(?:alta|baixa)",\s*"([GB]\d+)",.*,\s*(\d+)\)\s*$',
            codigo,
            flags=re.MULTILINE,
        )
    }

    assert ids_v3, "Regex não encontrou nenhuma chamada _fire_v3 — ajustar a regex."
    sem_pontos_literais = ids_v3 - set(pontos_no_codigo)
    assert not sem_pontos_literais, (
        f"_fire_v3 sem literal de pontos reconhecível para: {sem_pontos_literais}. "
        f"Ajustar a regex ou manter pontos como último argumento inteiro literal."
    )
    divergentes = {
        gid: (pts, GATILHOS[gid]["pontos"])
        for gid, pts in pontos_no_codigo.items()
        if gid in GATILHOS and pts != GATILHOS[gid]["pontos"]
    }
    assert not divergentes, (
        f"Pontos em _fire_v3 diferem de GATILHOS[gid]['pontos'] "
        f"(gid: (código, registro)): {divergentes}"
    )


# ── avaliar_filtro_liquidez_shadow: sem nenhum dado ≠ "execução viável" ──────

def test_filtro_liquidez_sem_nenhum_dado_nao_decide():
    """P-M1: com oi, spread, vxbr e evento todos None não há evidência de
    viabilidade — decisão/motivo ficam None (vira NULL no Supabase)."""
    r = avaliar_filtro_liquidez_shadow(oi=None, spread_pct=None, vxbr=None,
                                       evento_label=None, score=8)

    assert r["decisao"] is None
    assert r["motivo"] is None
    assert r["modo"] == "shadow"


def test_filtro_liquidez_so_oi_alto_continua_avaliando_normal():
    r = avaliar_filtro_liquidez_shadow(oi=5000, spread_pct=None, vxbr=None,
                                       evento_label=None, score=8)

    assert r["decisao"] == "normal"
    assert r["motivo"] == "execução viável"


def test_filtro_liquidez_so_oi_baixo_continua_avaliando_atencao():
    r = avaliar_filtro_liquidez_shadow(oi=100, spread_pct=None, vxbr=None,
                                       evento_label=None, score=8)

    assert r["decisao"] == "atencao"
    assert "OI baixo" in r["motivo"]


def test_filtro_liquidez_so_evento_continua_avaliando_atencao():
    r = avaliar_filtro_liquidez_shadow(oi=None, spread_pct=None, vxbr=None,
                                       evento_label="COPOM", score=8)

    assert r["decisao"] == "atencao"
    assert "evento COPOM" in r["motivo"]
