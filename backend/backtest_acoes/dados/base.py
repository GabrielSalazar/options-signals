"""Base de mercado: preços negociados, eventos corporativos e preços ajustados."""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

CAMPOS = ["abertura", "maxima", "minima", "fechamento", "quantidade", "financeiro"]
_PRECO = {"abertura", "maxima", "minima", "fechamento"}


@dataclass
class Base:
    """`bruto[campo]` é uma tabela data x ticker. `eventos`: ticker, data_ex, tipo, valor.

    tipo "desdobramento": valor = ações novas por ação antiga (2 = 1:2; 0.1 = grupamento 10:1).
    tipo "provento": valor = R$ por ação, na quantidade de antes da data ex.
    `leituras[nome]` guarda tabelas extras (fluxo estrangeiro, por exemplo), indexadas pela data em que
    a informação JÁ ERA CONHECIDA no fechamento.
    """
    bruto: dict[str, pd.DataFrame]
    eventos: pd.DataFrame = field(default_factory=lambda: pd.DataFrame(columns=["ticker", "data_ex", "tipo", "valor"]))
    cdi_diario: pd.Series | None = None
    leituras: dict[str, pd.DataFrame] = field(default_factory=dict)

    def __post_init__(self):
        self.datas = self.bruto["fechamento"].index
        self.tickers = self.bruto["fechamento"].columns
        if not self.datas.is_monotonic_increasing or self.datas.has_duplicates:
            raise ValueError("datas precisam estar em ordem e sem repetição")
        if self.cdi_diario is None:
            self.cdi_diario = pd.Series(0.0, index=self.datas)
        self.cdi_diario = self.cdi_diario.reindex(self.datas).fillna(0.0)
        self.eventos = self.eventos.assign(data_ex=pd.to_datetime(self.eventos["data_ex"]))
        self._ajustar()

    @classmethod
    def de_cotacoes(cls, cot: pd.DataFrame, **kw) -> "Base":
        if cot.duplicated(["data", "ticker"]).any():
            raise ValueError("cotações repetidas para a mesma data e ticker")
        return cls({c: cot.pivot(index="data", columns="ticker", values=c).sort_index() for c in CAMPOS}, **kw)

    def _ajustar(self):
        fp = pd.DataFrame(1.0, index=self.datas, columns=self.tickers)
        fq = fp.copy()
        fech = self.bruto["fechamento"].ffill()
        for ev in self.eventos.itertuples():
            antes = self.datas < ev.data_ex
            if ev.ticker not in self.tickers or not antes.any():
                continue
            if ev.tipo == "desdobramento":
                fp.loc[antes, ev.ticker] /= ev.valor
                fq.loc[antes, ev.ticker] *= ev.valor
            elif ev.tipo == "provento":
                ultimo = fech.loc[antes, ev.ticker].iloc[-1]
                if ultimo > ev.valor:
                    fp.loc[antes, ev.ticker] *= 1 - ev.valor / ultimo
            else:
                raise ValueError(f"evento desconhecido: {ev.tipo}")
        self.ajustado = {c: t * fp if c in _PRECO else t * fq if c == "quantidade" else t
                         for c, t in self.bruto.items()}
        del fp, fq, fech

    def remover_tickers(self, tickers_remover: set[str]) -> None:
        """Remove colunas in-place (sem duplicar a Base inteira em memória)."""
        if not tickers_remover:
            return
        alvo = [t for t in self.tickers if t in tickers_remover]
        if not alvo:
            return
        manter = [t for t in self.tickers if t not in tickers_remover]
        if not manter:
            raise ValueError("Nenhum ticker restante após exclusão dos ativos em quarentena.")
        for c in list(self.bruto.keys()):
            self.bruto[c] = self.bruto[c].drop(columns=alvo, errors="ignore")
        for c in list(self.ajustado.keys()):
            self.ajustado[c] = self.ajustado[c].drop(columns=alvo, errors="ignore")
        for k in list(self.leituras.keys()):
            self.leituras[k] = self.leituras[k].drop(columns=alvo, errors="ignore")
        if not self.eventos.empty:
            self.eventos = self.eventos[~self.eventos["ticker"].isin(tickers_remover)].copy()
        self.tickers = self.bruto["fechamento"].columns
        cache = getattr(self, "_lab_ind_cache", None)
        if isinstance(cache, dict):
            cache.clear()

    def cortar(self, ate) -> "Base":
        """Cópia que só conhece os dados até `ate`: usada nos testes de look-ahead."""
        ate = pd.Timestamp(ate)
        return Base({c: t.loc[:ate].copy() for c, t in self.bruto.items()},
                    self.eventos[self.eventos["data_ex"] <= ate].copy(), self.cdi_diario.loc[:ate].copy(),
                    {k: v.loc[:ate].copy() for k, v in self.leituras.items()})

    def suspeitas(self, limite: float = 0.35) -> pd.DataFrame:
        """Saltos no preço ajustado que podem ser desdobramento ou provento faltando em `eventos`."""
        r = self.ajustado["fechamento"].ffill().pct_change(fill_method=None)
        s = r.stack()
        s = s[s.abs() > limite]
        return s.rename("variacao").rename_axis(["data", "ticker"]).reset_index()


class Visao:
    """Única porta de acesso da estratégia aos dados: nada depois do fechamento de `data`."""

    def __init__(self, base: Base, i: int):
        self._b, self._i = base, i
        self.data = base.datas[i]

    def _ate_hoje(self, t: pd.DataFrame, n: int | None) -> pd.DataFrame:
        ini = 0 if n is None else max(0, self._i + 1 - n)
        return t.iloc[ini:self._i + 1]

    def ajustado(self, campo: str, n: int | None = None) -> pd.DataFrame:
        return self._ate_hoje(self._b.ajustado[campo], n)

    def bruto(self, campo: str, n: int | None = None) -> pd.DataFrame:
        return self._ate_hoje(self._b.bruto[campo], n)

    def leitura(self, nome: str, n: int | None = None) -> pd.DataFrame:
        t = self._b.leituras[nome].loc[:self.data]
        return t if n is None else t.iloc[-n:]

    def universo(self, maximo: int = 60, janela: int = 60, financeiro_min: float = 5e6) -> list[str]:
        """Ações mais líquidas conhecidas HOJE. Inclui empresas que saíram da bolsa depois."""
        f = self.bruto("financeiro", janela)
        if len(f) < janela:
            return []
        presenca = f.notna().mean()
        med = f.fillna(0).median()
        ok = med[(presenca >= 0.9) & (med >= financeiro_min) & f.iloc[-1].notna()]
        return ok.sort_values(ascending=False).head(maximo).index.tolist()
