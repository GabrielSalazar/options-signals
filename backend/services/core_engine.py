import logging
import math
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import pandas as pd
import yfinance as yf

from backend.core.cache import cache_get_df, cache_set_df
from backend.core.config import (
    CONFIG,
    OTM_DEFAULT,
    OTM_POR_ATIVO,
    get_ticker_lock,
    is_reentrada_valida,
    registrar_sinal,
    score_horario,
)
from backend.domain.greeks import calculate_greeks, implied_volatility
from backend.domain.indicators import (
    calcular_indicadores,
    calcular_tendencia_semanal,
    detectar_canal_linear,
    detectar_divergencia,
    encontrar_zonas_demanda_oferta,
    semanal_alinhado,
    ultimos_pivots_confirmados,
)
from backend.domain.moneyness import (
    CONFIG_MONEYNESS,
    calcular_strike_teorico,
    classificar_moneyness_real,
    selecionar_melhor_opcao_por_moneyness,
    validar_moneyness,
)
from backend.domain.options_math import (
    _data_terceira_sexta,
    decodificar_opcao_b3,
    estimar_iv_historica,
    estimar_premio_otm,
    mes_vencimento_ideal,
    resolver_iv,
)
from backend.domain.risk_profiles import avaliar_perfis_risco
from backend.domain.scoring import (
    avaliar_filtro_iv,
    avaliar_filtro_liquidez_shadow,
    avaliar_vetos_tecnicos,
    calcular_classe_v2,
    calcular_familias,
    classificar_setup,
    divergencia_premio_pct,
    parametros_setup_shadow,
    score_ponderado,
    sizing_sugerido_pct,
)
from backend.domain.signal_quality import (
    avaliar_qualidade_sinal,
    calcular_expected_move_e_breakeven,
    classificar_rs_ibov,
    classificar_setup_e_gestao,
)
from backend.services.data_providers import (
    fetch_brapi_historical,
    get_real_options_from_opcoes_net,
    listar_opcoes_vencimento,
    listar_vencimentos_alvo,
    obter_opcoes_vizinhas,
)
from backend.services.event_service import obter_evento_na_data
from backend.services.iv_history_service import iv_rank as obter_iv_rank
from backend.services.risk_free_service import get_selic_anual
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_scanner")

_IBOV_RET_LOCK = threading.Lock()
_IBOV_RET_CACHE: dict = {"value": None, "expires_at": 0.0}


def obter_retorno_ibov_20d(ttl_s: int = 900) -> float | None:
    """Retorno percentual de 20 pregões do IBOV (proxy BOVA11), com cache em memória (15 min)."""
    now = time.monotonic()
    with _IBOV_RET_LOCK:
        if now < _IBOV_RET_CACHE["expires_at"]:
            return _IBOV_RET_CACHE["value"]
    ret: float | None = None
    try:
        df_ibov = _baixar_ohlcv("BOVA11", "3mo", "1d", verbose=False)
        if df_ibov is not None and len(df_ibov) >= 21:
            df_ibov = df_ibov.copy()
            df_ibov.columns = [c[0] if isinstance(c, tuple) else c for c in df_ibov.columns]
            closes = df_ibov["Close"].dropna()
            if len(closes) >= 21:
                c_now = float(closes.iloc[-1])
                c_prev = float(closes.iloc[-21])
                if c_prev > 0:
                    ret = round(((c_now / c_prev) - 1.0) * 100.0, 2)
    except Exception:
        ret = None
    with _IBOV_RET_LOCK:
        _IBOV_RET_CACHE["value"] = ret
        _IBOV_RET_CACHE["expires_at"] = now + (ttl_s if ret is not None else 60)
    return ret


def obter_option_liquidity(ticker_base: str, data, max_idade_dias: int = 7) -> dict | None:
    """Consulta a linha mais recente de option_liquidity com data <= `data` (Fase 3).

    Os arquivos B3 (PR/COTAHIST) refletem o FECHAMENTO do pregão: o scan do dia D
    usa o dado do pregão D-1 (ou o mais recente disponível). `max_idade_dias`
    limita o quão velho o dado pode ser — além disso, é tratado como inexistente
    (None = "desconhecido", não penaliza).

    Fail-safe: Supabase indisponível, linha inexistente ou qualquer exceção
    retornam None — a emissão de sinais nunca depende desses dados (shadow).
    """
    try:
        supabase = get_supabase()
        if not supabase:
            return None
        limite = data - timedelta(days=max_idade_dias)
        res = (supabase.table("option_liquidity")
               .select("oi, bid, ask, spread_pct, vxbr, evento_label")
               .eq("ticker", ticker_base)
               .lte("data", data.isoformat())
               .gte("data", limite.isoformat())
               .order("data", desc=True)
               .limit(1)
               .execute())
        return res.data[0] if res.data else None
    except Exception:
        return None

def _baixar_yfinance(ticker: str, period: str, interval: str, verbose: bool) -> pd.DataFrame | None:
    """Baixa OHLCV via yfinance com 3 tentativas e backoff exponencial (1s, 2s, 4s)."""
    yf_ticker = ticker if ticker.endswith(".SA") else f"{ticker}.SA"
    for tentativa in range(3):
        try:
            df = yf.download(yf_ticker, period=period, interval=interval, auto_adjust=True, progress=False)
            if df is not None and not df.empty:
                return df
            return None
        except Exception as e:
            if tentativa == 2:
                if verbose:
                    logger.warning(f"yfinance falhou para {ticker} após 3 tentativas: {e}")
                return None
            time.sleep(2 ** tentativa)
    return None


def _baixar_ohlcv(ticker: str, period: str, interval: str, verbose: bool) -> pd.DataFrame | None:
    """Escolhe a ordem das fontes de OHLCV. Com BRAPI_TOKEN configurado, usa a brapi
    PRIMEIRO (evita o rate-limit do Yahoo no IP do servidor), caindo para yfinance se
    vier vazia. Sem token, mantém yfinance primeiro com a brapi como fallback."""
    if os.getenv("BRAPI_TOKEN"):
        df = fetch_brapi_historical(ticker, range_=period, interval=interval)
        if df is not None and not df.empty:
            if verbose:
                logger.info(f"📡 {ticker}: dados via brapi (primária)")
            return df
        return _baixar_yfinance(ticker, period, interval, verbose)

    df = _baixar_yfinance(ticker, period, interval, verbose)
    if df is not None and not df.empty:
        return df
    df = fetch_brapi_historical(ticker, range_=period, interval=interval)
    if df is not None and not df.empty and verbose:
        logger.info(f"📡 {ticker}: dados via brapi (fallback)")
    return df


def _carregar_ohlcv(ticker: str, interval: str, df_provided: pd.DataFrame | None,
                    indicators_calculated: bool, verbose: bool) -> pd.DataFrame | None:
    """Carrega/prepara o OHLCV: usa ``df_provided`` ou baixa das fontes (brapi/yfinance,
    com cache), calcula indicadores e valida tamanho. Retorna o df pronto para análise
    ou None se os dados forem insuficientes."""
    if df_provided is not None:
        df = df_provided.copy()
    else:
        period = "6mo" if interval == "1d" else "730d"
        cache_key = f"ohlcv:{ticker}:{interval}:{period}"
        df = cache_get_df(cache_key)

        if df is None:
            df = _baixar_ohlcv(ticker, period, interval, verbose)
            if df is not None and not df.empty:
                cache_set_df(cache_key, df, ttl=300)  # 5 min cache

    if df is None or len(df) < 30:
        return None

    if not indicators_calculated:
        df.columns = [c[0] if isinstance(c, tuple) else c for c in df.columns]
        df = calcular_indicadores(df)
        df.dropna(inplace=True)

    if len(df) < 5:
        return None

    return df


_PUCK_IDS = {"G20", "G21", "G22", "B20", "B21", "B22"}


def _filtrar_ids_puck_shadow(ids: list[str], sinais: list[str]) -> tuple[list[str], list[str]]:
    """Remove IDs PUCK (e textos correspondentes) quando puck_gatilhos_mode != "ativo".
    Evita que gatilhos em shadow contaminem calcular_familias/classe via as
    listas principais quando matriz_v2_gatilhos_mode está "ativo"."""
    if CONFIG.get("puck_gatilhos_mode") == "ativo":
        return ids, sinais
    pares = [(i, s) for i, s in zip(ids, sinais) if i not in _PUCK_IDS]
    return [i for i, _ in pares], [s for _, s in pares]


def _avaliar_gatilhos(df: pd.DataFrame, ultimo, penult, preco: float,
                      vol_med: float, volume: float) -> dict:
    """Avalia os gatilhos técnicos (alta/baixa) sobre o df e retorna os scores,
    as listas de sinais (texto, p/ exibição) e de IDs (Camada 2.1, ex.: "G1"),
    e os escalares usados a jusante (stoch_k, rsi, vol_ratio).
    Não inclui o bônus de horário (somado pelo orquestrador)."""
    sinais_alta, sinais_baixa = [], []
    ids_alta, ids_baixa = [], []
    score_alta = score_baixa = 0

    def _opt(row, key):
        x = row.get(key)
        if x is None:
            return None
        try:
            xf = float(x)
        except (TypeError, ValueError):
            return None
        return None if xf != xf else xf

    open_        = float(ultimo.get("Open",    preco))
    high         = float(ultimo.get("High",    preco))
    low          = float(ultimo.get("Low",     preco))
    penult_close = float(penult.get("Close",   preco))
    stoch_k      = float(ultimo.get("stoch_k",     50))
    stoch_d      = float(ultimo.get("stoch_d",     50))
    stoch_k_prev = float(penult.get("stoch_k",     50))
    stoch_d_prev = float(penult.get("stoch_d",     50))
    rsi          = float(ultimo.get("rsi",         50))
    ema9         = float(ultimo.get("ema9",     preco))
    ema21        = float(ultimo.get("ema21",    preco))
    ema50        = _opt(ultimo, "ema50")
    ema200       = _opt(ultimo, "ema200")
    ema9_prev    = float(penult.get("ema9",     ema9))
    ema21_prev   = float(penult.get("ema21",    ema21))
    macd_d       = float(ultimo.get("macd_diff",    0))
    macd_d_prev  = float(penult.get("macd_diff",    0))
    atr          = float(ultimo.get("atr",  preco*0.02))
    # suporte_20/resistencia_20 são rolling(20).min/max() incluindo o candle
    # ATUAL — usar `penult` evita que o próprio candle de hoje "grude" no
    # nível e dispare G3/B3 quase sempre em movimentos rápidos.
    sup20        = float(penult.get("suporte_20",   preco))
    res20        = float(penult.get("resistencia_20",preco))
    vol_ratio    = volume / vol_med if vol_med > 0 else 1.0
    bb_lo        = float(ultimo.get("bb_lower",     0))
    clv          = _opt(ultimo, "clv")
    adx          = _opt(ultimo, "adx")
    st_dir       = _opt(ultimo, "supertrend_dir")
    cmf          = _opt(ultimo, "cmf")
    vwap         = _opt(ultimo, "vwap")
    penult_vwap  = _opt(penult, "vwap")
    donchian_hi  = _opt(ultimo, "donchian_high_20")
    donchian_lo  = _opt(ultimo, "donchian_low_20")
    roc_10       = _opt(ultimo, "roc_10")
    squeeze_rel  = bool(ultimo.get("squeeze_release", False))
    obv_slope    = None
    if "obv" in df.columns and len(df) >= 5:
        obv_tail = df["obv"].tail(5).values.astype(float)
        if not any(x != x for x in obv_tail):
            obv_slope = float(pd.Series(obv_tail).diff().mean())

    # Rompimento Donchian 20D confirmado (Pacote Cobertura + Anti-Inversão):
    # avaliado antes de G3/G8 e B3/B11 para suprimir contra-sinais falsos de
    # "resistência 20D / Bollinger superior" quando o ativo está rompendo com força.
    rompimento_alta = (
        donchian_hi is not None and donchian_hi > 0
        and preco > donchian_hi
        and vol_ratio >= 1.2
        and clv is not None and clv >= 0.30
        and adx is not None and adx >= 18.0
        and roc_10 is not None and roc_10 > 0
        and preco >= open_
    )
    rompimento_baixa = (
        donchian_lo is not None and donchian_lo > 0
        and preco < donchian_lo
        and vol_ratio >= 1.2
        and clv is not None and clv <= -0.30
        and adx is not None and adx >= 18.0
        and roc_10 is not None and roc_10 < 0
        and preco <= open_
    )

    # Tendência Estrutural Alinhada (G28/B28): preço acima/abaixo de TODAS as 4
    # médias (EMA9/21/50/200) + SuperTrend alinhado + OBV a favor + candle de
    # impulso direcional (>= 1.2%) fechando a favor vs pregão anterior e fora de
    # exaustão extrema (evita vender fundo em RSI<35/Stoch<20 ou comprar topo).
    impulso_alta = open_ > 0 and (preco - open_) / open_ >= 0.012 and preco > penult_close
    impulso_baixa = open_ > 0 and (open_ - preco) / open_ >= 0.012 and preco < penult_close
    tendencia_estrutural_alta = (
        ema50 is not None and ema200 is not None
        and st_dir is not None and int(st_dir) == 1
        and preco > ema9 and preco > ema21 and preco > ema50 and preco > ema200
        and impulso_alta
        and clv is not None and clv >= 0.25
        and adx is not None and adx >= 18.0
        and obv_slope is not None and obv_slope > 0
        and rsi <= 65.0 and stoch_k <= 80.0
    )
    tendencia_estrutural_baixa = (
        ema50 is not None and ema200 is not None
        and st_dir is not None and int(st_dir) == -1
        and preco < ema9 and preco < ema21 and preco < ema50 and preco < ema200
        and impulso_baixa
        and clv is not None and clv <= -0.25
        and adx is not None and adx >= 18.0
        and obv_slope is not None and obv_slope < 0
        and rsi >= 35.0 and stoch_k >= 20.0
    )

    # Rompimento/perda de VWAP 20D e Ignição de Virada de Momentum (G29/B29):
    # captura viradas fortes saindo de correção/fundo (ex.: candle >= +2.5% ou corpo
    # >= +2.0%, fechando perto da máxima CLV >= 0.65, MACD positivo acelerando,
    # OBV comprador e rompimento de EMA9/VWAP/SuperTrend), antes de EMA50/Donchian
    # alcançarem o movimento, e suprime contra-sinais cegos (B3/B11 ou G3/G8).
    var_close = (preco - penult_close) / penult_close if penult_close > 0 else 0.0
    var_body = (preco - open_) / open_ if open_ > 0 else 0.0
    vwap_break_alta = (
        vwap is not None and vwap > 0
        and penult_vwap is not None and penult_vwap > 0
        and preco > vwap
        and penult_close <= penult_vwap * 1.005
    )
    vwap_break_baixa = (
        vwap is not None and vwap > 0
        and penult_vwap is not None and penult_vwap > 0
        and preco < vwap
        and penult_close >= penult_vwap * 0.995
    )
    ignicao_alta = (
        (var_close >= 0.025 or var_body >= 0.020)
        and preco > open_
        and clv is not None and clv >= 0.65
        and macd_d > 0 and macd_d > macd_d_prev
        and rsi <= 70.0
        and preco > ema9
        and obv_slope is not None and obv_slope > 0
        and vol_ratio >= 1.10
        and (
            macd_d_prev <= 0
            or (st_dir is not None and int(st_dir) == 1 and preco > ema21)
            or vwap_break_alta
        )
    )
    ignicao_baixa = (
        (var_close <= -0.025 or var_body <= -0.020)
        and preco < open_
        and clv is not None and clv <= -0.65
        and macd_d < 0 and macd_d < macd_d_prev
        and rsi >= 30.0
        and preco < ema9
        and obv_slope is not None and obv_slope < 0
        and vol_ratio >= 1.10
        and (
            macd_d_prev >= 0
            or (st_dir is not None and int(st_dir) == -1 and preco < ema21)
            or vwap_break_baixa
        )
    )

    # Gatilhos v3 (G24-G29/B24-B29): em "ativo" (padrão calibrado) pontuam e
    # suprimem contra-sinais cegos (B3/B11 na alta; G3/G8 na baixa). Em "shadow"
    # registram 0 pontos apenas na telemetria v2 (gatilhos_v2_ids).
    v3_ativo = CONFIG.get("gatilhos_v3_mode") == "ativo"
    v3_shadow: dict[str, list[str]] = {
        "ids_alta": [], "sinais_alta": [], "ids_baixa": [], "sinais_baixa": [],
    }

    def _fire_v3(lado: str, gid: str, texto: str, pontos: int) -> None:
        nonlocal score_alta, score_baixa
        if not v3_ativo:
            v3_shadow[f"ids_{lado}"].append(gid)
            v3_shadow[f"sinais_{lado}"].append(texto)
        elif lado == "alta":
            sinais_alta.append(texto); ids_alta.append(gid); score_alta += pontos
        else:
            sinais_baixa.append(texto); ids_baixa.append(gid); score_baixa += pontos

    suprimir_contra_alta = v3_ativo and (rompimento_alta or tendencia_estrutural_alta or ignicao_alta)
    suprimir_contra_baixa = v3_ativo and (rompimento_baixa or tendencia_estrutural_baixa or ignicao_baixa)

    ordem = CONFIG["pivot_ordem"]
    ultimos_fundos, ultimos_topos = ultimos_pivots_confirmados(df, ordem, n=3)

    # ── GATILHOS DE ALTA ─────────────────────────────────────────────
    if (stoch_k < CONFIG["stoch_oversold"] + 10 and stoch_k > stoch_d and stoch_k_prev <= stoch_d_prev):
        sinais_alta.append("📈 Estocástico: cruzamento altista em sobrevenda")
        ids_alta.append("G1")
        score_alta += 3

    if rsi < CONFIG["rsi_oversold"]:
        sinais_alta.append(f"📈 RSI sobrevenda: {rsi:.1f}")
        ids_alta.append("G2")
        score_alta += 2

    tol_sr = atr * CONFIG.get("sr_tolerancia_atr", 1.5)
    if not suprimir_contra_baixa and preco <= sup20 + tol_sr:
        sinais_alta.append(f"📈 Preço em suporte 20D: R${sup20:.2f}")
        ids_alta.append("G3")
        score_alta += 2

    if ema9 > ema21 and ema9_prev <= ema21_prev:
        sinais_alta.append("📈 EMA9 cruzou acima EMA21")
        ids_alta.append("G4")
        score_alta += 2

    if vol_ratio >= CONFIG["volume_mult"] and preco >= open_:
        sinais_alta.append(f"📈 Volume {vol_ratio:.1f}x acima da média")
        ids_alta.append("G5")
        score_alta += 1

    if macd_d > 0 and macd_d_prev <= 0:
        sinais_alta.append("📈 MACD cruzou zero (momentum altista)")
        ids_alta.append("G6")
        score_alta += 2

    if (len(ultimos_fundos) >= 3 and all(ultimos_fundos[i] < ultimos_fundos[i+1] for i in range(2))):
        sinais_alta.append("📈 Fundos ascendentes (reversão)")
        ids_alta.append("G7")
        score_alta += 2

    if not suprimir_contra_baixa and bb_lo > 0 and preco <= bb_lo * 1.01:
        sinais_alta.append(f"📈 Preço na Bollinger inferior: R${bb_lo:.2f}")
        ids_alta.append("G8")
        score_alta += 1

    div_alta, _ = detectar_divergencia(df, janela=5)
    if div_alta:
        sinais_alta.append("📈 Divergência altista RSI (preço cai, RSI sobe)")
        ids_alta.append("G9")
        score_alta += 3

    zona_dem, _ = encontrar_zonas_demanda_oferta(df)
    if zona_dem:
        sinais_alta.append("📈 Preço em zona de demanda histórica")
        ids_alta.append("G10")
        score_alta += 3

    canal_alt, _, slope = detectar_canal_linear(df)
    if canal_alt:
        sinais_alta.append(f"📈 Canal altista (slope={slope:.3f})")
        ids_alta.append("G11")
        score_alta += 2

    if rompimento_alta:
        _fire_v3("alta", "G24", f"📈 Rompimento Donchian 20D confirmado: R${donchian_hi:.2f} (vol {vol_ratio:.1f}x)", 4)

    if (
        ema50 is not None and st_dir is not None and int(st_dir) == 1
        and ema9 > ema21 > ema50
        and low <= ema21 + 0.5 * atr
        and preco >= ema21 - 0.3 * atr
        and clv is not None and clv >= 0.20
        and preco > open_
        and 40.0 <= rsi <= 65.0
    ):
        _fire_v3("alta", "G25", f"📈 Pullback na tendência de alta (EMA21 R${ema21:.2f}, RSI {rsi:.0f})", 3)

    if squeeze_rel and preco > ema9 and macd_d > 0 and preco > open_:
        _fire_v3("alta", "G26", "📈 Disparo TTM Squeeze altista (expansão de volatilidade)", 3)

    fluxo_vwap_alta = (
        (cmf is not None and cmf > 0.03)
        or (obv_slope is not None and obv_slope > 0 and clv is not None and clv >= 0.50 and vol_ratio >= 1.15)
    )
    if vwap_break_alta and fluxo_vwap_alta and preco > open_:
        _fire_v3("alta", "G27", f"📈 Rompimento/defesa VWAP 20D (R${vwap:.2f}) com fluxo comprador", 2)

    if tendencia_estrutural_alta:
        _fire_v3("alta", "G28", "📈 Tendência estrutural altista (acima EMA9/21/50/200 + SuperTrend + OBV)", 4)

    if ignicao_alta:
        _fire_v3("alta", "G29", f"📈 Ignição de momentum altista (var {var_close*100:+.1f}%, CLV {clv:+.2f}, MACD acelerando)", 4)

    # ── GATILHOS DE BAIXA ────────────────────────────────────────────
    if (stoch_k > CONFIG["stoch_overbought"] - 10 and stoch_k < stoch_d and stoch_k_prev >= stoch_d_prev):
        sinais_baixa.append("📉 Estocástico: cruzamento baixista em sobrecompra")
        ids_baixa.append("B1")
        score_baixa += 3

    if rsi > CONFIG["rsi_overbought"]:
        sinais_baixa.append(f"📉 RSI sobrecompra: {rsi:.1f}")
        ids_baixa.append("B2")
        score_baixa += 2

    if not suprimir_contra_alta and preco >= res20 - tol_sr:
        sinais_baixa.append(f"📉 Preço em resistência 20D: R${res20:.2f}")
        ids_baixa.append("B3")
        score_baixa += 2

    if ema9 < ema21 and ema9_prev >= ema21_prev:
        sinais_baixa.append("📉 EMA9 cruzou abaixo EMA21")
        ids_baixa.append("B4")
        score_baixa += 2

    if (len(ultimos_topos) >= 3 and all(ultimos_topos[i] > ultimos_topos[i+1] for i in range(2))):
        sinais_baixa.append("📉 Topos descendentes (tendência de baixa)")
        ids_baixa.append("B5")
        score_baixa += 2

    if macd_d < 0 and macd_d_prev >= 0:
        sinais_baixa.append("📉 MACD cruzou zero negativamente")
        ids_baixa.append("B6")
        score_baixa += 2

    _, div_baixa = detectar_divergencia(df, janela=5)
    if div_baixa:
        sinais_baixa.append("📉 Divergência baixista RSI (preço sobe, RSI cai)")
        ids_baixa.append("B7")
        score_baixa += 3

    _, zona_ofe = encontrar_zonas_demanda_oferta(df)
    if zona_ofe:
        sinais_baixa.append("📉 Preço em zona de oferta histórica")
        ids_baixa.append("B8")
        score_baixa += 3

    _, canal_bx, slope_bx = detectar_canal_linear(df)
    if canal_bx:
        sinais_baixa.append(f"📉 Canal baixista (slope={slope_bx:.3f})")
        ids_baixa.append("B9")
        score_baixa += 2

    if vol_ratio >= CONFIG["volume_mult"] and preco <= open_:
        sinais_baixa.append(f"📉 Volume {vol_ratio:.1f}x acima da média")
        ids_baixa.append("B10")
        score_baixa += 1

    bb_hi = float(ultimo.get("bb_upper", 0))
    if not suprimir_contra_alta and bb_hi > 0 and preco >= bb_hi * 0.99:
        sinais_baixa.append(f"📉 Preço na Bollinger superior: R${bb_hi:.2f}")
        ids_baixa.append("B11")
        score_baixa += 1

    if rompimento_baixa:
        _fire_v3("baixa", "B24", f"📉 Rompimento baixista Donchian 20D: R${donchian_lo:.2f} (vol {vol_ratio:.1f}x)", 4)

    if (
        ema50 is not None and st_dir is not None and int(st_dir) == -1
        and ema9 < ema21 < ema50
        and high >= ema21 - 0.5 * atr
        and preco <= ema21 + 0.3 * atr
        and clv is not None and clv <= -0.20
        and preco < open_
        and 35.0 <= rsi <= 60.0
    ):
        _fire_v3("baixa", "B25", f"📉 Pullback na tendência de baixa (EMA21 R${ema21:.2f}, RSI {rsi:.0f})", 3)

    if squeeze_rel and preco < ema9 and macd_d < 0 and preco < open_:
        _fire_v3("baixa", "B26", "📉 Disparo TTM Squeeze baixista (expansão de volatilidade)", 3)

    fluxo_vwap_baixa = (
        (cmf is not None and cmf < -0.03)
        or (obv_slope is not None and obv_slope < 0 and clv is not None and clv <= -0.50 and vol_ratio >= 1.15)
    )
    if vwap_break_baixa and fluxo_vwap_baixa and preco < open_:
        _fire_v3("baixa", "B27", f"📉 Perda da VWAP 20D (R${vwap:.2f}) com fluxo vendedor", 2)

    if tendencia_estrutural_baixa:
        _fire_v3("baixa", "B28", "📉 Tendência estrutural baixista (abaixo EMA9/21/50/200 + SuperTrend + OBV)", 4)

    if ignicao_baixa:
        _fire_v3("baixa", "B29", f"📉 Ignição de momentum baixista (var {var_close*100:+.1f}%, CLV {clv:+.2f}, MACD acelerando)", 4)

    # ── GATILHOS MATRIZ v2 (G12-G19/B12-B19) + REDUTORES ────────────────
    # Em modo "shadow" (default) só reportam nos campos *_v2; em "ativo"
    # somam/subtraem no score e os IDs entram nas listas principais.
    v2 = _avaliar_gatilhos_v2(df, ultimo, stoch_k, rsi, preco)

    if CONFIG.get("matriz_v2_gatilhos_mode") == "ativo":
        # IDs PUCK só entram nas listas principais (famílias/classe) quando o
        # flag próprio ativar — senão contaminariam calcular_familias com
        # pontos do registro enquanto o score os trata como 0 (shadow).
        ids_a, sinais_a = _filtrar_ids_puck_shadow(v2["ids_alta_v2"], v2["sinais_alta_v2"])
        ids_b, sinais_b = _filtrar_ids_puck_shadow(v2["ids_baixa_v2"], v2["sinais_baixa_v2"])
        sinais_alta.extend(sinais_a);   ids_alta.extend(ids_a)
        sinais_baixa.extend(sinais_b);  ids_baixa.extend(ids_b)
        # Redutores por direção; o score nunca fica negativo (spec §3)
        score_alta  = max(0, score_alta + v2["score_alta_v2"] - v2["redutores_alta_total"])
        score_baixa = max(0, score_baixa + v2["score_baixa_v2"] - v2["redutores_baixa_total"])

    # v3 em shadow entra na telemetria v2 só DEPOIS da mescla acima, para nunca
    # chegar às listas principais (famílias/classe/texto) nem com a matriz v2 ativa.
    # Vira gatilhos_v2_ids/gatilhos_v2 do sinal (signals, como os PUCK em shadow).
    v2 = {
        **v2,
        "ids_alta_v2": v2["ids_alta_v2"] + v3_shadow["ids_alta"],
        "sinais_alta_v2": v2["sinais_alta_v2"] + v3_shadow["sinais_alta"],
        "ids_baixa_v2": v2["ids_baixa_v2"] + v3_shadow["ids_baixa"],
        "sinais_baixa_v2": v2["sinais_baixa_v2"] + v3_shadow["sinais_baixa"],
    }

    return {
        "score_alta": score_alta, "score_baixa": score_baixa,
        "sinais_alta": sinais_alta, "sinais_baixa": sinais_baixa,
        "ids_alta": ids_alta, "ids_baixa": ids_baixa,
        "stoch_k": stoch_k, "rsi": rsi, "vol_ratio": vol_ratio,
        "v2": v2,
    }


def _avaliar_gatilhos_v2(df: pd.DataFrame, ultimo, stoch_k: float, rsi: float,
                         preco: float) -> dict:
    """Gatilhos novos da matriz v2 (spec 2026-07-01 §3) e redutores.
    Sempre avaliados (para telemetria shadow); quem decide se somam no score
    é o chamador, conforme CONFIG['matriz_v2_gatilhos_mode'].
    Indicador ausente/NaN nunca dispara — fail-safe para dfs antigos/testes."""
    def _val(key):
        x = ultimo.get(key)
        if x is None:
            return None
        x = float(x)
        return None if x != x else x  # NaN -> None

    ids_alta, ids_baixa = [], []
    sinais_alta, sinais_baixa = [], []
    score_alta = score_baixa = 0

    def _fire(lado: str, gid: str, texto: str, pontos: int):
        nonlocal score_alta, score_baixa
        if lado == "alta":
            ids_alta.append(gid); sinais_alta.append(texto); score_alta += pontos
        else:
            ids_baixa.append(gid); sinais_baixa.append(texto); score_baixa += pontos

    cci = _val("cci")
    extremo = CONFIG.get("cci_extremo", 100.0)
    if cci is not None:
        if cci < -extremo:
            _fire("alta", "G12", f"📈 CCI em zona extrema: {cci:.0f}", 2)
        elif cci > extremo:
            _fire("baixa", "B12", f"📉 CCI em zona extrema: {cci:.0f}", 2)

    mfi = _val("mfi")
    if mfi is not None:
        if mfi <= CONFIG.get("mfi_oversold", 30.0):
            _fire("alta", "G13", f"📈 MFI sobrevendido: {mfi:.0f}", 2)
        elif mfi >= CONFIG.get("mfi_overbought", 70.0):
            _fire("baixa", "B13", f"📉 MFI sobrecomprado: {mfi:.0f}", 2)

    # OBV: slope de regressão simples sobre os últimos 5 candles
    obv_slope = None
    if "obv" in df.columns and len(df) >= 5:
        obv_tail = df["obv"].tail(5).values.astype(float)
        if not any(x != x for x in obv_tail):
            obv_slope = float(pd.Series(obv_tail).diff().mean())
            if obv_slope > 0:
                _fire("alta", "G14", "📈 OBV subindo (fluxo comprador)", 1)
            elif obv_slope < 0:
                _fire("baixa", "B14", "📉 OBV caindo (fluxo vendedor)", 1)

    cmf = _val("cmf")
    if cmf is not None:
        if cmf > 0:
            _fire("alta", "G15", f"📈 CMF positivo: {cmf:.2f}", 1)
        elif cmf < 0:
            _fire("baixa", "B15", f"📉 CMF negativo: {cmf:.2f}", 1)

    st = _val("supertrend_dir")
    if st is not None:
        if int(st) == 1:
            _fire("alta", "G16", "📈 SuperTrend bullish", 1)
        else:
            _fire("baixa", "B16", "📉 SuperTrend bearish", 1)

    ema21_v = _val("ema21")
    if ema21_v is not None:
        if preco > ema21_v:
            _fire("alta", "G17", "📈 Preço acima da EMA21", 1)
        elif preco < ema21_v:
            _fire("baixa", "B17", "📉 Preço abaixo da EMA21", 1)

    adx = _val("adx")
    if adx is not None and adx >= CONFIG.get("adx_gatilho_min", 25.0):
        _fire("alta", "G18", f"📈 ADX forte: {adx:.0f}", 2)
        _fire("baixa", "B18", f"📉 ADX forte: {adx:.0f}", 2)

    bw = _val("bb_width")
    if bw is not None and bw < CONFIG.get("bw_compressao_max", 0.10):
        if stoch_k < CONFIG["stoch_oversold"] or rsi < CONFIG["rsi_oversold"]:
            _fire("alta", "G19", f"📈 Compressão Bollinger (BW {bw*100:.0f}%) + oscilador extremo", 2)
        if stoch_k > CONFIG["stoch_overbought"] or rsi > CONFIG["rsi_overbought"]:
            _fire("baixa", "B19", f"📉 Compressão Bollinger (BW {bw*100:.0f}%) + oscilador extremo", 2)

    # ── Gatilhos PUCK (rompimento HC + divergência de fluxo) ─────────────
    # Em shadow os pontos são 0: o ID entra na telemetria (trigger_outcomes)
    # sem afetar score mesmo se matriz_v2_gatilhos_mode virar "ativo".
    puck_ativo = CONFIG.get("puck_gatilhos_mode") == "ativo"
    hc_max = _val("hc_max"); hc_min = _val("hc_min")
    ema50_v = _val("ema50"); cmf_z = _val("cmf_z")
    low_v = _val("Low"); high_v = _val("High")
    z_min = CONFIG.get("cmf_z_gatilho", 1.0)

    if None not in (hc_max, ema21_v, ema50_v, cmf_z, low_v):
        if low_v > hc_max and cmf_z >= z_min and preco > ema21_v > ema50_v:
            _fire("alta", "G20",
                  f"📈 Rompimento do HC institucional (z-fluxo {cmf_z:.1f})",
                  3 if puck_ativo else 0)
    if None not in (hc_min, ema21_v, ema50_v, cmf_z, high_v):
        if high_v < hc_min and cmf_z <= -z_min and preco < ema21_v < ema50_v:
            _fire("baixa", "B20",
                  f"📉 Rompimento baixista do HC institucional (z-fluxo {cmf_z:.1f})",
                  3 if puck_ativo else 0)

    close_prev = float(df["Close"].iloc[-2]) if len(df) >= 2 else None
    if cmf is not None and close_prev is not None:
        if cmf < 0 and preco > close_prev:
            _fire("alta", "G21",
                  "📈 Divergência de fluxo (venda absorvida, preço subiu)",
                  2 if puck_ativo else 0)
        elif cmf > 0 and preco < close_prev:
            _fire("baixa", "B21",
                  "📉 Divergência de fluxo (compra absorvida, preço caiu)",
                  2 if puck_ativo else 0)

    acel_pos = _val("cmf_acel_pos")
    acel_neg = _val("cmf_acel_neg")

    if None not in (hc_max, ema21_v, cmf_z, low_v, acel_pos):
        if (low_v <= hc_max and preco > hc_max and cmf_z >= z_min
                and acel_pos == 1.0 and preco > ema21_v):
            _fire("alta", "G22",
                  f"📈 Teste do HC defendido (pullback institucional, z-fluxo {cmf_z:.1f})",
                  3 if puck_ativo else 0)
    if None not in (hc_min, ema21_v, cmf_z, high_v, acel_neg):
        if (high_v >= hc_min and preco < hc_min and cmf_z <= -z_min
                and acel_neg == 1.0 and preco < ema21_v):
            _fire("baixa", "B22",
                  f"📉 Teste baixista do HC (pullback rejeitado, z-fluxo {cmf_z:.1f})",
                  3 if puck_ativo else 0)

    # Redutores (spec §3): fluxo contra o sinal e ADX fraco
    redutores_alta, redutores_baixa = [], []
    fluxo_contra_alta = (obv_slope is not None and obv_slope < 0) or (cmf is not None and cmf < 0)
    fluxo_contra_baixa = (obv_slope is not None and obv_slope > 0) or (cmf is not None and cmf > 0)
    if fluxo_contra_alta:
        redutores_alta.append({"id": "RED_FLUXO", "pontos": 2, "motivo": "OBV/CMF contra a compra"})
    if fluxo_contra_baixa:
        redutores_baixa.append({"id": "RED_FLUXO", "pontos": 2, "motivo": "OBV/CMF contra a venda"})
    if adx is not None and adx < CONFIG.get("adx_redutor_min", 20.0):
        red_adx = {"id": "RED_ADX", "pontos": 2, "motivo": f"ADX fraco ({adx:.0f})"}
        redutores_alta.append(red_adx)
        redutores_baixa.append(red_adx)

    return {
        "ids_alta_v2": ids_alta, "ids_baixa_v2": ids_baixa,
        "sinais_alta_v2": sinais_alta, "sinais_baixa_v2": sinais_baixa,
        "score_alta_v2": score_alta, "score_baixa_v2": score_baixa,
        "redutores_alta": redutores_alta, "redutores_baixa": redutores_baixa,
        "redutores_alta_total": sum(r["pontos"] for r in redutores_alta),
        "redutores_baixa_total": sum(r["pontos"] for r in redutores_baixa),
    }


def _aplicar_modificadores_classe_puck(classe_v2: str, razoes: list[str],
                                       absorcao: bool, persist: int,
                                       tipo_sinal: str) -> tuple[str, list[str]]:
    """Modificadores PUCK da classe v2 (v4.4 §8/§12), em shadow por default.

    - Absorção no HC (testou o rompimento e falhou com fluxo neutro):
      registra razão; rebaixa uma classe apenas com absorcao_classe_mode=ativo.
    - Persistência de fluxo a favor (>= fluxo_persistencia_min dias):
      registra candidato a upgrade C→B; sobe apenas com fluxo_upgrade_mode=ativo.
    """
    del tipo_sinal  # reservado para direcionalidade futura
    if absorcao:
        razoes = razoes + ["absorção no HC (rompimento testado e rejeitado)"]
        if CONFIG.get("absorcao_classe_mode") == "ativo" and classe_v2 in ("A", "B"):
            classe_v2 = "B" if classe_v2 == "A" else "C"
    elif (persist >= CONFIG.get("fluxo_persistencia_min", 3) and classe_v2 == "C"):
        razoes = razoes + [f"candidato a upgrade C→B: fluxo persistente {persist}d"]
        if CONFIG.get("fluxo_upgrade_mode") == "ativo":
            classe_v2 = "B"
    return classe_v2, razoes


def _niveis_ativo_atr(preco: float, atr: float, tipo_sinal: str) -> dict:
    """Níveis de gestão no ATIVO subjacente (PUCK §12), informativos:
    stop = entrada ∓ 1.5×ATR | TP1 = ±1.5×ATR (realizar 50%) | TP2 = ±3×ATR.
    Os alvos % sobre o prêmio da opção continuam sendo os oficiais; estes
    campos ancoram a gestão no ativo (invalidação da tese, não da opção)."""
    if atr != atr or atr <= 0:  # NaN ou inválido
        atr = preco * 0.02
    d = 1 if tipo_sinal.upper() == "CALL" else -1
    return {
        "ativo_entrada": round(preco, 2),
        "ativo_stop":    round(preco - d * CONFIG.get("atr_mult_stop", 1.5) * atr, 2),
        "ativo_tp1":     round(preco + d * CONFIG.get("atr_mult_tp1", 1.5) * atr, 2),
        "ativo_tp2":     round(preco + d * CONFIG.get("atr_mult_tp2", 3.0) * atr, 2),
    }


def _descartar_opcao_de_outro_vencimento(opcao_real: dict | None, ticker_base: str,
                                         mes_v: int, ano_v: int) -> dict | None:
    """Guarda defensiva (B-H1): descarta a opção real cujo código B3 decodifica para
    mês/ano diferente do vencimento usado em DTE/IV/greeks — o sinal cai no prêmio
    estimado, como quando não há opção real. Códigos não decodificáveis são mantidos
    (sem evidência de divergência); semanais (sufixo W1..W5) decodificam o mês."""
    if not opcao_real:
        return opcao_real
    ticker_opcao = str(opcao_real.get("ticker_opcao") or "")
    decoded = decodificar_opcao_b3(ticker_opcao)
    if not decoded:
        return opcao_real
    if (decoded["mes_venc"], decoded["ano_venc"]) != (mes_v, ano_v):
        logger.warning(
            f"{ticker_base}: opção real {ticker_opcao} é do vencimento "
            f"{decoded['mes_venc']:02d}/{decoded['ano_venc']}, esperado {mes_v:02d}/{ano_v} "
            "— descartada; usando prêmio estimado"
        )
        return None
    return opcao_real


def _montar_estrutura_opcao(ticker_base: str, preco: float, tipo_sinal: str,
                            df: pd.DataFrame, interval: str, verbose: bool,
                            is_backtest: bool = False,
                            moneyness: str = "OTM",
                            vencimento: dict | None = None) -> dict | None:
    """Monta a estrutura da opção (strike, vencimento, IV, prêmio, opção real,
    greeks, entradas/alvos/stop, R/R) para o moneyness pedido (ITM, ATM ou OTM)
    e opcionalmente para um vencimento específico (semanal ou mensal).
    Retorna o dict da estrutura ou None se rejeitado pelo filtro de delta."""
    modo = validar_moneyness(moneyness)
    cfg_m = CONFIG_MONEYNESS[modo]
    dist_otm_ativo = OTM_POR_ATIVO.get(ticker_base, OTM_DEFAULT)

    if vencimento is not None:
        mes_v = int(vencimento["mes"])
        ano_v = int(vencimento["ano"])
        dte = int(vencimento["dte"])
        venc_data = vencimento.get("data")
        tipo_venc = str(vencimento.get("tipo") or "MENSAL").upper()
        cod_semana = str(vencimento.get("codigo_semana") or "")
    else:
        if is_backtest:
            # No backtest, calcula vencimento a partir da data do próprio sinal
            data_ref = df.index[-1].to_pydatetime().date() if hasattr(df.index[-1], "to_pydatetime") else df.index[-1]
            if hasattr(data_ref, "date"):
                data_ref = data_ref.date()
            mes_v, ano_v, dte = mes_vencimento_ideal(hoje=data_ref)
        else:
            mes_v, ano_v, dte = mes_vencimento_ideal()
        venc_data = _data_terceira_sexta(ano_v, mes_v).isoformat() if mes_v and ano_v else None
        tipo_venc = "MENSAL"
        cod_semana = ""

    # Para vencimentos curtos (semanais / <15 DTE), reduz a distância OTM teórica
    # proporcionalmente a sqrt(DTE/21) para manter o delta teórico na faixa operável.
    dist_efetiva = (
        round(dist_otm_ativo * max(0.4, (max(dte, 1) / 21.0) ** 0.5), 4)
        if vencimento is not None and dte < 15
        else dist_otm_ativo
    )
    strike_ref, dist_otm = calcular_strike_teorico(preco, tipo_sinal, modo, dist_efetiva)

    hv_20d       = estimar_iv_historica(df, interval=interval)
    premio_est   = estimar_premio_otm(preco, strike_ref, dte, hv_20d, tipo_sinal)

    # --- INTEGRAÇÃO COM DADOS REAIS (opcoes.net.br) ---
    # Sempre na chain do vencimento `venc_data` usado em DTE/IV/greeks (B-H1): a chain
    # padrão do opcoes.net é o mensal mais próximo, que difere do vencimento ideal
    # quando mes_vencimento_ideal() rola para o mês seguinte (DTE < 15).
    if is_backtest:
        opcao_real = None
    elif vencimento is not None and venc_data:
        candidatos = listar_opcoes_vencimento(
            ticker_base, tipo_sinal, mes_v, ano_v, vencimento_data=venc_data
        )
        opcao_real = selecionar_melhor_opcao_por_moneyness(
            candidatos, preco=preco, tipo_sinal=tipo_sinal, moneyness=modo,
            dte=dte, hv_20d=hv_20d, r=get_selic_anual(), strike_teorico=strike_ref,
        )
    elif modo == "OTM":
        opcao_real = get_real_options_from_opcoes_net(
            ticker_base, tipo_sinal, strike_ref, vencimento_data=venc_data
        )
    else:
        candidatos = listar_opcoes_vencimento(
            ticker_base, tipo_sinal, mes_v, ano_v, vencimento_data=venc_data
        )
        opcao_real = selecionar_melhor_opcao_por_moneyness(
            candidatos, preco=preco, tipo_sinal=tipo_sinal, moneyness=modo,
            dte=dte, hv_20d=hv_20d, r=get_selic_anual(), strike_teorico=strike_ref,
        )
        if opcao_real is None:
            opcao_real = get_real_options_from_opcoes_net(
                ticker_base, tipo_sinal, strike_ref, vencimento_data=venc_data
            )

    opcao_real = _descartar_opcao_de_outro_vencimento(opcao_real, ticker_base, mes_v, ano_v)
    # Semanais só são emitidos quando há contrato real negociado na B3 naquela data.
    if not is_backtest and tipo_venc == "SEMANAL" and opcao_real is None:
        return None

    if opcao_real:
        strike_ref = opcao_real["strike_real"]
        preco_tela = opcao_real["preco_tela"]
        ticker_opcao = opcao_real["ticker_opcao"]
        if modo != "OTM" or vencimento is not None:
            _, dist_otm = classificar_moneyness_real(preco, strike_ref, tipo_sinal)
    else:
        preco_tela = None
        ticker_opcao = "N/A (S/ Liquidez)"

    T = max(dte, 1) / 252

    # Fallback chain de IV implícita (Camada 1.1): tela -> strikes vizinhos -> HV proxy -> default
    ivs_vizinhos = []
    if preco_tela:
        viz_kwargs = {"vencimento_data": venc_data} if venc_data else {}
        for vizinho in obter_opcoes_vizinhas(
            ticker_base, tipo_sinal, strike_ref, mes_v, ano_v, strike_ref, **viz_kwargs
        ):
            intrinsico = (max(preco - vizinho["strike_real"], 0.0) if tipo_sinal == "CALL"
                         else max(vizinho["strike_real"] - preco, 0.0))
            if vizinho["preco_tela"] > intrinsico:
                try:
                    ivs_vizinhos.append(implied_volatility(
                        preco, vizinho["strike_real"], T, vizinho["preco_tela"],
                        tipo_sinal, sigma_init=hv_20d,
                    ))
                except Exception as exc:
                    # Esperado: strike vizinho sem solução de IV (prêmio fora do
                    # intervalo do modelo). O fallback segue com os demais vizinhos.
                    logger.debug(
                        "%s: IV do strike vizinho %s não resolvida (%s: %s)",
                        ticker_base, vizinho["strike_real"], type(exc).__name__, exc,
                    )

    iv_impl, iv_source = resolver_iv(preco_tela, preco, strike_ref, T, tipo_sinal, hv_20d, ivs_vizinhos)
    iv_mercado = iv_impl if iv_source == "tela" else None
    greeks = calculate_greeks(preco, strike_ref, T, iv_impl, tipo_sinal, r=get_selic_anual())

    delta_min = cfg_m.delta_min if cfg_m.delta_min is not None else CONFIG.get("delta_min", 0.0)
    delta_max = cfg_m.delta_max if cfg_m.delta_max is not None else CONFIG.get("delta_max", 1.0)
    delta_abs = abs(greeks["delta"])

    # Resgate adaptativo OTM por volatilidade/Delta: quando a volatilidade sobe muito
    # (ex.: pós-gap/evento), o strike fixo (+5%..+8%) pode virar ATM (|delta| > delta_max).
    # Antes de descartar um sinal forte, reajusta o strike OTM para o regime de vol atual
    # (na grade real via delta-alvo 0,30 ou na curva teórica via 0,52 * IV * sqrt(T)).
    if modo == "OTM" and delta_abs and delta_abs > delta_max:
        dist_adapt = round(min(0.25, max(dist_efetiva, 0.52 * iv_impl * math.sqrt(T))), 4)
        strike_adapt, dist_otm_adapt = calcular_strike_teorico(preco, tipo_sinal, modo, dist_adapt)
        resgatado = False
        if not is_backtest:
            cands_adapt = listar_opcoes_vencimento(
                ticker_base, tipo_sinal, mes_v, ano_v, vencimento_data=venc_data
            )
            op_adapt = selecionar_melhor_opcao_por_moneyness(
                cands_adapt, preco=preco, tipo_sinal=tipo_sinal, moneyness=modo,
                dte=dte, hv_20d=hv_20d, r=get_selic_anual(), strike_teorico=strike_adapt,
            )
            op_adapt = _descartar_opcao_de_outro_vencimento(op_adapt, ticker_base, mes_v, ano_v)
            if op_adapt:
                k_new = op_adapt["strike_real"]
                p_new = op_adapt["preco_tela"]
                iv_new, iv_src_new = resolver_iv(p_new, preco, k_new, T, tipo_sinal, hv_20d, ivs_vizinhos)
                g_new = calculate_greeks(preco, k_new, T, iv_new, tipo_sinal, r=get_selic_anual())
                if delta_min <= abs(g_new["delta"]) <= delta_max:
                    opcao_real = op_adapt
                    strike_ref = k_new
                    preco_tela = p_new
                    ticker_opcao = op_adapt["ticker_opcao"]
                    _, dist_otm = classificar_moneyness_real(preco, strike_ref, tipo_sinal)
                    premio_est = estimar_premio_otm(preco, strike_ref, dte, hv_20d, tipo_sinal)
                    iv_impl, iv_source = iv_new, iv_src_new
                    iv_mercado = iv_impl if iv_source == "tela" else None
                    greeks = g_new
                    delta_abs = abs(greeks["delta"])
                    resgatado = True
        if not resgatado and opcao_real is None and strike_adapt != strike_ref:
            g_adapt = calculate_greeks(preco, strike_adapt, T, iv_impl, tipo_sinal, r=get_selic_anual())
            if delta_min <= abs(g_adapt["delta"]) <= delta_max:
                strike_ref = strike_adapt
                dist_otm = dist_otm_adapt
                premio_est = estimar_premio_otm(preco, strike_ref, dte, hv_20d, tipo_sinal)
                greeks = g_adapt
                delta_abs = abs(greeks["delta"])

    if delta_abs and not (delta_min <= delta_abs <= delta_max):
        if verbose:
            logger.info(f"⚠ {ticker_base}: |delta|={delta_abs:.2f} fora da faixa {modo} ideal ({delta_min:.2f}-{delta_max:.2f})")
        return None

    # O preço de tela vira a nossa entrada principal, se existir
    preco_base_calculo = preco_tela if preco_tela else premio_est

    # Calcula o spread da banda de entrada (ex: 3.5%, mas com mínimo de R$ 0.02 para cada lado)
    band_pct = CONFIG.get("buy_band_pct", 0.035)
    margem = max(preco_base_calculo * band_pct, 0.02)
    alvo1_pct      = cfg_m.alvo1_pct if cfg_m.alvo1_pct is not None else CONFIG["alvo1_pct"]
    alvo2_pct      = cfg_m.alvo2_pct if cfg_m.alvo2_pct is not None else CONFIG["alvo2_pct"]
    alvo_final_pct = cfg_m.alvo_final_pct if cfg_m.alvo_final_pct is not None else CONFIG["alvo_final_pct"]
    stop_pct       = cfg_m.stop_pct if cfg_m.stop_pct is not None else CONFIG["stop_pct"]

    entrada_min  = max(0.01, round(preco_base_calculo - margem, 2))
    entrada_max  = round(preco_base_calculo + margem, 2)
    alvo1        = round(preco_base_calculo * (1 + alvo1_pct),      2)
    alvo2        = round(preco_base_calculo * (1 + alvo2_pct),      2)
    alvo_final   = round(preco_base_calculo * (1 + alvo_final_pct), 2)
    stop         = round(preco_base_calculo * (1 + stop_pct),       2)

    book_until   = (datetime.now() + timedelta(days=CONFIG.get("book_days", 7))).strftime("%d/%m")
    risco        = preco_base_calculo - stop
    # R/R é informativo apenas (alvos/stop são % fixos → razão constante; não filtra).
    rr_alvo1     = round((alvo1 - preco_base_calculo) / risco, 2) if risco > 0 else 0
    rr_alvo2     = round((alvo2 - preco_base_calculo) / risco, 2) if risco > 0 else 0
    rr_final     = round((alvo_final - preco_base_calculo) / risco, 2) if risco > 0 else 0

    atr_series_ok = "atr" in df.columns and len(df) > 0
    atr_ativo = float(df["atr"].iloc[-1]) if atr_series_ok else preco * 0.02
    niveis_ativo = _niveis_ativo_atr(preco, atr_ativo, tipo_sinal)

    return {
        **niveis_ativo,
        "moneyness": modo, "stop_pct": round(stop_pct * 100, 1),
        "dist_otm": dist_otm, "strike_ref": strike_ref, "hv_20d": hv_20d,
        "iv_impl": iv_impl, "iv_source": iv_source, "iv_mercado": iv_mercado,
        "dte": dte, "mes_v": mes_v, "ano_v": ano_v,
        "vencimento_data": venc_data, "tipo_vencimento": tipo_venc, "codigo_semana": cod_semana,
        "premio_est": premio_est,
        "preco_tela": preco_tela, "ticker_opcao": ticker_opcao,
        "entrada_min": entrada_min, "entrada_max": entrada_max,
        "alvo1": alvo1, "alvo2": alvo2, "alvo_final": alvo_final, "stop": stop,
        "book_until": book_until, "greeks": greeks,
        "rr_alvo1": rr_alvo1, "rr_alvo2": rr_alvo2, "rr_final": rr_final,
        "preco_base_calculo": preco_base_calculo,
    }


def _montar_sinal(ticker_base: str, nome: str, tipo_sinal: str, direcao_label: str,
                  emoji: str, score: int, gatilhos: list, preco: float, ultimo, penult,
                  stoch_k: float, rsi: float, vol_ratio: float, estrutura: dict,
                  verbose: bool, bonus_sessao: int = 0) -> dict | None:
    """Calcula o score ponderado (shadow) e monta o dict final do sinal.
    Retorna None se o modo 'ponderado' reprovar."""
    try:
        score_pond = score_ponderado(
            ultimo, penult,
            option_price=estrutura["preco_base_calculo"],
            dte=estrutura["dte"], greeks=estrutura["greeks"], direction=tipo_sinal,
        )
        shadow_score = score_pond["score"]
        shadow_signal = score_pond["signal"]
        shadow_reasons = score_pond["reasons"]
    except Exception as e:
        if verbose:
            logger.warning(f"shadow score falhou para {ticker_base}: {e}")
        shadow_score, shadow_signal, shadow_reasons = None, None, []

    # No modo "ponderado" o ponderado decide; "classico" mantém comportamento atual
    if CONFIG.get("scoring_mode") == "ponderado":
        if not shadow_signal:
            if verbose:
                logger.info(f"⚠ {ticker_base}: score ponderado {shadow_score} abaixo do limiar")
            return None

    hv_20d = estrutura["hv_20d"]
    iv_mercado = estrutura["iv_mercado"]
    return {
        "emoji":        emoji,
        "ticker":       ticker_base,
        "nome":         nome,
        "tipo_sinal":   tipo_sinal,
        "direcao":      direcao_label,
        "preco_acao":   preco,
        "ticker_opcao": estrutura["ticker_opcao"],
        "moneyness":    estrutura.get("moneyness", "OTM"),
        "stop_pct":     estrutura.get("stop_pct"),
        "strike_ref":   estrutura["strike_ref"],
        "dist_otm_pct": round(estrutura["dist_otm"] * 100, 1),
        "hv_20d":       round(hv_20d * 100, 1),
        "iv_mercado":   round(iv_mercado * 100, 1) if iv_mercado else None,
        "iv_impl":      round(estrutura["iv_impl"] * 100, 1),
        "iv_source":    estrutura["iv_source"],
        "iv_rank":      estrutura.get("iv_rank"),
        "iv_premium":   estrutura.get("iv_premium"),
        "iv_filter_decisao": estrutura.get("iv_filter_decisao"),
        "dte":          estrutura["dte"],
        "mes_venc":     estrutura["mes_v"],
        "ano_venc":     estrutura["ano_v"],
        "vencimento_data": estrutura.get("vencimento_data"),
        "tipo_vencimento": estrutura.get("tipo_vencimento", "MENSAL"),
        "codigo_semana":   estrutura.get("codigo_semana", ""),
        "premio_est":   estrutura["premio_est"],
        "preco_tela":   estrutura["preco_tela"],
        "entrada_min":  estrutura["entrada_min"],
        "entrada_max":  estrutura["entrada_max"],
        "alvo1":        estrutura["alvo1"],
        "alvo2":        estrutura["alvo2"],
        "alvo_final":   estrutura["alvo_final"],
        "stop":         estrutura["stop"],
        "book_until":   estrutura["book_until"],
        "greeks":       estrutura["greeks"],
        "score_ponderado": shadow_score,
        "ponderado_passou": shadow_signal,
        "ponderado_reasons": shadow_reasons,
        "rr_alvo1":     estrutura["rr_alvo1"],
        "rr_alvo2":     estrutura["rr_alvo2"],
        "rr_final":     estrutura["rr_final"],
        "score":        score,
        "score_tecnico": score,
        "bonus_sessao":  bonus_sessao,
        "stoch_k":      stoch_k,
        "rsi":          rsi,
        "vol_ratio":    vol_ratio,
        "vol_media_20": float(ultimo.get("vol_media_20", 0)),
        "gatilhos":     gatilhos,
        "gatilhos_ids": estrutura.get("gatilhos_ids", []),
        "familias_ativas": estrutura.get("familias_ativas"),
        "score_familias_capped": estrutura.get("score_familias_capped"),
        "consenso_decisao": estrutura.get("consenso_decisao"),
        "setup":        estrutura.get("setup"),
        "setup_params_shadow": estrutura.get("setup_params_shadow"),
        "gatilhos_v2_ids": estrutura.get("gatilhos_v2_ids", []),
        "gatilhos_v2":     estrutura.get("gatilhos_v2", []),
        "score_v2_extra":  estrutura.get("score_v2_extra", 0),
        "redutores_v2":    estrutura.get("redutores_v2", []),
        "vetos_v2":        estrutura.get("vetos_v2", []),
        "classe_v2":       estrutura.get("classe_v2"),
        "razoes_downgrade_classe": estrutura.get("razoes_downgrade_classe", []),
        "divergencia_premio_pct": estrutura.get("divergencia_premio_pct"),
        "sizing_sugerido_pct": estrutura.get("sizing_sugerido_pct"),
        "ativo_entrada": estrutura.get("ativo_entrada"),
        "ativo_stop":    estrutura.get("ativo_stop"),
        "ativo_tp1":     estrutura.get("ativo_tp1"),
        "ativo_tp2":     estrutura.get("ativo_tp2"),
        "absorcao":      estrutura.get("absorcao"),
        "fluxo_persistencia_dias": estrutura.get("fluxo_persistencia_dias"),
        "cmf_z":         estrutura.get("cmf_z"),
        "cmf_norm":      estrutura.get("cmf_norm"),
        # Executabilidade (Fase 3 — shadow): lidos por persist_signals, SignalCard e Telegram
        "oi":            estrutura.get("oi"),
        "bid":           estrutura.get("bid"),
        "ask":           estrutura.get("ask"),
        "spread_pct":    estrutura.get("spread_pct"),
        "vxbr":          estrutura.get("vxbr"),
        "evento_label":  estrutura.get("evento_label"),
        "filtro_liquidez_decisao": estrutura.get("filtro_liquidez_decisao"),
        "filtro_liquidez_motivo":  estrutura.get("filtro_liquidez_motivo"),
        # Pacote Anti-Ruído v1: qualidade do movimento, MTF semanal, Squeeze e Expected Move
        "ker":                  estrutura.get("ker"),
        "chop":                 estrutura.get("chop"),
        "atr_stretch":          estrutura.get("atr_stretch"),
        "squeeze_on":           estrutura.get("squeeze_on"),
        "squeeze_release":      estrutura.get("squeeze_release"),
        "mtf_tendencia":        estrutura.get("mtf_tendencia"),
        "mtf_alinhado":         estrutura.get("mtf_alinhado"),
        "expected_move_pct":    estrutura.get("expected_move_pct"),
        "breakeven_preco":      estrutura.get("breakeven_preco"),
        "breakeven_dist_pct":   estrutura.get("breakeven_dist_pct"),
        "breakeven_em_sigmas":  estrutura.get("breakeven_em_sigmas"),
        # Cobertura & Contexto de Mercado: ROC 10d e Força Relativa vs IBOV (20d)
        "roc_10":               estrutura.get("roc_10"),
        "rs_ibov_20d":          estrutura.get("rs_ibov_20d"),
        "rs_ibov_alinhado":     estrutura.get("rs_ibov_alinhado"),
    }


def _analisar_ativo_modos(
    ticker: str,
    nome: str,
    modos: tuple[str, ...],
    interval: str = "1d",
    verbose: bool = False,
    df_provided: pd.DataFrame = None,
    indicators_calculated: bool = False,
    incluir_em_cooldown: bool = False,
    multi_vencimentos: bool = False,
) -> list[dict]:
    """Executa análise técnica, liquidez e contexto UMA única vez e monta os
    sinais para todos os `modos` de moneyness solicitados (ex.: ('OTM','ATM','ITM'))."""
    try:
        modos_validos = tuple(validar_moneyness(m) for m in modos)
        ticker_base = ticker.replace(".SA", "")

        df = _carregar_ohlcv(ticker, interval, df_provided, indicators_calculated, verbose)
        if df is None:
            return []

        ultimo    = df.iloc[-1]
        penult    = df.iloc[-2]

        preco     = float(ultimo["Close"])
        volume    = float(ultimo["Volume"])
        vol_med   = float(ultimo.get("vol_media_20", volume))

        if vol_med < CONFIG["min_volume_acoes"]:
            return []

        gat = _avaliar_gatilhos(df, ultimo, penult, preco, vol_med, volume)
        sinais_alta  = gat["sinais_alta"]
        sinais_baixa = gat["sinais_baixa"]
        score_alta   = gat["score_alta"]
        score_baixa  = gat["score_baixa"]
        stoch_k      = gat["stoch_k"]
        rsi          = gat["rsi"]
        vol_ratio    = gat["vol_ratio"]

        # ── BÔNUS DE SESSÃO (informativo — NÃO entra na decisão de emissão) ──
        bonus_sessao = score_horario()

        # ── DECISÃO (apenas score técnico/direcional) ─────────────────────
        MIN_SCORE = CONFIG["min_score"]
        if score_alta < MIN_SCORE and score_baixa < MIN_SCORE:
            return []

        # Empate exato = evidências de alta e baixa igualmente fortes — sinal
        # ambíguo, não um viés a favor de CALL. Não emite.
        if score_alta == score_baixa:
            if verbose:
                logger.info(f"⚖ {ticker_base}: empate alta×baixa (score={score_alta}) — sinal ambíguo, não emitido")
            return []

        if score_alta > score_baixa:
            tipo_sinal    = "CALL"
            score         = score_alta
            gatilhos      = sinais_alta
            direcao_label = "COMPRA DE CALL"
            emoji         = "🟢"
        else:
            tipo_sinal    = "PUT"
            score         = score_baixa
            gatilhos      = sinais_baixa
            direcao_label = "COMPRA DE PUT"
            emoji         = "🔴"

        # ── VETOS TÉCNICOS (matriz v2 §4 — shadow por padrão) ────────────
        vetos_v2 = avaliar_vetos_tecnicos(ultimo, tipo_sinal, score)
        vetos_ativos = [v for v in vetos_v2 if v["modo"] == "ativo"]
        if vetos_ativos:
            if verbose:
                motivos = "; ".join(v["motivo"] for v in vetos_ativos)
                logger.info(f"🚫 {ticker_base}: veto técnico bloqueou emissão ({motivos})")
            return []

        # ── REENTRADA por (ticker, direção, score) — só em produção ──────
        ticker_lock = get_ticker_lock(ticker_base)
        with ticker_lock:
            em_cooldown = df_provided is None and not is_reentrada_valida(ticker_base, tipo_sinal, score)
            if em_cooldown and not incluir_em_cooldown:
                if verbose:
                    logger.info(f"↩ {ticker_base}: reentrada bloqueada ({tipo_sinal}, score {score})")
                return []

            # ── ESTRUTURAS POR VENCIMENTO × MONEYNESS (reaproveitam o cache da chain) ────
            is_backtest = df_provided is not None
            if multi_vencimentos:
                data_ref_bt = None
                if is_backtest and len(df) > 0:
                    data_ref_bt = df.index[-1].to_pydatetime().date() if hasattr(df.index[-1], "to_pydatetime") else df.index[-1]
                    if hasattr(data_ref_bt, "date"):
                        data_ref_bt = data_ref_bt.date()
                vencimentos_alvo: list[dict | None] = listar_vencimentos_alvo(
                    ticker_base, hoje=data_ref_bt, incluir_reais=not is_backtest
                ) or [None]
            else:
                vencimentos_alvo = [None]

            estruturas_por_modo: list[tuple[str, dict]] = []
            for venc in vencimentos_alvo:
                for modo in modos_validos:
                    est = _montar_estrutura_opcao(
                        ticker_base, preco, tipo_sinal, df, interval, verbose,
                        is_backtest=is_backtest, moneyness=modo, vencimento=venc,
                    )
                    if est is not None:
                        estruturas_por_modo.append((modo, est))
            if not estruturas_por_modo:
                return []

            # ── FILTRO DE VOLATILIDADE (Camada 1.3 — shadow mode por padrão) ──
            rank_info = obter_iv_rank(ticker_base)
            filtro = avaliar_filtro_iv(rank_info["iv_rank"], rank_info["iv_premium"],
                                       rank_info["confiavel"], score)

            if CONFIG.get("iv_filter_mode") == "ativo":
                if filtro["decisao"] == "bloquear":
                    if verbose:
                        logger.info(f"🚫 {ticker_base}: filtro IV bloqueou emissão ({filtro['motivo']})")
                    return []
                if filtro["decisao"] == "exige_score_7" and score < 7:
                    if verbose:
                        logger.info(f"🚫 {ticker_base}: filtro IV exige score>=7, atual={score} ({filtro['motivo']})")
                    return []
            elif filtro["decisao"] != "normal" and verbose:
                logger.info(f"ℹ {ticker_base}: filtro IV (shadow) indicaria '{filtro['decisao']}' — {filtro['motivo']}")

            # ── LIQUIDEZ / EXECUTABILIDADE (Fase 3 Matriz v2 — shadow) ────────
            # Em backtest (df_provided) NÃO consultamos dados de hoje: option_liquidity
            # e calendar_events refletem o presente e contaminariam sinais históricos
            # com look-ahead. Campos ficam None ("desconhecido" — não penaliza).
            liquidity_info = None if is_backtest else obter_option_liquidity(
                ticker_base, datetime.now(timezone.utc).date()
            )
            oi = liquidity_info.get("oi") if liquidity_info else None
            bid = liquidity_info.get("bid") if liquidity_info else None
            ask = liquidity_info.get("ask") if liquidity_info else None
            spread_pct = liquidity_info.get("spread_pct") if liquidity_info else None
            vxbr = liquidity_info.get("vxbr") if liquidity_info else None
            evento_label = liquidity_info.get("evento_label") if liquidity_info else None

            # Fallback: sem evento em option_liquidity, consulta calendar_events
            # ANTES do veto shadow, para que o evento entre na decisão (fail-safe).
            if evento_label is None and not is_backtest:
                evento_label = obter_evento_na_data(datetime.now(timezone.utc).date())

            filtro_liq = avaliar_filtro_liquidez_shadow(
                oi, spread_pct, vxbr, evento_label, score,
            )
            # Shadow: NÃO bloqueia emissão — apenas telemetria (ativação na Fase 4)
            if filtro_liq["decisao"] not in (None, "normal") and verbose:
                logger.info(f"ℹ {ticker_base}: filtro liquidez (shadow) indicaria '{filtro_liq['decisao']}' — {filtro_liq['motivo']}")

            # ── FAMÍLIAS / CONSENSO / SETUP (Camada 2.1-2.2 — shadow) ─────────
            gatilhos_ids = gat["ids_alta"] if tipo_sinal == "CALL" else gat["ids_baixa"]
            familias = calcular_familias(gatilhos_ids)
            consenso_decisao = ("passaria" if (score >= MIN_SCORE and familias["familias_ativas"] >= 2)
                                else "bloquearia")
            setup = classificar_setup(familias["breakdown"])

            # ── TELEMETRIA MATRIZ v2 — Fase 1 (shadow) ────────────────────────
            v2 = gat.get("v2", {})
            if tipo_sinal == "CALL":
                gatilhos_v2_ids = v2.get("ids_alta_v2", [])
                score_v2_extra = v2.get("score_alta_v2", 0)
                redutores_v2 = v2.get("redutores_alta", [])
            else:
                gatilhos_v2_ids = v2.get("ids_baixa_v2", [])
                score_v2_extra = v2.get("score_baixa_v2", 0)
                redutores_v2 = v2.get("redutores_baixa", [])
            # Indicadores PUCK expostos na telemetria do sinal (NaN-safe -> None)
            _cmfz, _cmfn = ultimo.get("cmf_z"), ultimo.get("cmf_norm")
            cmf_z = float(_cmfz) if _cmfz is not None and _cmfz == _cmfz else None
            cmf_norm = float(_cmfn) if _cmfn is not None and _cmfn == _cmfn else None

            # ── CLASSE v2 E CAMPOS INFORMATIVOS (matriz v2 Fase 2) ──────────────
            classe_v2, razoes_downgrade = calcular_classe_v2(
                score + score_v2_extra - sum(r["pontos"] for r in redutores_v2),
                familias["breakdown"],
                score
            )
            # Modificadores PUCK (absorção / persistência) — shadow
            absorcao_raw = ultimo.get("absorcao", False)
            absorcao = bool(absorcao_raw) if absorcao_raw == absorcao_raw else False
            persist_col = "fluxo_persist_pos" if tipo_sinal == "CALL" else "fluxo_persist_neg"
            persist_raw = ultimo.get(persist_col, 0)
            persist = int(persist_raw) if persist_raw == persist_raw else 0  # NaN-safe
            classe_v2, razoes_downgrade = _aplicar_modificadores_classe_puck(
                classe_v2, razoes_downgrade, absorcao, persist, tipo_sinal)

            # Position sizing sugestivo (checklist §6.33 da matriz)
            sizing_sugerido = sizing_sugerido_pct(preco, ultimo.get("atr", 0.0), risco_pct=1.0)

            # Pacote Anti-Ruído v1: KER, CHOP, Esticamento ATR, TTM Squeeze e MTF semanal
            def _num_safe(val, ndigits: int = 2) -> float | None:
                return round(float(val), ndigits) if val is not None and val == val else None

            ker_val = _num_safe(ultimo.get("ker"), 2)
            chop_val = _num_safe(ultimo.get("chop"), 1)
            atr_stretch_val = _num_safe(ultimo.get("atr_stretch"), 2)
            roc_10_val = _num_safe(ultimo.get("roc_10"), 1)
            ret_20_val = _num_safe(ultimo.get("ret_20"), 2)
            ret_ibov_20d = None if is_backtest else obter_retorno_ibov_20d()
            rs_ibov_20d, rs_ibov_alinhado = classificar_rs_ibov(
                ret_20_val, ret_ibov_20d, tipo_sinal
            )
            squeeze_on_val = bool(ultimo.get("squeeze_on", False))
            squeeze_release_val = bool(ultimo.get("squeeze_release", False))
            mtf_info = calcular_tendencia_semanal(df)
            mtf_tendencia = mtf_info["direcao"]
            mtf_alinhado = semanal_alinhado(mtf_tendencia, tipo_sinal)

            telemetria_comum = {
                "iv_rank": rank_info["iv_rank"],
                "iv_premium": rank_info["iv_premium"],
                "iv_filter_decisao": filtro["decisao"],
                "oi": oi,
                "bid": bid,
                "ask": ask,
                "spread_pct": spread_pct,
                "vxbr": vxbr,
                "evento_label": evento_label,
                "filtro_liquidez_decisao": filtro_liq["decisao"],
                "filtro_liquidez_motivo": filtro_liq["motivo"],
                "gatilhos_ids": gatilhos_ids,
                "familias_ativas": familias["familias_ativas"],
                "score_familias_capped": familias["score_capped"],
                "consenso_decisao": consenso_decisao,
                "setup": setup,
                "setup_params_shadow": parametros_setup_shadow(setup),
                "gatilhos_v2_ids": gatilhos_v2_ids,
                "gatilhos_v2": (v2.get("sinais_alta_v2", []) if tipo_sinal == "CALL"
                                else v2.get("sinais_baixa_v2", [])),
                "score_v2_extra": score_v2_extra,
                "redutores_v2": redutores_v2,
                "vetos_v2": vetos_v2,
                "cmf_z": cmf_z,
                "cmf_norm": cmf_norm,
                "classe_v2": classe_v2,
                "razoes_downgrade_classe": razoes_downgrade,
                "absorcao": absorcao,
                "fluxo_persistencia_dias": persist,
                "sizing_sugerido_pct": sizing_sugerido,
                "ker": ker_val,
                "chop": chop_val,
                "atr_stretch": atr_stretch_val,
                "roc_10": roc_10_val,
                "rs_ibov_20d": rs_ibov_20d,
                "rs_ibov_alinhado": rs_ibov_alinhado,
                "squeeze_on": squeeze_on_val,
                "squeeze_release": squeeze_release_val,
                "mtf_tendencia": mtf_tendencia,
                "mtf_alinhado": mtf_alinhado,
            }

            # Sinal em cooldown (ou exploração manual ITM/ATM) não re-registra cooldown OTM.
            if df_provided is None and not em_cooldown and any(m == "OTM" for m, _ in estruturas_por_modo):
                registrar_sinal(ticker_base, tipo_sinal, score)

            sinais_emitidos: list[dict] = []
            for _modo, estrutura in estruturas_por_modo:
                estrutura.update(telemetria_comum)
                premio_real = estrutura.get("preco_opcao", 0.0)
                premio_bs = estrutura.get("premio_bs", 0.0)
                estrutura["divergencia_premio_pct"] = divergencia_premio_pct(premio_real, premio_bs)
                estrutura.update(calcular_expected_move_e_breakeven(
                    preco=preco,
                    strike=estrutura["strike_ref"],
                    premio=estrutura["preco_base_calculo"],
                    dte=estrutura["dte"],
                    iv_impl=estrutura["iv_impl"],
                    tipo_sinal=tipo_sinal,
                ))

                sinal = _montar_sinal(ticker_base, nome, tipo_sinal, direcao_label, emoji, score,
                                      gatilhos, preco, ultimo, penult, stoch_k, rsi, vol_ratio,
                                      estrutura, verbose, bonus_sessao=bonus_sessao)
                if sinal is not None:
                    sinal["em_cooldown"] = em_cooldown
                    try:
                        sinal["perfis_risco"] = avaliar_perfis_risco(sinal)
                    except Exception as e:
                        logger.warning(f"Falha ao avaliar perfis de risco de {ticker_base}: {e}")
                        sinal["perfis_risco"] = None
                    try:
                        sinal["qualidade_sinal"] = avaliar_qualidade_sinal(sinal)
                    except Exception as e:
                        logger.warning(f"Falha ao avaliar qualidade anti-ruído de {ticker_base}: {e}")
                        sinal["qualidade_sinal"] = None
                    try:
                        sinal.update(classificar_setup_e_gestao(sinal))
                    except Exception as e:
                        logger.warning(f"Falha ao classificar setup/gestão de {ticker_base}: {e}")
                    try:
                        from backend.domain.confluence import calcular_confluencia, calcular_metricas_opcoes
                        hv_pct_val = _num_safe(ultimo.get("hv_percentile"), 1)
                        metricas_op = calcular_metricas_opcoes(
                            premio=sinal.get("preco_tela") if sinal.get("preco_tela") is not None else sinal.get("premio_est"),
                            alvo1=sinal.get("alvo1"),
                            stop=sinal.get("stop"),
                            prob_profit=(sinal.get("greeks") or {}).get("prob_profit"),
                            iv_impl=sinal.get("iv_impl"),
                            hv_20d=sinal.get("hv_20d"),
                            iv_rank=sinal.get("iv_rank"),
                            hv_percentile=hv_pct_val,
                            preco_tela=sinal.get("preco_tela"),
                            oi=sinal.get("oi"),
                            spread_pct=sinal.get("spread_pct"),
                            vol_ratio=sinal.get("vol_ratio"),
                            dte=sinal.get("dte"),
                        )
                        sinal["metricas_opcoes"] = metricas_op
                        sinal["confluencia"] = calcular_confluencia(
                            df=df,
                            tipo_sinal=tipo_sinal,
                            setup=sinal.get("setup_operacional"),
                            mtf_alinhado=mtf_alinhado,
                            iv_rank=sinal.get("iv_rank"),
                            iv_hv_spread_pp=metricas_op.get("iv_hv_spread_pp"),
                        )
                    except Exception as e:
                        logger.warning(f"Falha ao calcular confluência/métricas de {ticker_base}: {e}")
                    sinais_emitidos.append(sinal)

            # Anexa mini-tabela comparativa (ITM · ATM · OTM) do mesmo vencimento em cada sinal
            if len(sinais_emitidos) > 1:
                ordem_m = {"ITM": 0, "ATM": 1, "OTM": 2}
                por_venc: dict[str, list[dict]] = {}
                for s in sinais_emitidos:
                    vkey = s.get("vencimento_data") or f"{s.get('ano_venc')}-{s.get('mes_venc')}"
                    por_venc.setdefault(vkey, []).append(s)
                for grupo in por_venc.values():
                    if len(grupo) <= 1:
                        continue
                    grupo_ord = sorted(grupo, key=lambda x: ordem_m.get(x.get("moneyness", "OTM"), 9))
                    comparativo = [
                        {
                            "moneyness": g.get("moneyness", "OTM"),
                            "ticker_opcao": g.get("ticker_opcao"),
                            "strike_ref": g.get("strike_ref"),
                            "premio": g.get("preco_tela") if g.get("preco_tela") is not None else g.get("premio_est"),
                            "cotacao_real": g.get("preco_tela") is not None,
                            "delta": round(float((g.get("greeks") or {}).get("delta")), 2)
                            if (g.get("greeks") or {}).get("delta") is not None
                            else None,
                            "stop_pct": g.get("stop_pct"),
                            "alvo1": g.get("alvo1"),
                            "alvo2": g.get("alvo2"),
                            "stop": g.get("stop"),
                        }
                        for g in grupo_ord
                    ]
                    for g in grupo:
                        g["series_comparativo"] = comparativo

            return sinais_emitidos

    except Exception as e:
        # Sempre loga (com stack trace): cron e SSE rodam com verbose=False e uma
        # exceção aqui viraria "0 sinais" sem nenhum rastro.
        logger.exception(f"✗ Erro {ticker}: {e}")
        return []


def analisar_ativo(ticker: str, nome: str, interval: str = "1d", verbose: bool = False, df_provided: pd.DataFrame = None, indicators_calculated: bool = False, incluir_em_cooldown: bool = False, moneyness: str = "OTM") -> dict | None:
    """
    Analisa um ativo e retorna sinal de opção se critérios forem atendidos.
    Pode receber df_provided para testes e backtest, ou baixar direto via yfinance.

    incluir_em_cooldown: quando True (scan manual), um sinal bloqueado apenas
    pela regra de reentrada ainda é retornado, marcado com em_cooldown=True e
    SEM re-registrar o cooldown — o chamador decide exibi-lo, mas não deve
    persistir nem notificar (o dedup continua valendo para esses caminhos).
    moneyness: 'ITM', 'ATM' ou 'OTM' (padrão). Séries ITM/ATM não registram
    cooldown para não interferir no fluxo OTM em produção.
    """
    res = _analisar_ativo_modos(
        ticker, nome, (moneyness,),
        interval=interval, verbose=verbose, df_provided=df_provided,
        indicators_calculated=indicators_calculated,
        incluir_em_cooldown=incluir_em_cooldown,
    )
    return res[0] if res else None


def analisar_ativo_todas_series(
    ticker: str,
    nome: str,
    interval: str = "1d",
    verbose: bool = False,
    df_provided: pd.DataFrame = None,
    indicators_calculated: bool = False,
    incluir_em_cooldown: bool = False,
    multi_vencimentos: bool = True,
) -> list[dict]:
    """Analisa o ativo uma única vez e devolve todas as séries elegíveis
    (OTM, ATM e ITM) nos vencimentos-alvo (próximos 2 semanais reais + 3 mensais)
    para filtragem instantânea no frontend sem re-scan."""
    return _analisar_ativo_modos(
        ticker, nome, ("OTM", "ATM", "ITM"),
        interval=interval, verbose=verbose, df_provided=df_provided,
        indicators_calculated=indicators_calculated,
        incluir_em_cooldown=incluir_em_cooldown,
        multi_vencimentos=multi_vencimentos,
    )
