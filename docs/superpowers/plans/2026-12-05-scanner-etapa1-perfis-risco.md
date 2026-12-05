# Scanner — Etapa 1: Perfis de Risco com Motivo de Rejeição — Plano de Implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** cada sinal do scanner passa a dizer se se enquadra nos perfis Conservador, Moderado e Agressivo, e por quê. A tela `/scanner` ganha um seletor de perfil que filtra os sinais exibidos.

**Arquitetura:** uma função pura em `backend/domain/risk_profiles.py` avalia o sinal já montado pelo motor, sem alterar score, classe nem a emissão. O resultado vai no próprio sinal (`perfis_risco`), é gravado no Supabase (coluna JSONB) e exibido no frontend: selos no `SignalCard` e filtro na página. Antes disso, duas tarefas preparam o terreno. A Tarefa 0 zera os 62 erros de ruff que já existem no `main`. A Tarefa 1 corrige um bug que hoje impede os dados de liquidez (OI e spread) de chegarem ao sinal, e os perfis dependem desses dados.

**Stack:** Python 3.12 + pytest (backend), Next.js + React + Vitest + Testing Library (frontend), Supabase (Postgres).

**Origem:** adaptação do `evaluate_one`/`PROFILES` de `MIGRATION_CALCULATOR/MIG/Qwen_python_20261205_divn99c9d.py`, sem copiar o score heurístico do Qwen. Roteiro geral em [2026-12-05-scanner-melhorias-roadmap.md](2026-12-05-scanner-melhorias-roadmap.md).

---

## Decisões de desenho

1. **É informativo e não bloqueia nada.** O motor continua emitindo os mesmos sinais. Os perfis só filtram o que a tela mostra. Isso segue a filosofia shadow do projeto.
2. **Critérios usados (só campos que o sinal já tem):** spread %, OI, DTE (dias úteis), |delta|, evento, VXBR e cotação real da opção (`preco_tela`). Os critérios do Qwen baseados em volume financeiro, número de negócios e idade da cotação ficam de fora, porque o sinal não carrega esses dados.
3. **Dado ausente:** o Conservador **reprova** liquidez desconhecida e prêmio estimado. O Moderado e o Agressivo registram isso como **ressalva**, que não reprova.
4. **Limites iniciais** (constante `PERFIS_RISCO`, recalibrar depois de cerca de 2 semanas de telemetria):

| Critério | Conservador | Moderado | Agressivo |
|---|---|---|---|
| Spread máx. | 5% | 10% | 15% (igual ao veto shadow atual) |
| OI mín. | 5.000 | 1.000 | 500 (igual ao veto shadow atual) |
| DTE (dias úteis) | 10 a 45 | 5 a 45 | 1 a 90 |
| \|delta\| | 0,25 a 0,50 | 0,15 a 0,50 | 0,05 a 0,90 |
| Evento (ex.: Copom) | reprova | ressalva | ressalva |
| VXBR > 30 | reprova | ressalva | ressalva |
| Sem cotação real | reprova | ressalva | ressalva |
| Liquidez desconhecida | reprova | ressalva | ressalva |

O motor já emite com delta entre 0,10 e 0,50 e DTE entre 5 e 45 (`settings.py`). Na prática, o Agressivo equivale ao que o motor emite menos o que é inviável.

5. **Limitação conhecida:** OI e spread vêm de `option_liquidity`, agregados **por raiz** da opção (ex.: PETR), não pela série específica. Os perfis herdam essa granularidade.

## Mapa de arquivos

| Arquivo | Ação | Responsabilidade |
|---|---|---|
| `backend/services/core_engine.py` | Modificar | Tarefa 1: `_montar_sinal` passa a propagar os campos de liquidez. Tarefa 4: anexa `perfis_risco` ao sinal |
| `backend/domain/risk_profiles.py` | Criar | Regras e avaliação dos perfis (função pura) |
| `backend/services/signal_service.py` | Modificar | `persist_signals` grava `perfis_risco` |
| `supabase/migrations/019_signals_perfis_risco.sql` | Criar | Coluna JSONB `perfis_risco` |
| `tests/test_core_engine_liquidity.py` | Modificar | Teste de regressão do bug da Tarefa 1 |
| `tests/test_risk_profiles.py` | Criar | Testes das regras |
| `tests/test_core_engine.py` | Modificar | Integração: `analisar_ativo` devolve `perfis_risco` |
| `tests/test_signal_service.py` | Modificar | Persistência de `perfis_risco` |
| `src/types/signals.ts` | Modificar | Tipos `PerfilRisco`, `AvaliacaoPerfil` e o campo no `Signal` |
| `src/lib/risk-profile.ts` | Criar | `passaNoPerfil`, `descreverAvaliacao`, rótulos |
| `src/lib/__tests__/risk-profile.test.ts` | Criar | Testes da lib |
| `src/components/PerfilSelector.tsx` | Criar | Seletor Todos, Conservador, Moderado, Agressivo |
| `src/components/PerfilSelector.test.tsx` | Criar | Testes do seletor |
| `src/components/SignalCard.tsx` | Modificar | Selos de perfil com o motivo no `title` |
| `src/components/SignalCard.test.tsx` | Modificar | Testes dos selos |
| `src/app/scanner/page.tsx` | Modificar | Estado do perfil, filtro na renderização, contagem de ocultos |
| `docs/CHANGELOG.md` | Modificar | Registro da entrega |

**Commits:** padrão conventional em português, como no histórico do repositório. **Não** incluir o trailer `Co-Authored-By`, porque o hook `commit-msg` do repositório bloqueia.

---

### Tarefa 0: Zerar o ruff no `main` (pré-requisito)

**Contexto:** em 05/dez, `ruff check backend/ tests/` (o mesmo comando do job de lint em `.github/workflows/ci.yml`) acusa **62 erros** anteriores a este plano: 31 F401, 25 I001, 4 F841, 1 F541 e 1 F821. Destes, 57 se corrigem automaticamente. Sem zerar isso, a checagem de lint das tarefas seguintes não diz nada. O único bug real é o F821: `backend/services/signal_composer.py` usa `Optional` sem importar e quebraria no import, mas nenhum arquivo importa esse módulo.

**Arquivos:** os que o `--fix` alterar, mais `backend/services/signal_composer.py`, `backend/domain/volatility_surface.py`, `backend/services/gatilho_evaluator.py`, `tests/test_mcp_agents.py` e `tests/test_volatility_surface.py`.

- [ ] **Passo 1: confirmar a linha de base**

Run: `python -m ruff check backend/ tests/ --statistics`
Esperado: `Found 62 errors.` (se o número for outro, alguém mexeu no `main`: siga mesmo assim, e o objetivo continua sendo zero).

- [ ] **Passo 2: correções automáticas seguras**

Run: `python -m ruff check backend/ tests/ --fix`
Esperado: sobram 5 erros (F841 ×4, F821 ×1).

- [ ] **Passo 3: correções manuais**

1. `backend/services/signal_composer.py`, linha 20: troque `score_ponderado: Optional[int] = None,` por `score_ponderado: int | None = None,`
2. `backend/domain/volatility_surface.py`, linha 239: apague `moneyness_sorted = moneyness_vals[sorted_idx]` (não é usada).
3. `backend/services/gatilho_evaluator.py`, linha 52: apague `atr = float(ultimo.get("atr", preco * 0.02))` (não é usada).
4. `tests/test_mcp_agents.py`, em `test_data_collector_input_validation` (por volta da linha 25): apague `agent = DataCollectorAgent()` (não é usada).
5. `tests/test_volatility_surface.py`, por volta da linha 115: troque `iv_interp = surface.interpolate_iv(strike=102.5, dte=9)` por `surface.interpolate_iv(strike=102.5, dte=9)  # não deve levantar exceção`.

Os números de linha valem para antes do `--fix`, que pode deslocá-los. Localize os trechos pelo texto.

- [ ] **Passo 4: lint zerado e suíte intacta**

Run: `python -m ruff check backend/ tests/ && python -m pytest -q`
Esperado: `All checks passed!` e **987 passed**. Se algum teste quebrar com `AttributeError` em `monkeypatch.setattr(modulo, "nome", ...)`, o `--fix` removeu um import que o teste usa como ponto de mock. Nesse caso, restaure o import com `# noqa: F401` e rode de novo.

- [ ] **Passo 5: commit**

```bash
git add -u backend/ tests/
git commit -m "chore(lint): zerar erros do ruff no backend e testes (62 → 0)"
```

---

### Tarefa 1: Corrigir os campos de liquidez que não chegam ao sinal

**Contexto:** desde o commit `ba78144` (02/jul), `analisar_ativo` grava `oi`, `bid`, `ask`, `spread_pct`, `vxbr`, `evento_label` e `filtro_liquidez_*` em `estrutura`, mas `_montar_sinal` não os copia para o dict do sinal. Por isso o `persist_signals`, o `SignalCard` e o Telegram recebem `None`. Os testes existentes cobriam cada ponta separadamente (`test_persist_signals_propaga_campos_da_camada_2` monta o sinal na mão), e ninguém testava a junção.

**Arquivos:**
- Modificar: `backend/services/core_engine.py` (dict de retorno de `_montar_sinal`, logo após `"cmf_norm"`, por volta da linha 736)
- Testar: `tests/test_core_engine_liquidity.py`

- [ ] **Passo 1: escrever o teste que falha**

Acrescente ao final de `tests/test_core_engine_liquidity.py` (e `import pandas as pd` no topo, junto dos outros imports):

```python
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
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `python -m pytest tests/test_core_engine_liquidity.py -k montar_sinal -v`
Esperado: os 2 testes FALHAM com `KeyError: 'oi'`.

- [ ] **Passo 3: implementar a correção**

Em `backend/services/core_engine.py`, no dict de retorno de `_montar_sinal`, logo depois da linha `"cmf_norm":      estrutura.get("cmf_norm"),`:

```python
        # Executabilidade (Fase 3 — shadow): lidos por persist_signals, SignalCard e Telegram
        "oi":            estrutura.get("oi"),
        "bid":           estrutura.get("bid"),
        "ask":           estrutura.get("ask"),
        "spread_pct":    estrutura.get("spread_pct"),
        "vxbr":          estrutura.get("vxbr"),
        "evento_label":  estrutura.get("evento_label"),
        "filtro_liquidez_decisao": estrutura.get("filtro_liquidez_decisao"),
        "filtro_liquidez_motivo":  estrutura.get("filtro_liquidez_motivo"),
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `python -m pytest tests/test_core_engine_liquidity.py tests/test_core_engine.py tests/test_golden_master_motor.py tests/test_telegram.py -q`
Esperado: tudo PASSA. Os snapshots do golden master são `null` e não mudam.

- [ ] **Passo 5: commit**

```bash
git add backend/services/core_engine.py tests/test_core_engine_liquidity.py
git commit -m "fix(core_engine): propagar campos de liquidez da estrutura para o sinal

_montar_sinal não copiava oi/bid/ask/spread_pct/vxbr/evento_label/filtro_liquidez_*
da estrutura; persist_signals, SignalCard e Telegram recebiam None desde ba78144."
```

---

### Tarefa 2: Módulo de perfis com regras de liquidez

**Arquivos:**
- Criar: `backend/domain/risk_profiles.py`
- Testar: `tests/test_risk_profiles.py`

- [ ] **Passo 1: escrever os testes que falham**

Crie `tests/test_risk_profiles.py`:

```python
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
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `python -m pytest tests/test_risk_profiles.py -v`
Esperado: FALHA na coleta com `ModuleNotFoundError: No module named 'backend.domain.risk_profiles'`.

- [ ] **Passo 3: implementar o mínimo**

Crie `backend/domain/risk_profiles.py`:

```python
"""Perfis de risco do scanner (Etapa 1 das melhorias do scanner — informativo).

Avalia se um sinal já emitido pelo motor se enquadra nos perfis CONSERVADOR,
MODERADO e AGRESSIVO, com o motivo de cada reprovação e as ressalvas.

Não altera score, classe nem emissão: é um filtro de exibição aplicado por cima
do motor. OI e spread vêm de option_liquidity e são agregados por raiz da opção
(ex.: PETR), não pela série específica.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

VXBR_ELEVADO = 30.0


@dataclass(frozen=True)
class RegrasPerfil:
    spread_max: float
    oi_min: int
    dte_min: int
    dte_max: int
    delta_min: float
    delta_max: float
    evento_bloqueia: bool
    vxbr_bloqueia: bool
    exige_cotacao_real: bool
    exige_dados_liquidez: bool


PERFIS_RISCO: dict[str, RegrasPerfil] = {
    "CONSERVADOR": RegrasPerfil(
        spread_max=5.0, oi_min=5000, dte_min=10, dte_max=45, delta_min=0.25, delta_max=0.50,
        evento_bloqueia=True, vxbr_bloqueia=True, exige_cotacao_real=True,
        exige_dados_liquidez=True,
    ),
    "MODERADO": RegrasPerfil(
        spread_max=10.0, oi_min=1000, dte_min=5, dte_max=45, delta_min=0.15, delta_max=0.50,
        evento_bloqueia=False, vxbr_bloqueia=False, exige_cotacao_real=False,
        exige_dados_liquidez=False,
    ),
    "AGRESSIVO": RegrasPerfil(
        spread_max=15.0, oi_min=500, dte_min=1, dte_max=90, delta_min=0.05, delta_max=0.90,
        evento_bloqueia=False, vxbr_bloqueia=False, exige_cotacao_real=False,
        exige_dados_liquidez=False,
    ),
}

Checagem = Callable[[dict, RegrasPerfil], tuple[list[str], list[str]]]


def _checar_liquidez(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    spread = sinal.get("spread_pct")
    oi = sinal.get("oi")
    faltando = [nome for nome, valor in (("spread", spread), ("OI", oi)) if valor is None]
    if faltando:
        texto = f"liquidez desconhecida (sem {' e '.join(faltando)})"
        (motivos if regras.exige_dados_liquidez else ressalvas).append(texto)
    if spread is not None and spread > regras.spread_max:
        motivos.append(f"spread {spread:.1f}% acima de {regras.spread_max:.1f}%")
    if oi is not None and oi < regras.oi_min:
        motivos.append(f"OI {oi} abaixo de {regras.oi_min}")
    return motivos, ressalvas


_CHECAGENS: tuple[Checagem, ...] = (_checar_liquidez,)


def avaliar_perfil(sinal: dict, perfil: str) -> dict:
    """Retorna {"elegivel": bool, "motivos": [...], "ressalvas": [...]} para um perfil."""
    regras = PERFIS_RISCO.get(perfil)
    if regras is None:
        raise ValueError(f"perfil desconhecido: {perfil}")
    resultados = [checar(sinal, regras) for checar in _CHECAGENS]
    motivos = [m for ms, _ in resultados for m in ms]
    ressalvas = [r for _, rs in resultados for r in rs]
    return {"elegivel": not motivos, "motivos": motivos, "ressalvas": ressalvas}


def avaliar_perfis_risco(sinal: dict) -> dict[str, dict]:
    """Avaliação do sinal em todos os perfis, na ordem de PERFIS_RISCO."""
    return {nome: avaliar_perfil(sinal, nome) for nome in PERFIS_RISCO}
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `python -m pytest tests/test_risk_profiles.py -v && python -m ruff check backend/domain/risk_profiles.py tests/test_risk_profiles.py`
Esperado: 9 PASSAM; ruff sem erros.

- [ ] **Passo 5: commit**

```bash
git add backend/domain/risk_profiles.py tests/test_risk_profiles.py
git commit -m "feat(scanner): perfis de risco com regras de liquidez (spread/OI)"
```

---

### Tarefa 3: Regras de estrutura e contexto (DTE, delta, cotação, evento, VXBR)

**Arquivos:**
- Modificar: `backend/domain/risk_profiles.py`
- Testar: `tests/test_risk_profiles.py`

- [ ] **Passo 1: escrever os testes que falham**

Acrescente ao final de `tests/test_risk_profiles.py`:

```python
def test_dte_7_reprova_conservador_e_passa_moderado():
    resultado = avaliar_perfis_risco(_sinal(dte=7))
    assert "DTE 7 fora de 10 a 45" in resultado["CONSERVADOR"]["motivos"]
    assert resultado["MODERADO"]["elegivel"] is True


def test_delta_020_reprova_conservador_e_passa_moderado():
    resultado = avaliar_perfis_risco(_sinal(greeks={"delta": 0.20}))
    assert "|delta| 0.20 fora de 0.25 a 0.50" in resultado["CONSERVADOR"]["motivos"]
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
    assert resultado["CONSERVADOR"]["motivos"] == ["VXBR 35.0 acima de 30"]
    assert resultado["AGRESSIVO"]["ressalvas"] == ["VXBR 35.0 acima de 30"]


def test_varios_motivos_sao_todos_listados():
    resultado = avaliar_perfil(_sinal(spread_pct=8.0, dte=7, evento_label="COPOM"), "CONSERVADOR")
    assert resultado["motivos"] == [
        "spread 8.0% acima de 5.0%",
        "DTE 7 fora de 10 a 45",
        "evento COPOM",
    ]
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `python -m pytest tests/test_risk_profiles.py -v`
Esperado: os 8 testes novos FALHAM (ex.: `assert 'DTE 7 fora de 10 a 45' in []`). Os 9 da Tarefa 2 continuam passando.

- [ ] **Passo 3: implementar**

Em `backend/domain/risk_profiles.py`, substitua a linha `_CHECAGENS: tuple[Checagem, ...] = (_checar_liquidez,)` por:

```python
def _checar_estrutura(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    dte = sinal.get("dte")
    if dte is not None and not regras.dte_min <= dte <= regras.dte_max:
        motivos.append(f"DTE {dte} fora de {regras.dte_min} a {regras.dte_max}")
    delta = (sinal.get("greeks") or {}).get("delta")
    if delta is None:
        ressalvas.append("delta ausente")
    elif not regras.delta_min <= abs(delta) <= regras.delta_max:
        motivos.append(
            f"|delta| {abs(delta):.2f} fora de {regras.delta_min:.2f} a {regras.delta_max:.2f}"
        )
    if sinal.get("preco_tela") is None:
        texto = "sem cotação real da opção (prêmio estimado)"
        (motivos if regras.exige_cotacao_real else ressalvas).append(texto)
    return motivos, ressalvas


def _checar_contexto(sinal: dict, regras: RegrasPerfil) -> tuple[list[str], list[str]]:
    motivos: list[str] = []
    ressalvas: list[str] = []
    evento = sinal.get("evento_label")
    if evento:
        (motivos if regras.evento_bloqueia else ressalvas).append(f"evento {evento}")
    vxbr = sinal.get("vxbr")
    if vxbr is not None and vxbr > VXBR_ELEVADO:
        texto = f"VXBR {vxbr:.1f} acima de {VXBR_ELEVADO:.0f}"
        (motivos if regras.vxbr_bloqueia else ressalvas).append(texto)
    return motivos, ressalvas


_CHECAGENS: tuple[Checagem, ...] = (_checar_liquidez, _checar_estrutura, _checar_contexto)
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `python -m pytest tests/test_risk_profiles.py -v && python -m ruff check backend/domain/risk_profiles.py tests/test_risk_profiles.py`
Esperado: 17 PASSAM; ruff sem erros.

- [ ] **Passo 5: commit**

```bash
git add backend/domain/risk_profiles.py tests/test_risk_profiles.py
git commit -m "feat(scanner): perfis de risco avaliam DTE, delta, cotação real, evento e VXBR"
```

---

### Tarefa 4: Anexar `perfis_risco` ao sinal no motor

**Arquivos:**
- Modificar: `backend/services/core_engine.py` (imports, por volta da linha 45, e trecho `sinal = _montar_sinal(...)`, por volta da linha 949)
- Testar: `tests/test_core_engine.py`

- [ ] **Passo 1: escrever o teste que falha**

Acrescente em `tests/test_core_engine.py`, logo após `test_analisar_ativo_persiste_campos_shadow_da_camada_2`:

```python
def test_analisar_ativo_anexa_perfis_de_risco(monkeypatch):
    _relax_and_mock(monkeypatch)
    df = _make_df(0)

    s = core_engine.analisar_ativo("TESTE3", "Teste SA", df_provided=df, indicators_calculated=True)

    assert s is not None
    assert set(s["perfis_risco"]) == {"CONSERVADOR", "MODERADO", "AGRESSIVO"}
    # Backtest (df_provided) não consulta liquidez e o mock não traz cotação real:
    # o conservador reprova por dado ausente; os demais só registram ressalva.
    conservador = s["perfis_risco"]["CONSERVADOR"]
    assert conservador["elegivel"] is False
    assert "liquidez desconhecida (sem spread e OI)" in conservador["motivos"]
    assert "sem cotação real da opção (prêmio estimado)" in conservador["motivos"]
    assert "liquidez desconhecida (sem spread e OI)" in s["perfis_risco"]["MODERADO"]["ressalvas"]
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `python -m pytest tests/test_core_engine.py::test_analisar_ativo_anexa_perfis_de_risco -v`
Esperado: FALHA com `KeyError: 'perfis_risco'`.

- [ ] **Passo 3: implementar**

Em `backend/services/core_engine.py`, entre o fechamento do bloco `from backend.domain.options_math import (...)` e a linha `from backend.domain.scoring import (` (ordem alfabética: `options_math` < `risk_profiles` < `scoring`):

```python
from backend.domain.risk_profiles import avaliar_perfis_risco
```

E troque o trecho no fim de `analisar_ativo`:

```python
            if sinal is not None:
                sinal["em_cooldown"] = em_cooldown
            return sinal
```

por:

```python
            if sinal is not None:
                sinal["em_cooldown"] = em_cooldown
                sinal["perfis_risco"] = avaliar_perfis_risco(sinal)
            return sinal
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `python -m pytest tests/test_core_engine.py tests/test_golden_master_motor.py tests/test_scan.py -q && python -m ruff check backend/services/core_engine.py`
Esperado: tudo PASSA; ruff sem erros. Se acusar `I001`, rode `python -m ruff check --fix backend/services/core_engine.py`.

- [ ] **Passo 5: commit**

```bash
git add backend/services/core_engine.py tests/test_core_engine.py
git commit -m "feat(scanner): sinal passa a carregar avaliação de perfis de risco"
```

---

### Tarefa 5: Persistir `perfis_risco` no Supabase

**Arquivos:**
- Criar: `supabase/migrations/019_signals_perfis_risco.sql`
- Modificar: `backend/services/signal_service.py` (dict `rows.append` de `persist_signals`, após `"cmf_norm"`, por volta da linha 183)
- Testar: `tests/test_signal_service.py`

- [ ] **Passo 1: escrever o teste que falha**

Acrescente em `tests/test_signal_service.py`, logo após `test_persist_signals_propaga_campos_da_camada_2`:

```python
def test_persist_signals_grava_perfis_risco(monkeypatch):
    capturado = {}

    class _FakeTable:
        def insert(self, rows):
            capturado["rows"] = rows
            return self

        def execute(self):
            return type("R", (), {"data": capturado["rows"]})()

    class _FakeSupabase:
        def table(self, nome):
            return _FakeTable()

    monkeypatch.setattr(ss, "get_supabase", lambda: _FakeSupabase())
    perfis = {
        "CONSERVADOR": {"elegivel": False, "motivos": ["evento COPOM"], "ressalvas": []},
        "MODERADO": {"elegivel": True, "motivos": [], "ressalvas": ["evento COPOM"]},
        "AGRESSIVO": {"elegivel": True, "motivos": [], "ressalvas": ["evento COPOM"]},
    }

    ss.persist_signals([{"ticker": "TESTE3", "tipo_sinal": "CALL", "score": 9,
                         "perfis_risco": perfis}])

    assert capturado["rows"][0]["perfis_risco"] == perfis


def test_persist_signals_sem_perfis_grava_none(monkeypatch):
    capturado = {}

    class _FakeTable:
        def insert(self, rows):
            capturado["rows"] = rows
            return self

        def execute(self):
            return type("R", (), {"data": capturado["rows"]})()

    class _FakeSupabase:
        def table(self, nome):
            return _FakeTable()

    monkeypatch.setattr(ss, "get_supabase", lambda: _FakeSupabase())

    ss.persist_signals([{"ticker": "TESTE3", "tipo_sinal": "CALL", "score": 9}])

    assert capturado["rows"][0]["perfis_risco"] is None
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `python -m pytest tests/test_signal_service.py -k perfis -v`
Esperado: os 2 testes FALHAM com `KeyError: 'perfis_risco'`.

- [ ] **Passo 3: implementar**

Em `backend/services/signal_service.py`, no dict de `persist_signals`, após `"cmf_norm":         s.get("cmf_norm"),`:

```python
            # Perfis de risco do scanner (Etapa 1) — migração 019
            "perfis_risco":  s.get("perfis_risco"),
```

Crie `supabase/migrations/019_signals_perfis_risco.sql`:

```sql
-- ============================================================
-- Migration 019: Perfis de risco do scanner (Etapa 1 — informativo)
-- Run via: Supabase Dashboard → SQL Editor
-- ============================================================

-- APLICAR ANTES DO DEPLOY DO BACKEND: persist_signals insere todas as colunas
-- num único insert em lote; uma coluna inexistente faz o lote inteiro falhar
-- (o erro só é logado — os sinais do ciclo seriam perdidos em silêncio).
--
-- Formato: {"CONSERVADOR": {"elegivel": bool, "motivos": [str], "ressalvas": [str]},
--           "MODERADO": {...}, "AGRESSIVO": {...}}. NULL em sinais anteriores à Etapa 1.
ALTER TABLE signals ADD COLUMN IF NOT EXISTS perfis_risco JSONB;
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `python -m pytest tests/test_signal_service.py -q && python -m ruff check backend/services/signal_service.py tests/test_signal_service.py`
Esperado: tudo PASSA; ruff sem erros.

- [ ] **Passo 5: commit**

```bash
git add backend/services/signal_service.py tests/test_signal_service.py supabase/migrations/019_signals_perfis_risco.sql
git commit -m "feat(scanner): persistir perfis_risco no Supabase (migração 019)"
```

---

### Tarefa 6: Tipos e lib de perfis no frontend

**Arquivos:**
- Modificar: `src/types/signals.ts`
- Criar: `src/lib/risk-profile.ts`
- Testar: `src/lib/__tests__/risk-profile.test.ts`

- [ ] **Passo 1: escrever o teste que falha**

Crie `src/lib/__tests__/risk-profile.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { FILTROS_PERFIL, descreverAvaliacao, passaNoPerfil } from '@/lib/risk-profile';
import type { Signal } from '@/types/signals';

const avaliado = {
  perfis_risco: {
    CONSERVADOR: { elegivel: false, motivos: ['spread 8.0% acima de 5.0%'], ressalvas: [] },
    MODERADO: { elegivel: true, motivos: [], ressalvas: ['evento COPOM'] },
    AGRESSIVO: { elegivel: true, motivos: [], ressalvas: [] },
  },
} as unknown as Signal;

const semAvaliacao = {} as unknown as Signal;

describe('FILTROS_PERFIL', () => {
  it('começa por TODOS e segue do mais ao menos restritivo', () => {
    expect(FILTROS_PERFIL).toEqual(['TODOS', 'CONSERVADOR', 'MODERADO', 'AGRESSIVO']);
  });
});

describe('passaNoPerfil', () => {
  it('TODOS mostra qualquer sinal, inclusive sem avaliação', () => {
    expect(passaNoPerfil(avaliado, 'TODOS')).toBe(true);
    expect(passaNoPerfil(semAvaliacao, 'TODOS')).toBe(true);
  });

  it('perfil específico mostra só sinais elegíveis', () => {
    expect(passaNoPerfil(avaliado, 'CONSERVADOR')).toBe(false);
    expect(passaNoPerfil(avaliado, 'MODERADO')).toBe(true);
  });

  it('sinal sem avaliação não aparece em perfil específico', () => {
    expect(passaNoPerfil(semAvaliacao, 'AGRESSIVO')).toBe(false);
  });
});

describe('descreverAvaliacao', () => {
  it('lista os motivos quando não enquadra', () => {
    expect(descreverAvaliacao(avaliado, 'CONSERVADOR')).toBe(
      'Não enquadra: spread 8.0% acima de 5.0%',
    );
  });

  it('lista as ressalvas quando enquadra com ressalva', () => {
    expect(descreverAvaliacao(avaliado, 'MODERADO')).toBe('Enquadra · Ressalvas: evento COPOM');
  });

  it('enquadra sem ressalvas', () => {
    expect(descreverAvaliacao(avaliado, 'AGRESSIVO')).toBe('Enquadra');
  });

  it('indica ausência de avaliação', () => {
    expect(descreverAvaliacao(semAvaliacao, 'MODERADO')).toBe('Sem avaliação de perfil');
  });
});
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `npx vitest run src/lib/__tests__/risk-profile.test.ts`
Esperado: FALHA com `Failed to resolve import "@/lib/risk-profile"`.

- [ ] **Passo 3: implementar**

Em `src/types/signals.ts`, antes de `export interface Signal {`:

```ts
export type PerfilRisco = 'CONSERVADOR' | 'MODERADO' | 'AGRESSIVO'

export interface AvaliacaoPerfil {
  elegivel: boolean
  motivos: string[]
  ressalvas: string[]
}

```

E dentro de `Signal`, logo após `cmf_norm?: number | null`:

```ts
  // Perfis de risco do scanner (Etapa 1 — informativo, não bloqueia)
  perfis_risco?: Record<PerfilRisco, AvaliacaoPerfil> | null
```

Crie `src/lib/risk-profile.ts`:

```ts
import type { PerfilRisco, Signal } from '@/types/signals';

export type FiltroPerfil = PerfilRisco | 'TODOS';

export const PERFIS: readonly PerfilRisco[] = ['CONSERVADOR', 'MODERADO', 'AGRESSIVO'];

export const FILTROS_PERFIL: readonly FiltroPerfil[] = ['TODOS', ...PERFIS];

export const FILTRO_LABEL: Record<FiltroPerfil, string> = {
  TODOS: 'Todos',
  CONSERVADOR: 'Conservador',
  MODERADO: 'Moderado',
  AGRESSIVO: 'Agressivo',
};

/** Sinal sem avaliação (anterior à Etapa 1) só aparece no filtro "TODOS". */
export function passaNoPerfil(signal: Signal, filtro: FiltroPerfil): boolean {
  if (filtro === 'TODOS') return true;
  return signal.perfis_risco?.[filtro]?.elegivel === true;
}

/** Texto do tooltip do selo: motivos da reprovação e ressalvas. */
export function descreverAvaliacao(signal: Signal, perfil: PerfilRisco): string {
  const avaliacao = signal.perfis_risco?.[perfil];
  if (!avaliacao) return 'Sem avaliação de perfil';
  const partes = [
    avaliacao.elegivel ? 'Enquadra' : `Não enquadra: ${avaliacao.motivos.join('; ')}`,
  ];
  if (avaliacao.ressalvas.length > 0) partes.push(`Ressalvas: ${avaliacao.ressalvas.join('; ')}`);
  return partes.join(' · ');
}
```

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `npx vitest run src/lib/__tests__/risk-profile.test.ts && npx tsc --noEmit`
Esperado: 8 PASSAM; `tsc` sem erros.

- [ ] **Passo 5: commit**

```bash
git add src/types/signals.ts src/lib/risk-profile.ts src/lib/__tests__/risk-profile.test.ts
git commit -m "feat(scanner): tipos e helpers de perfil de risco no frontend"
```

---

### Tarefa 7: Selos de perfil no `SignalCard`

**Arquivos:**
- Modificar: `src/components/SignalCard.tsx`
- Testar: `src/components/SignalCard.test.tsx`

- [ ] **Passo 1: escrever o teste que falha**

Acrescente ao final de `src/components/SignalCard.test.tsx`:

```tsx
describe('SignalCard — perfis de risco', () => {
  const comPerfis: Signal = {
    ...baseSignal,
    perfis_risco: {
      CONSERVADOR: { elegivel: false, motivos: ['spread 8.0% acima de 5.0%'], ressalvas: [] },
      MODERADO: { elegivel: true, motivos: [], ressalvas: [] },
      AGRESSIVO: { elegivel: true, motivos: [], ressalvas: [] },
    },
  };

  it('mostra um selo por perfil com ✓ ou ✗', () => {
    render(<SignalCard signal={comPerfis} />);
    expect(screen.getByText('Conservador ✗')).toBeInTheDocument();
    expect(screen.getByText('Moderado ✓')).toBeInTheDocument();
    expect(screen.getByText('Agressivo ✓')).toBeInTheDocument();
  });

  it('explica a reprovação no title do selo', () => {
    render(<SignalCard signal={comPerfis} />);
    expect(screen.getByText('Conservador ✗')).toHaveAttribute(
      'title',
      'Não enquadra: spread 8.0% acima de 5.0%',
    );
  });

  it('não mostra selos de perfil quando o sinal não foi avaliado', () => {
    render(<SignalCard signal={baseSignal} />);
    expect(screen.queryByText(/Conservador/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `npx vitest run src/components/SignalCard.test.tsx`
Esperado: os 2 primeiros testes novos FALHAM (`Unable to find an element with the text: Conservador ✗`). O terceiro já passa.

- [ ] **Passo 3: implementar**

Em `src/components/SignalCard.tsx`, troque o import de tipos (linha 4):

```tsx
import { Signal } from '@/types/signals'
```

por:

```tsx
import { Signal } from '@/types/signals'
import { FILTRO_LABEL, PERFIS, descreverAvaliacao } from '@/lib/risk-profile'
```

Logo após o objeto `CLASSE_BADGE` (antes de `export default function SignalCard`), adicione:

```tsx
const PERFIL_CHIP = {
    dentro: { background: 'var(--dw-green-soft)', color: 'var(--dw-green)' },
    fora: { background: 'var(--dw-bg-soft)', color: 'var(--dw-ink-muted)' },
}

function PerfilChips({ signal }: { signal: Signal }) {
    return (
        <>
            {PERFIS.map((perfil) => {
                const elegivel = signal.perfis_risco?.[perfil]?.elegivel === true
                const texto = `${FILTRO_LABEL[perfil]} ${elegivel ? '✓' : '✗'}`
                return (
                    <span
                        key={perfil}
                        className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                        style={elegivel ? PERFIL_CHIP.dentro : PERFIL_CHIP.fora}
                        title={descreverAvaliacao(signal, perfil)}
                    >
                        {texto}
                    </span>
                )
            })}
        </>
    )
}
```

Na condição do bloco de badges, troque:

```tsx
            {(signal.evento_label || classe || liquidez || signal.absorcao) && (
```

por:

```tsx
            {(signal.evento_label || classe || liquidez || signal.absorcao || signal.perfis_risco) && (
```

E, dentro desse bloco, logo antes do `</div>` que fecha o `flex flex-wrap` (depois do badge `Absorção HC`), adicione:

```tsx
                    {signal.perfis_risco && <PerfilChips signal={signal} />}
```

Observação: a classe `uppercase` faz o selo aparecer como "CONSERVADOR ✗" na tela. O texto no DOM continua "Conservador ✗", e é isso que o teste consulta.

- [ ] **Passo 4: rodar e confirmar que passa**

Run: `npx vitest run src/components/SignalCard.test.tsx && npx tsc --noEmit`
Esperado: tudo PASSA, inclusive os testes antigos do card; `tsc` sem erros.

- [ ] **Passo 5: commit**

```bash
git add src/components/SignalCard.tsx src/components/SignalCard.test.tsx
git commit -m "feat(scanner): selos de perfil de risco no SignalCard com motivo no tooltip"
```

---

### Tarefa 8: Seletor de perfil e filtro na página `/scanner`

**Arquivos:**
- Criar: `src/components/PerfilSelector.tsx`
- Testar: `src/components/PerfilSelector.test.tsx`
- Modificar: `src/app/scanner/page.tsx`

- [ ] **Passo 1: escrever o teste que falha**

Crie `src/components/PerfilSelector.test.tsx`:

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PerfilSelector from './PerfilSelector';

describe('PerfilSelector', () => {
  it('mostra as quatro opções e marca a ativa', () => {
    render(<PerfilSelector valor="MODERADO" onChange={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Moderado' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('chama onChange com o perfil clicado', () => {
    const onChange = vi.fn();
    render(<PerfilSelector valor="TODOS" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Conservador' }));
    expect(onChange).toHaveBeenCalledWith('CONSERVADOR');
  });
});
```

- [ ] **Passo 2: rodar e confirmar que falha**

Run: `npx vitest run src/components/PerfilSelector.test.tsx`
Esperado: FALHA com `Failed to resolve import "./PerfilSelector"`.

- [ ] **Passo 3: implementar o componente**

Crie `src/components/PerfilSelector.tsx`:

```tsx
'use client'

import { FILTROS_PERFIL, FILTRO_LABEL, type FiltroPerfil } from '@/lib/risk-profile'

type Props = {
    valor: FiltroPerfil
    onChange: (valor: FiltroPerfil) => void
}

export default function PerfilSelector({ valor, onChange }: Props) {
    return (
        <div role="group" aria-label="Perfil de risco" className="flex items-center gap-1 rounded-lg border border-dw-rule p-1">
            {FILTROS_PERFIL.map((opcao) => {
                const ativo = opcao === valor
                return (
                    <button
                        key={opcao}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => onChange(opcao)}
                        className="text-xs font-semibold px-3 py-1 rounded-md transition-colors"
                        style={ativo ? { background: 'var(--dw-blue)', color: '#fff' } : { color: 'var(--dw-ink-mid)' }}
                    >
                        {FILTRO_LABEL[opcao]}
                    </button>
                )
            })}
        </div>
    )
}
```

- [ ] **Passo 4: rodar o teste do componente**

Run: `npx vitest run src/components/PerfilSelector.test.tsx`
Esperado: 2 PASSAM.

- [ ] **Passo 5: ligar na página**

Em `src/app/scanner/page.tsx`:

1. Após `import SignalCard from '@/components/SignalCard';`:

```tsx
import PerfilSelector from '@/components/PerfilSelector';
import { FILTRO_LABEL, passaNoPerfil, type FiltroPerfil } from '@/lib/risk-profile';
```

2. Após `const [maxDelta, setMaxDelta] = useState(0.90);`:

```tsx
    const [perfil, setPerfil] = useState<FiltroPerfil>('TODOS');
```

3. Após `const ssePct = ...;` (antes do `return (`). É um valor derivado na renderização, de propósito: trocar o perfil depois do scan refiltra sem precisar escanear de novo.

```tsx
    const visiveis = results.filter((s) => passaNoPerfil(s, perfil));
    const ocultosPerfil = results.length - visiveis.length;
```

4. Substitua o bloco final `{results.length > 0 && ( ... )}` (que começa em `<div className="space-y-6">` e termina antes de `</main>`) por:

```tsx
            {results.length > 0 && (
                <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-dw-green bg-emerald-50 w-fit px-4 py-1.5 rounded-full border border-emerald-100 text-sm font-semibold">
                            <Activity className="w-4 h-4" />
                            {visiveis.length} {visiveis.length === 1 ? 'oportunidade' : 'oportunidades'}
                            {searchedTicker ? ` em ${searchedTicker}` : ''}
                            {loading && isBatchScan && ' · scan em andamento...'}
                        </div>
                        <PerfilSelector valor={perfil} onChange={setPerfil} />
                    </div>
                    {ocultosPerfil > 0 && (
                        <p className="text-xs text-dw-ink-muted">
                            {ocultosPerfil} {ocultosPerfil === 1 ? 'sinal fora' : 'sinais fora'} do perfil {FILTRO_LABEL[perfil]}.
                            Escolha &quot;Todos&quot; para vê-los com os motivos.
                        </p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {visiveis.map((signal, idx) => (
                            <SignalCard key={`${signal.ticker}-${idx}`} signal={signal} />
                        ))}
                    </div>
                </div>
            )}
```

- [ ] **Passo 6: verificar tipos, lint e testes**

Run: `npx tsc --noEmit && npm run lint && npm test`
Esperado: sem erros de tipo nem de lint; todos os testes Vitest PASSAM.

- [ ] **Passo 7: conferir no navegador**

Run (dois terminais): `npm run dev:api` e `npm run dev`. Abra `http://localhost:3000/scanner`, escaneie `PETR4` e depois faça o scan completo. Confira:
- o seletor aparece ao lado da contagem;
- trocar de perfil muda a lista na hora, sem novo scan;
- o aviso "N sinais fora do perfil X" aparece quando há sinais ocultos;
- cada card mostra três selos, e o mouse sobre um selo ✗ mostra o motivo.

- [ ] **Passo 8: commit**

```bash
git add src/components/PerfilSelector.tsx src/components/PerfilSelector.test.tsx src/app/scanner/page.tsx
git commit -m "feat(scanner): seletor de perfil de risco na página /scanner"
```

---

### Tarefa 9: Verificação final, documentação e deploy

**Arquivos:**
- Modificar: `docs/CHANGELOG.md`

- [ ] **Passo 1: suíte completa do backend com lint**

Run: `python -m pytest -q && python -m ruff check backend/ tests/`
Esperado: 987 + 22 novos (2 + 9 + 8 + 1 + 2, das Tarefas 1 a 5) = **1009 passed**, 0 falhas; ruff sem erros (mesmo comando do CI em `.github/workflows/ci.yml`).

- [ ] **Passo 2: suíte completa do frontend**

Run: `npm test && npx tsc --noEmit && npm run lint`
Esperado: tudo verde.

- [ ] **Passo 3: CHANGELOG**

Em `docs/CHANGELOG.md`, logo abaixo de `## [Não lançado]`:

```markdown
### Fixed
- **Liquidez no sinal** ([backend/services/core_engine.py](../backend/services/core_engine.py)):
  `_montar_sinal` não propagava `oi`, `bid`, `ask`, `spread_pct`, `vxbr`, `evento_label` e
  `filtro_liquidez_*` da estrutura para o sinal — Supabase, SignalCard e Telegram recebiam
  `NULL` desde `ba78144` (02/jul). A telemetria shadow da Fase 4 recomeça a partir deste fix.

### Added (Scanner — Etapa 1: perfis de risco, informativo)
- **Perfis Conservador/Moderado/Agressivo** ([backend/domain/risk_profiles.py](../backend/domain/risk_profiles.py)):
  avaliação por spread, OI, DTE, |delta|, cotação real, evento e VXBR, com motivo de cada
  reprovação e ressalvas. Não altera score, classe nem emissão.
- Sinal carrega `perfis_risco`; persistido na coluna JSONB `signals.perfis_risco` (migração 019).
- Frontend: selos de perfil no `SignalCard` (motivo no tooltip) e seletor de perfil na página
  `/scanner` que refiltra sem novo scan.
```

```bash
git add docs/CHANGELOG.md
git commit -m "docs: changelog da Etapa 1 do scanner (perfis de risco) e fix de liquidez"
```

- [ ] **Passo 4: aplicar a migração ANTES do push** ⚠️ ação manual do usuário

No Supabase Dashboard → SQL Editor, rode o conteúdo de `supabase/migrations/019_signals_perfis_risco.sql`. Confira com:

```sql
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'signals' AND column_name = 'perfis_risco';
```

Esperado: 1 linha, `jsonb`. **Não faça push antes disso.** O backend no Render faria o `insert` com uma coluna inexistente e perderia todos os sinais do ciclo.

- [ ] **Passo 5: push e checagem em produção**

```bash
git push origin main
```

Depois do próximo ciclo de scan em produção (pregão, cron), confira no SQL Editor:

```sql
SELECT ticker, created_at, oi, spread_pct, filtro_liquidez_decisao,
       perfis_risco->'CONSERVADOR'->>'elegivel' AS conservador,
       perfis_risco->'MODERADO'->>'elegivel'    AS moderado
FROM signals ORDER BY created_at DESC LIMIT 10;
```

Esperado: `perfis_risco` preenchido nos sinais novos e `oi`/`spread_pct` não nulos quando `option_liquidity` tem dado da raiz. Isso valida também a correção da Tarefa 1 em produção.

---

## Fora do escopo desta etapa
- Linha de perfis na mensagem do Telegram (decidir depois de ver os selos em uso).
- Volume financeiro, número de negócios e idade da cotação como critérios: o sinal não carrega esses dados, e precisaria passar a extraí-los do COTAHIST por série.
- Recalibrar os limites da tabela de decisões depois de cerca de 2 semanas de `perfis_risco` e liquidez gravados.
