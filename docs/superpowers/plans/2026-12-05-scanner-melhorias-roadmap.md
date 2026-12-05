# Melhorias do Scanner — Roteiro (a partir dos arquivos Qwen)

**Data:** 2026-12-05
**Origem:** 10 arquivos gerados pelo Qwen em `MIGRATION_CALCULATOR/MIG/` (fora do git).
**Situação:** Etapa 1 com plano detalhado ([2026-12-05-scanner-etapa1-perfis-risco.md](2026-12-05-scanner-etapa1-perfis-risco.md)). As Etapas 2 a 4 ganham plano próprio quando forem iniciadas.

---

## Por que não copiar os arquivos como estão

Os arquivos foram escritos para **outro app** (FastAPI + SQLAlchemy + SQLite, com `app.config`, `app.db`, `app.brapi` e rotas `/api/v1/...`), que não existe neste repositório. O options-signals usa `backend/domain` + `backend/services` + Supabase. Cada melhoria precisa ser portada e adaptada, com testes escritos antes do código.

### Bugs confirmados executando o código do Qwen (05/dez)

| Arquivo | Bug | Evidência |
|---|---|---|
| `1l3h5tqbp` | `binomial_american` entra em recursão infinita: calcula as gregas chamando a si mesma, que calcula as gregas de novo. `implied_volatility(american=True)` herda o problema | `RecursionError` em qualquer chamada |
| `wpapbuwrg` | `pnl_matrix` subtrai theta (`- theta * dT`), mas o Black-Scholes do próprio Qwen devolve theta negativo | CALL comprada, preço e vol parados por 10 dias: **+R$ 21,67** (deveria ser negativo) |
| `divn99c9d` | `spread or 100` trata spread de 0% como 100% | Score 58,75 com spread 0% contra 66,63 com spread de cerca de 1% |

### Problemas vistos só na leitura
- **IR no backtest (`i3b7q0vbu`):** calculado por operação, sobre o lucro **antes** dos custos e sem compensar prejuízos. Na B3, o IR de opções é apurado por mês sobre o ganho líquido (15% swing, 20% day trade).
- **Travas (`divn99c9d`):** só aceita débito (bull call, bear put). `evaluate_spread` não confere bid/ask, idade da cotação nem volume das pernas.
- **Cliente brapi (`vhqvkppvv`, `jemixd2ae`):**
  - falhas viram `{}` sem aviso (`return_exceptions=True`);
  - não há limite de requisições simultâneas, o que arrisca bloqueio no plano gratuito;
  - a base é `https://brapi.dev`, sem o `/api` que o projeto usa;
  - não confirmei que os endpoints `/v2/options/*` existem;
  - `sync_options` é `async`, mas chama brapi e SQLAlchemy de forma síncrona e faz um SELECT por contrato.
- **Pesos do score (25% liquidez, 25% tendência, e assim por diante):** arbitrários e nunca testados contra resultados. **Não substituem** o score do motor (`score_ponderado` e classes A/B/C em validação).

### Bugs do próprio options-signals encontrados durante o planejamento
- **Liquidez nunca chegou ao sinal:** desde `ba78144` (02/jul), `_montar_sinal` descarta `oi`, `bid`, `ask`, `spread_pct`, `vxbr`, `evento_label` e `filtro_liquidez_*`. Por isso o Supabase, o SignalCard e o Telegram recebem `NULL`, e **a validação shadow da Fase 4 não tem dados.** A correção é a Tarefa 1 da Etapa 1, e a contagem da Fase 4 recomeça depois dela.
- **Ruff vermelho no `main`:** 62 erros (57 corrigíveis automaticamente). Zerados na Tarefa 0 da Etapa 1.

---

## Etapas

### Etapa 1 — Perfis de risco com motivo de rejeição ✅ plano pronto
Filtro informativo por cima do motor (Conservador, Moderado, Agressivo), com selos no card e seletor na tela `/scanner`. Inclui as duas correções acima. Plano: [2026-12-05-scanner-etapa1-perfis-risco.md](2026-12-05-scanner-etapa1-perfis-risco.md).

### Etapa 2 — Preço americano (árvore binomial CRR)
- **Escopo:** `backend/domain/binomial.py`, com preço por indução reversa iterativa (sem recursão), gregas por diferenças finitas chamando **apenas** a função de preço, e suporte a dividendos discretos. Uso no `resolver_iv` só para CALLs (as de ações na B3 são americanas; as PUTs são europeias).
- **Ressalva importante:** sem dividendos, uma CALL americana vale o mesmo que a europeia, porque nunca compensa exercer antes. **O ganho só aparece com calendário de dividendos e JCP.** Antes de planejar, decidir a fonte desses dados (yfinance `dividends` ou brapi). Sem essa fonte, a etapa não muda nenhum número e deve ser adiada.
- **Teste de aceitação:** preço binomial converge para o Black-Scholes (`greeks.bs_call_price`) em CALL sem dividendo, com tolerância < 0,5% e 200 passos; o preço com dividendo é maior ou igual ao europeu ajustado.

### Etapa 3 — Travas (spreads) como estratégia
- **Escopo:** travas de débito (bull call, bear put) **e** de crédito (bear call, bull put), geradas a partir do sinal direcional. A perna vendida fica perto do alvo. Também: payoff, risco e retorno máximos, breakeven e capital exigido.
- **Pré-requisito de dados:** hoje o bid/ask é agregado **por raiz** (`liquidity_service`). Uma trava precisa de bid/ask **por série** nas duas pernas. O COTAHIST tem PREOFC/PREOFV por série, e o `liquidity_service` precisaria parar de agregar.
- **Impacto:** é a maior das etapas. Mexe no formato do sinal, no motor, no `SignalCard`, no Telegram e no acompanhamento de resultados (`trigger_outcomes`). Antes do plano, vale uma sessão de brainstorming para decidir como a trava aparece (sinal próprio ou alternativa dentro do sinal direcional).

### Etapa 4 — Custos B3 no backtest e matriz de stress
- **Custos:** `backend/domain/custos_b3.py`, com emolumentos, liquidação e corretagem configuráveis, e **IR mensal sobre o ganho líquido com compensação de prejuízos**, separando métricas antes e depois do imposto. Integrar ao backtest e ao `outcome`.
- **Stress:** `backend/domain/stress.py`, com payoff no vencimento e matriz preço × volatilidade usando `ΔP ≈ Δ·ΔS + ½Γ·ΔS² + ν·Δσ + Θ·Δt` (Θ negativo, **somado**). Expor numa rota e depois na UI.
- **Aceitação:** uma CALL comprada com preço e vol parados perde valor com o tempo (é o teste que o código do Qwen falha).

---

## O que não será portado
- O cliente brapi assíncrono e a rota `sync_options`: o scan já roda em paralelo (`asyncio` em `api/routers/scan.py`) e os endpoints `/v2/options/*` não foram confirmados.
- Os modelos SQLAlchemy, `config.py` e `db.py`, que pertencem ao outro app.
- O score heurístico do Qwen.
- Os indicadores do Qwen que já existem em `domain/indicators.py` (RSI, MACD, ATR, ADX, BB, OBV, MFI, CMF).

**Fila de espera (avaliar depois):** RVOL e ROC como indicadores, rompimento com volume relativo ≥ 1,5, correlação com o IBOV (20/60/120 pregões), tudo de `6ejxck1en`.
