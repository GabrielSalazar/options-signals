"""Implementação vetorizada e estritamente causal dos indicadores técnicos e de mercado.

Todos os indicadores aqui operam sobre DataFrames `datas x tickers` (ou Series para
sinais agregados de mercado) olhando EXCLUSIVAMENTE para trás (zero `.bfill()`,
zero `center=True` sem atraso de confirmação, zero dados futuros).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import preco_volume as pv

_EPS = 1e-12


def _as_df(x: pd.DataFrame | pd.Series) -> tuple[pd.DataFrame, bool]:
    if isinstance(x, pd.Series):
        return x.to_frame("_s"), True
    return x, False


def _ret(df: pd.DataFrame, foi_series: bool) -> pd.DataFrame | pd.Series:
    return df["_s"] if foi_series else df


# ── TENDÊNCIA (1–24) ────────────────────────────────────────────────────────


def sma(fech: pd.DataFrame | pd.Series, n: int = 20):
    return fech.rolling(n, min_periods=n).mean()


def ema(fech: pd.DataFrame | pd.Series, n: int = 21):
    res = fech.ewm(span=n, adjust=False, min_periods=n).mean()
    return res


def wma(fech: pd.DataFrame | pd.Series, n: int = 20):
    df, is_s = _as_df(fech)
    pesos = np.arange(1, n + 1, dtype=float)
    pesos /= pesos.sum()
    arr = df.to_numpy(dtype=float)
    out = np.full_like(arr, np.nan)
    if len(arr) >= n:
        # Produto matricial vetorizado em blocos de 32 colunas para limitar pico de RAM
        from numpy.lib.stride_tricks import sliding_window_view

        n_cols = arr.shape[1]
        for c0 in range(0, n_cols, 32):
            c1 = min(c0 + 32, n_cols)
            janelas = sliding_window_view(arr[:, c0:c1], window_shape=n, axis=0)
            out[n - 1 :, c0:c1] = np.tensordot(janelas, pesos, axes=([2], [0]))
    return _ret(pd.DataFrame(out, index=df.index, columns=df.columns), is_s)


def hma(fech: pd.DataFrame | pd.Series, n: int = 20):
    metade = max(2, n // 2)
    raiz = max(2, int(round(np.sqrt(n))))
    raw = 2.0 * wma(fech, metade) - wma(fech, n)
    return wma(raw, raiz)


def kama(fech: pd.DataFrame | pd.Series, n: int = 10, rapido: int = 2, lento: int = 30):
    df, is_s = _as_df(fech)
    arr = df.to_numpy(dtype=float)
    t_len, n_cols = arr.shape
    out = np.full_like(arr, np.nan)
    if t_len <= n:
        return _ret(pd.DataFrame(out, index=df.index, columns=df.columns), is_s)

    sc_fast = 2.0 / (rapido + 1.0)
    sc_slow = 2.0 / (lento + 1.0)
    change = np.abs(arr[n:] - arr[:-n])
    diff_abs = np.abs(np.diff(arr, axis=0))
    # Volatilidade acumulada em janela n
    csum = np.vstack([np.zeros((1, n_cols)), np.cumsum(np.nan_to_num(diff_abs, nan=0.0), axis=0)])
    vol = csum[n:] - csum[:-n]
    er = np.where(vol > _EPS, change / np.where(vol > _EPS, vol, 1.0), 0.0)
    sc = (er * (sc_fast - sc_slow) + sc_slow) ** 2

    # Inicializa no primeiro valor válido a partir de n
    out[n - 1] = arr[n - 1]
    for i in range(n, t_len):
        prev = out[i - 1]
        cur = arr[i]
        # Se prev ainda NaN (ativo começou depois), inicializa em cur
        init = np.isnan(prev) & ~np.isnan(cur)
        atual = np.where(init, cur, prev + sc[i - n] * (cur - prev))
        atual = np.where(np.isnan(cur), prev, atual)
        out[i] = atual
    out[:n] = np.nan
    return _ret(pd.DataFrame(out, index=df.index, columns=df.columns), is_s)


def dema(fech: pd.DataFrame | pd.Series, n: int = 20):
    e1 = ema(fech, n)
    e2 = ema(e1, n)
    return 2.0 * e1 - e2


def tema(fech: pd.DataFrame | pd.Series, n: int = 20):
    e1 = ema(fech, n)
    e2 = ema(e1, n)
    e3 = ema(e2, n)
    return 3.0 * e1 - 3.0 * e2 + e3


def macd(fech: pd.DataFrame | pd.Series, rapida: int = 12, lenta: int = 26, sinal: int = 9):
    linha = ema(fech, rapida) - ema(fech, lenta)
    sig = ema(linha, sinal)
    hist = linha - sig
    return linha, sig, hist


def ppo(fech: pd.DataFrame | pd.Series, rapida: int = 12, lenta: int = 26, sinal: int = 9):
    e_rap = ema(fech, rapida)
    e_len = ema(fech, lenta)
    linha = 100.0 * (e_rap - e_len) / e_len.replace(0, np.nan)
    sig = ema(linha, sinal)
    return linha, sig, linha - sig


def trix(fech: pd.DataFrame | pd.Series, n: int = 15):
    e1 = ema(fech, n)
    e2 = ema(e1, n)
    e3 = ema(e2, n)
    return e3.pct_change(fill_method=None) * 100.0


def adx_di(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14):
    """Retorna `(adx, di_pos, di_neg)` estritamente causais (Wilder)."""
    ant_f = fech.shift(1)
    tr = np.maximum(maxima - minima, np.maximum((maxima - ant_f).abs(), (minima - ant_f).abs()))
    up = maxima - maxima.shift(1)
    down = minima.shift(1) - minima
    dm_pos = up.where((up > down) & (up > 0), 0.0)
    dm_neg = down.where((down > up) & (down > 0), 0.0)

    atr_s = tr.ewm(alpha=1.0 / n, adjust=False, min_periods=n).mean()
    di_pos = 100.0 * dm_pos.ewm(alpha=1.0 / n, adjust=False, min_periods=n).mean() / atr_s.replace(0, np.nan)
    di_neg = 100.0 * dm_neg.ewm(alpha=1.0 / n, adjust=False, min_periods=n).mean() / atr_s.replace(0, np.nan)
    dx = 100.0 * (di_pos - di_neg).abs() / (di_pos + di_neg).replace(0, np.nan)
    adx_val = dx.ewm(alpha=1.0 / n, adjust=False, min_periods=n).mean()
    return adx_val, di_pos, di_neg


def supertrend_dir(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14, mult: float = 3.0) -> pd.DataFrame:
    """Direção do SuperTrend (+1 alta, -1 baixa), vetorizado por colunas em NumPy."""
    a = pv.atr(maxima, minima, fech, n)
    hl2 = (maxima + minima) / 2.0
    ub = (hl2 + mult * a).to_numpy(dtype=float)
    lb = (hl2 - mult * a).to_numpy(dtype=float)
    c = fech.to_numpy(dtype=float)
    t_len, n_cols = c.shape

    final_ub = ub.copy()
    final_lb = lb.copy()
    direction = np.full((t_len, n_cols), np.nan)

    for i in range(1, t_len):
        prev_ub = final_ub[i - 1]
        prev_lb = final_lb[i - 1]
        prev_c = c[i - 1]
        # Ajuste das bandas finais
        final_ub[i] = np.where(
            np.isnan(prev_ub) | (ub[i] < prev_ub) | (prev_c > prev_ub),
            ub[i],
            prev_ub,
        )
        final_lb[i] = np.where(
            np.isnan(prev_lb) | (lb[i] > prev_lb) | (prev_c < prev_lb),
            lb[i],
            prev_lb,
        )
        prev_dir = direction[i - 1]
        iniciado = ~np.isnan(final_ub[i]) & ~np.isnan(final_lb[i]) & ~np.isnan(c[i])
        d_cur = np.where(np.isnan(prev_dir), np.where(c[i] >= final_lb[i], 1.0, -1.0), prev_dir)
        d_cur = np.where((d_cur == 1.0) & (c[i] < final_lb[i]), -1.0, d_cur)
        d_cur = np.where((d_cur == -1.0) & (c[i] > final_ub[i]), 1.0, d_cur)
        direction[i] = np.where(iniciado, d_cur, np.nan)

    return pd.DataFrame(direction, index=fech.index, columns=fech.columns)


def parabolic_sar_dir(
    maxima: pd.DataFrame,
    minima: pd.DataFrame,
    fech: pd.DataFrame,
    af_ini: float = 0.02,
    af_passo: float = 0.02,
    af_max: float = 0.20,
) -> pd.DataFrame:
    """Direção do Parabolic SAR (+1 alta, -1 baixa), vetorizado ao longo das colunas."""
    h = maxima.to_numpy(dtype=float)
    l = minima.to_numpy(dtype=float)
    c = fech.to_numpy(dtype=float)
    t_len, n_cols = c.shape
    direction = np.full((t_len, n_cols), np.nan)
    if t_len < 3:
        return pd.DataFrame(direction, index=fech.index, columns=fech.columns)

    bull = np.ones(n_cols, dtype=bool)
    iniciado = np.zeros(n_cols, dtype=bool)
    sar = np.full(n_cols, np.nan)
    ep = np.full(n_cols, np.nan)
    af = np.full(n_cols, af_ini)

    for i in range(1, t_len):
        valido = ~np.isnan(h[i]) & ~np.isnan(l[i]) & ~np.isnan(c[i])
        prev_valido = ~np.isnan(c[i - 1]) & ~np.isnan(h[i - 1]) & ~np.isnan(l[i - 1])
        novo = (~iniciado) & valido & prev_valido
        if novo.any():
            b0 = c[i, novo] >= c[i - 1, novo]
            bull[novo] = b0
            sar[novo] = np.where(b0, l[i - 1, novo], h[i - 1, novo])
            ep[novo] = np.where(b0, h[i, novo], l[i, novo])
            af[novo] = af_ini
            iniciado[novo] = True

        ativo = iniciado & valido & (~novo)
        if ativo.any():
            s_prev = sar[ativo]
            e_prev = ep[ativo]
            a_prev = af[ativo]
            b_prev = bull[ativo]
            hi = h[i, ativo]
            lo = l[i, ativo]
            lo_1 = np.where(np.isnan(l[i - 1, ativo]), lo, l[i - 1, ativo])
            hi_1 = np.where(np.isnan(h[i - 1, ativo]), hi, h[i - 1, ativo])

            s_new = s_prev + a_prev * (e_prev - s_prev)
            s_new = np.where(b_prev, np.minimum(s_new, lo_1), np.maximum(s_new, hi_1))

            virou_baixa = b_prev & (lo < s_new)
            virou_alta = (~b_prev) & (hi > s_new)
            virou = virou_baixa | virou_alta

            b_next = np.where(virou_baixa, False, np.where(virou_alta, True, b_prev))
            s_next = np.where(virou, e_prev, s_new)
            e_next = np.where(
                virou_baixa,
                lo,
                np.where(
                    virou_alta,
                    hi,
                    np.where(b_prev, np.maximum(e_prev, hi), np.minimum(e_prev, lo)),
                ),
            )
            novo_ep = (~virou) & ((b_prev & (hi > e_prev)) | ((~b_prev) & (lo < e_prev)))
            a_next = np.where(virou, af_ini, np.where(novo_ep, np.minimum(a_prev + af_passo, af_max), a_prev))

            bull[ativo] = b_next
            sar[ativo] = s_next
            ep[ativo] = e_next
            af[ativo] = a_next

        mask_out = iniciado & valido
        direction[i, mask_out] = np.where(bull[mask_out], 1.0, -1.0)

    return pd.DataFrame(direction, index=fech.index, columns=fech.columns)


def ichimoku_dir(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame) -> pd.DataFrame:
    """+1 acima da nuvem, -1 abaixo da nuvem, 0 dentro (estritamente causal, sem bfill)."""
    tenkan = (maxima.rolling(9).max() + minima.rolling(9).min()) / 2.0
    kijun = (maxima.rolling(26).max() + minima.rolling(26).min()) / 2.0
    senkou_a = ((tenkan + kijun) / 2.0).shift(26)
    senkou_b = ((maxima.rolling(52).max() + minima.rolling(52).min()) / 2.0).shift(26)
    topo = np.maximum(senkou_a, senkou_b)
    base_n = np.minimum(senkou_a, senkou_b)
    out = pd.DataFrame(
        np.where(fech > topo, 1.0, np.where(fech < base_n, -1.0, 0.0)),
        index=fech.index,
        columns=fech.columns,
    )
    return out.where(senkou_a.notna() & senkou_b.notna())


def aroon_osc(maxima: pd.DataFrame, minima: pd.DataFrame, n: int = 25) -> pd.DataFrame:
    """Oscilador Aroon (-100 a +100), vetorizado com sliding_window_view."""
    h = maxima.to_numpy(dtype=float)
    l = minima.to_numpy(dtype=float)
    t_len, n_cols = h.shape
    out = np.full((t_len, n_cols), np.nan)
    if t_len < n:
        return pd.DataFrame(out, index=maxima.index, columns=maxima.columns)

    from numpy.lib.stride_tricks import sliding_window_view

    for c0 in range(0, n_cols, 32):
        c1 = min(c0 + 32, n_cols)
        wh = sliding_window_view(h[:, c0:c1], window_shape=n, axis=0)
        wl = sliding_window_view(l[:, c0:c1], window_shape=n, axis=0)
        valido = ~np.isnan(wh).any(axis=2) & ~np.isnan(wl).any(axis=2)
        idx_h = np.argmax(np.where(np.isnan(wh), -np.inf, wh), axis=2)
        idx_l = np.argmin(np.where(np.isnan(wl), np.inf, wl), axis=2)
        up = idx_h / max(n - 1, 1) * 100.0
        down = idx_l / max(n - 1, 1) * 100.0
        out[n - 1 :, c0:c1] = np.where(valido, up - down, np.nan)
    return pd.DataFrame(out, index=maxima.index, columns=maxima.columns)


def vortex(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14):
    """Retorna `(vi_pos, vi_neg)`."""
    ant_f = fech.shift(1)
    tr = np.maximum(maxima - minima, np.maximum((maxima - ant_f).abs(), (minima - ant_f).abs()))
    vm_pos = (maxima - minima.shift(1)).abs()
    vm_neg = (minima - maxima.shift(1)).abs()
    tr_sum = tr.rolling(n).sum().replace(0, np.nan)
    return vm_pos.rolling(n).sum() / tr_sum, vm_neg.rolling(n).sum() / tr_sum


def regressao_linear_stats(fech: pd.DataFrame, n: int = 60):
    """Inclinação anualizada e R² da regressão linear em log(preço) na janela `n`.

    Usar log(preço) torna inclinação e R² invariantes a desdobramentos futuros.
    """
    log_p = np.log(fech.where(fech > 0)).to_numpy(dtype=float)
    t_len, n_cols = log_p.shape
    slope_out = np.full((t_len, n_cols), np.nan)
    r2_out = np.full((t_len, n_cols), np.nan)
    if t_len < n:
        return (
            pd.DataFrame(slope_out, index=fech.index, columns=fech.columns),
            pd.DataFrame(r2_out, index=fech.index, columns=fech.columns),
        )

    from numpy.lib.stride_tricks import sliding_window_view

    x = np.arange(n, dtype=float)
    xc = x - x.mean()
    sxx = float(np.sum(xc**2))
    for c0 in range(0, n_cols, 32):
        c1 = min(c0 + 32, n_cols)
        janelas = sliding_window_view(log_p[:, c0:c1], window_shape=n, axis=0)
        valido = ~np.isnan(janelas).any(axis=2)
        y = np.where(np.isnan(janelas), 0.0, janelas)
        y_mean = y.mean(axis=2, keepdims=True)
        yc = y - y_mean
        sxy = np.tensordot(yc, xc, axes=([2], [0]))
        syy = np.sum(yc**2, axis=2)
        beta = sxy / sxx
        r2 = np.where(syy > _EPS, np.clip((sxy**2) / (sxx * np.where(syy > _EPS, syy, 1.0)), 0.0, 1.0), 0.0)
        slope_out[n - 1 :, c0:c1] = np.where(valido, beta * 252.0, np.nan)
        r2_out[n - 1 :, c0:c1] = np.where(valido, r2, np.nan)
    return (
        pd.DataFrame(slope_out, index=fech.index, columns=fech.columns),
        pd.DataFrame(r2_out, index=fech.index, columns=fech.columns),
    )


def ker(fech: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    direcao = (fech - fech.shift(n)).abs()
    vol = fech.diff().abs().rolling(n).sum()
    return (direcao / vol.replace(0, np.nan)).clip(0.0, 1.0)


def choppiness(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    ant_f = fech.shift(1)
    tr = np.maximum(maxima - minima, np.maximum((maxima - ant_f).abs(), (minima - ant_f).abs()))
    tr_sum = tr.rolling(n).sum()
    amp = maxima.rolling(n).max() - minima.rolling(n).min()
    ratio = (tr_sum / amp.replace(0, np.nan)).clip(lower=1.0)
    return (100.0 * np.log10(ratio) / np.log10(n)).clip(0.0, 100.0)


def distancia_media_atr(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n_ema: int = 21, n_atr: int = 14) -> pd.DataFrame:
    e = ema(fech, n_ema)
    a = pv.atr(maxima, minima, fech, n_atr)
    return (fech - e) / a.replace(0, np.nan)


def tendencia_semanal(fech: pd.DataFrame) -> pd.DataFrame:
    """Direção da tendência semanal (+1 alta / -1 baixa) usando apenas semanas FECHADAS.

    Ao indexar cada semana fechada na sexta + 1 dia (sábado) e reindexar para as
    datas diárias via ffill, o pregão de uma quarta-feira nunca enxerga a sexta-feira
    da mesma semana (100% causal).
    """
    if fech.empty:
        return fech.copy()
    semanal = fech.resample("W-FRI").last()
    e9 = semanal.ewm(span=9, adjust=False, min_periods=9).mean()
    e21 = semanal.ewm(span=21, adjust=False, min_periods=21).mean()
    dir_sem = pd.DataFrame(
        np.where((semanal > e21) & (e9 > e21), 1.0, -1.0),
        index=semanal.index + pd.Timedelta(days=1),
        columns=semanal.columns,
    )
    dir_sem[e21.isna()] = np.nan
    return dir_sem.reindex(fech.index, method="ffill")


def fita_medias(fech: pd.DataFrame, periodos: tuple[int, ...] = (10, 20, 30, 40, 50, 60)) -> pd.DataFrame:
    """Fração (0 a 1) de pares adjacentes de EMAs alinhados para cima."""
    emas = [ema(fech, p) for p in periodos]
    n_pares = len(emas) - 1
    soma = pd.DataFrame(0.0, index=fech.index, columns=fech.columns)
    valido = emas[-1].notna()
    for i in range(n_pares):
        soma = soma + (emas[i] > emas[i + 1]).astype(float)
    return (soma / n_pares).where(valido)


# ── MOMENTO (25–44) ─────────────────────────────────────────────────────────


def estocastico(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, k: int = 14, d: int = 3):
    lo = minima.rolling(k).min()
    hi = maxima.rolling(k).max()
    sk = 100.0 * (fech - lo) / (hi - lo).replace(0, np.nan)
    sd = sk.rolling(d).mean()
    return sk, sd


def stoch_rsi(fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    r = pv.rsi(fech, n)
    lo = r.rolling(n).min()
    hi = r.rolling(n).max()
    return 100.0 * (r - lo) / (hi - lo).replace(0, np.nan)


def williams_r(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    lo = minima.rolling(n).min()
    hi = maxima.rolling(n).max()
    return -100.0 * (hi - fech) / (hi - lo).replace(0, np.nan)


def cci(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    tp = (maxima + minima + fech) / 3.0
    tp_ma = tp.rolling(n).mean()
    arr = tp.to_numpy(dtype=float)
    t_len, n_cols = arr.shape
    md_out = np.full_like(arr, np.nan)
    if t_len >= n:
        from numpy.lib.stride_tricks import sliding_window_view

        tp_ma_arr = tp_ma.to_numpy(dtype=float)
        for c0 in range(0, n_cols, 32):
            c1 = min(c0 + 32, n_cols)
            win = sliding_window_view(arr[:, c0:c1], window_shape=n, axis=0)
            m = tp_ma_arr[n - 1 :, c0:c1, None]
            md_out[n - 1 :, c0:c1] = np.mean(np.abs(win - m), axis=2)
    md = pd.DataFrame(md_out, index=fech.index, columns=fech.columns)
    return (tp - tp_ma) / (0.015 * md.replace(0, np.nan))


def tsi(fech: pd.DataFrame, longo: int = 25, curto: int = 13) -> pd.DataFrame:
    pc = fech.diff()
    num = ema(ema(pc, longo), curto)
    den = ema(ema(pc.abs(), longo), curto)
    return 100.0 * num / den.replace(0, np.nan)


def roc(fech: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    return (fech / fech.shift(n).replace(0, np.nan) - 1.0) * 100.0


def retorno_12_1(fech: pd.DataFrame, janela: int = 252, pular: int = 21) -> pd.DataFrame:
    return fech.shift(pular) / fech.shift(janela).replace(0, np.nan) - 1.0


def retorno_n(fech: pd.DataFrame, n: int = 126) -> pd.DataFrame:
    return fech / fech.shift(n).replace(0, np.nan) - 1.0


def ultimate_oscillator(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame) -> pd.DataFrame:
    ant = fech.shift(1)
    bp = fech - np.minimum(minima, ant)
    tr = np.maximum(maxima, ant) - np.minimum(minima, ant)
    a7 = bp.rolling(7).sum() / tr.rolling(7).sum().replace(0, np.nan)
    a14 = bp.rolling(14).sum() / tr.rolling(14).sum().replace(0, np.nan)
    a28 = bp.rolling(28).sum() / tr.rolling(28).sum().replace(0, np.nan)
    return 100.0 * (4.0 * a7 + 2.0 * a14 + a28) / 7.0


def awesome_oscillator(maxima: pd.DataFrame, minima: pd.DataFrame) -> pd.DataFrame:
    mp = (maxima + minima) / 2.0
    return sma(mp, 5) - sma(mp, 34)


def cmo(fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    d = fech.diff()
    up = d.clip(lower=0).rolling(n).sum()
    dn = (-d.clip(upper=0)).rolling(n).sum()
    return 100.0 * (up - dn) / (up + dn).replace(0, np.nan)


def coppock(fech: pd.DataFrame) -> pd.DataFrame:
    """Curva de Coppock em base diária equivalente (11m=231d, 14m=294d, WMA 10m=210d ou 10 passos mensais)."""
    # Versão diária causal fiel ao ritmo mensal (11*21, 14*21, suavizado por WMA 10*21 ou 63)
    r1 = roc(fech, 231)
    r2 = roc(fech, 294)
    return wma(r1 + r2, 63)


def kst(fech: pd.DataFrame) -> pd.DataFrame:
    r1 = sma(roc(fech, 10), 10)
    r2 = sma(roc(fech, 15), 10)
    r3 = sma(roc(fech, 20), 10)
    r4 = sma(roc(fech, 30), 15)
    return r1 + 2.0 * r2 + 3.0 * r3 + 4.0 * r4


def dpo_causal(fech: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    """Detrended Price Oscillator estritamente causal (olha apenas para médias passadas)."""
    desloc = n // 2 + 1
    return fech - sma(fech, n).shift(desloc)


def fisher_transform(maxima: pd.DataFrame, minima: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    hl2 = (maxima + minima) / 2.0
    lo = hl2.rolling(n).min()
    hi = hl2.rolling(n).max()
    norm = (2.0 * (hl2 - lo) / (hi - lo).replace(0, np.nan) - 1.0).clip(-0.999, 0.999)
    val = norm.ewm(alpha=0.33, adjust=False, min_periods=n).mean().clip(-0.999, 0.999)
    raw_f = 0.5 * np.log((1.0 + val) / (1.0 - val))
    return raw_f.ewm(alpha=0.5, adjust=False, min_periods=n).mean()


def connors_rsi(fech: pd.DataFrame, n_rsi: int = 3, n_streak: int = 2, n_rank: int = 100) -> pd.DataFrame:
    r1 = pv.rsi(fech, n_rsi)
    # Sequência de dias consecutivos de alta (+) ou baixa (-)
    arr = fech.diff().to_numpy(dtype=float)
    t_len, n_cols = arr.shape
    streak = np.zeros((t_len, n_cols), dtype=float)
    for i in range(1, t_len):
        up = arr[i] > 0
        dn = arr[i] < 0
        prev = streak[i - 1]
        streak[i] = np.where(up, np.where(prev > 0, prev + 1.0, 1.0), np.where(dn, np.where(prev < 0, prev - 1.0, -1.0), 0.0))
    streak_df = pd.DataFrame(streak, index=fech.index, columns=fech.columns)
    r2 = pv.rsi(streak_df, n_streak)

    # Percent rank do retorno de 1 dia nos últimos n_rank pregões
    ret1 = fech.pct_change(fill_method=None).to_numpy(dtype=float)
    pr_out = np.full((t_len, n_cols), np.nan)
    if t_len >= n_rank:
        from numpy.lib.stride_tricks import sliding_window_view

        for c0 in range(0, n_cols, 32):
            c1 = min(c0 + 32, n_cols)
            win = sliding_window_view(ret1[:, c0:c1], window_shape=n_rank, axis=0)
            atual = win[:, :, -1:]
            anteriores = win[:, :, :-1]
            valido = ~np.isnan(atual[:, :, 0]) & (~np.isnan(anteriores).all(axis=2))
            menores = np.sum(anteriores < atual, axis=2)
            total_v = np.sum(~np.isnan(anteriores), axis=2)
            pr_out[n_rank - 1 :, c0:c1] = np.where(valido & (total_v > 0), 100.0 * menores / np.maximum(total_v, 1), np.nan)
    r3 = pd.DataFrame(pr_out, index=fech.index, columns=fech.columns)
    return (r1 + r2 + r3) / 3.0


def ibs(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame) -> pd.DataFrame:
    return (fech - minima) / (maxima - minima).replace(0, np.nan)


def _divergencia_bullish_causal(minima: pd.DataFrame, osc: pd.DataFrame, ordem: int = 2) -> pd.DataFrame:
    """Detecta divergência altista usando apenas pivôs de fundo JÁ CONFIRMADOS (atraso `ordem`)."""
    w = 2 * ordem + 1
    # Em t, o candidato a fundo é a barra t - ordem (precisa dos `ordem` candles seguintes até t)
    low_cand = minima.shift(ordem)
    osc_cand = osc.shift(ordem)
    is_low = (low_cand == minima.rolling(w).min()) & low_cand.notna() & osc_cand.notna()

    lo_arr = low_cand.to_numpy(dtype=float)
    os_arr = osc_cand.to_numpy(dtype=float)
    fl_arr = is_low.to_numpy(dtype=bool)
    t_len, n_cols = lo_arr.shape
    out = np.zeros((t_len, n_cols), dtype=float)
    prev_p = np.full(n_cols, np.nan)
    prev_o = np.full(n_cols, np.nan)

    for i in range(t_len):
        m = fl_arr[i]
        if not m.any():
            continue
        p_now = lo_arr[i, m]
        o_now = os_arr[i, m]
        div = (~np.isnan(prev_p[m])) & (p_now < prev_p[m]) & (o_now > prev_o[m])
        out[i, m] = div.astype(float)
        prev_p[m] = p_now
        prev_o[m] = o_now

    res = pd.DataFrame(out, index=minima.index, columns=minima.columns)
    return res.where(osc.notna())


def divergencia_rsi(minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    return _divergencia_bullish_causal(minima, pv.rsi(fech, n))


def divergencia_macd(minima: pd.DataFrame, fech: pd.DataFrame) -> pd.DataFrame:
    _, _, hist = macd(fech)
    return _divergencia_bullish_causal(minima, hist)


# ── VOLATILIDADE (45–60) ────────────────────────────────────────────────────


def natr(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    return 100.0 * pv.atr(maxima, minima, fech, n) / fech.replace(0, np.nan)


def percentil_volatilidade(fech: pd.DataFrame, n_vol: int = 20, janela: int = 252) -> pd.DataFrame:
    v = pv.volatilidade(fech, n_vol).to_numpy(dtype=float)
    t_len, n_cols = v.shape
    out = np.full((t_len, n_cols), np.nan)
    if t_len >= janela:
        from numpy.lib.stride_tricks import sliding_window_view

        for c0 in range(0, n_cols, 32):
            c1 = min(c0 + 32, n_cols)
            win = sliding_window_view(v[:, c0:c1], window_shape=janela, axis=0)
            atual = win[:, :, -1:]
            tot = np.sum(~np.isnan(win), axis=2)
            valido = ~np.isnan(atual[:, :, 0]) & (tot >= 20)
            cnt = np.sum(win <= atual, axis=2)
            out[janela - 1 :, c0:c1] = np.where(valido, 100.0 * cnt / np.maximum(tot, 1), np.nan)
    return pd.DataFrame(out, index=fech.index, columns=fech.columns)


def vol_parkinson(maxima: pd.DataFrame, minima: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    hl = np.log((maxima / minima.replace(0, np.nan)).where(maxima > 0))
    return np.sqrt((hl**2).rolling(n).mean() / (4.0 * np.log(2.0))) * np.sqrt(252.0)


def vol_garman_klass(abertura: pd.DataFrame, maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    hl = np.log((maxima / minima.replace(0, np.nan)).where(maxima > 0))
    co = np.log((fech / abertura.replace(0, np.nan)).where(fech > 0))
    gk = (0.5 * (hl**2) - (2.0 * np.log(2.0) - 1.0) * (co**2)).clip(lower=0.0)
    return np.sqrt(gk.rolling(n).mean()) * np.sqrt(252.0)


def vol_yang_zhang(abertura: pd.DataFrame, maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    o = np.log((abertura / fech.shift(1).replace(0, np.nan)).where(abertura > 0))
    c = np.log((fech / abertura.replace(0, np.nan)).where(fech > 0))
    u = np.log((maxima / abertura.replace(0, np.nan)).where(maxima > 0))
    d = np.log((minima / abertura.replace(0, np.nan)).where(minima > 0))
    rs = (u * (u - c) + d * (d - c)).rolling(n).mean()
    vo = o.rolling(n).var(ddof=1)
    vc = c.rolling(n).var(ddof=1)
    k = 0.34 / (1.34 + (n + 1.0) / max(n - 1.0, 1.0))
    yz = (vo + k * vc + (1.0 - k) * rs).clip(lower=0.0)
    return np.sqrt(yz) * np.sqrt(252.0)


def bollinger(fech: pd.DataFrame, n: int = 20, k: float = 2.0):
    mid = sma(fech, n)
    sd = fech.rolling(n).std(ddof=0)
    sup = mid + k * sd
    inf = mid - k * sd
    pctb = (fech - inf) / (sup - inf).replace(0, np.nan)
    largura = (sup - inf) / mid.replace(0, np.nan)
    return mid, sup, inf, pctb, largura


def keltner(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n_ema: int = 20, n_atr: int = 14, mult: float = 1.5):
    mid = ema(fech, n_ema)
    a = pv.atr(maxima, minima, fech, n_atr)
    return mid, mid + mult * a, mid - mult * a


def squeeze_on(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    _, bb_sup, bb_inf, _, _ = bollinger(fech, n, 2.0)
    _, kc_sup, kc_inf = keltner(maxima, minima, fech, n, 14, 1.5)
    valido = bb_sup.notna() & kc_sup.notna()
    return ((bb_inf > kc_inf) & (bb_sup < kc_sup)).astype(float).where(valido)


def ulcer_index(fech: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    pico = fech.rolling(n).max()
    dd = 100.0 * (fech - pico) / pico.replace(0, np.nan)
    return np.sqrt((dd**2).rolling(n).mean())


def razao_volatilidade(fech: pd.DataFrame, curta: int = 10, longa: int = 60) -> pd.DataFrame:
    return pv.volatilidade(fech, curta) / pv.volatilidade(fech, longa).replace(0, np.nan)


def semidesvio_negativo(fech: pd.DataFrame, n: int = 60) -> pd.DataFrame:
    r = np.log(fech / fech.shift(1).replace(0, np.nan))
    neg = r.clip(upper=0.0)
    return np.sqrt((neg**2).rolling(n).mean()) * np.sqrt(252.0)


def garch_causal(fech: pd.DataFrame, janela_var: int = 60, alpha: float = 0.08, beta: float = 0.88) -> pd.DataFrame:
    """Volatilidade condicional GARCH(1,1) estritamente causal (anualizada)."""
    r = np.log(fech / fech.shift(1).replace(0, np.nan)).to_numpy(dtype=float)
    t_len, n_cols = r.shape
    var_lr = pd.DataFrame(r**2, index=fech.index, columns=fech.columns).rolling(janela_var, min_periods=20).mean().to_numpy(dtype=float)
    sigma2 = np.full((t_len, n_cols), np.nan)
    omega_f = max(1.0 - alpha - beta, 0.01)

    for i in range(1, t_len):
        prev_s2 = sigma2[i - 1]
        r2_prev = r[i - 1] ** 2
        lr = var_lr[i - 1]
        iniciar = np.isnan(prev_s2) & ~np.isnan(lr)
        atual = np.where(
            iniciar,
            lr,
            omega_f * np.where(np.isnan(lr), prev_s2, lr) + alpha * np.where(np.isnan(r2_prev), prev_s2, r2_prev) + beta * prev_s2,
        )
        sigma2[i] = np.where(np.isnan(r[i]), prev_s2, atual)
    return pd.DataFrame(np.sqrt(np.clip(sigma2, 0.0, None)) * np.sqrt(252.0), index=fech.index, columns=fech.columns)


def volatilidade_chaikin(maxima: pd.DataFrame, minima: pd.DataFrame, n_ema: int = 10, n_roc: int = 10) -> pd.DataFrame:
    hl_ema = ema(maxima - minima, n_ema)
    return 100.0 * (hl_ema - hl_ema.shift(n_roc)) / hl_ema.shift(n_roc).replace(0, np.nan)


# ── VOLUME E FLUXO (61–80) ──────────────────────────────────────────────────


def obv(fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    sinal = np.sign(fech.diff()).fillna(0.0)
    return (sinal * quantidade.fillna(0.0)).cumsum().where(fech.notna())


def ad_line(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    amp = (maxima - minima).replace(0, np.nan)
    clv = ((2.0 * fech - maxima - minima) / amp).fillna(0.0)
    return (clv * quantidade.fillna(0.0)).cumsum().where(fech.notna())


def ad_slope(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame, n: int = 5) -> pd.DataFrame:
    ad = ad_line(maxima, minima, fech, quantidade)
    v_med = quantidade.rolling(20).mean().replace(0, np.nan)
    return (ad - ad.shift(n)) / (v_med * n)


def cmf_zscore(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame, n_cmf: int = 20, n_z: int = 21) -> pd.DataFrame:
    c = pv.fluxo_chaikin(maxima, minima, fech, quantidade, n_cmf)
    return (c - c.rolling(n_z).mean()) / c.rolling(n_z).std().replace(0, np.nan)


def mfi(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    tp = (maxima + minima + fech) / 3.0
    mf = tp * quantidade
    d = tp.diff()
    pos = mf.where(d > 0, 0.0).rolling(n).sum()
    neg = mf.where(d < 0, 0.0).rolling(n).sum()
    mr = pos / neg.replace(0, np.nan)
    out = 100.0 - 100.0 / (1.0 + mr)
    return out.where(tp.rolling(n).count() >= n)


def vwap_ancorado_minima(minima: pd.DataFrame, financeiro: pd.DataFrame, quantidade: pd.DataFrame, janela: int = 60) -> pd.DataFrame:
    """VWAP ancorado na data da mínima mais recente em `janela` pregões (estritamente causal)."""
    lo = minima.to_numpy(dtype=float)
    fin = np.nan_to_num(financeiro.to_numpy(dtype=float), nan=0.0)
    qtd = np.nan_to_num(quantidade.to_numpy(dtype=float), nan=0.0)
    t_len, n_cols = lo.shape
    out = np.full((t_len, n_cols), np.nan)
    if t_len < janela:
        return pd.DataFrame(out, index=minima.index, columns=minima.columns)

    cs_fin = np.vstack([np.zeros((1, n_cols)), np.cumsum(fin, axis=0)])
    cs_qtd = np.vstack([np.zeros((1, n_cols)), np.cumsum(qtd, axis=0)])

    from numpy.lib.stride_tricks import sliding_window_view

    linhas = np.arange(janela - 1, t_len)[:, None]
    for c0 in range(0, n_cols, 32):
        c1 = min(c0 + 32, n_cols)
        wlo = sliding_window_view(lo[:, c0:c1], window_shape=janela, axis=0)
        idx_rel = np.argmin(np.where(np.isnan(wlo), np.inf, wlo), axis=2)
        cols = np.arange(c0, c1)[None, :]
        ancora = linhas - (janela - 1) + idx_rel
        soma_fin = cs_fin[linhas + 1, cols] - cs_fin[ancora, cols]
        soma_qtd = cs_qtd[linhas + 1, cols] - cs_qtd[ancora, cols]
        out[janela - 1 :, c0:c1] = np.where(soma_qtd > _EPS, soma_fin / np.where(soma_qtd > _EPS, soma_qtd, 1.0), np.nan)
    return pd.DataFrame(out, index=minima.index, columns=minima.columns)


def perfil_volume_poc(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame, janela: int = 60) -> pd.DataFrame:
    """Aproximação causal e rápida do preço mais negociado (POC) em `janela` pregões.

    Usa o preço típico do dia de maior volume ponderado em bins na janela móvel.
    """
    tp = ((maxima + minima + fech) / 3.0).to_numpy(dtype=float)
    q = np.nan_to_num(quantidade.to_numpy(dtype=float), nan=0.0)
    t_len, n_cols = tp.shape
    out = np.full((t_len, n_cols), np.nan)
    if t_len < janela:
        return pd.DataFrame(out, index=fech.index, columns=fech.columns)

    from numpy.lib.stride_tricks import sliding_window_view

    n_t = t_len - janela + 1
    for c0 in range(0, n_cols, 32):
        c1 = min(c0 + 32, n_cols)
        wtp = sliding_window_view(tp[:, c0:c1], window_shape=janela, axis=0)
        wq = sliding_window_view(q[:, c0:c1], window_shape=janela, axis=0)
        nan_mask = np.isnan(wtp)
        tem_val = np.any(~nan_mask, axis=2, keepdims=True)
        lo = np.where(tem_val, np.min(np.where(nan_mask, np.inf, wtp), axis=2, keepdims=True), 0.0)
        hi = np.where(tem_val, np.max(np.where(nan_mask, -np.inf, wtp), axis=2, keepdims=True), 1.0)
        span = np.where((hi - lo) > _EPS, hi - lo, 1.0)
        norm = np.where(nan_mask, 0.0, (wtp - lo) / span * 10.0)
        faixas = np.where(nan_mask, -1, np.clip(norm.astype(int), 0, 9))
        vol_por_faixa = np.zeros((n_t, c1 - c0, 10), dtype=float)
        for b in range(10):
            vol_por_faixa[:, :, b] = np.sum(np.where(faixas == b, wq, 0.0), axis=2)
        melhor_b = np.argmax(vol_por_faixa, axis=2)
        poc = lo[:, :, 0] + (melhor_b + 0.5) * span[:, :, 0] / 10.0
        valido = ~np.isnan(tp[janela - 1 :, c0:c1]) & (np.sum(wq, axis=2) > 0)
        out[janela - 1 :, c0:c1] = np.where(valido, poc, np.nan)
    return pd.DataFrame(out, index=fech.index, columns=fech.columns)


def force_index(fech: pd.DataFrame, quantidade: pd.DataFrame, n: int = 13) -> pd.DataFrame:
    return ema(fech.diff() * quantidade, n)


def ease_of_movement(maxima: pd.DataFrame, minima: pd.DataFrame, quantidade: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    dm = ((maxima + minima) / 2.0) - ((maxima.shift(1) + minima.shift(1)) / 2.0)
    br = (quantidade / 1e6) / (maxima - minima).replace(0, np.nan)
    return sma(dm / br.replace(0, np.nan), n)


def vpt(fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    return (quantidade.fillna(0.0) * fech.pct_change(fill_method=None).fillna(0.0)).cumsum().where(fech.notna())


def klinger(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    hlc = maxima + minima + fech
    tend = np.where(hlc > hlc.shift(1), 1.0, -1.0)
    vf = pd.DataFrame(tend, index=fech.index, columns=fech.columns) * quantidade.fillna(0.0)
    return (ema(vf, 34) - ema(vf, 55)).where(fech.notna())


def nvi(fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    ret = fech.pct_change(fill_method=None).fillna(0.0)
    menos_vol = (quantidade < quantidade.shift(1)).fillna(False)
    fator = (1.0 + ret.where(menos_vol, 0.0)).clip(lower=0.01)
    return (1000.0 * fator.cumprod()).where(fech.notna())


def oscilador_chaikin(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    ad = ad_line(maxima, minima, fech, quantidade)
    return ema(ad, 3) - ema(ad, 10)


def persistencia_fluxo(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, limiar_clv: float = 0.3) -> pd.DataFrame:
    amp = (maxima - minima).replace(0, np.nan)
    clv = (2.0 * fech - maxima - minima) / amp
    pos = (clv > limiar_clv).to_numpy(dtype=bool)
    t_len, n_cols = pos.shape
    out = np.zeros((t_len, n_cols), dtype=float)
    for i in range(t_len):
        out[i] = np.where(pos[i], (out[i - 1] + 1.0) if i > 0 else 1.0, 0.0)
    return pd.DataFrame(out, index=fech.index, columns=fech.columns).where(fech.notna())


def high_candle_zones(maxima: pd.DataFrame, minima: pd.DataFrame, quantidade: pd.DataFrame, fator: float = 1.5, n: int = 20):
    vr = pv.volume_relativo(quantidade, n)
    hc = vr >= fator
    hc_max = maxima.where(hc).ffill()
    hc_min = minima.where(hc).ffill()
    return hc_max, hc_min


def absorcao_topo(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, quantidade: pd.DataFrame) -> pd.DataFrame:
    hc_max, _ = high_candle_zones(maxima, minima, quantidade)
    amp = (maxima - minima).replace(0, np.nan)
    clv = (2.0 * fech - maxima - minima) / amp
    return ((maxima >= hc_max) & (fech < hc_max) & (clv.abs() < 0.1)).astype(float).where(hc_max.notna())


def amihud(fech: pd.DataFrame, financeiro: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    ret_abs = fech.pct_change(fill_method=None).abs()
    return (ret_abs / financeiro.replace(0, np.nan) * 1e6).rolling(n).mean()


def valor_medio_negocio(financeiro: pd.DataFrame, negocios: pd.DataFrame | None, quantidade: pd.DataFrame, n: int = 20) -> pd.DataFrame:
    """Razão do valor médio por negócio (ou proxy financeiro/raiz(qtd)) sobre a mediana de `n` pregões."""
    if negocios is not None and not negocios.empty:
        base_v = financeiro / negocios.replace(0, np.nan)
    else:
        base_v = financeiro / np.sqrt(quantidade.replace(0, np.nan))
    return base_v / base_v.shift(1).rolling(n).median().replace(0, np.nan)


def giro_financeiro_mediano(financeiro: pd.DataFrame, n: int = 60) -> pd.DataFrame:
    return financeiro.fillna(0.0).rolling(n, min_periods=n).median()


# ── PREÇO E ESTRUTURA (81–90) ───────────────────────────────────────────────


def pivot_points_p(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame) -> pd.DataFrame:
    return (maxima.shift(1) + minima.shift(1) + fech.shift(1)) / 3.0


def pivots_confirmados_niveis(maxima: pd.DataFrame, minima: pd.DataFrame, ordem: int = 2):
    """Último topo e último fundo confirmados (atraso `ordem` pregões -> zero look-ahead)."""
    w = 2 * ordem + 1
    hi_cand = maxima.shift(ordem)
    lo_cand = minima.shift(ordem)
    is_topo = (hi_cand == maxima.rolling(w).max()) & hi_cand.notna()
    is_fundo = (lo_cand == minima.rolling(w).min()) & lo_cand.notna()
    return hi_cand.where(is_topo).ffill(), lo_cand.where(is_fundo).ffill()


def suporte_resistencia(maxima: pd.DataFrame, minima: pd.DataFrame, n: int = 20):
    """Suporte e resistência dos `n` pregões ANTERIORES (shift(1) evita incluir hoje)."""
    return minima.shift(1).rolling(n).min(), maxima.shift(1).rolling(n).max()


def gap_abertura_atr(abertura: pd.DataFrame, maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n_atr: int = 14) -> pd.DataFrame:
    a = pv.atr(maxima, minima, fech, n_atr).shift(1)
    return (abertura - fech.shift(1)) / a.replace(0, np.nan)


def distancia_maxima_52s(maxima: pd.DataFrame, fech: pd.DataFrame, n: int = 252) -> pd.DataFrame:
    topo = maxima.shift(1).rolling(n, min_periods=min(n, 60)).max()
    return fech / topo.replace(0, np.nan) - 1.0


def canal_linear(fech: pd.DataFrame, n: int = 20):
    """Canal linear causal de `n` pregões: `(centro, topo, fundo, inclinacao)`."""
    arr = fech.to_numpy(dtype=float)
    t_len, n_cols = arr.shape
    centro = np.full_like(arr, np.nan)
    topo = np.full_like(arr, np.nan)
    fundo = np.full_like(arr, np.nan)
    incl = np.full_like(arr, np.nan)
    def _mk(x):
        return pd.DataFrame(x, index=fech.index, columns=fech.columns)

    if t_len < n:
        return _mk(centro), _mk(topo), _mk(fundo), _mk(incl)

    from numpy.lib.stride_tricks import sliding_window_view

    x = np.arange(n, dtype=float)
    xm = x.mean()
    xc = x - xm
    sxx = float(np.sum(xc**2))
    for c0 in range(0, n_cols, 32):
        c1 = min(c0 + 32, n_cols)
        win = sliding_window_view(arr[:, c0:c1], window_shape=n, axis=0)
        valido = ~np.isnan(win).any(axis=2)
        y = np.where(np.isnan(win), 0.0, win)
        ym = y.mean(axis=2)
        yc = y - ym[:, :, None]
        beta = np.tensordot(yc, xc, axes=([2], [0])) / sxx
        alpha = ym - beta * xm
        fit = alpha[:, :, None] + beta[:, :, None] * x[None, None, :]
        resid_sd = np.std(y - fit, axis=2)
        c_end = alpha + beta * (n - 1)

        centro[n - 1 :, c0:c1] = np.where(valido, c_end, np.nan)
        topo[n - 1 :, c0:c1] = np.where(valido, c_end + 2.0 * resid_sd, np.nan)
        fundo[n - 1 :, c0:c1] = np.where(valido, c_end - 2.0 * resid_sd, np.nan)
        incl[n - 1 :, c0:c1] = np.where(valido, beta, np.nan)
    return _mk(centro), _mk(topo), _mk(fundo), _mk(incl)


def inside_bar_flag(maxima: pd.DataFrame, minima: pd.DataFrame) -> pd.DataFrame:
    return ((maxima <= maxima.shift(1)) & (minima >= minima.shift(1))).astype(float).where(maxima.shift(1).notna())


def nr7_flag(maxima: pd.DataFrame, minima: pd.DataFrame, n: int = 7) -> pd.DataFrame:
    amp = maxima - minima
    return (amp == amp.rolling(n).min()).astype(float).where(amp.rolling(n).count() >= n)


# ── MERCADO E FORÇA RELATIVA (91–100) ───────────────────────────────────────


def linha_avancos_declinios(fech: pd.DataFrame) -> pd.Series:
    ret = fech.pct_change(fill_method=None)
    saldo = (ret > 0).sum(axis=1) - (ret < 0).sum(axis=1)
    return saldo.cumsum().astype(float)


def novas_maximas_menos_minimas(maxima: pd.DataFrame, minima: pd.DataFrame, fech: pd.DataFrame, n: int = 252) -> pd.Series:
    hi = maxima.shift(1).rolling(n, min_periods=min(n, 60)).max()
    lo = minima.shift(1).rolling(n, min_periods=min(n, 60)).min()
    novas_max = (fech > hi).sum(axis=1)
    novas_min = (fech < lo).sum(axis=1)
    return (novas_max - novas_min).astype(float)


def oscilador_mcclellan(fech: pd.DataFrame) -> pd.Series:
    ret = fech.pct_change(fill_method=None)
    altas = (ret > 0).sum(axis=1)
    baixas = (ret < 0).sum(axis=1)
    total = (altas + baixas).replace(0, np.nan)
    rana = 1000.0 * (altas - baixas) / total
    return rana.ewm(span=19, adjust=False, min_periods=19).mean() - rana.ewm(span=39, adjust=False, min_periods=39).mean()


def _serie_indice(fech: pd.DataFrame) -> pd.Series:
    if "BOVA11" in fech.columns and fech["BOVA11"].notna().sum() >= 30:
        return fech["BOVA11"].ffill()
    # Proxy igualmente ponderado quando BOVA11 não está na base (ex.: testes sintéticos)
    ret_med = fech.pct_change(fill_method=None).mean(axis=1).fillna(0.0)
    return 100.0 * (1.0 + ret_med).cumprod()


def forca_relativa_indice(fech: pd.DataFrame, n: int = 60) -> pd.DataFrame:
    ind = _serie_indice(fech)
    razao = fech.div(ind.replace(0, np.nan), axis=0)
    return razao / razao.shift(n).replace(0, np.nan) - 1.0


def razao_indice(fech: pd.DataFrame) -> pd.DataFrame:
    ind = _serie_indice(fech)
    return fech.div(ind.replace(0, np.nan), axis=0)


def beta_e_vol_idiossincratica(fech: pd.DataFrame, n: int = 252):
    """Beta rolling contra BOVA11 e volatilidade anualizada do resíduo (não explicada pelo beta)."""
    r = fech.pct_change(fill_method=None)
    rm = _serie_indice(fech).pct_change(fill_method=None)
    min_p = min(n, 60)
    var_m = rm.rolling(n, min_periods=min_p).var(ddof=1).replace(0, np.nan)
    # Covariância rolling vetorizada: E[XY] - E[X]E[Y]
    cov = r.mul(rm, axis=0).rolling(n, min_periods=min_p).mean() - r.rolling(n, min_periods=min_p).mean().mul(
        rm.rolling(n, min_periods=min_p).mean(), axis=0
    )
    beta = cov.div(var_m, axis=0)
    resid = r - beta.mul(rm, axis=0)
    vol_idio = resid.rolling(n, min_periods=min_p).std() * np.sqrt(252.0)
    return beta, vol_idio


def correlacao_media_mercado(fech: pd.DataFrame, n: int = 60) -> pd.Series:
    """Correlação média rolling entre os retornos dos ativos (100% causal e O(T·K)).

    Usa a identidade estatística: para séries padronizadas `Z` (média 0, dp 1) com `K` ativos,
    E[(sum z_i)^2] = K + K*(K-1)*rho_medio.
    """
    r = fech.pct_change(fill_method=None)
    mu = r.rolling(n, min_periods=min(n, 20)).mean()
    sd = r.rolling(n, min_periods=min(n, 20)).std(ddof=1).replace(0, np.nan)
    z = (r - mu) / sd
    k = z.notna().sum(axis=1)
    soma_z = z.sum(axis=1)
    s2 = (soma_z**2).rolling(n, min_periods=min(n, 20)).mean()
    k_med = k.rolling(n, min_periods=min(n, 20)).mean()
    denom = (k_med * (k_med - 1.0)).replace(0, np.nan)
    rho = ((s2 - k_med) / denom).clip(-1.0, 1.0)
    return rho


def regime_indice_mm200(fech: pd.DataFrame, n: int = 200) -> pd.Series:
    ind = _serie_indice(fech)
    m = ind.rolling(n, min_periods=n).mean()
    return (ind > m).astype(float).where(m.notna())


def dispersao_retornos(fech: pd.DataFrame, n: int = 20) -> pd.Series:
    ret_n = fech / fech.shift(n).replace(0, np.nan) - 1.0
    return ret_n.std(axis=1)
