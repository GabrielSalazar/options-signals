"""Arquétipos vetorizados e cache causal por instância de `Base` para o catálogo de estratégias.

Cada instância de `Base` possui seu próprio cache em `WeakKeyDictionary`:
- Ao rodar `estrategia_ve_futuro(base, fabrica, corte)`, `base` e `base.cortar(corte)` são
  objetos distintos com caches isolados — garantindo 0% de vazamento de futuro (inclusive
  com desdobramentos depois do corte).
- Ao rodar 95 estratégias na mesma `Base` (Triagem), indicadores compartilhados
  (`sma`, `ema`, `atr`, `rsi`, `universo`) são calculados UMA única vez, tornando a
  triagem de todas as estratégias extremamente rápida.
"""
from __future__ import annotations

import os
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any, Callable

import numpy as np
import pandas as pd

from backend.backtest_acoes.dados.base import Base, Visao
from backend.backtest_acoes.leitura import indicadores_extras as ie
from backend.backtest_acoes.leitura import preco_volume as pv
from backend.backtest_acoes.motor import Decisao


def _limite_cache_ind() -> int:
    try:
        return max(4, int(os.getenv("LABORATORIO_IND_CACHE_MAX", "12")))
    except ValueError:
        return 12


def obter_cache_base(base: Base, chave: Any, fabrica: Callable[[], Any]) -> Any:
    """Cache LRU acoplado à instância de `Base` (limita pico de RAM em containers de 512 MB)."""
    mapa: OrderedDict | None = getattr(base, "_lab_ind_cache", None)
    if mapa is None:
        mapa = OrderedDict()
        setattr(base, "_lab_ind_cache", mapa)
    if chave in mapa:
        mapa.move_to_end(chave)
        return mapa[chave]
    val = fabrica()
    mapa[chave] = val
    limite = _limite_cache_ind()
    if len(mapa) > limite:
        for k in list(mapa.keys()):
            if len(mapa) <= limite:
                break
            # Mantém universo_matriz (compartilhado por dezenas de estratégias)
            if isinstance(k, tuple) and k and k[0] == "universo_matriz":
                continue
            mapa.pop(k, None)
    return val


def universo_matriz(
    base: Base,
    maximo: int = 60,
    janela: int = 60,
    financeiro_min: float = 5e6,
) -> tuple[list[list[str]], pd.DataFrame]:
    """Pré-calcula o universo líquido causal de cada pregão (idêntico a `Visao.universo`).

    Retorna `(lista_por_dia, med_fin_df)` onde `lista_por_dia[i]` contém os tickers
    líquidos ordenados por giro financeiro mediano decrescente na data `i`.
    """
    chave = ("universo_matriz", maximo, janela, financeiro_min)

    def _calc():
        fin = base.bruto["financeiro"]
        pres = fin.notna().rolling(janela, min_periods=janela).mean()
        med = fin.fillna(0.0).rolling(janela, min_periods=janela).median()
        valido = (pres >= 0.9) & (med >= financeiro_min) & fin.notna()

        med_arr = med.to_numpy(dtype=float)
        val_arr = valido.to_numpy(dtype=bool)
        tickers = list(base.tickers)
        por_dia: list[list[str]] = []
        for i in range(len(base.datas)):
            if i + 1 < janela:
                por_dia.append([])
                continue
            idxs = np.flatnonzero(val_arr[i])
            if len(idxs) == 0:
                por_dia.append([])
                continue
            ordem = idxs[np.argsort(-med_arr[i, idxs], kind="mergesort")][:maximo]
            por_dia.append([tickers[j] for j in ordem])
        return por_dia, med

    return obter_cache_base(base, chave, _calc)


# Mapeamento setorial B3 para os principais ativos líquidos (usado nas estratégias 68 e 69)
SETORES_B3: dict[str, str] = {
    # Financeiro
    "ITUB4": "Financeiro", "ITUB3": "Financeiro", "BBDC4": "Financeiro", "BBDC3": "Financeiro",
    "BBAS3": "Financeiro", "SANB11": "Financeiro", "BPAC11": "Financeiro", "B3SA3": "Financeiro",
    "BBSE3": "Financeiro", "CXSE3": "Financeiro", "PSSA3": "Financeiro", "IRBR3": "Financeiro",
    "ITSA4": "Financeiro", "BRSR6": "Financeiro", "ABCB4": "Financeiro", "BMGB4": "Financeiro",
    "BPAN4": "Financeiro", "INBR32": "Financeiro",
    # Petróleo, Gás e Petroquímica
    "PETR4": "Petroleo", "PETR3": "Petroleo", "PRIO3": "Petroleo", "BRAV3": "Petroleo",
    "RECV3": "Petroleo", "CSAN3": "Petroleo", "VBBR3": "Petroleo", "UGPA3": "Petroleo",
    "RAIZ4": "Petroleo", "BRKM5": "Petroleo",
    # Mineração, Siderurgia e Papel
    "VALE3": "Materiais", "GGBR4": "Materiais", "GOAU4": "Materiais", "CSNA3": "Materiais",
    "CMIN3": "Materiais", "USIM5": "Materiais", "SUZB3": "Materiais", "KLBN11": "Materiais",
    "DXCO3": "Materiais", "UNIP6": "Materiais", "FESA4": "Materiais", "AURA33": "Materiais",
    # Elétricas e Saneamento
    "ELET3": "Utilidades", "ELET6": "Utilidades", "AXIA3": "Utilidades", "EQTL3": "Utilidades",
    "ENEV3": "Utilidades", "EGIE3": "Utilidades", "CPFE3": "Utilidades", "CMIG4": "Utilidades",
    "TAEE11": "Utilidades", "CPLE6": "Utilidades", "CPLE3": "Utilidades", "ISAE4": "Utilidades",
    "NEOE3": "Utilidades", "AURE3": "Utilidades", "ALUP11": "Utilidades", "ENGI11": "Utilidades",
    "SBSP3": "Utilidades", "SAPR11": "Utilidades", "CSMG3": "Utilidades",
    # Varejo e Consumo
    "LREN3": "Consumo", "MGLU3": "Consumo", "BHIA3": "Consumo", "CEAB3": "Consumo",
    "AZZA3": "Consumo", "SBFG3": "Consumo", "ASAI3": "Consumo", "CRFB3": "Consumo",
    "PCAR3": "Consumo", "PETZ3": "Consumo", "VIVA3": "Consumo", "GRND3": "Consumo",
    "ALPA4": "Consumo", "SMFT3": "Consumo", "ABEV3": "Consumo", "NTCO3": "Consumo",
    "CVCB3": "Consumo", "COGN3": "Consumo", "YDUQ3": "Consumo", "ANIM3": "Consumo",
    "SEER3": "Consumo", "PGMN3": "Consumo", "GMAT3": "Consumo",
    # Agronegócio e Alimentos
    "JBSS3": "Agro", "BRFS3": "Agro", "MRFG3": "Agro", "BEEF3": "Agro",
    "SLCE3": "Agro", "SMTO3": "Agro", "TTEN3": "Agro", "JALL3": "Agro",
    "MDIA3": "Agro", "CAML3": "Agro", "SOJA3": "Agro",
    # Indústria, Bens de Capital e Transportes
    "WEGE3": "Industria", "EMBR3": "Industria", "RAIL3": "Industria", "CCRO3": "Industria",
    "ECOR3": "Industria", "RENT3": "Industria", "MOVI3": "Industria", "VAMO3": "Industria",
    "SIMH3": "Industria", "RAPT4": "Industria", "POMO4": "Industria", "TUPY3": "Industria",
    "MYPK3": "Industria", "STBP3": "Industria", "AZUL4": "Industria", "GOLL4": "Industria",
    "KEPL3": "Industria", "FRAS3": "Industria", "WEGE": "Industria", "INTB3": "Industria",
    # Saúde
    "RDOR3": "Saude", "HAPV3": "Saude", "RADL3": "Saude", "FLRY3": "Saude",
    "HYPE3": "Saude", "ONCO3": "Saude", "ODPV3": "Saude", "MATD3": "Saude",
    "PNVL3": "Saude", "QUAL3": "Saude", "BLAU3": "Saude",
    # Construção e Imobiliário
    "CYRE3": "Imobiliario", "MRVE3": "Imobiliario", "EZTC3": "Imobiliario", "DIRR3": "Imobiliario",
    "CURY3": "Imobiliario", "PLPL3": "Imobiliario", "LAVV3": "Imobiliario", "MDNE3": "Imobiliario",
    "TEND3": "Imobiliario", "EVEN3": "Imobiliario", "MULT3": "Imobiliario", "IGTI11": "Imobiliario",
    "ALOS3": "Imobiliario", "JHSF3": "Imobiliario",
    # Telecom e Tecnologia
    "VIVT3": "TechTelecom", "TIMS3": "TechTelecom", "TOTS3": "TechTelecom", "LWSA3": "TechTelecom",
    "POSI3": "TechTelecom", "CASH3": "TechTelecom",
}


def _ticker_indice(base: Base, preferido: str = "PETR4") -> str:
    if preferido in base.tickers and base.bruto["fechamento"][preferido].notna().sum() >= 20:
        return preferido
    # Fallback determinístico (para bases sintéticas): primeiro ticker por ordem alfabética
    return str(base.tickers[0])


def _eh_ultimo_dia_util_mes(dt: pd.Timestamp) -> bool:
    """Puro calendário (não olha `base.datas[i+1]` -> 100% causal em qualquer corte)."""
    prox = dt + pd.tseries.offsets.BDay(1)
    return prox.month != dt.month


@dataclass
class EstrategiaSinal:
    """Arquétipo causal entrada/saída por ativo com stop opcional e limite de tempo."""

    nome_chave: str
    construtor: Callable[[Base, dict[str, Any]], dict[str, Any]]
    params: dict[str, Any] = field(default_factory=dict)
    max_posicoes: int = 10
    _dias_aberto: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    _stop_fixo_ativos: dict[str, float] = field(default_factory=dict, init=False, repr=False)

    def _obter_matrizes(self, base: Base) -> dict[str, Any]:
        chave_p = tuple(sorted((k, v) for k, v in self.params.items()))
        return obter_cache_base(
            base,
            ("sinal", self.nome_chave, chave_p),
            lambda: self.construtor(base, self.params),
        )

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        base = v._b
        i = v._i
        mats = self._obter_matrizes(base)
        ent_arr: np.ndarray = mats["ent"]
        sai_arr: np.ndarray = mats["sai"]
        rank_arr: np.ndarray | None = mats.get("rank")
        atr_arr: np.ndarray | None = mats.get("atr")
        stop_atr: float | None = mats.get("stop_atr")
        stop_nivel_arr: np.ndarray | None = mats.get("stop_nivel")
        trailing_atr: float | None = mats.get("trailing_atr")
        max_dias: int | None = mats.get("max_dias")
        col_map: dict[str, int] = mats["col"]

        # Atualiza contador de pregões abertos das posições correntes
        for t in list(self._dias_aberto):
            if t not in posicoes:
                self._dias_aberto.pop(t, None)
                self._stop_fixo_ativos.pop(t, None)
            else:
                self._dias_aberto[t] += 1

        # Verifica saídas das posições abertas
        manter: list[str] = []
        for t in posicoes:
            j = col_map.get(t)
            saiu_sinal = bool(sai_arr[i, j]) if j is not None else True
            saiu_tempo = max_dias is not None and self._dias_aberto.get(t, 0) >= max_dias
            if not (saiu_sinal or saiu_tempo):
                manter.append(t)

        # Seleciona novos candidatos no universo líquido do dia
        por_dia, _ = universo_matriz(base)
        univ = por_dia[i]
        vagas = max(0, self.max_posicoes - len(manter))
        novos: list[str] = []
        if vagas > 0 and univ:
            cands: list[tuple[float, int, str]] = []
            for ordem_u, t in enumerate(univ):
                if t in posicoes:
                    continue
                j = col_map[t]
                if ent_arr[i, j]:
                    score = float(rank_arr[i, j]) if rank_arr is not None else -float(ordem_u)
                    if not np.isfinite(score):
                        score = -1e18
                    cands.append((score, -ordem_u, t))
            if cands:
                cands.sort(reverse=True)
                novos = [t for _, _, t in cands[:vagas]]

        # Calcula stops dinâmicos (trailing) se aplicável, ou só age quando carteira muda
        novos_stops: dict[str, float] = {}
        fech_aj = mats["fech_aj"]
        fech_br = mats["fech_br"]

        if trailing_atr is not None and atr_arr is not None and manter:
            for t in manter:
                j = col_map[t]
                f_aj = fech_aj[i, j]
                f_br = fech_br[i, j]
                a = atr_arr[i, j]
                if np.isfinite(f_aj) and np.isfinite(f_br) and f_aj > 0 and np.isfinite(a):
                    st_bruto = float((f_aj - trailing_atr * a) * (f_br / f_aj))
                    prev_st = self._stop_fixo_ativos.get(t, -1e18)
                    if st_bruto > prev_st:
                        self._stop_fixo_ativos[t] = st_bruto
                        novos_stops[t] = st_bruto

        if set(manter) == set(posicoes) and not novos and not novos_stops:
            return None

        for t in novos:
            self._dias_aberto[t] = 0
            j = col_map[t]
            f_aj = fech_aj[i, j]
            f_br = fech_br[i, j]
            if not (np.isfinite(f_aj) and np.isfinite(f_br) and f_aj > 0):
                continue
            fator = f_br / f_aj
            if stop_nivel_arr is not None and np.isfinite(stop_nivel_arr[i, j]):
                st = float(stop_nivel_arr[i, j] * fator)
                if st > 0:
                    novos_stops[t] = st
            elif stop_atr is not None and atr_arr is not None and np.isfinite(atr_arr[i, j]):
                st = float((f_aj - stop_atr * atr_arr[i, j]) * fator)
                if st > 0:
                    novos_stops[t] = st
                    if trailing_atr is not None:
                        self._stop_fixo_ativos[t] = st

        ticks = manter + novos
        peso = 1.0 / max(self.max_posicoes, 1)
        return Decisao({t: peso for t in ticks}, novos_stops)


@dataclass
class EstrategiaMensal:
    """Arquétipo para estratégias de rotação / rebalanceamento mensal (ou semanal)."""

    nome_chave: str
    seletor: Callable[[Base, int, list[str], dict[str, Any]], dict[str, float] | None]
    params: dict[str, Any] = field(default_factory=dict)
    frequencia: str = "mensal"  # "mensal" | "semanal"
    _ultimo_periodo: tuple[int, int] | None = field(default=None, init=False, repr=False)

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        if self.frequencia == "semanal":
            iso = v.data.isocalendar()
            periodo = (int(iso.year), int(iso.week))
        else:
            periodo = (int(v.data.year), int(v.data.month))

        if periodo == self._ultimo_periodo:
            return None

        por_dia, _ = universo_matriz(v._b)
        univ = por_dia[v._i]
        if not univ:
            return None

        pesos = self.seletor(v._b, v._i, univ, self.params)
        if pesos is None:
            return None
        self._ultimo_periodo = periodo
        # Normaliza soma <= 0.995 para nunca violar limite do motor
        soma = sum(w for w in pesos.values() if np.isfinite(w) and w > 0)
        if soma > 0.995:
            pesos = {t: w * 0.995 / soma for t, w in pesos.items() if np.isfinite(w) and w > 0}
        return Decisao(pesos)


@dataclass
class EstrategiaIndice:
    """Arquétipo para estratégias de regime/alocação sobre carteira líquida de ações B3 vs. CDI."""

    nome_chave: str
    calcula_peso: Callable[[Base, int, str, dict[str, Any]], float | None]
    params: dict[str, Any] = field(default_factory=dict)
    n_acoes_cesta: int = 10
    _ultimo_peso: float | None = field(default=None, init=False, repr=False)

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        ticker = _ticker_indice(v._b, str(self.params.get("ticker", "PETR4")))
        alvo = self.calcula_peso(v._b, v._i, ticker, self.params)
        if alvo is None:
            return None
        alvo = float(np.clip(alvo, 0.0, 0.99))
        if self._ultimo_peso is not None and abs(alvo - self._ultimo_peso) < 0.03:
            return None
        self._ultimo_peso = alvo
        if alvo <= 0.01:
            return Decisao({})
        # Se houver ticker explícito em params e presente na base, aloca nele; senão usa cesta das ações mais líquidas
        if "ticker" in self.params and str(self.params["ticker"]) in v._b.tickers:
            return Decisao({str(self.params["ticker"]): alvo})
        por_dia, _ = universo_matriz(v._b)
        cesta = por_dia[v._i][: self.n_acoes_cesta]
        if not cesta:
            # Fallback causal no aquecimento inicial (< 60 pregões): ações com preço hoje
            fech_hoje = v._b.ajustado["fechamento"].iloc[v._i].dropna()
            cesta = list(fech_hoje.index[: self.n_acoes_cesta])
        if not cesta:
            return Decisao({})
        peso_ind = alvo / len(cesta)
        return Decisao({t: peso_ind for t in cesta})


@dataclass
class EstrategiaAleatoria:
    """Estratégia #4 (Referência): entradas aleatórias no universo líquido com duração fixa."""

    semente: int = 42
    max_posicoes: int = 10
    duracao_media: int = 15
    prob_entrada: float = 0.25
    _rng: np.random.Generator = field(init=False, repr=False)
    _dias_aberto: dict[str, int] = field(default_factory=dict, init=False, repr=False)

    def __post_init__(self):
        self._rng = np.random.default_rng(self.semente)

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        for t in list(self._dias_aberto):
            if t not in posicoes:
                self._dias_aberto.pop(t, None)
            else:
                self._dias_aberto[t] += 1

        manter = [t for t in posicoes if self._dias_aberto.get(t, 0) < self.duracao_media]
        por_dia, _ = universo_matriz(v._b)
        univ = [t for t in por_dia[v._i] if t not in posicoes]
        vagas = max(0, self.max_posicoes - len(manter))
        novos: list[str] = []
        if vagas > 0 and univ:
            if float(self._rng.random()) < self.prob_entrada:
                n_sort = min(vagas, len(univ), max(1, int(self._rng.integers(1, min(3, vagas) + 1))))
                escolhidos = self._rng.choice(len(univ), size=n_sort, replace=False)
                novos = [univ[int(idx)] for idx in escolhidos]
                for t in novos:
                    self._dias_aberto[t] = 0

        if set(manter) == set(posicoes) and not novos:
            return None
        peso = 1.0 / max(self.max_posicoes, 1)
        return Decisao({t: peso for t in manter + novos})


@dataclass
class EstrategiaTrocaRegime:
    """Estratégia #90: tendência (Donchian) com ADX > 25; reversão (RSI 2) com ADX < 20."""

    adx_tendencia: float = 25.0
    adx_reversao: float = 20.0
    max_posicoes: int = 10
    _modo_ativo: dict[str, str] = field(default_factory=dict, init=False, repr=False)

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        base = v._b
        i = v._i

        def _prep():
            f = base.ajustado["fechamento"]
            h = base.ajustado["maxima"]
            l = base.ajustado["minima"]
            adx_df, _, _ = ie.adx_di(h, l, f, 14)
            sma200 = ie.sma(f, 200)
            don_h = pv.canal_superior(h, 20)
            don_l = l.shift(1).rolling(10).min()
            rsi2 = pv.rsi(f, 2)
            return {
                "col": {t: idx for idx, t in enumerate(base.tickers)},
                "adx": adx_df.to_numpy(dtype=float),
                "ent_tend": ((adx_df > self.adx_tendencia) & (f > don_h) & (f > sma200)).fillna(False).to_numpy(dtype=bool),
                "sai_tend": (f < don_l).fillna(False).to_numpy(dtype=bool),
                "ent_rev": ((adx_df < self.adx_reversao) & (rsi2 < 10.0) & (f > sma200)).fillna(False).to_numpy(dtype=bool),
                "sai_rev": (rsi2 > 60.0).fillna(False).to_numpy(dtype=bool),
            }

        m = obter_cache_base(base, ("troca_regime", self.adx_tendencia, self.adx_reversao), _prep)
        col = m["col"]

        for t in list(self._modo_ativo):
            if t not in posicoes:
                self._modo_ativo.pop(t, None)

        manter: list[str] = []
        for t in posicoes:
            j = col[t]
            modo = self._modo_ativo.get(t, "tend")
            saiu = bool(m["sai_tend"][i, j]) if modo == "tend" else bool(m["sai_rev"][i, j])
            if not saiu:
                manter.append(t)

        por_dia, _ = universo_matriz(base)
        univ = por_dia[i]
        vagas = max(0, self.max_posicoes - len(manter))
        novos: list[str] = []
        if vagas > 0 and univ:
            for t in univ:
                if t in posicoes:
                    continue
                j = col[t]
                if m["ent_tend"][i, j]:
                    novos.append(t)
                    self._modo_ativo[t] = "tend"
                elif m["ent_rev"][i, j]:
                    novos.append(t)
                    self._modo_ativo[t] = "rev"
                if len(novos) >= vagas:
                    break

        if set(manter) == set(posicoes) and not novos:
            return None
        peso = 1.0 / max(self.max_posicoes, 1)
        return Decisao({t: peso for t in manter + novos})


@dataclass
class EstrategiaCarteiraRisco:
    """Estratégia #100: divide capital entre sub-estratégias por paridade de risco (mensal).

    100% causal: acompanha pesos das sub-estratégias dia a dia via `Visao` e pondera
    pelo inverso da volatilidade realizada dos últimos 60 pregões.
    """

    fabricas_sub: tuple[Callable[[], Any], ...]
    janela_vol: int = 60
    _subs: list[Any] = field(init=False, repr=False)
    _pesos_sub: list[dict[str, float]] = field(init=False, repr=False)
    _ret_hist: list[list[float]] = field(init=False, repr=False)
    _aloc_sub: list[float] = field(init=False, repr=False)
    _ultimo_mes: tuple[int, int] | None = field(default=None, init=False, repr=False)

    def __post_init__(self):
        self._subs = [fab() for fab in self.fabricas_sub]
        n = len(self._subs)
        self._pesos_sub = [{} for _ in range(n)]
        self._ret_hist = [[] for _ in range(n)]
        self._aloc_sub = [1.0 / max(n, 1)] * n

    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None:
        base = v._b
        i = v._i
        # Atualiza retorno diário sombra de cada sub-estratégia (usando apenas até i)
        if i > 0:
            fech = base.ajustado["fechamento"]
            r_hoje = fech.iloc[i] / fech.iloc[i - 1].replace(0, np.nan) - 1.0
            cdi = float(base.cdi_diario.iloc[i])
            for idx, wmap in enumerate(self._pesos_sub):
                soma_w = sum(wmap.values())
                ret_ativos = sum(
                    w * float(r_hoje[t]) for t, w in wmap.items() if t in r_hoje.index and np.isfinite(r_hoje[t])
                )
                ret_dia = ret_ativos + max(0.0, 1.0 - soma_w) * cdi
                self._ret_hist[idx].append(ret_dia)

        # Pergunta decisão de cada sub-estratégia
        mudou = False
        for idx, sub in enumerate(self._subs):
            # Simula dict de posições detidas pela sub-estratégia
            pos_sub = {t: 1 for t, w in self._pesos_sub[idx].items() if w > 0}
            dec = sub.decidir(v, pos_sub)
            if dec is not None:
                self._pesos_sub[idx] = {t: float(w) for t, w in dec.pesos.items() if w > 0}
                mudou = True

        # Rebalanceia alocação entre sub-estratégias todo mês pelo inverso da volatilidade
        mes = (int(v.data.year), int(v.data.month))
        if mes != self._ultimo_mes:
            self._ultimo_mes = mes
            inv_vols = []
            for hist in self._ret_hist:
                if len(hist) >= 20:
                    sd = float(np.std(hist[-self.janela_vol :], ddof=1))
                    inv_vols.append(1.0 / max(sd, 1e-4))
                else:
                    inv_vols.append(1.0)
            tot = sum(inv_vols)
            if tot > 0:
                self._aloc_sub = [x / tot for x in inv_vols]
                mudou = True

        if not mudou:
            return None

        combinado: dict[str, float] = {}
        for aloc, wmap in zip(self._aloc_sub, self._pesos_sub):
            for t, w in wmap.items():
                combinado[t] = combinado.get(t, 0.0) + aloc * w

        soma = sum(combinado.values())
        if soma > 0.995:
            combinado = {t: w * 0.995 / soma for t, w in combinado.items()}
        return Decisao({t: w for t, w in combinado.items() if w > 0.005})
