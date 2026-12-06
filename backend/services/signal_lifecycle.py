"""Motor de ciclo de vida automático dos sinais (Fase 3).

Avalia sinais abertos gravados em `public.signals` contra a cotação/prêmio atual
e classifica cada sinal em um dos 5 estados auditáveis:
    ACTIVE -> TARGET_1 -> TARGET_2 -> STOPPED -> EXPIRED
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

from backend.domain.greeks import RISK_FREE_RATE_DEFAULT, bs_call_price, bs_put_price
from backend.domain.options_math import _data_terceira_sexta
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

LIFECYCLE_STATES = ("ACTIVE", "TARGET_1", "TARGET_2", "STOPPED", "EXPIRED")
FINAL_STATES = ("TARGET_2", "STOPPED", "EXPIRED")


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


def _estimate_option_price(
    signal: dict[str, Any],
    spot_atual: float,
    hoje: date,
    expiry: date | None,
) -> float | None:
    """Estima o prêmio atual via Black-Scholes quando não há cotação de book."""
    strike = signal.get("strike_ref")
    if not strike or strike <= 0 or spot_atual <= 0:
        return None

    tipo_raw = str(signal.get("tipo_sinal") or "CALL").upper()
    opt_type = "put" if tipo_raw == "PUT" else "call"

    if expiry is not None:
        days_left = (expiry - hoje).days
    else:
        days_left = int(signal.get("dte") or 15)

    if days_left <= 0:
        # Valor intrínseco no vencimento
        intrinsic = max(0.0, spot_atual - float(strike)) if opt_type == "call" else max(0.0, float(strike) - spot_atual)
        return round(intrinsic, 4)

    T = max(days_left, 1) / 365.0
    sigma_raw = signal.get("iv_mercado") or signal.get("hv_20d") or 30.0
    sigma = float(sigma_raw) / 100.0 if float(sigma_raw) > 1.5 else float(sigma_raw)
    sigma = max(0.08, min(1.5, sigma))

    try:
        if opt_type == "put":
            price = bs_put_price(S=float(spot_atual), K=float(strike), T=T, r=RISK_FREE_RATE_DEFAULT, sigma=sigma)
        else:
            price = bs_call_price(S=float(spot_atual), K=float(strike), T=T, r=RISK_FREE_RATE_DEFAULT, sigma=sigma)
        return round(max(0.0, float(price)), 4)
    except Exception:
        return None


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
        premio_eval = _estimate_option_price(signal, float(spot_atual), hoje, expiry)

    is_expired = expiry is not None and hoje > expiry

    status = "ACTIVE"
    if premio_eval is not None:
        if alvo2 is not None and premio_eval >= alvo2:
            status = "TARGET_2"
        elif alvo1 is not None and premio_eval >= alvo1:
            status = "TARGET_1"
        elif stop is not None and premio_eval <= stop:
            status = "STOPPED"
        elif is_expired:
            status = "EXPIRED"
        else:
            status = "ACTIVE"
    elif is_expired:
        status = "EXPIRED"

    resultado_pct: float | None = None
    if premio_eval is not None and premio_entrada and premio_entrada > 0:
        resultado_pct = round(((premio_eval - premio_entrada) / premio_entrada) * 100.0, 2)

    return {
        "lifecycle_status": status,
        "resultado_final_pct": resultado_pct,
        "premio_atual": premio_eval,
        "spot_atual": spot_atual,
        "expiry_date": expiry.isoformat() if expiry else None,
    }


def _fetch_latest_spots(tickers: list[str]) -> dict[str, float]:
    """Baixa última cotação de fechamento via yfinance em lote (fail-safe)."""
    if not tickers:
        return {}
    try:
        import yfinance as yf
    except Exception:
        return {}

    yf_map = {t: (t if t.endswith(".SA") else f"{t}.SA") for t in sorted(set(tickers))}
    symbols = list(yf_map.values())
    spots: dict[str, float] = {}
    try:
        df = yf.download(
            symbols,
            period="5d",
            interval="1d",
            progress=False,
            auto_adjust=True,
            group_by="ticker",
            timeout=15,
        )
        for tk, sym in yf_map.items():
            try:
                close = df["Close"].dropna() if len(symbols) == 1 else df[sym]["Close"].dropna()
                if len(close) > 0:
                    spots[tk] = round(float(close.iloc[-1]), 2)
            except Exception:
                continue
    except Exception as e:
        logger.warning(f"[lifecycle] Falha ao buscar cotações em lote: {e}")
    return spots


def refresh_signals_lifecycle(days: int = 30, dry_run: bool = False) -> dict[str, Any]:
    """Atualiza o ciclo de vida dos sinais recentes no Supabase (fail-safe)."""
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
    spots = _fetch_latest_spots(tickers)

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
        spot = spots.get(tk)
        ev = evaluate_signal_lifecycle(row, spot_atual=spot)
        new_status = ev["lifecycle_status"]
        by_status[new_status] = by_status.get(new_status, 0) + 1
        evaluated += 1

        if dry_run or not row.get("id"):
            continue

        if new_status != current_status or ev["resultado_final_pct"] is not None:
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
