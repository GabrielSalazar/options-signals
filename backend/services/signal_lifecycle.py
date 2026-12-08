"""Motor de ciclo de vida automático dos sinais (Fase 3).

Avalia sinais abertos gravados em `public.signals` contra a cotação/prêmio atual
e classifica cada sinal em um dos 5 estados auditáveis:
    ACTIVE -> TARGET_1 -> TARGET_2 -> STOPPED -> EXPIRED

O prêmio atual é estimado por Black-Scholes com a vol implícita que reproduz o
prêmio de ENTRADA (calibração): com spot e data inalterados o resultado é ~0%,
e só movimento do ativo/tempo gera ganho ou perda. A máquina de estados é
monotônica: estados finais nunca mudam e TARGET_1 só evolui para TARGET_2.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from backend.domain.greeks import RISK_FREE_RATE_DEFAULT, bs_call_price, bs_put_price
from backend.domain.options_math import _data_terceira_sexta
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

LIFECYCLE_STATES = ("ACTIVE", "TARGET_1", "TARGET_2", "STOPPED", "EXPIRED")
FINAL_STATES = ("TARGET_2", "STOPPED", "EXPIRED")

_SIGMA_MIN, _SIGMA_MAX = 0.01, 5.0
_BRT = timezone(timedelta(hours=-3))  # B3 (sem horário de verão desde 2019)


def _resolve_expiry_date(signal: dict[str, Any]) -> date | None:
    """Resolve a data de vencimento do sinal (ISO ou 3ª sexta de mes_venc/ano_venc)."""
    venc_iso = signal.get("vencimento_data")
    if isinstance(venc_iso, str) and len(venc_iso) >= 10:
        try:
            return date.fromisoformat(venc_iso[:10])
        except ValueError:
            pass
    mes = signal.get("mes_venc")
    ano = signal.get("ano_venc")
    if mes and ano:
        try:
            return _data_terceira_sexta(int(ano), int(mes))
        except Exception:
            return None
    return None


def _parse_entry_date(signal: dict[str, Any]) -> date | None:
    ts = signal.get("timestamp")
    if isinstance(ts, str) and len(ts) >= 10:
        try:
            return date.fromisoformat(ts[:10])
        except ValueError:
            return None
    return None


def _pricer(opt_type: str) -> Callable[..., float]:
    return bs_put_price if opt_type == "put" else bs_call_price


def _calibrate_sigma(opt_type: str, spot: float, strike: float, T: float, premio: float) -> float | None:
    """Vol implícita que reproduz `premio` (bisseção). None se o prêmio é inalcançável."""
    pricer = _pricer(opt_type)

    def price(sigma: float) -> float:
        return pricer(S=spot, K=strike, T=T, r=RISK_FREE_RATE_DEFAULT, sigma=sigma)

    lo, hi = _SIGMA_MIN, _SIGMA_MAX
    if not (price(lo) <= premio <= price(hi)):
        return None
    for _ in range(60):
        mid = (lo + hi) / 2.0
        if price(mid) < premio:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2.0


def _estimate_option_price(
    signal: dict[str, Any],
    spot_atual: float,
    hoje: date,
    expiry: date | None,
    premio_entrada: float | None,
) -> float | None:
    """Estima o prêmio atual via BS calibrado no prêmio de entrada (None se não calibrável)."""
    strike = signal.get("strike_ref")
    if not strike or strike <= 0 or spot_atual <= 0 or expiry is None:
        return None
    strike = float(strike)
    opt_type = "put" if str(signal.get("tipo_sinal") or "CALL").upper() == "PUT" else "call"

    days_left = (expiry - hoje).days
    if days_left == 0:
        # Dia do vencimento: o preço do job (12:15/15:15/17:15) é intradiário e um estado
        # final seria irreversível. Avalia no pregão seguinte pelo fechamento do vencimento.
        return None
    if days_left < 0:
        intrinsic = max(0.0, spot_atual - strike) if opt_type == "call" else max(0.0, strike - spot_atual)
        return round(intrinsic, 4)

    entry_date = _parse_entry_date(signal)
    spot_entrada = signal.get("preco_acao")
    if entry_date is None or not spot_entrada or not premio_entrada or premio_entrada <= 0:
        return None
    days_entry = (expiry - entry_date).days
    if days_entry <= 0:
        return None

    try:
        sigma = _calibrate_sigma(opt_type, float(spot_entrada), strike, days_entry / 365.0, premio_entrada)
        if sigma is None:
            return None
        price = _pricer(opt_type)(
            S=float(spot_atual), K=strike, T=days_left / 365.0, r=RISK_FREE_RATE_DEFAULT, sigma=sigma
        )
        return round(max(0.0, float(price)), 4)
    except Exception:
        return None


def _classify(
    premio: float | None,
    alvo1: float | None,
    alvo2: float | None,
    stop: float | None,
    is_expired: bool,
) -> str:
    if premio is not None:
        if alvo2 is not None and premio >= alvo2:
            return "TARGET_2"
        if alvo1 is not None and premio >= alvo1:
            return "TARGET_1"
        if stop is not None and premio <= stop:
            return "STOPPED"
    return "EXPIRED" if is_expired else "ACTIVE"


def _apply_transition(
    signal: dict[str, Any], raw_status: str, resultado_pct: float | None
) -> tuple[str, float | None]:
    """Transição monotônica: final não muda; TARGET_1 só evolui para TARGET_2.

    Quando o estado é mantido, o resultado gravado (o do momento em que o estado foi
    atingido) é preservado em vez de reavaliado.
    """
    current = signal.get("lifecycle_status")
    stored = signal.get("resultado_final_pct")
    if current in FINAL_STATES:
        return current, stored
    if current == "TARGET_1" and raw_status != "TARGET_2":
        return "TARGET_1", stored
    return raw_status, resultado_pct


def evaluate_signal_lifecycle(
    signal: dict[str, Any],
    spot_atual: float | None = None,
    premio_atual: float | None = None,
    hoje: date | None = None,
) -> dict[str, Any]:
    """Avalia o estado atual do ciclo de vida de um sinal (função pura)."""
    hoje = hoje or date.today()
    expiry = _resolve_expiry_date(signal)

    premio_entrada = (
        signal.get("preco_tela")
        or signal.get("premio_est")
        or signal.get("entrada_max")
        or signal.get("entrada_min")
    )
    premio_entrada = float(premio_entrada) if premio_entrada is not None else None

    alvo1 = float(signal["alvo1"]) if signal.get("alvo1") is not None else None
    alvo2 = float(signal["alvo2"]) if signal.get("alvo2") is not None else None
    stop = float(signal["stop"]) if signal.get("stop") is not None else None

    premio_eval = float(premio_atual) if premio_atual is not None else None
    if premio_eval is None and spot_atual is not None:
        premio_eval = _estimate_option_price(signal, float(spot_atual), hoje, expiry, premio_entrada)

    is_expired = expiry is not None and hoje > expiry
    raw_status = _classify(premio_eval, alvo1, alvo2, stop, is_expired)

    # Sem prêmio novo, mantém o último resultado conhecido (não apaga a marcação).
    resultado_pct: float | None = signal.get("resultado_final_pct")
    if premio_eval is not None and premio_entrada and premio_entrada > 0:
        resultado_pct = round(((premio_eval - premio_entrada) / premio_entrada) * 100.0, 2)

    status, resultado_pct = _apply_transition(signal, raw_status, resultado_pct)

    return {
        "lifecycle_status": status,
        "resultado_final_pct": resultado_pct,
        "premio_atual": premio_eval,
        "spot_atual": spot_atual,
        "expiry_date": expiry.isoformat() if expiry else None,
    }


def _close_series(df: Any, sym: str) -> Any:
    """Série de fechamentos de `sym` (yfinance multi-ticker ou layout plano de 1 ticker)."""
    for getter in (lambda: df[sym]["Close"], lambda: df["Close"]):
        try:
            serie = getter()
        except (KeyError, TypeError):
            continue
        if hasattr(serie, "columns"):
            serie = serie.iloc[:, 0]
        return serie.dropna()
    return None


def _fetch_spot_history(tickers: list[str], days: int) -> dict[str, list[tuple[date, float]]]:
    """Fechamentos diários via yfinance em lote (fail-safe), cobrindo a janela dos sinais."""
    if not tickers:
        return {}
    try:
        import yfinance as yf
    except Exception:
        return {}

    yf_map = {t: (t if t.endswith(".SA") else f"{t}.SA") for t in sorted(set(tickers))}
    symbols = list(yf_map.values())
    history: dict[str, list[tuple[date, float]]] = {}
    try:
        df = yf.download(
            symbols,
            period="3mo" if days <= 75 else "1y",
            interval="1d",
            progress=False,
            auto_adjust=False,  # fechamento do dia, sem reescrita por proventos posteriores
            group_by="ticker",
            timeout=15,
        )
        for tk, sym in yf_map.items():
            serie = _close_series(df, sym)
            if serie is None or len(serie) == 0:
                continue
            history[tk] = [(ts.date(), round(float(v), 2)) for ts, v in serie.items()]
    except Exception as e:
        logger.warning(f"[lifecycle] Falha ao buscar cotações em lote: {e}")
    return history


def _spot_on_or_before(history: list[tuple[date, float]], ref: date) -> float | None:
    """Último fechamento em ou antes de `ref` (spot do dia do vencimento para sinais vencidos)."""
    spot = None
    for d, close in history:
        if d > ref:
            break
        spot = close
    return spot


def refresh_signals_lifecycle(
    days: int = 30, dry_run: bool = False, hoje: date | None = None
) -> dict[str, Any]:
    """Atualiza o ciclo de vida dos sinais recentes no Supabase (fail-safe).

    Só grava linhas cujo estado ou resultado mudou. Sinais vencidos são avaliados
    pelo fechamento do dia do vencimento, não pelo spot posterior.
    """
    hoje = hoje or datetime.now(_BRT).date()
    supabase = get_supabase()
    if not supabase:
        return {
            "evaluated": 0,
            "updated": 0,
            "schema_ready": False,
            "by_status": {},
            "source": "unavailable",
        }

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    try:
        res = (
            supabase.table("signals")
            .select("*")
            .gte("timestamp", cutoff)
            .order("timestamp", desc=True)
            .limit(300)
            .execute()
        )
        rows = res.data or []
    except Exception as e:
        logger.error(f"[lifecycle] Erro ao carregar sinais: {e}")
        return {"evaluated": 0, "updated": 0, "error": str(e), "by_status": {}}

    if not rows:
        return {"evaluated": 0, "updated": 0, "schema_ready": True, "by_status": {}}

    tickers = [str(r.get("ticker", "")).upper() for r in rows if r.get("ticker")]
    history = _fetch_spot_history(tickers, days)

    now_iso = datetime.now(timezone.utc).isoformat()
    by_status: dict[str, int] = {}
    evaluated = 0
    updated = 0
    schema_ready = True

    for row in rows:
        current_status = row.get("lifecycle_status")
        if current_status in FINAL_STATES:
            by_status[current_status] = by_status.get(current_status, 0) + 1
            continue

        tk = str(row.get("ticker", "")).upper()
        expiry = _resolve_expiry_date(row)
        ref_date = min(hoje, expiry) if expiry else hoje
        spot = _spot_on_or_before(history.get(tk, []), ref_date)
        if spot is None and expiry is not None and hoje > expiry:
            # Sem o fechamento do vencimento (ex.: falha do yfinance) não finaliza: tenta de novo.
            continue
        ev = evaluate_signal_lifecycle(row, spot_atual=spot, hoje=hoje)
        new_status = ev["lifecycle_status"]
        by_status[new_status] = by_status.get(new_status, 0) + 1
        evaluated += 1

        if dry_run or not row.get("id"):
            continue

        if new_status == current_status and ev["resultado_final_pct"] == row.get("resultado_final_pct"):
            continue
        try:
            (
                supabase.table("signals")
                .update({
                    "lifecycle_status": new_status,
                    "resultado_final_pct": ev["resultado_final_pct"],
                    "status_updated_at": now_iso,
                })
                .eq("id", row["id"])
                .execute()
            )
            updated += 1
        except Exception as e:
            msg = str(e)
            if "lifecycle_status" in msg or "PGRST204" in msg or "42703" in msg:
                schema_ready = False
                logger.warning(
                    "[lifecycle] Coluna lifecycle_status ausente no Supabase — "
                    "aplique supabase/migrations/021_signals_lifecycle_status.sql"
                )
                break
            logger.warning(f"[lifecycle] Erro ao atualizar sinal {row.get('id')}: {e}")

    logger.info(f"[lifecycle] Avaliados={evaluated}, Atualizados={updated}, Estados={by_status}")
    return {
        "evaluated": evaluated,
        "updated": updated,
        "schema_ready": schema_ready,
        "by_status": by_status,
    }
