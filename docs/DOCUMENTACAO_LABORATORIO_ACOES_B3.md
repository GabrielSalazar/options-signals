# Documentação Técnica — Laboratório de Ações B3 (100 Indicadores, 100 Estratégias e Filtros de Aprovação)

**Projeto:** Options Signals · Módulo Laboratório de Ações (`/laboratorio`)  
**Versão do Catálogo:** 2.0 (Escopo estrito de ações B3 · Janela máxima de 1 ano · Expectativa Matemática ponderada por capital)  
**Última atualização:** 29/12/2026  
**Fontes de verdade no código:**
- Motor e Métricas: `backend/backtest_acoes/motor.py`, `backend/backtest_acoes/metricas.py`
- Indicadores: `backend/backtest_acoes/leitura/registro.py`, `preco_volume.py`, `indicadores_extras.py`
- Estratégias: `backend/backtest_acoes/catalogo_estrategias.py`, `estrategias_base.py`
- Triagem e Aprovação: `backend/backtest_acoes/triagem.py`, `backend/services/laboratorio_service.py`, `backend/services/cotacoes_store.py`, `backend/services/eventos_store.py`

---

## Sumário

1. [Visão Geral e Arquitetura do Laboratório](#1-visão-geral-e-arquitetura-do-laboratório)
2. [Regras Globais do Motor Causal, Universo e Custos](#2-regras-globais-do-motor-causal-universo-e-custos)
3. [Filtros e Critérios Objetivos para Aprovação das Operações](#3-filtros-e-critérios-objetivos-para-aprovação-das-operações)
4. [Catálogo Completo dos 100 Indicadores (por Família)](#4-catálogo-completo-dos-100-indicadores-por-família)
   - [4.1 Tendência (#01 a #24)](#41-tendência-01-a-24)
   - [4.2 Momento (#25 a #44)](#42-momento-25-a-44)
   - [4.3 Volatilidade (#45 a #60)](#43-volatilidade-45-a-60)
   - [4.4 Volume e fluxo (#61 a #80)](#44-volume-e-fluxo-61-a-80)
   - [4.5 Preço e estrutura (#81 a #90)](#45-preço-e-estrutura-81-a-90)
   - [4.6 Mercado e força relativa (#91 a #100)](#46-mercado-e-força-relativa-91-a-100)
5. [Catálogo Completo das 100 Estratégias do Laboratório (por Família)](#5-catálogo-completo-das-100-estratégias-do-laboratório-por-família)
   - [5.0 Arquétipos de Execução, Ranking e Stops](#50-arquétipos-de-execução-ranking-e-stops)
   - [5.1 Referência (#01 a #04)](#51-referência-01-a-04)
   - [5.2 Seguir tendência (#05 a #24)](#52-seguir-tendência-05-a-24)
   - [5.3 Rompimento (#25 a #39)](#53-rompimento-25-a-39)
   - [5.4 Reversão à média (#40 a #57)](#54-reversão-à-média-40-a-57)
   - [5.5 Momentum entre ações (#58 a #71)](#55-momentum-entre-ações-58-a-71)
   - [5.6 Volume e fluxo (#72 a #83)](#56-volume-e-fluxo-72-a-83)
   - [5.7 Regime e volatilidade (#84 a #92)](#57-regime-e-volatilidade-84-a-92)
   - [5.8 Calendário, eventos e combinações (#93 a #100)](#58-calendário-eventos-e-combinações-93-a-100)
6. [Parâmetros Globais de Execução, Custos e Contratos de API](#6-parâmetros-globais-de-execução-custos-e-contratos-de-api)

---

## 1. Visão Geral e Arquitetura do Laboratório

O **Laboratório de Ações B3** é um ambiente quantitativo de pesquisa, simulação histórica (*backtesting*), teste de estresse/robustez e triagem anti-overfitting construído sobre cotações oficiais **COTAHIST da B3** e taxas diárias de **CDI do Banco Central (SGS)**.

### Números-Chave do Catálogo

| Dimensão | Quantidade | Detalhamento |
|---|---:|---|
| **Indicadores causais** | **100** | 6 famílias · 0 indicadores com vazamento futuro (*look-ahead*) |
| **Estratégias catalogadas** | **100** | 8 famílias · 4 `Pronta`, 55 `Fase B`, 31 `Fase C`, 10 `Fase D` |
| **Estratégias executáveis hoje** | **95** | Testadas contra *look-ahead* (inclusive com desdobramentos pós-corte) |
| **Estratégias aguardando dados externos** | **5** | `#79`, `#94`, `#95`, `#96`, `#97` (exigem balanços/fundamentos CVM ou data de anúncio) |
| **Universo de ativos** | **Somente Ações B3** | ON/PN (`ACN`) e Units de ações (`CDA`/`UNT`); excluídos BDRs, ETFs, FIIs, opções e recibos |
| **Janela máxima de simulação** | **1 ano atrás** | Máximo de `366` dias corridos (5 a `252` pregões), com atalhos `1M`, `3M`, `6M`, `1A` |
| **Unidade contratual da API** | **Fração decimal** | Todas as métricas percentuais trafegam como fração (`0.123` = `12,3%`), formatadas só na UI |

---

## 2. Regras Globais do Motor Causal, Universo e Custos

Antes de qualquer indicador ou estratégia gerar um sinal, o motor impõe um conjunto estrito de regras de integridade, liquidez e execução realística.

### 2.1 Escopo de Ativos e Qualidade de Dados
1. **Filtro oficial de ações brasileiras da B3 (`cotahist.eh_acao_b3`):**
   - Mantém exclusivamente registros `TIPREG=01`, mercado à vista (`TPMERC=010`) e lote padrão (`CODBDI=02`).
   - Classificação pelo código ISIN oficial da B3 (`isin[6:9]`): aceita apenas **`ACN`** (ações ordinárias e preferenciais, incluindo casos como `B3SA3`), **`CDA`** e **`UNT`** (Units de ações, ex.: `BPAC11`, `TAEE11`).
   - Exclui integralmente BDRs (`BDR`), ETFs (`CTF`), FIIs, opções, índices, recibos e títulos.
2. **Eventos corporativos e ajustes (`eventos_store.py`):**
   - Proventos coletados via `yfinance` são **desajustados** multiplicando cada provento pelo produto dos desdobramentos posteriores à data ex, recuperando o valor efetivamente pago na data ex.
   - Indicadores são sempre calculados sobre **preços ajustados** (`base.ajustado`), enquanto a execução financeira e o caixa utilizam **preços brutos da época** (`base.bruto`) com crédito de proventos em caixa na data ex e ajuste proporcional de quantidade/preço médio em desdobramentos e grupamentos.
   - Correções registradas com `origem='manual'` têm prioridade e nunca são sobrescritas por coletas automáticas.
3. **Quarentena automática de anomalias (`tickers_em_quarentena`):**
   - Saltos isolados de preço ajustado superiores a **35%** em um único pregão (sem evento corporativo correspondente) colocam o ativo em quarentena e o removem da simulação.
   - **Proteção contra choques sistêmicos:** se **8 ou mais ações** saltam > 35% na mesma data (ex.: *circuit breaker* ou evento macro), a data é reconhecida como movimento legítimo de mercado e não gera quarentena falsa.
4. **Janela temporal e tráfego otimizado:**
   - Qualquer simulação (`backtest`, `backtest_lote`, `robustez`, `triagem`) respeita no máximo **366 dias corridos** (1 ano para trás a partir do último pregão disponível, ou qualquer quantidade menor entre **5 e 252 pregões**).
   - No boot do servidor, o armazenamento hidrata apenas os **2 anos mais recentes** de Parquets do Supabase Storage (configurável por `LABORATORIO_PARQUETS_ANOS`), reduzindo em ~62% o tráfego de rede e a RAM de inicialização.

### 2.2 Filtro Causal de Liquidez (Universo Operável)
Duas camadas garantem que nenhuma estratégia opere papéis ilíquidos ou use informação futura na escolha do universo:
1. **Pré-filtro leve na carga (`carregar_base`):** em bases com > 250 ativos, retém papéis com volume financeiro ≥ `R$ 1.000.000` em pelo menos `20` pregões no período (além de qualquer ticker explicitamente pedido na estratégia `#1`).
2. **Universo diário causal (`universo_matriz`):** a cada pregão `t`, só entram como candidatas de compra as ações que atendem simultaneamente, olhando apenas até `t`:
   - **Presença mínima:** negociadas em pelo menos **90%** dos últimos **60 pregões**.
   - **Giro financeiro mediano:** mediana do volume financeiro dos últimos **60 pregões ≥ R\$ 5.000.000/dia**.
   - **Ranking de liquidez:** ordenadas por giro financeiro mediano decrescente, limitadas às **top 60 ações** mais líquidas do dia.

### 2.3 Ordem de Execução Pregão a Pregão (Anti-Look-Ahead)
O motor (`motor.rodar`) opera **somente posições compradas**, **sem alavancagem** e **sem venda a descoberto**, com atraso mínimo obrigatório `atraso >= 1`:

1. **Eventos corporativos na data ex:** proventos são creditados em caixa (`pm -= valor`, `stop -= valor`); desdobramentos ajustam quantidade (`qtd *= fator`), preço médio (`pm /= fator`) e stops (`stop /= fator`), liquidando eventuais frações em dinheiro.
2. **Execução das ordens da véspera (`t-1` → abertura de `t`):**
   - Decisões tomadas no fechamento de `t-1` executam na **abertura de `t`**, ajustadas pelo *slippage* (compra mais cara, venda mais barata) e arredondadas ao *tick* B3 (`R$ 0,01`).
   - **Limite de participação de volume:** cada ordem é limitada a `participacao_max` (padrão **5%**) da média de quantidade negociada nos últimos **20 pregões anteriores**.
   - **Ordem de caixa:** vendas são executadas antes das compras; se o capital requerido pelas compras exceder o caixa livre, todas as compras do dia são escalonadas proporcionalmente (caixa nunca fica negativo).
3. **Verificação de stops intradiários:** se `minima[t] <= stop`, a posição é encerrada em `min(abertura[t], stop)` (garantindo que *gaps* de baixa executem no pior preço de abertura, nunca no nível ideal do stop).
4. **Remuneração do caixa livre:** todo saldo não alocado em ações rende automaticamente o **CDI diário oficial do BCB** (`caixa *= 1 + cdi_diario[t]`).
5. **Proteção contra viés de sobrevivência (ação que sai da bolsa):** se um ativo em carteira fica **20 pregões consecutivos sem negócio**, é liquidado compulsoriamente no último preço conhecido com **50% de deságio** (`motivo = "saiu_da_bolsa"`).
6. **Marcação a mercado e nova decisão:** após fechar o patrimônio do dia `t`, a estratégia recebe a `Visao(base, t)` (estritamente recortada até `t`) e agenda sua nova `Decisao` para `t + atraso`.

### 2.4 Métricas Calculadas (`metricas.py`)
Todas as métricas são líquidas de taxas B3, corretagem e *slippage*:

| Métrica | Campo API | Fórmula / Definição |
|---|---|---|
| **Retorno Anual (CAGR)** | `retorno_anual` | $(P_{\text{fim}} / P_{\text{ini}})^{252 / N_{\text{dias}}} - 1$ |
| **CDI Anual** | `cdi_anual` | $\prod (1 + \text{CDI}_t)^{252 / N_{\text{dias}}} - 1$ |
| **Excesso sobre CDI** | `excesso_cdi` | $\text{Retorno Anual} - \text{CDI Anual}$ |
| **Volatilidade Anual** | `volatilidade` | $\sigma(r_t) \times \sqrt{252}$ |
| **Sharpe (sobre CDI)** | `sharpe` | $\frac{\overline{r_t - \text{CDI}_t}}{\sigma(r_t - \text{CDI}_t)} \times \sqrt{252}$ |
| **IC 90% do Sharpe** | `sharpe_ic90` | Quantis `[5%, 95%]` via *bootstrap* em blocos de `20` pregões (`500` sementes no backtest individual, `100` no lote, `200` na triagem) |
| **Drawdown Máximo** | `drawdown_max` | $\min_t \left(\frac{P_t}{\max_{s \le t} P_s} - 1\right)$ |
| **Calmar** | `calmar` | $\text{CAGR} / \lvert\text{Drawdown Máximo}\rvert$ |
| **Taxa de Acerto** | `acerto` | $\frac{N_{\text{ganhos}}}{N_{\text{trades}}}$ (onde ganho é `resultado > 0`) |
| **Fator de Lucro** | `fator_lucro` | $\frac{\sum \text{Ganhos (R\$)}}{\left\lvert\sum \text{Perdas (R\$)}\right\rvert} = \frac{\text{Acerto}}{1 - \text{Acerto}} \times \text{Payoff}$ |
| **Payoff** | `payoff` | $\frac{\overline{\text{Ganho}}_{\text{R\$}}}{\left\lvert\overline{\text{Perda}}_{\text{R\$}}\right\rvert}$ |
| **Expectativa Matemática (%)** | `expectativa` | $\frac{\sum \text{resultado}_i}{\sum (\text{preço\_médio}_i \times \text{qtd}_i)}$ — ponderada pelo capital alocado (coincide com $\text{Acerto} \times \overline{g}_{\%} - \text{Erro} \times \lvert\overline{p}_{\%}\rvert$ quando os aportes são iguais e mantém consistência de sinal com Fator de Lucro > 1 mesmo sob rebalanceamentos parciais) |
| **Expectativa Matemática (R\$)** | `expectativa_brl` | $\frac{1}{N}\sum \text{resultado}_i = \text{Acerto} \times \overline{\text{Ganho}}_{\text{R\$}} - \text{Erro} \times \lvert\overline{\text{Perda}}_{\text{R\$}}\rvert$ |
| **Ganho / Perda Médios (%)** | `ganho_medio`, `perda_media` | Retorno percentual médio ponderado pelo capital alocado nos trades vencedores e perdedores |
| **Giro Anual** | `giro_anual` | $\frac{\sum \lvert q_k \rvert \cdot p_k}{\overline{P} \cdot \text{anos}}$ |
| **Exposição Média** | `exposicao_media` | Média diária de $\frac{\text{Valor Investido em Ações}}{\text{Patrimônio Total}}$ |

---

## 3. Filtros e Critérios Objetivos para Aprovação das Operações

O Laboratório aplica **três níveis progressivos e 100% objetivos de rigor** para que uma estratégia e suas operações sejam aprovadas e registradas automaticamente na aba **Aprovadas** (`/laboratorio/aprovadas`). Não há nenhum critério subjetivo.

```mermaid
flowchart TD
    A["Execução Concluída no Laboratório"] --> B{"Tipo de Execução"}

    B -->|"Backtest Individual ou Backtest em Lote"| N1["Nível 1: Backtest (> CDI)"]
    N1 --> C1{"trades >= min_trades (padrão 1)\nE retorno_anual > cdi_anual\nE sharpe > 0"}
    C1 -->|"Sim"| OK1["Aprovada · Nível 3 de Prioridade\n(Alerta 'Amostra < 30' se trades < 30)"]
    C1 -->|"Não"| R1["Reprovada (não entra em Aprovadas)"]

    B -->|"Bateria de Robustez"| N2["Nível 2: Robustez"]
    N2 --> C2A{"trades >= 30?"}
    C2A -->|"Não"| INC["Inconclusivo (não aprovada)"]
    C2A -->|"Sim"| C2B{"sharpe_ic90[0] > 0\nE retorno(custos 2x) >= cdi_anual?"}
    C2B -->|"Sim"| OK2["Resistiu · Nível 2 de Prioridade\n(Entra em Aprovadas)"]
    C2B -->|"Não"| FRAG["Frágil (não aprovada)"]

    B -->|"Triagem (100 Estratégias)"| N3["Nível 3: Triagem Anti-Overfitting"]
    N3 --> C3A["Seleção: trades >= 30, Ret > CDI,\nSharpe > Aleatória (#4), IC90[0] > 0"]
    C3A --> C3B["Estresse & Vizinhos: Custos 2x > CDI\nE >= 1 vizinho (±20%) > CDI"]
    C3B --> C3C["Múltiplas Tentativas: DSR >= 0,95\nE Cluster Correlação <= 0,70"]
    C3C --> C3D{"Teste Único na Reserva Intocada:\nRetorno Reserva > CDI Reserva\nE Sharpe Reserva > 0?"}
    C3D -->|"Sim"| OK3["Aprovada (Reserva) · Nível 1 (Máximo Rigor)\n(Topo da aba Aprovadas)"]
    C3D -->|"Não"| R3["Reprovada na Seleção / Correlação / Reserva"]
```

### 3.1 Detalhamento dos 3 Níveis de Aprovação

#### Nível 1 — Backtest Individual e Backtest em Lote (`avaliar_aprovacao_backtest`)
Critério de triagem inicial para identificar estratégias que venceram a renda fixa na janela testada:
- **Operações encerradas:** `trades >= min_trades` (padrão `1` no backtest e lote; a aba Aprovadas oferece o filtro rápido **`Exigir ≥ 30 trades`**).
- **Retorno líquido acima do CDI:** `retorno_anual > cdi_anual` (já descontando taxas B3, corretagem e *slippage*).
- **Retorno ajustado ao risco positivo:** `sharpe > 0`.
- **Sinalização de amostra pequena:** estratégias aprovadas com `< 30` trades recebem automaticamente a tag `amostra_reduzida = true` e recomendação explícita de validação na aba **Robustez**.

#### Nível 2 — Bateria de Robustez (`calcular_veredicto_robustez`)
Submete a estratégia a 3 cenários de estresse (`base`, `custos em dobro`, `um pregão de atraso`), *bootstrap* do Sharpe e *Walk-Forward* fora da amostra. Apenas o veredicto **`Resistiu`** é aprovado:
- **`Inconclusivo` (reprovada):** `trades < 30` (amostra estatisticamente insuficiente).
- **`Frágil` (reprovada):** `sharpe_ic90[0] <= 0` (intervalo de 90% do Sharpe inclui zero — resultado pode ser explicado por acaso) **OU** `retorno_anual(custos em dobro) < cdi_anual`.
- **`Resistiu` (aprovada):** atende simultaneamente:
  1. `trades >= 30`;
  2. `sharpe_ic90[0] > 0`;
  3. `retorno_anual(custos em dobro) >= cdi_anual`.
- **Walk-Forward complementar:** executado automaticamente quando há `>= 252` pregões na janela (otimiza `grade_wf` na janela de treino e avalia fora da amostra na janela de teste seguinte).

#### Nível 3 — Protocolo Anti-Overfitting de Triagem (`executar_triagem`)
Máximo rigor estatístico, projetado para combater o viés de múltiplas tentativas ao testar dezenas de estratégias em paralelo (requer `>= 180` pregões totais):
1. **Separação estrita Seleção vs. Reserva (*holdout*):** separa os últimos `dias_reserva` pregões (padrão `63` na janela de 1 ano; se `n_total < dias_reserva + 260`, usa `max(60, int(n_total * 0.30))`) em uma reserva intocada.
2. **Filtros base na janela de seleção:**
   - `trades >= min_trades` (padrão `30`);
   - `retorno_anual > cdi_anual_selecao`;
   - `sharpe > mediana_sharpe(estratégia #4 Entradas Aleatórias em 3 sementes: 42, 101, 202)`;
   - `sharpe_ic90[0] > 0`.
3. **Estresse de custos em dobro na seleção:** `retorno_anual(custos em dobro) > cdi_anual_selecao`.
4. **Estabilidade de parâmetros vizinhos (`testar_vizinhos = True`):** varia parâmetros numéricos em `±20%` (respeitando limites `min`/`max` e regras cruzadas) e exige que **ao menos 1 variação vizinha** mantenha `retorno_anual > cdi_anual_selecao`. Todas as execuções vizinhas são contabilizadas no total de tentativas `N`.
5. **Correção por múltiplas tentativas — Deflated Sharpe Ratio (Bailey & López de Prado, 2014):** exige `DSR >= dsr_min` (padrão `0,95`), ajustando o Sharpe observado pela variância transversal dos Sharpes testados, total de tentativas `N`, assimetria (*skewness*) e curtose (*kurtosis*).
6. **Descorrelacionamento por clusters:** agrupa sobreviventes cuja correlação diária de retornos excede `correlacao_max` (padrão `0,70`), mantendo apenas a estratégia líder (maior Sharpe) de cada grupo.
7. **Teste único na janela de reserva intocada:** somente as finalistas são executadas uma única vez no *holdout* (com *warm-up* de até 260 pregões anteriores) e só são **aprovadas** se:
   - `retorno_anual_reserva > cdi_anual_reserva` **E**
   - `sharpe_reserva > 0`.

### 3.2 Consolidação, Prioridade e Deduplicação na Aba Aprovadas
Ao consultar `GET /laboratorio/aprovadas`, o sistema consolida as últimas `150` execuções concluídas aplicando:
- **Deduplicação** pela chave `(origem, estrategia_id, parametros, inicio, fim)` (mantendo a execução mais recente).
- **Ordenação padrão por rigor:** `1º Triagem (Reserva)` → `2º Robustez (Resistiu)` → `3º Backtest / Backtest em Lote (> CDI)`, desempatando por maior **Sharpe** e maior **Retorno Anual** (a interface também permite ordenar por **Maior Expectativa**, **Maior Retorno a.a.**, **Maior Sharpe** ou **Mais recentes**).

---

## 4. Catálogo Completo dos 100 Indicadores (por Família)

Todos os 100 indicadores são registrados em `backend/backtest_acoes/leitura/registro.py` com cálculo estritamente causal (sem `.bfill()`, sem janelas centradas sem atraso de confirmação, e usando **preços ajustados** `O/H/L/C/Q` e `financeiro` bruto do COTAHIST).

| Família | Faixa | Quantidade |
|---|---|---:|
| Tendência | `#01` a `#24` | 24 |
| Momento | `#25` a `#44` | 20 |
| Volatilidade | `#45` a `#60` | 16 |
| Volume e fluxo | `#61` a `#80` | 20 |
| Preço e estrutura | `#81` a `#90` | 10 |
| Mercado e força relativa | `#91` a `#100` | 10 |
| **Total** | **`#01` a `#100`** | **100** |

---

### 4.1 Tendência (#01 a #24)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **01** | `sma` | Média móvel simples (SMA) | `20, 50, 200` | 20 | Média aritmética móvel do fechamento nos últimos `n` pregões (`rolling(n).mean()`). No registro padrão usa `n=20`. |
| **02** | `ema` | Média móvel exponencial (EMA) | `9, 21, 50, 200` | 21 | Média exponencial ponderada (`ewm(span=n, adjust=False, min_periods=n)`), dando maior peso aos fechamentos recentes. Padrão `n=21`. |
| **03** | `wma` | Média ponderada (WMA) | `20` | 20 | Média com pesos linearmente crescentes $1, 2, \dots, n$ normalizados pela soma $\frac{n(n+1)}{2}$, vetorizada em blocos de 32 colunas. |
| **04** | `hma` | Média de Hull (HMA) | `20` | 24 | Reduz atraso combinando WMAs: $\text{WMA}(\,2 \cdot \text{WMA}(C, \lfloor n/2 \rfloor) - \text{WMA}(C, n),\; \text{round}(\sqrt{n})\,)$. |
| **05** | `kama` | Média adaptativa de Kaufman (KAMA) | `10, 2, 30` | 11 | Adapta a suavização pela razão de eficiência $ER = \frac{\lvert C_t - C_{t-n} \rvert}{\sum \lvert C_k - C_{k-1} \rvert}$: $SC = (ER \cdot (SC_{\text{rápido}} - SC_{\text{lento}}) + SC_{\text{lento}})^2$, com $SC_{\text{rápido}}=2/3$ e $SC_{\text{lento}}=2/31$. |
| **06** | `dema` | Média exponencial dupla (DEMA) | `20` | 39 | Reduz defasagem da EMA: $\text{DEMA} = 2 \cdot \text{EMA}(C, n) - \text{EMA}(\text{EMA}(C, n), n)$. |
| **07** | `tema` | Média exponencial tripla (TEMA) | `20` | 58 | Suavização tripla de menor atraso: $3 E_1 - 3 E_2 + E_3$, onde $E_1=\text{EMA}(C,n)$, $E_2=\text{EMA}(E_1,n)$, $E_3=\text{EMA}(E_2,n)$. |
| **08** | `macd` | MACD | `12, 26, 9` | 35 | Linha $\text{MACD} = \text{EMA}(12) - \text{EMA}(26)$, Sinal $= \text{EMA}(\text{MACD}, 9)$ e Histograma $= \text{MACD} - \text{Sinal}$ (registro expõe o histograma). |
| **09** | `ppo` | Oscilador percentual de preço (PPO) | `12, 26, 9` | 35 | Versão percentual normalizada do MACD: $100 \times \frac{\text{EMA}(12) - \text{EMA}(26)}{\text{EMA}(26)}$ (comparável entre ações de preços diferentes). |
| **10** | `trix` | TRIX | `15` | 45 | Variação percentual de 1 pregão da EMA tripla ($E_3$) de período `n=15`: $100 \times \frac{E_{3,t} - E_{3,t-1}}{E_{3,t-1}}$. Filtra ruídos de curto prazo. |
| **11** | `adx` | ADX | `14` | 28 | Força da tendência (suavização de Wilder `alpha=1/14`): média exponencial do índice direcional $DX = 100 \cdot \frac{\lvert +DI - (-DI) \rvert}{+DI + (-DI)}$. Valores > 25 indicam tendência forte; < 20 mercado lateral. |
| **12** | `di_diff` | Indicadores direcionais +DI e -DI | `14` | 14 | Diferença direcional $(+DI) - (-DI)$ via suavização de Wilder sobre $DM^+$ e $DM^-$ normalizados pelo $ATR(14)$. Positivo indica domínio comprador. |
| **13** | `supertrend` | SuperTrend | `14, 3 ATR` | 15 | Bandas finais baseadas em $\frac{H+L}{2} \pm 3 \cdot \text{ATR}(14)$ com trava de tendência; retorna direção `+1` (alta) ou `-1` (baixa). |
| **14** | `psar` | Parabolic SAR | `0,02 a 0,20` | 3 | Stop e reversão parabólico com fator de aceleração inicial `0,02`, passo `0,02` até máximo `0,20` a cada novo ponto extremo; retorna direção `+1` ou `-1`. |
| **15** | `ichimoku` | Nuvem de Ichimoku | `9, 26, 52` | 78 | Tenkan (9), Kijun (26), Senkou A = média(Tenkan, Kijun) deslocada `+26` pregões (causal, `shift(26)`), Senkou B = ponto médio de 52 pregões com `shift(26)`. Retorna `+1` acima da nuvem, `-1` abaixo, `0` dentro. |
| **16** | `aroon` | Aroon | `25` | 25 | Oscilador $\text{Aroon Up} - \text{Aroon Down} \in [-100, +100]$, medindo há quantos pregões ocorreram a máxima e a mínima dentro da janela de `25` dias. |
| **17** | `vortex` | Vortex | `14` | 15 | Diferença $VI^+ - VI^-$, onde $VI^+ = \frac{\sum \lvert H_t - L_{t-1} \rvert}{\sum TR_t}$ e $VI^- = \frac{\sum \lvert L_t - H_{t-1} \rvert}{\sum TR_t}$ em `14` pregões. |
| **18** | `regressao_inclinacao` | Inclinação da regressão linear | `60` | 60 | Coeficiente angular $\beta \times 252$ (anualizado) da regressão linear de $\ln(\text{Fechamento})$ contra o tempo na janela de `60` pregões (invariante a desdobramentos). |
| **19** | `regressao_r2` | R² da regressão linear | `60` | 60 | Coeficiente de determinação $R^2 \in [0, 1]$ da regressão linear em $\ln(\text{Fechamento})$ em `60` pregões; mede a linearidade/qualidade da tendência. |
| **20** | `ker` | Eficiência de Kaufman (KER) | `10` | 11 | Razão entre deslocamento líquido e caminho total percorrido: $\frac{\lvert C_t - C_{t-10} \rvert}{\sum_{k=0}^{9}\lvert C_{t-k} - C_{t-k-1} \rvert} \in [0, 1]$. Próximo de 1 = movimento direcional limpo. |
| **21** | `choppiness` | Choppiness | `14` | 15 | Índice de congestão $100 \cdot \frac{\log_{10}(\sum TR_{14} / (\max H_{14} - \min L_{14}))}{\log_{10}(14)} \in [0, 100]$. Valores > `61,8` indicam lateralidade; < `38,2` tendência forte. |
| **22** | `distancia_media_atr` | Distância da média em ATR | `EMA 21` | 21 | Afastamento padronizado do preço frente à EMA 21 em múltiplos de volatilidade: $\frac{C_t - \text{EMA}_{21}}{\text{ATR}_{14}}$. |
| **23** | `tendencia_semanal` | Tendência semanal | `EMAs semanais` | 110 | Direção `+1` (fechamento semanal > EMA21 semanal e EMA9 > EMA21) ou `-1`, calculada exclusivamente em **semanas já fechadas** (`W-FRI` deslocado `+1` dia antes do `ffill` diário — zero *look-ahead* intra-semana). |
| **24** | `fita_medias` | Fita de médias (alinhamento) | `10 a 60` | 60 | Fração entre `0` e `1` de pares adjacentes de EMAs `(10, 20, 30, 40, 50, 60)` ordenados para cima ($\text{EMA}_{10} > \text{EMA}_{20} > \dots > \text{EMA}_{60} \Rightarrow 1{,}0$). |

---

### 4.2 Momento (#25 a #44)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **25** | `rsi` | RSI | `2 e 14` | 14 | Índice de Força Relativa (Wilder `alpha=1/n`): $100 \cdot \frac{\bar{G}_n}{\bar{G}_n + \bar{P}_n} \in [0, 100]$. Padrão `14` no registro (`2` em estratégias de reversão curta). |
| **26** | `estocastico` | Estocástico | `14, 3` | 17 | $\%K = 100 \cdot \frac{C - \min L_{14}}{\max H_{14} - \min L_{14}}$ e linha de sinal $\%D = \text{SMA}(\%K, 3)$. Registro expõe `%K`. |
| **27** | `stoch_rsi` | RSI estocástico | `14` | 28 | Posição normalizada do RSI(14) dentro da sua própria faixa mínima/máxima de 14 pregões: $100 \cdot \frac{\text{RSI} - \min \text{RSI}_{14}}{\max \text{RSI}_{14} - \min \text{RSI}_{14}}$. |
| **28** | `williams_r` | Williams %R | `14` | 14 | Oscilador invertido de sobrecompra/sobrevenda: $-100 \cdot \frac{\max H_{14} - C}{\max H_{14} - \min L_{14}} \in [-100, 0]$. Abaixo de `-80`/`-90` = sobrevendido. |
| **29** | `cci` | CCI | `20` | 20 | Commodity Channel Index sobre preço típico $TP=(H+L+C)/3$: $\frac{TP - \text{SMA}(TP, 20)}{0{,}015 \cdot \text{Desvio Médio Absoluto}_{20}}$. |
| **30** | `tsi` | True Strength Index (TSI) | `25, 13` | 38 | Dupla suavização exponencial do momento: $100 \cdot \frac{\text{EMA}(\text{EMA}(\Delta C, 25), 13)}{\text{EMA}(\text{EMA}(\lvert \Delta C \rvert, 25), 13)}$. |
| **31** | `roc` | Taxa de variação (ROC) | `10` | 10 | Variação percentual pura em `n` pregões: $100 \cdot \left(\frac{C_t}{C_{t-n}} - 1\right)$. |
| **32** | `retorno_12_1` | Retorno de 12 meses sem o último | `252, 21` | 252 | Retorno clássico de *momentum* excluindo a reversão do mês mais recente: $\frac{C_{t-21}}{C_{t-252}} - 1$. |
| **33** | `retorno_6m` | Retorno de 6 meses | `126` | 126 | Retorno acumulado simples em `126` pregões (~6 meses): $\frac{C_t}{C_{t-126}} - 1$. |
| **34** | `ultimate_osc` | Ultimate Oscillator | `7, 14, 28` | 29 | Média ponderada (pesos `4`, `2`, `1`) da pressão compradora $BP = C - \min(L, C_{t-1})$ sobre $TR$ em `7`, `14` e `28` pregões, escalada `0–100`. |
| **35** | `awesome_osc` | Awesome Oscillator | `5, 34` | 34 | Diferença entre SMAs do ponto médio do candle $MP=(H+L)/2$: $\text{SMA}(MP, 5) - \text{SMA}(MP, 34)$. |
| **36** | `cmo` | Chande Momentum (CMO) | `14` | 15 | Oscilador simétrico $[-100, +100]$: $100 \cdot \frac{\sum \Delta C^+_{14} - \sum \lvert \Delta C^- \rvert_{14}}{\sum \Delta C^+_{14} + \sum \lvert \Delta C^- \rvert_{14}}$. |
| **37** | `coppock` | Curva de Coppock | `mensal 11, 14, 10` | 357 | Equivalente diário causal do ritmo mensal: $\text{WMA}(\text{ROC}(231) + \text{ROC}(294), 63)$. Identifica fundos de ciclos longos. |
| **38** | `kst` | Know Sure Thing (KST) | `padrão de Pring` | 45 | Soma ponderada de 4 ROCs suavizados: $1 \cdot \text{SMA}(\text{ROC}_{10},10) + 2 \cdot \text{SMA}(\text{ROC}_{15},10) + 3 \cdot \text{SMA}(\text{ROC}_{20},10) + 4 \cdot \text{SMA}(\text{ROC}_{30},15)$. |
| **39** | `dpo_causal` | Preço sem tendência (DPO), versão causal | `20` | 31 | Remove tendência usando apenas passado: $C_t - \text{SMA}(C, n)_{t - (\lfloor n/2 \rfloor + 1)}$ (sem deslocamento futuro). |
| **40** | `fisher` | Transformada de Fisher | `10` | 15 | Normaliza $HL2$ em `10` pregões para $[-1, +1]$, suaviza exponencialmente (`alpha=0,33`), aplica $\frac{1}{2}\ln\frac{1+x}{1-x}$ e suaviza (`alpha=0,5`) para destacar pontos de inflexão. |
| **41** | `connors_rsi` | Connors RSI | `3, 2, 100` | 100 | Média aritmética de 3 componentes: `RSI(3)` do fechamento + `RSI(2)` da sequência de altas/quedas consecutivas (*streak*) + *Percent Rank* do retorno diário em `100` pregões. |
| **42** | `ibs` | Posição do fechamento no dia (IBS) | `1` | 1 | *Internal Bar Strength*: $\frac{C - L}{H - L} \in [0, 1]$. Próximo de `0` = fechou na mínima do dia; próximo de `1` = fechou na máxima. |
| **43** | `divergencia_rsi` | Divergência de RSI | `pivôs confirmados` | 20 | Sinal binário (`1` ou `0`): fundo de preço confirmado (atraso `ordem=2`, 100% causal) mais baixo que o fundo anterior enquanto `RSI(14)` marca fundo mais alto. |
| **44** | `divergencia_macd` | Divergência de MACD | `pivôs confirmados` | 40 | Sinal binário (`1` ou `0`): fundo de preço confirmado (`ordem=2`) mais baixo que o fundo anterior acompanhado de fundo mais alto no histograma MACD. |

---

### 4.3 Volatilidade (#45 a #60)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **45** | `atr` | ATR | `14` | 14 | *Average True Range* (Wilder `alpha=1/14`): média exponencial de $TR = \max(H-L, \lvert H-C_{t-1} \rvert, \lvert L-C_{t-1} \rvert)$ em reais (ajustado). |
| **46** | `natr` | ATR percentual (NATR) | `14` | 14 | ATR expresso em percentual do preço: $100 \cdot \frac{\text{ATR}_{14}}{C_t}$. |
| **47** | `volatilidade` | Volatilidade histórica | `20` | 21 | Desvio-padrão anualizado dos log-retornos diários em `20` pregões: $\sigma(\ln(C_t/C_{t-1}), 20) \times \sqrt{252}$. |
| **48** | `percentil_volatilidade` | Percentil da volatilidade | `252` | 252 | Percentil (`0–100`) da volatilidade histórica de `20` pregões comparada às últimas `252` observações (requer ≥ 20 observações válidas). |
| **49** | `vol_parkinson` | Volatilidade de Parkinson | `20` | 20 | Estimador de volatilidade baseado na amplitude intradiária $H/L$: $\sqrt{\frac{\overline{(\ln(H/L))^2}_{20}}{4 \ln 2}} \times \sqrt{252}$. |
| **50** | `vol_garman_klass` | Volatilidade de Garman-Klass | `20` | 20 | Estimador OHLC eficiente: $\sqrt{\overline{0{,}5 (\ln(H/L))^2 - (2\ln 2 - 1)(\ln(C/O))^2}_{20}} \times \sqrt{252}$. |
| **51** | `vol_yang_zhang` | Volatilidade de Yang-Zhang | `20` | 21 | Estimador robusto a *gaps overnight* e *drift*: combina variância *overnight* ($\ln(O_t/C_{t-1})$), variância *open-to-close* e estimador Rogers-Satchell anualizados. |
| **52** | `bollinger_pctb` | Bandas de Bollinger (%B) | `20, 2` | 20 | Posição do preço dentro das bandas ($\text{SMA}_{20} \pm 2\sigma_{20}$): $\%B = \frac{C - \text{Banda}_{\text{inf}}}{\text{Banda}_{\text{sup}} - \text{Banda}_{\text{inf}}}$. `< 0` abaixo da banda inferior; `> 1` acima da superior. |
| **53** | `bollinger_largura` | Largura de Bollinger | `20` | 20 | Largura relativa das bandas: $\frac{\text{Banda}_{\text{sup}} - \text{Banda}_{\text{inf}}}{\text{SMA}_{20}}$. Valores mínimos indicam compressão de volatilidade. |
| **54** | `keltner_sup` | Canal de Keltner | `20, 14` | 20 | Canal central $\text{EMA}_{20}$ com bandas $\text{EMA}_{20} \pm 1{,}5 \cdot \text{ATR}_{14}$. Registro expõe a banda superior. |
| **55** | `squeeze` | Squeeze (Bollinger dentro de Keltner) | `20` | 20 | Indicador binário (`1` = em compressão, `0` = liberado): `1` quando `BB_inf > KC_inf` e `BB_sup < KC_sup`. |
| **56** | `ulcer_index` | Ulcer Index | `14` | 27 | Raiz quadrada da média dos quadrados dos *drawdowns* percentuais contra a máxima de `14` pregões: mede estresse de queda contínua. |
| **57** | `razao_volatilidade` | Razão de volatilidade curta e longa | `10/60` | 61 | Razão $\frac{\text{Vol}_{10}}{\text{Vol}_{60}}$. `< 1` indica contração recente de volatilidade; `> 1` expansão. |
| **58** | `semidesvio_negativo` | Semidesvio negativo | `60` | 61 | Volatilidade apenas de retornos negativos (*downside risk*) em `60` pregões: $\sqrt{\overline{\min(\ln(C_t/C_{t-1}), 0)^2}_{60}} \times \sqrt{252}$. |
| **59** | `garch_causal` | Volatilidade GARCH(1,1), causal | `500` | 60 | Variância condicional recursiva causal ($\alpha=0{,}08$, $\beta=0{,}88$, variância de longo prazo rolante de `60` pregões), retornando $\sqrt{\sigma_t^2 \cdot 252}$. |
| **60** | `volatilidade_chaikin` | Volatilidade de Chaikin | `10, 10` | 20 | Taxa de variação percentual em `10` pregões da $\text{EMA}_{10}$ da amplitude diária $(H - L)$. |

---

### 4.4 Volume e fluxo (#61 a #80)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **61** | `volume_relativo` | Volume relativo | `20` | 21 | Razão entre a quantidade negociada hoje e a mediana dos **20 pregões anteriores** (`shift(1)`): `1,0` = normal; `>= 1,5` = volume elevado. |
| **62** | `obv` | On-Balance Volume (OBV) | `acumulado` | 2 | Soma cumulativa do volume com sinal da variação do fechamento ($\sum \text{sign}(C_t - C_{t-1}) \cdot Q_t$). |
| **63** | `ad_slope` | Linha de acumulação e distribuição | `inclinação 5` | 20 | Inclinação normalizada em `5` pregões da Linha A/D acumulada ($\sum CLV_t \cdot Q_t$, com $CLV = \frac{2C - H - L}{H - L}$), dividida por $5 \cdot \bar{Q}_{20}$. |
| **64** | `fluxo_chaikin` | Fluxo de Chaikin (CMF) | `20` | 20 | $\text{CMF}_{20} = \frac{\sum_{20} CLV_t \cdot Q_t}{\sum_{20} Q_t} \in [-1, +1]$. Positivo indica fechamentos consistentes perto das máximas com alto volume. |
| **65** | `cmf_zscore` | Z-score do CMF | `21` | 41 | Padronização estatística do CMF(20) na janela de `21` pregões: $\frac{\text{CMF}_t - \mu_{21}(\text{CMF})}{\sigma_{21}(\text{CMF})}$. Valores > `2` apontam entrada anômala de fluxo. |
| **66** | `mfi` | Money Flow Index (MFI) | `14` | 15 | Versão ponderada por volume do RSI sobre fluxo financeiro típico $MF = TP \cdot Q$ em `14` pregões: $100 - \frac{100}{1 + MF^+_{14}/MF^-_{14}}$. |
| **67** | `vwap_movel` | VWAP móvel | `20` | 20 | Preço médio ponderado por volume em `20` pregões usando o volume financeiro real do COTAHIST: $\frac{\sum_{20} \text{Financeiro}_t}{\sum_{20} Q_{\text{ajust},t}}$. |
| **68** | `vwap_ancorado` | VWAP ancorado | `mínima 60` | 60 | VWAP acumulado desde o pregão da mínima mais recente dentro dos últimos `60` pregões (estritamente causal via somas prefixadas). |
| **69** | `perfil_volume_poc` | Perfil de volume e preço mais negociado | `60` | 60 | Aproximação causal do *Point of Control* (POC): distribui o volume dos últimos `60` pregões em `10` faixas entre a mínima e máxima da janela e retorna o ponto central da faixa de maior volume. |
| **70** | `force_index` | Force Index | `13` | 14 | Força direcional de Elder ponderada por volume: $\text{EMA}((C_t - C_{t-1}) \cdot Q_t, 13)$. |
| **71** | `ease_of_movement` | Ease of Movement | `14` | 15 | Mede facilidade de deslocamento de preço por unidade de volume: $\text{SMA}_{14}\!\left(\frac{\Delta MP_t}{(Q_t / 10^6) / (H_t - L_t)}\right)$. |
| **72** | `vpt` | Volume Price Trend | `acumulado` | 2 | Soma cumulativa de volume ponderado pelo retorno percentual diário: $\sum Q_t \cdot \frac{C_t - C_{t-1}}{C_{t-1}}$. |
| **73** | `klinger` | Klinger | `34, 55, 13` | 55 | Oscilador de fluxo de longo vs. médio prazo: $\text{EMA}(VF, 34) - \text{EMA}(VF, 55)$, onde $VF = \pm Q_t$ conforme direção de $H+L+C$. |
| **74** | `nvi` | Negative Volume Index | `EMA 255` | 2 | Índice cumulativo (base `1000`) que incorpora o retorno diário apenas nos pregões em que o volume diminuiu frente à véspera (rastreamento de fluxo institucional silencioso). |
| **75** | `oscilador_chaikin` | Oscilador de Chaikin | `3, 10` | 10 | Momento da Linha de Acumulação/Distribuição: $\text{EMA}(\text{A/D}, 3) - \text{EMA}(\text{A/D}, 10)$. |
| **76** | `persistencia_fluxo` | Persistência de fluxo | `dias seguidos` | 2 | Contagem de pregões consecutivos com $CLV = \frac{2C - H - L}{H - L} > 0{,}3$ (fechamento consistente próximo à máxima). |
| **77** | `absorcao_topo` | Absorção no topo | `limiar 1,5x` | 21 | Sinal binário (`1` ou `0`): preço testa ou supera a máxima do último candle de alto volume (`>= 1,5x`), mas fecha abaixo dela com corpo neutro ($\lvert CLV \rvert < 0{,}1$). |
| **78** | `amihud` | Iliquidez de Amihud | `20` | 21 | Razão de impacto de preço por volume financeiro: $\overline{\left(\frac{\lvert r_t \rvert}{\text{Financeiro}_t} \times 10^6\right)}_{20}$. Quanto maior, menor a liquidez. |
| **79** | `valor_medio_negocio` | Valor médio por negócio | `20` | 21 | Razão entre o ticket médio por negócio (`financeiro / negocios`, ou proxy `financeiro / sqrt(qtd)`) e sua mediana dos `20` pregões anteriores. |
| **80** | `giro_financeiro_mediano` | Giro financeiro mediano | `60` | 60 | Mediana móvel de `60` pregões do volume financeiro diário em reais (base do filtro de liquidez do universo). |

---

### 4.5 Preço e estrutura (#81 a #90)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **81** | `donchian_sup` | Canal de Donchian | `20 e 10` | 21 | Máxima dos `n` pregões **anteriores** (`maxima.shift(1).rolling(n).max()`), garantindo rompimento real sem incluir a própria barra. Padrão `20`. |
| **82** | `pivot_points` | Pontos de pivô | `barra anterior` | 2 | Ponto de pivô clássico calculado apenas com a véspera: $P_t = \frac{H_{t-1} + L_{t-1} + C_{t-1}}{3}$. |
| **83** | `topos_confirmados` | Fundos e topos confirmados | `ordem 2` | 5 | Último topo e último fundo locais confirmados com atraso estrito de `ordem=2` pregões (janela `2*ordem+1 = 5`, zero *look-ahead*). Registro expõe topos confirmados. |
| **84** | `resistencia_20` | Suporte e resistência | `20` | 21 | Mínima (suporte) e máxima (resistência) dos `20` pregões anteriores (`shift(1)`). Registro expõe a resistência. |
| **85** | `gap_abertura_atr` | Gap de abertura em ATR | `1` | 15 | Amplitude do *gap* de abertura padronizada pelo ATR da véspera: $\frac{O_t - C_{t-1}}{\text{ATR}_{14, t-1}}$. |
| **86** | `distancia_maxima_52s` | Distância da máxima de 52 semanas | `252` | 61 | Proximidade percentual da máxima de `252` pregões anteriores (`min_periods=60`): $\frac{C_t}{\max H_{252, t-1}} - 1$. `> 0` significa nova máxima anual. |
| **87** | `zona_alto_volume` | Zona do candle de alto volume | `1,5x` | 21 | Máxima e mínima propagadas (`ffill`) do candle mais recente cujo volume relativo atingiu `>= 1,5x` a mediana de `20` pregões. Registro expõe o topo da zona. |
| **88** | `canal_linear` | Canal linear | `20` | 20 | Regressão linear causal em `20` pregões retornando `(centro, topo, fundo, inclinação)`, com bandas em $\text{centro} \pm 2\sigma_{\text{resíduos}}$. Registro expõe o topo. |
| **89** | `padroes_candle` | Padrões de candle (inside bar) | `inside bar` | 2 | Sinal binário (`1` ou `0`): candle contido integralmente na amplitude da véspera ($H_t \le H_{t-1}$ e $L_t \ge L_{t-1}$). |
| **90** | `nr7` | Menor amplitude em 7 pregões (NR7) | `7` | 7 | Sinal binário (`1` ou `0`): amplitude do dia $(H_t - L_t)$ igual à menor amplitude dos últimos `7` pregões (*Narrow Range 7*). |

---

### 4.6 Mercado e força relativa (#91 a #100)

| Nº | ID (`slug`) | Nome | Parâmetros Padrão | Aquecimento | Regra de Cálculo e Interpretação (Causal) |
|---:|---|---|---|---:|---|
| **91** | `amplitude_mercado` | % de ações acima da média de 200 | `200` | 200 | Fração `[0, 1]` das ações válidas da B3 fechando acima de sua própria `SMA(200)`. Mede saúde/largura da alta do mercado. |
| **92** | `linha_avancos_declinios` | Linha de avanços e declínios | `acumulada` | 2 | Soma cumulativa do saldo diário entre quantidade de ações em alta (`r > 0`) menos ações em baixa (`r < 0`). |
| **93** | `novas_max_min` | Novas máximas menos novas mínimas | `252` | 61 | Saldo diário entre ações renovando máxima de `252` pregões (`min_periods=60`) menos ações renovando mínima de `252` pregões. |
| **94** | `mcclellan` | Oscilador de McClellan | `19, 39` | 39 | $\text{EMA}_{19}(\text{RANA}) - \text{EMA}_{39}(\text{RANA})$, onde $\text{RANA} = 1000 \cdot \frac{\text{Altas} - \text{Baixas}}{\text{Altas} + \text{Baixas}}$ (normalizado pelo número de papéis). |
| **95** | `forca_relativa_bova11` | Força relativa contra índice B3 | `60` | 61 | Variação em `60` pregões da razão `Fechamento_ativo / Índice_B3` (como o escopo é ações puras sem ETFs, usa o índice interno equiponderado das ações da base). |
| **96** | `beta_bova11` | Beta contra índice B3 | `252` | 61 | Beta móvel causal $\frac{\text{Cov}(r_i, r_m)}{\text{Var}(r_m)}$ em `252` pregões (`min_periods=60`) contra o índice de ações da base. |
| **97** | `vol_idiossincratica` | Volatilidade não explicada pelo índice | `252` | 61 | Desvio-padrão anualizado dos resíduos $r_i - \beta_i r_m$ em `252` pregões (`min_periods=60`). |
| **98** | `correlacao_media` | Correlação média entre ações | `60` | 21 | Correlação média rolante $\bar{\rho} \in [-1, +1]$ em `60` pregões via identidade exata $O(T \cdot K)$ sobre retornos padronizados: $\frac{\overline{(\sum z_i)^2} - \bar{K}}{\bar{K}(\bar{K}-1)}$. |
| **99** | `regime_bova11` | Regime do índice (média de 200) | `200` | 200 | Sinal binário de mercado (`1` = risco ligado, `0` = defensivo): `1` quando o índice de ações B3 está acima de sua `SMA(200)`. |
| **100** | `dispersao_retornos` | Dispersão de retornos entre ações | `20` | 21 | Desvio-padrão transversal (*cross-sectional*) dos retornos de `20` pregões entre todas as ações da base. Alta dispersão favorece *stock picking*. |

---

## 5. Catálogo Completo das 100 Estratégias do Laboratório (por Família)

Todas as 100 estratégias estão definidas em `backend/backtest_acoes/catalogo_estrategias.py` (nº `1` a `100`). As 95 executáveis podem ser rodadas individualmente (**1 Estratégia**), em bloco por categoria (**Por Categoria**), todas de uma vez (**Inteiro · 95**) ou pelo protocolo anti-overfitting (**Triagem**).

| Família / Categoria | Faixa | Total | Ativas | Aguardando Dados |
|---|---|---:|---:|---:|
| Referência | `#01` a `#04` | 4 | 4 | 0 |
| Seguir tendência | `#05` a `#24` | 20 | 20 | 0 |
| Rompimento | `#25` a `#39` | 15 | 15 | 0 |
| Reversão à média | `#40` a `#57` | 18 | 18 | 0 |
| Momentum entre ações | `#58` a `#71` | 14 | 14 | 0 |
| Volume e fluxo | `#72` a `#83` | 12 | 11 | 1 (`#79`) |
| Regime e volatilidade | `#84` a `#92` | 9 | 9 | 0 |
| Calendário, eventos e combinações | `#93` a `#100` | 8 | 4 | 4 (`#94–#97`) |
| **Total** | **`#01` a `#100`** | **100** | **95** | **5** |

---

### 5.0 Arquétipos de Execução, Ranking e Stops

Cada estratégia utiliza um dos 6 arquétipos vetorizados em `estrategias_base.py`:

| Arquétipo | Mecânica de Carteira e Desempate |
|---|---|
| **`EstrategiaSinal`** | Avalia matrizes diárias `entrada[t, ticker]` e `saída[t, ticker]` sobre o universo líquido (`top 60` do dia). Cada posição recebe peso fixo `1 / max_posicoes` (capital ocioso rende CDI). Quando há mais sinais de entrada do que vagas, ordena pelo `rank` específico da estratégia (ou, na ausência de `rank`, pela **maior liquidez** no universo). Suporta `stop_atr` (inicial), `trailing_atr` (stop móvel ascendente), `stop_nivel` (preço fixo de referência, convertido para preço bruto via razão `fech_br/fech_aj`) e `max_dias` (saída temporal). |
| **`EstrategiaMensal`** | Rebalanceia no **1º pregão de cada mês** (ou semanalmente, quando configurado), selecionando os ativos no universo líquido segundo o escore da estratégia. Normaliza a soma dos pesos para `<= 0,995` (sem alavancagem); quando nenhum ativo passa no filtro, fica 100% em CDI. |
| **`EstrategiaIndice`** | Estratégias de regime/timing de mercado. Quando o sinal é comprador (`alvo > 0,01`), distribui o peso `alvo` igualmente entre a **cesta das 10 ações brasileiras mais líquidas do dia** (sem ETFs; só aloca se variação de peso `>= 0,03`). Quando o sinal é defensivo (`0,0`), zera e fica 100% em CDI. |
| **`EstrategiaAleatoria`** | Exclusiva da estratégia `#04`: sorteio determinístico (via `numpy.random.default_rng(semente)`) de ativos líquidos com probabilidade diária `0,25` e saída fixa após `duracao_media` pregões. |
| **`EstrategiaTrocaRegime`** | Exclusiva da estratégia `#90`: memoriza por ativo o regime em que a posição foi aberta (`tend` se entrou por ADX alto + Donchian; `rev` se entrou por ADX baixo + RSI 2) para aplicar a regra de saída correspondente. |
| **`EstrategiaCarteiraRisco`** | Exclusiva da estratégia `#100`: acompanha diariamente o retorno sombra de 4 sub-estratégias descorrelacionadas e rebalanceia mensalmente a alocação entre elas pelo inverso da volatilidade dos últimos `janela_vol` pregões. |

> **Nota sobre parâmetros comuns reutilizados:**  
> - `max_posicoes` (*Máx. posições simultâneas*): `int`, padrão `10`, faixa `1–30`, passo `1`.  
> - `n_acoes` (*Quantidade de ações*): `int`, padrão `10`, faixa `1–30`, passo `1`.

---

### 5.1 Referência (#01 a #04)

Benchmarks internos usados como régua de comparação contra compra-e-manutenção, carteira igualmente ponderada, baixa volatilidade e entradas aleatórias.

| Nº | Estratégia (`id`) · Arquétipo | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **01** | **Comprar e manter (ação única)** (`comprar_e_manter`) · *Compra única* | Pronta · Ativa | Nenhum (preço direto da ação) | **Regra:** Compra no 1º pregão válido a ação escolhida (fallback para 1º ticker em bases sintéticas).<br>**Parâm. entrada:** `ticker` (`str`, padrão `"PETR4"`, formato B3); `peso` (`float`, padrão `0.99`, faixa `0.1–1.0`, passo `0.05`). | **Regra:** Nunca encerra (mantém até o fim da janela).<br>**Parâm. saída/gestão:** Sem saída; alocação fixa `peso` (caixa restante em CDI). | `peso: [0.99]` |
| **02** | **Carteira de pesos iguais** (`carteira_pesos_iguais`) · *Mensal* | B · Ativa | `#80 Giro financeiro mediano` | **Regra:** No 1º pregão de cada mês, seleciona as `n_acoes` ações mais líquidas do universo.<br>**Parâm. entrada:** `n_acoes` (`int`, padrão `20`, faixa `5–60`, passo `5`). | **Regra:** Rebalanceamento mensal com pesos iguais (`0,99 / n`).<br>**Parâm. saída/gestão:** Frequência fixa mensal (`EstrategiaMensal`). | `n_acoes: [10, 20, 30]` |
| **03** | **Menor volatilidade, pesos iguais** (`menor_volatilidade`) · *Mensal* | B · Ativa | `#47 Volatilidade histórica`, `#80 Giro financeiro mediano` | **Regra:** No 1º pregão do mês, seleciona as `n_acoes` ações líquidas com menor volatilidade histórica.<br>**Parâm. entrada:** `janela_vol` (`int`, padrão `20`, faixa `10–120`, passo `10`); `n_acoes` (`int`, padrão `20`, faixa `5–40`, passo `5`). | **Regra:** Rebalanceamento mensal com pesos iguais (`0,99 / n`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [10, 20]`, `janela_vol: [20, 60]` |
| **04** | **Entradas aleatórias** (`entradas_aleatorias`) · *Aleatória* | B · Ativa | `#80 Giro financeiro mediano` | **Regra:** Diariamente, com probabilidade fixa `25%`, sorteia `1` a `min(3, vagas)` ações líquidas fora da carteira.<br>**Parâm. entrada:** `semente` (`int`, padrão `42`, faixa `1–9999`, passo `1`). | **Regra:** Encerra cada posição ao completar `duracao_media` pregões.<br>**Parâm. saída/gestão:** `duracao_media` (`int`, padrão `15`, faixa `3–60`, passo `1`); `max_posicoes` (`int`, padrão `10`, faixa `1–30`, passo `1`). | `duracao_media: [10, 15, 20]` |

---

### 5.2 Seguir tendência (#05 a #24)

Estratégias direcionais que buscam capturar movimentos sustentados de alta e encerrar a posição quando a tendência reverte. Todas usam o arquétipo **`EstrategiaSinal`** (peso por posição `1 / max_posicoes`; sem ranking explícito, desempata por maior liquidez).

| Nº | Estratégia (`id`) | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **05** | **Rompimento de Donchian 20/10** (`tendencia`) | Pronta · Ativa | `#81 Canal de Donchian`, `#01 SMA`, `#45 ATR` *(+ `#61 Volume relativo` se `volume_min > 0`)* | **Regra:** `Fech > Máxima(canal)` **E** `Fech > SMA(longa)` (e `Vol. Relativo >= volume_min` se ativado).<br>**Parâm. entrada:** `canal` (`int`, `20`, `5–120`, `1`); `longa` (`int`, `200`, `50–300`, `10`); `volume_min` (`float`, `0.0`, `0.0–5.0`, `0.25`). | **Regra:** `Fech < Mínima(saida)` **OU** stop inicial `stop_atr × ATR(14)`.<br>**Parâm. saída/gestão:** `saida` (`int`, `10`, `2–60`, `1`); `stop_atr` (`float`, `3.0`, `0.5–10.0`, `0.5`); `max_posicoes` (`10`, `1–30`). | `canal: [15, 20, 40]`, `saida: [5, 10]` |
| **06** | **Rompimento de Donchian 55/20** (`donchian_55_20`) | B · Ativa | `#81 Canal de Donchian`, `#45 ATR` | **Regra:** `Fech > Máxima(canal)` (Tartarugas clássico, sem filtro de média longa).<br>**Parâm. entrada:** `canal` (`int`, `55`, `20–120`, `5`). | **Regra:** `Fech < Mínima(saida)` **OU** stop inicial `stop_atr × ATR(14)`.<br>**Parâm. saída/gestão:** `saida` (`int`, `20`, `5–60`, `5`); `stop_atr` (`float`, `2.0`, `0.5–6.0`, `0.5`); `max_posicoes` (`10`, `1–30`). | `canal: [40, 55]`, `saida: [15, 20]` |
| **07** | **Média de 200** (`media_200`) | B · Ativa | `#01 SMA` | **Regra:** `Fech > SMA(periodo)`.<br>**Parâm. entrada:** `periodo` (`int`, `200`, `50–300`, `10`). | **Regra:** `Fech < SMA(periodo)`.<br>**Parâm. saída/gestão:** Mesmo `periodo` da entrada; `max_posicoes` (`10`, `1–30`). | `periodo: [150, 200, 250]` |
| **08** | **Cruzamento 50/200** (`cruzamento_50_200`) | B · Ativa | `#01 SMA` (curta e longa) | **Regra:** `SMA(curta)` cruza **acima** de `SMA(longa)` (*golden cross*).<br>**Parâm. entrada:** `curta` (`int`, `50`, `10–100`, `5`); `longa` (`int`, `200`, `100–300`, `10`). | **Regra:** `SMA(curta)` cruza **abaixo** de `SMA(longa)` (*death cross*).<br>**Parâm. saída/gestão:** Mesmas `curta`/`longa`; `max_posicoes` (`10`, `1–30`). | `curta: [30, 50]`, `longa: [150, 200]` |
| **09** | **Cruzamento 9/21 com filtro** (`cruzamento_9_21_filtro`) | B · Ativa | `#02 EMA` (rápida e lenta), `#01 SMA` (filtro 200) | **Regra:** `EMA(rapida)` cruza **acima** de `EMA(lenta)` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `rapida` (`int`, `9`, `3–20`, `1`); `lenta` (`int`, `21`, `10–60`, `1`); filtro fixo `SMA(200)`. | **Regra:** `EMA(rapida)` cruza **abaixo** de `EMA(lenta)`.<br>**Parâm. saída/gestão:** Mesmas `rapida`/`lenta`; `max_posicoes` (`10`, `1–30`). | `rapida: [7, 9]`, `lenta: [21, 30]` |
| **10** | **Três médias alinhadas** (`tres_medias_alinhadas`) | B · Ativa | `#02 EMA` (9, 21 e 50) | **Regra:** `EMA(9) > EMA(21) > EMA(50)`.<br>**Parâm. entrada:** Fixos (`9`, `21`, `50`). | **Regra:** `EMA(21) < EMA(50)`.<br>**Parâm. saída/gestão:** Saída fixa (`21 < 50`); `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **11** | **MACD acima de zero** (`macd_acima_zero`) | B · Ativa | `#08 MACD` (12, 26, 9) | **Regra:** Histograma MACD cruza acima de `0` **E** linha `MACD > 0`.<br>**Parâm. entrada:** Fixos (`12`, `26`, `9`; limiar `0`). | **Regra:** Histograma MACD `< 0`.<br>**Parâm. saída/gestão:** Saída fixa (`hist < 0`); `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **12** | **SuperTrend** (`supertrend`) | B · Ativa | `#13 SuperTrend` *(usa `#45 ATR`)* | **Regra:** Direção SuperTrend vira de `-1` para `+1`.<br>**Parâm. entrada:** `n` (`int`, `14`, `7–30`, `1`); `mult` (`float`, `3.0`, `1.5–5.0`, `0.5`). | **Regra:** Direção SuperTrend vira para `-1`.<br>**Parâm. saída/gestão:** Mesmos `n`/`mult`; `max_posicoes` (`10`, `1–30`). | `mult: [2.5, 3.0, 3.5]` |
| **13** | **Parabolic SAR com ADX** (`psar_com_adx`) | B · Ativa | `#14 Parabolic SAR`, `#11 ADX` | **Regra:** Parabolic SAR vira para `+1` **E** `ADX(14) > adx_min`.<br>**Parâm. entrada:** `adx_min` (`float`, `25.0`, `15.0–40.0`, `2.5`); SAR fixo (`0,02–0,20`). | **Regra:** Parabolic SAR vira para `-1`.<br>**Parâm. saída/gestão:** Saída fixa pelo SAR; `max_posicoes` (`10`, `1–30`). | `adx_min: [20.0, 25.0, 30.0]` |
| **14** | **Nuvem de Ichimoku** (`nuvem_ichimoku`) | B · Ativa | `#15 Nuvem de Ichimoku` (9, 26, 52) | **Regra:** Fechamento acima do topo da nuvem causal (`ichimoku_dir == +1`).<br>**Parâm. entrada:** Fixos (`9`, `26`, `52`). | **Regra:** Fechamento abaixo da base da nuvem (`ichimoku_dir == -1`).<br>**Parâm. saída/gestão:** Saída fixa pela nuvem; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **15** | **Aroon** (`aroon`) | B · Ativa | `#16 Aroon` | **Regra:** Oscilador Aroon `(n)` cruza acima de `+50`.<br>**Parâm. entrada:** `n` (`int`, `25`, `10–50`, `5`); limiar fixo `+50`. | **Regra:** Oscilador Aroon cruza abaixo de `0`.<br>**Parâm. saída/gestão:** Limiar fixo `0`; `max_posicoes` (`10`, `1–30`). | `n: [20, 25, 30]` |
| **16** | **ADX com direcionais** (`adx_direcionais`) | C · Ativa | `#11 ADX`, `#12 +DI e -DI` | **Regra:** `+DI(14) > -DI(14)` **E** `ADX(14) > adx_min`.<br>**Parâm. entrada:** `adx_min` (`float`, `25.0`, `15.0–40.0`, `2.5`); período fixo `14`. | **Regra:** `-DI(14) > +DI(14)`.<br>**Parâm. saída/gestão:** Saída fixa pela inversão de DI; `max_posicoes` (`10`, `1–30`). | `adx_min: [20.0, 25.0, 30.0]` |
| **17** | **Média adaptativa KAMA** (`media_kama`) | C · Ativa | `#05 KAMA` (10, 2, 30) | **Regra:** `KAMA_t > KAMA_{t-1}` (subindo) **E** `Fech > KAMA`.<br>**Parâm. entrada:** Fixos (`10`, `2`, `30`). | **Regra:** `Fech < KAMA`.<br>**Parâm. saída/gestão:** Saída fixa abaixo da KAMA; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **18** | **Média de Hull** (`media_hull`) | C · Ativa | `#04 Média de Hull (HMA)`, `#01 SMA` (200) | **Regra:** `HMA(n)` vira para cima (`HMA_t > HMA_{t-1}` e `HMA_{t-1} <= HMA_{t-2}`) **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `n` (`int`, `20`, `9–60`, `5`); filtro fixo `SMA(200)`. | **Regra:** `HMA(n)` vira para baixo (`HMA_t < HMA_{t-1}`).<br>**Parâm. saída/gestão:** Saída fixa na queda da HMA; `max_posicoes` (`10`, `1–30`). | `n: [16, 20, 30]` |
| **19** | **TRIX** (`trix`) | C · Ativa | `#10 TRIX` | **Regra:** `TRIX(n)` cruza acima de `0`.<br>**Parâm. entrada:** `n` (`int`, `15`, `8–30`, `1`); limiar fixo `0`. | **Regra:** `TRIX(n)` cruza abaixo de `0`.<br>**Parâm. saída/gestão:** Limiar fixo `0`; `max_posicoes` (`10`, `1–30`). | `n: [12, 15, 20]` |
| **20** | **Regressão com qualidade** (`regressao_qualidade`) | C · Ativa | `#18 Inclinação regressão linear`, `#19 R² regressão linear` | **Regra:** `Inclinação(60) > 0` **E** `R²(60) > r2_min`.<br>**Parâm. entrada:** `r2_min` (`float`, `0.6`, `0.2–0.9`, `0.1`); janela fixa `60`. | **Regra:** `Inclinação(60) < 0`.<br>**Parâm. saída/gestão:** Saída fixa (`inclinação < 0`); ranking por maior `inclinação × R²`; `max_posicoes` (`10`, `1–30`). | `r2_min: [0.5, 0.6, 0.7]` |
| **21** | **Tendência eficiente** (`tendencia_eficiente`) | B · Ativa | `#20 Eficiência de Kaufman (KER)`, `#02 EMA` (50) | **Regra:** `KER(10) > ker_entrada` **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** `ker_entrada` (`float`, `0.4`, `0.2–0.8`, `0.05`); `KER` fixo `10`, `EMA` fixa `50`. | **Regra:** `KER(10) < 0,2` **OU** `Fech < EMA(50)`.<br>**Parâm. saída/gestão:** Saída fixa (`KER < 0,2` ou `< EMA 50`); `max_posicoes` (`10`, `1–30`). | `ker_entrada: [0.3, 0.4, 0.5]` |
| **22** | **Vortex** (`vortex`) | C · Ativa | `#17 Vortex` (`VI+`, `VI-`) | **Regra:** `VI+(n)` cruza acima de `VI-(n)`.<br>**Parâm. entrada:** `n` (`int`, `14`, `7–30`, `1`). | **Regra:** `VI+(n)` cruza abaixo de `VI-(n)`.<br>**Parâm. saída/gestão:** Mesmo período `n`; `max_posicoes` (`10`, `1–30`). | `n: [14, 21]` |
| **23** | **Tendência semanal e diária** (`tendencia_semanal_diaria`) | B · Ativa | `#23 Tendência semanal`, `#02 EMA` (9 e 21) | **Regra:** `Tendência semanal == +1` (semanas fechadas) **E** `EMA(9)` cruza acima de `EMA(21)`.<br>**Parâm. entrada:** Fixos (semanal `9/21` + diário `9/21`). | **Regra:** `Tendência semanal == -1`.<br>**Parâm. saída/gestão:** Saída fixa na virada semanal; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **24** | **Fita de médias** (`fita_medias`) | C · Ativa | `#24 Fita de médias` *(EMAs 10, 20, 30, 40, 50, 60)* | **Regra:** 100% dos pares adjacentes alinhados para cima (`fita >= 0,999`).<br>**Parâm. entrada:** Fixos (EMAs `10–60`, limiar `1,0`). | **Regra:** Metade ou mais dos pares perde alinhamento (`fita < 0,5`).<br>**Parâm. saída/gestão:** Limiar fixo `0,5`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |

---

### 5.3 Rompimento (#25 a #39)

Estratégias que exploram expansões de preço após compressão de volatilidade, superação de resistências estruturais ou zonas institucionais de volume.

| Nº | Estratégia (`id`) · Arquétipo | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **25** | **Máxima de 52 semanas** (`maxima_52_semanas`) · *Sinal* | C · Ativa | `#86 Distância da máxima 52s`, `#45 ATR` | **Regra:** `Fech > Máxima dos 252 pregões anteriores` (`min_periods=120`).<br>**Parâm. entrada:** Janela fixa `252`. | **Regra:** Stop inicial e **trailing stop** ascendente de `stop_atr × ATR(14)` a partir do topo.<br>**Parâm. saída/gestão:** `stop_atr` (`float`, `3.0`, `1.5–6.0`, `0.5`); `max_posicoes` (`10`, `1–30`). | `stop_atr: [2.5, 3.0, 4.0]` |
| **26** | **Perto da máxima anual** (`perto_maxima_anual`) · *Mensal* | C · Ativa | `#86 Distância da máxima 52s` | **Regra:** No 1º pregão do mês, seleciona as `n_acoes` mais próximas da máxima de 252d dentro de `dist >= -distancia_max`.<br>**Parâm. entrada:** `distancia_max` (`float`, `0.05`, `0.02–0.20`, `0.01`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal com pesos iguais (`0,99 / n`).<br>**Parâm. saída/gestão:** Frequência fixa mensal; ranking por menor distância da máxima. | `distancia_max: [0.05, 0.10]`, `n_acoes: [10, 15]` |
| **27** | **Rompimento com volume** (`rompimento_com_volume`) · *Sinal* | B · Ativa | `#81 Canal de Donchian` (20), `#61 Volume relativo` (20) | **Regra:** `Fech > Máxima(20)` **E** `Volume relativo(20) >= vol_min`.<br>**Parâm. entrada:** `vol_min` (`float`, `1.5`, `1.1–3.0`, `0.1`); canal fixo `20`. | **Regra:** `Fech < Mínima(10)`.<br>**Parâm. saída/gestão:** Canal de saída fixo `10`; ranking por maior volume relativo; `max_posicoes` (`10`, `1–30`). | `vol_min: [1.3, 1.5, 2.0]` |
| **28** | **Squeeze liberado** (`squeeze_liberado`) · *Sinal* | B · Ativa | `#55 Squeeze` *(Bollinger + Keltner)*, `#02 EMA` (21) | **Regra:** Squeeze termina (`sq_t == 0` e `sq_{t-1} == 1`) **E** `Fech > EMA(21)`.<br>**Parâm. entrada:** Fixos (`20`, `EMA 21`). | **Regra:** `Fech < EMA(21)`.<br>**Parâm. saída/gestão:** Saída fixa abaixo da `EMA 21`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **29** | **Largura mínima de Bollinger** (`bollinger_largura_minima`) · *Sinal* | B · Ativa | `#53 Largura de Bollinger`, `#52 Bandas de Bollinger (%B)` | **Regra:** `Largura(20) <= 1,05 × mínima(120)` **E** `Fech > Banda superior(20, 2)`.<br>**Parâm. entrada:** Fixos (`20, 2`; mínima `120`). | **Regra:** `Fech < Média central (SMA 20)`.<br>**Parâm. saída/gestão:** Saída fixa na `SMA 20`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **30** | **NR7** (`nr7`) · *Sinal* | C · Ativa | `#90 Menor amplitude em 7 pregões (NR7)` | **Regra:** Véspera foi `NR7` **E** `Fech > Máxima da véspera`.<br>**Parâm. entrada:** Fixo (`7` pregões). | **Regra:** Stop fixo na **mínima do candle NR7** (`minima_{t-1}`) **OU** saída temporal após `max_dias`.<br>**Parâm. saída/gestão:** `max_dias` (`int`, `3`, `2–10`, `1`); `max_posicoes` (`10`, `1–30`). | `max_dias: [3, 5]` |
| **31** | **Inside bar** (`inside_bar`) · *Sinal* | B · Ativa | `#89 Padrões de candle (inside bar)`, `#02 EMA` (21) | **Regra:** Véspera foi `inside bar` **E** `Fech > Máxima da véspera` **E** `Fech > EMA(21)`.<br>**Parâm. entrada:** Filtro fixo `EMA(21)`. | **Regra:** Stop fixo na **mínima do inside bar** (`minima_{t-1}`) **OU** saída após `max_dias`.<br>**Parâm. saída/gestão:** `max_dias` (`int`, `5`, `2–15`, `1`); `max_posicoes` (`10`, `1–30`). | `max_dias: [3, 5, 8]` |
| **32** | **Canal de Keltner** (`canal_keltner`) · *Sinal* | B · Ativa | `#54 Canal de Keltner` (EMA 20, ATR 14, 1,5×) | **Regra:** `Fech > Banda superior de Keltner`.<br>**Parâm. entrada:** Fixos (`EMA 20`, `ATR 14`, `1,5×`). | **Regra:** `Fech < Linha central (EMA 20)`.<br>**Parâm. saída/gestão:** Saída fixa na `EMA 20`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **33** | **Rompimento de baixa volatilidade** (`rompimento_baixa_vol`) · *Sinal* | B · Ativa | `#48 Percentil da volatilidade` (20/252), `#81 Canal de Donchian` (20) | **Regra:** `Percentil vol(20 em 252d) < percentil_max` **E** `Fech > Máxima(20)`.<br>**Parâm. entrada:** `percentil_max` (`float`, `20.0`, `10.0–40.0`, `5.0`). | **Regra:** `Fech < Mínima(10)`.<br>**Parâm. saída/gestão:** Saída fixa na mínima de `10` pregões; `max_posicoes` (`10`, `1–30`). | `percentil_max: [15.0, 20.0, 30.0]` |
| **34** | **Gap de alta sustentado** (`gap_alta_sustentado`) · *Sinal* | C · Ativa | `#85 Gap de abertura em ATR`, `#45 ATR` (14) | **Regra:** `Gap de abertura > gap_min_atr × ATR(14)` **E** `Fech > Abertura`.<br>**Parâm. entrada:** `gap_min_atr` (`float`, `1.0`, `0.5–3.0`, `0.25`). | **Regra:** Fecha abaixo do fechamento anterior (`Fech < Fech_{t-1}`), stop fixo em `Fech_{t-1}` **OU** `max_dias` pregões.<br>**Parâm. saída/gestão:** `max_dias` (`int`, `10`, `3–20`, `1`); `max_posicoes` (`10`, `1–30`). | `gap_min_atr: [0.75, 1.0, 1.5]` |
| **35** | **Zona de alto volume** (`zona_alto_volume`) · *Sinal* | B · Ativa | `#87 Zona do candle de alto volume` (1,5×, 20d) | **Regra:** `Fech` cruza **acima** da máxima do último candle de alto volume (`>= 1,5x`).<br>**Parâm. entrada:** Fixos (`1,5x`, janela `20`). | **Regra:** `Fech` retorna abaixo dessa máxima (`Fech < hc_max`).<br>**Parâm. saída/gestão:** Saída fixa na perda da zona; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **36** | **Topo confirmado** (`topo_confirmado`) · *Sinal* | B · Ativa | `#83 Fundos e topos confirmados` (ordem 2) | **Regra:** `Fech` cruza acima do último topo confirmado (causal, ordem `2`).<br>**Parâm. entrada:** Ordem fixa `2`. | **Regra:** `Fech` perde o último fundo confirmado.<br>**Parâm. saída/gestão:** Saída fixa no último fundo confirmado; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **37** | **Canal linear** (`canal_linear`) · *Sinal* | B · Ativa | `#88 Canal linear` (20d, ±2σ) | **Regra:** Inclinação do canal linear `> 0` **E** `Fech > Topo do canal`.<br>**Parâm. entrada:** Janela fixa `20`. | **Regra:** `Fech < Linha central do canal`.<br>**Parâm. saída/gestão:** Saída fixa na linha central; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **38** | **Resistência de 20 com fluxo** (`resistencia_20_fluxo`) · *Sinal* | B · Ativa | `#84 Suporte e resistência` (20), `#64 Fluxo de Chaikin (CMF)` (20) | **Regra:** `Fech > Resistência(20)` **E** `CMF(20) > cmf_min`.<br>**Parâm. entrada:** `cmf_min` (`float`, `0.1`, `0.0–0.4`, `0.05`). | **Regra:** `CMF(20) < 0`.<br>**Parâm. saída/gestão:** Limiar de saída fixo `CMF < 0`; ranking por maior CMF; `max_posicoes` (`10`, `1–30`). | `cmf_min: [0.05, 0.1, 0.15]` |
| **39** | **Preço mais negociado** (`preco_mais_negociado`) · *Sinal* | B · Ativa | `#69 Perfil de volume (POC)` (60d) | **Regra:** `Fech` cruza acima do POC de `60` pregões.<br>**Parâm. entrada:** Janela fixa `60`. | **Regra:** `Fech < POC`.<br>**Parâm. saída/gestão:** Saída fixa abaixo do POC; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |

---

### 5.4 Reversão à média (#40 a #57)

Estratégias contrárias de curto prazo que compram recuos exagerados (sobrevenda) preferencialmente dentro de tendência primária de alta (`Fech > SMA 200` ou `EMA 50`), encerrando no repique. Todas usam o arquétipo **`EstrategiaSinal`**.

| Nº | Estratégia (`id`) | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **40** | **RSI 2** (`reversao_media`) | Pronta · Ativa | `#25 RSI`, `#01 SMA` | **Regra:** `Fech > SMA(longa)` **E** `RSI(n_rsi) < entrada`. *(Regra cruzada: `saida > entrada`)*.<br>**Parâm. entrada:** `n_rsi` (`int`, `2`, `2–14`, `1`); `entrada` (`float`, `10.0`, `1.0–40.0`, `1.0`); `longa` (`int`, `200`, `50–300`, `10`). | **Regra:** `RSI(n_rsi) > saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `60.0`, `40.0–95.0`, `5.0`); ranking por menor RSI; `max_posicoes` (`10`, `1–30`). | `entrada: [5.0, 10.0, 15.0]`, `saida: [55.0, 70.0]` |
| **41** | **RSI 2 acumulado** (`rsi_2_acumulado`) | B · Ativa | `#25 RSI` (2), `#01 SMA` (200) | **Regra:** `(RSI2_t + RSI2_{t-1}) < soma_entrada` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `soma_entrada` (`float`, `15.0`, `5.0–40.0`, `2.5`); `RSI 2` e `SMA 200` fixos. | **Regra:** `RSI(2) > saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `65.0`, `50.0–90.0`, `5.0`); ranking por menor soma; `max_posicoes` (`10`, `1–30`). | `soma_entrada: [10.0, 15.0, 20.0]` |
| **42** | **RSI 14 sobrevendido** (`rsi_14_sobrevendido`) | B · Ativa | `#25 RSI` (14), `#01 SMA` (200) | **Regra:** `RSI(14) < entrada` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `entrada` (`float`, `30.0`, `15.0–40.0`, `2.5`); `RSI 14` e `SMA 200` fixos. | **Regra:** `RSI(14) > saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `50.0`, `45.0–80.0`, `5.0`); ranking por menor RSI 14; `max_posicoes` (`10`, `1–30`). | `entrada: [25.0, 30.0, 35.0]` |
| **43** | **Banda inferior de Bollinger** (`bollinger_inferior`) | B · Ativa | `#52 Bandas de Bollinger (%B)`, `#01 SMA` (200) | **Regra:** `Bollinger %B(20, 2) < 0` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** Fixos (`20, 2`; `%B < 0`; `SMA 200`). | **Regra:** `Fech >= Média central (SMA 20)`.<br>**Parâm. saída/gestão:** Saída fixa na `SMA 20`; ranking por menor `%B`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **44** | **IBS baixo** (`ibs_baixo`) | C · Ativa | `#42 IBS`, `#01 SMA` (200) | **Regra:** `IBS < entrada` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `entrada` (`float`, `0.2`, `0.05–0.35`, `0.05`); `SMA 200` fixo. | **Regra:** `IBS > saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `0.8`, `0.6–0.95`, `0.05`); ranking por menor IBS; `max_posicoes` (`10`, `1–30`). | `entrada: [0.15, 0.2, 0.25]` |
| **45** | **Connors RSI** (`connors_rsi`) | C · Ativa | `#41 Connors RSI` (3, 2, 100), `#01 SMA` (200) | **Regra:** `CRSI < entrada` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `entrada` (`float`, `10.0`, `5.0–25.0`, `2.5`); `CRSI(3,2,100)` e `SMA 200` fixos. | **Regra:** `CRSI > saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `70.0`, `55.0–90.0`, `5.0`); ranking por menor CRSI; `max_posicoes` (`10`, `1–30`). | `entrada: [10.0, 15.0]` |
| **46** | **Três quedas seguidas** (`tres_quedas_seguidas`) | B · Ativa | `#01 SMA` (200) | **Regra:** `C_t < C_{t-1} < C_{t-2} < C_{t-3}` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** Fixos (`3` quedas, `SMA 200`). | **Regra:** 1º fechamento em alta (`C_t > C_{t-1}`).<br>**Parâm. saída/gestão:** Saída fixa no 1º dia positivo; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **47** | **Estocástico** (`estocastico`) | B · Ativa | `#26 Estocástico` (14, 3), `#02 EMA` (50) | **Regra:** `%K < 20` **E** `%K` cruza acima de `%D` **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** Fixos (`14, 3`; `< 20`; `EMA 50`). | **Regra:** `%K > 80`.<br>**Parâm. saída/gestão:** Limiar fixo `%K > 80`; ranking por menor `%K`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **48** | **Williams %R** (`williams_r`) | B · Ativa | `#28 Williams %R` (14), `#01 SMA` (200) | **Regra:** `Williams %R(14) < -90` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** Fixos (`14`; `< -90`; `SMA 200`). | **Regra:** `Williams %R > -30`.<br>**Parâm. saída/gestão:** Limiar fixo `> -30`; ranking por menor `%R`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **49** | **CCI** (`cci`) | B · Ativa | `#29 CCI` (20) | **Regra:** `CCI(20)` cruza acima de `-100`.<br>**Parâm. entrada:** Fixos (`20`; `-100`). | **Regra:** `CCI(20) > +100`.<br>**Parâm. saída/gestão:** Limiar fixo `+100`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **50** | **Distância da média** (`distancia_media_atr`) | B · Ativa | `#22 Distância da média em ATR` *(EMA 21, ATR 14)*, `#01 SMA` (200) | **Regra:** `(Fech - EMA 21) / ATR(14) < -atrs` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `atrs` (`float`, `2.0`, `1.0–4.0`, `0.25`). | **Regra:** `Fech >= EMA(21)`.<br>**Parâm. saída/gestão:** Saída fixa no retorno à `EMA 21`; ranking por maior distância negativa; `max_posicoes` (`10`, `1–30`). | `atrs: [1.5, 2.0, 2.5]` |
| **51** | **MFI sobrevendido** (`mfi_sobrevendido`) | B · Ativa | `#66 Money Flow Index (MFI)` (14), `#01 SMA` (200) | **Regra:** `MFI(14) < 20` **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** Fixos (`14`; `< 20`; `SMA 200`). | **Regra:** `MFI(14) > 50`.<br>**Parâm. saída/gestão:** Limiar fixo `> 50`; ranking por menor MFI; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **52** | **Desvio do VWAP** (`desvio_vwap`) | B · Ativa | `#67 VWAP móvel` (20), `#45 ATR` (14) | **Regra:** `Fech < VWAP(20) - atrs × ATR(14)`.<br>**Parâm. entrada:** `atrs` (`float`, `2.0`, `1.0–4.0`, `0.25`); `VWAP 20` e `ATR 14` fixos. | **Regra:** `Fech >= VWAP(20)`.<br>**Parâm. saída/gestão:** Saída fixa no retorno ao `VWAP(20)`; ranking por maior desvio `(VWAP - Fech)/ATR`; `max_posicoes` (`10`, `1–30`). | `atrs: [1.5, 2.0, 2.5]` |
| **53** | **Recuo à EMA 21** (`recuo_ema_21`) | B · Ativa | `#02 EMA` (21 e 50) | **Regra:** `EMA(21) > EMA(50)` **E** `Mínima <= EMA(21)` **E** `Fech > EMA(21)`.<br>**Parâm. entrada:** Fixos (`21`, `50`). | **Regra:** `Fech < EMA(50)`.<br>**Parâm. saída/gestão:** Saída fixa abaixo da `EMA 50`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **54** | **Suporte de 20** (`suporte_20`) | C · Ativa | `#84 Suporte e resistência` (20), `#42 IBS` | **Regra:** `Mínima <= 1,01 × Suporte(20)` **E** `Fech > Suporte(20)` **E** `IBS > 0,5`.<br>**Parâm. entrada:** Fixos (`20d`; tolerância `1%`; `IBS > 0,5`). | **Regra:** `Fech >= Resistência(20)` **OU** `Fech < Suporte(20)`.<br>**Parâm. saída/gestão:** Alvo na resistência ou perda do suporte; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **55** | **Gap de baixa** (`gap_baixa`) | D · Ativa | `#85 Gap de abertura em ATR`, `#45 ATR` (14), `#01 SMA` (200) | **Regra:** `Gap < -gap_min_atr × ATR(14)` **E** sem evento corporativo na data ex **E** `Fech > SMA(200)`.<br>**Parâm. entrada:** `gap_min_atr` (`float`, `1.0`, `0.5–3.0`, `0.25`). | **Regra:** Fecha acima da véspera (`Fech >= Fech_{t-1}`) **OU** saída temporal após `max_dias`.<br>**Parâm. saída/gestão:** `max_dias` (`int`, `5`, `2–15`, `1`); `max_posicoes` (`10`, `1–30`). | `gap_min_atr: [0.75, 1.0, 1.5]` |
| **56** | **Mercado lateral** (`mercado_lateral`) | B · Ativa | `#21 Choppiness` (14), `#52 Bandas de Bollinger (%B)` (20, 2) | **Regra:** `Choppiness(14) > 61` **E** `Bollinger %B < 0,1`.<br>**Parâm. entrada:** Fixos (`Chop > 61`, `%B < 0,1`). | **Regra:** `Bollinger %B > 0,8`.<br>**Parâm. saída/gestão:** Limiar fixo `%B > 0,8`; ranking por menor `%B`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **57** | **Fisher** (`fisher`) | C · Ativa | `#40 Transformada de Fisher` (10) | **Regra:** `Fisher(10) < -1,5` **E** vira para cima (`F_t > F_{t-1}` e `F_{t-1} <= F_{t-2}`).<br>**Parâm. entrada:** Fixos (`10`; `< -1,5`). | **Regra:** `Fisher` vira para baixo (`F_t < F_{t-1}` e `F_{t-1} >= F_{t-2}`).<br>**Parâm. saída/gestão:** Saída fixa na reversão do Fisher; ranking por menor Fisher; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |

---

### 5.5 Momentum entre ações (#58 a #71)

Estratégias *cross-sectional* e de força relativa que ranqueiam periodicamente o universo líquido de ações da B3 para concentrar capital nos líderes de retorno (ou reversão mensal em `#67`).

| Nº | Estratégia (`id`) · Arquétipo | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **58** | **Momentum 12-1** (`momentum`) · *Mensal* | Pronta · Ativa | `#32 Retorno 12-1`, `#80 Giro financeiro mediano` | **Regra:** Seleciona mensalmente até `n_acoes` ações com maior retorno positivo em `janela` pregões pulando os últimos `pular` pregões. *(Regra cruzada: `pular < janela`)*.<br>**Parâm. entrada:** `janela` (`int`, `252`, `60–300`, `21`); `pular` (`int`, `21`, `0–63`, `1`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal (peso `1 / n_acoes`; sem candidatas positivas, fica em CDI).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `janela: [126, 252]`, `n_acoes: [5, 10, 15]` |
| **59** | **Momentum de 6 meses** (`momentum_6m`) · *Mensal* | C · Ativa | `#33 Retorno de 6 meses`, `#80 Giro financeiro mediano` | **Regra:** Seleciona mensalmente até `n_acoes` ações líquidas com maior retorno positivo em `janela` pregões.<br>**Parâm. entrada:** `janela` (`int`, `126`, `63–189`, `21`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `janela: [105, 126, 147]`, `n_acoes: [10, 15]` |
| **60** | **Momentum ajustado ao risco** (`momentum_ajustado_risco`) · *Mensal* | B · Ativa | `#32 Retorno 12-1`, `#47 Volatilidade histórica` (60d) | **Regra:** Seleciona mensalmente as `n_acoes` ações com maior razão positiva `Retorno(12-1) / Volatilidade(60)`.<br>**Parâm. entrada:** `n_acoes` (`10`, `1–30`); janelas fixas `252/21` e `60`. | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [5, 10, 15]` |
| **61** | **Momentum consistente** (`momentum_consistente`) · *Mensal* | C · Ativa | `#18 Inclinação regressão linear` (60), `#19 R² regressão linear` (60) | **Regra:** Seleciona mensalmente as `n_acoes` ações com maior produto positivo `Inclinação(60) × R²(60)`.<br>**Parâm. entrada:** `n_acoes` (`10`, `1–30`); janela fixa `60`. | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [5, 10, 15]` |
| **62** | **Momentum absoluto e relativo** (`momentum_absoluto_relativo`) · *Mensal* | B · Ativa | `#32 Retorno 12-1` *(+ CDI 252d)* | **Regra:** *Dual momentum*: seleciona mensalmente até `n_acoes` ações de maior retorno `12-1` acima do **CDI acumulado de 252d**.<br>**Parâm. entrada:** `n_acoes` (`10`, `1–30`); piso dinâmico = CDI 252d. | **Regra:** Rebalanceamento mensal (se nenhuma ação superar o CDI, fica 100% em CDI).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [5, 10, 15]` |
| **63** | **Força relativa** (`forca_relativa`) · *Sinal* | C · Ativa | `#95 Força relativa contra índice B3` (60d) | **Regra:** `Força relativa 60d > 0` **E** percentil transversal `>= 0,85` (top 15%).<br>**Parâm. entrada:** Fixos (`60d`, percentil `>= 0,85`). | **Regra:** Percentil transversal cai abaixo de `0,75` (deixa o quartil superior).<br>**Parâm. saída/gestão:** Limiar fixo `< 0,75`; ranking por maior RS; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **64** | **Força relativa em nova máxima** (`forca_relativa_maxima`) · *Sinal* | C · Ativa | `#95 Força relativa contra índice B3`, `#01 SMA` (20 da razão) | **Regra:** Razão `Ativo / Índice B3` supera a máxima dos `60` pregões anteriores.<br>**Parâm. entrada:** Janela fixa `60`. | **Regra:** Razão perde sua própria `SMA(20)`.<br>**Parâm. saída/gestão:** Saída fixa `< SMA 20` da razão; ranking por `razão / SMA20`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **65** | **Momentum com baixa volatilidade** (`momentum_baixa_vol`) · *Mensal* | B · Ativa | `#32 Retorno 12-1`, `#47 Volatilidade histórica` (60d) | **Regra:** Filtra a metade menos volátil (`Vol 60 <= mediana`) e escolhe as `n_acoes` de maior retorno `12-1` positivo.<br>**Parâm. entrada:** `n_acoes` (`10`, `1–30`); filtro fixo `<= mediana Vol 60`. | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [5, 10, 15]` |
| **66** | **Momentum sem o índice** (`momentum_sem_indice`) · *Mensal* | C · Ativa | `#96 Beta contra índice B3`, `#97 Volatilidade idiossincrática`, `#32 Retorno 12-1` | **Regra:** Seleciona as `n_acoes` ações com maior retorno residual positivo ($\text{Ret}_{12\text{-}1} - \beta_{252} \cdot \text{Ret}_{\text{índice}, 12\text{-}1}$).<br>**Parâm. entrada:** `n_acoes` (`10`, `1–30`); beta fixo `252d`. | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [5, 10, 15]` |
| **67** | **Reversão de 1 mês** (`reversao_1_mes`) · *Mensal* | B · Ativa | `#31 Taxa de variação (ROC)`, `#80 Giro financeiro mediano` | **Regra:** Contrarian mensal: compra as `n_acoes` ações líquidas com **maiores quedas negativas** em `janela` pregões.<br>**Parâm. entrada:** `janela` (`int`, `21`, `10–42`, `5`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal (`1 / n_acoes`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `janela: [15, 21]`, `n_acoes: [10, 15]` |
| **68** | **Rotação de setores** (`rotacao_setores`) · *Mensal* | D · Ativa | `#33 Retorno de 6 meses` *(+ mapa `SETORES_B3`)* | **Regra:** Seleciona os `n_setores` setores B3 com maior retorno médio positivo em 6M (`126d`) e compra as top 3 ações de cada.<br>**Parâm. entrada:** `n_setores` (`int`, `3`, `1–6`, `1`). | **Regra:** Rebalanceamento mensal com pesos iguais (`0,99 / n`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_setores: [2, 3, 4]` |
| **69** | **Líder do setor** (`lider_setor`) · *Mensal* | D · Ativa | `#33 Retorno de 6 meses`, `#95 Força relativa contra índice B3` *(+ mapa `SETORES_B3`)* | **Regra:** Para cada setor B3 com média 6M `> 0`, escolhe a melhor ação do setor (retorno 6M `> 0`).<br>**Parâm. entrada:** Fixos (`126d`, 1 líder por setor positivo). | **Regra:** Rebalanceamento mensal com pesos iguais (`0,99 / n`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `{}` |
| **70** | **Curva de Coppock** (`curva_coppock`) · *Sinal* | C · Ativa | `#37 Curva de Coppock` | **Regra:** `Coppock < 0` **E** vira para cima (`CP_t > CP_{t-1}` e `CP_{t-1} <= CP_{t-2}`).<br>**Parâm. entrada:** Fixos (`ROC 231 + ROC 294`, `WMA 63`; `< 0`). | **Regra:** `Coppock` vira para baixo (`CP_t < CP_{t-1}`).<br>**Parâm. saída/gestão:** Saída fixa na queda do Coppock; ranking por menor Coppock; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **71** | **Momentum com freio** (`momentum_com_freio`) · *Mensal* | B · Ativa | `#32 Retorno 12-1`, `#91 Amplitude de mercado (% > MM200)` | **Regra:** Executa Momentum 12-1 mensal **apenas se** `Amplitude MM200 > amplitude_min`.<br>**Parâm. entrada:** `amplitude_min` (`float`, `0.4`, `0.2–0.7`, `0.05`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal; se amplitude `<= amplitude_min`, zera e fica 100% em CDI.<br>**Parâm. saída/gestão:** Freio de regime via `amplitude_min`. | `amplitude_min: [0.35, 0.40, 0.50]` |

---

### 5.6 Volume e fluxo (#72 a #83)

Estratégias orientadas a acumulação institucional, pressão compradora, anomalias de fluxo financeiro e confirmação de volume. Todas as 11 ativas usam o arquétipo **`EstrategiaSinal`**.

| Nº | Estratégia (`id`) | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **72** | **OBV antes do preço** (`obv_antes_preco`) | B · Ativa | `#62 On-Balance Volume (OBV)` *(+ SMA 20 do OBV)* | **Regra:** `OBV > máxima(60)` **E** `Fech <= máxima(60)` (acumulação antecipada).<br>**Parâm. entrada:** Janela fixa `60`. | **Regra:** `OBV < SMA(OBV, 20)`.<br>**Parâm. saída/gestão:** Saída fixa abaixo da `SMA 20` do OBV; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **73** | **CMF persistente** (`cmf_persistente`) | B · Ativa | `#64 Fluxo de Chaikin (CMF)` (20), `#02 EMA` (50) | **Regra:** `CMF(20) > 0,1` por **5 pregões seguidos** **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** Fixos (`CMF > 0,1` por `5d`; `EMA 50`). | **Regra:** `CMF(20) < 0`.<br>**Parâm. saída/gestão:** Saída fixa `CMF < 0`; ranking por maior CMF; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **74** | **Fluxo fora do normal** (`fluxo_fora_normal`) | B · Ativa | `#65 Z-score do CMF` (20, 21) | **Regra:** `Z-score do CMF > z_min`.<br>**Parâm. entrada:** `z_min` (`float`, `2.0`, `1.0–3.5`, `0.25`). | **Regra:** `Z-score do CMF < 0`.<br>**Parâm. saída/gestão:** Saída fixa `Z < 0`; ranking por maior Z-score; `max_posicoes` (`10`, `1–30`). | `z_min: [1.5, 2.0, 2.5]` |
| **75** | **Persistência compradora** (`persistencia_compradora`) | B · Ativa | `#76 Persistência de fluxo`, `#67 VWAP móvel` (20) | **Regra:** `Persistência >= 3` (3 pregões consecutivos com `CLV > 0,3`) **E** `Fech > VWAP(20)`.<br>**Parâm. entrada:** Fixos (`>= 3d`; `VWAP 20`). | **Regra:** `Fech < VWAP(20)`.<br>**Parâm. saída/gestão:** Saída fixa abaixo do `VWAP 20`; ranking por maior persistência; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **76** | **Divergência de acumulação** (`divergencia_acumulacao`) | B · Ativa | `#63 Linha de acumulação/distribuição`, `#45 ATR` (14) *(+ `#81 Canal de Donchian` 20 na saída)* | **Regra:** `Linha A/D_t > Linha A/D_{t-20}` **E** `Fech_t < Fech_{t-20}`.<br>**Parâm. entrada:** Janela fixa `20`. | **Regra:** `Fech > Máxima(20)` **OU** stop inicial `3 ATR(14)`.<br>**Parâm. saída/gestão:** Alvo fixo na máxima `20d` e stop fixo `3 ATR`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **77** | **Clímax de venda** (`climax_venda`) | C · Ativa | `#61 Volume relativo` (20), `#45 ATR` (14), `#42 IBS` | **Regra:** `(Fech_{t-1} - Fech_t) > 2 × ATR(14)` **E** `Vol. Relativo >= 3,0x` **E** `IBS > 0,5`.<br>**Parâm. entrada:** Fixos (`> 2 ATR`, `>= 3x`, `IBS > 0,5`). | **Regra:** Stop fixo na **mínima do dia do clímax** (`L_t`) **OU** saída temporal após `10` pregões.<br>**Parâm. saída/gestão:** Horizonte fixo `10d` + stop na mínima; ranking por maior volume relativo; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **78** | **Retomada do VWAP** (`retomada_vwap`) | B · Ativa | `#67 VWAP móvel` (20), `#61 Volume relativo` (20) | **Regra:** `Fech` cruza acima do `VWAP(20)` **E** `Vol. Relativo >= 1,5x`.<br>**Parâm. entrada:** Fixos (`VWAP 20`, `Vol >= 1,5x`). | **Regra:** `Fech < VWAP(20)`.<br>**Parâm. saída/gestão:** Saída fixa abaixo do `VWAP 20`; ranking por maior volume relativo; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **79** | **VWAP desde o balanço** (`vwap_balanco`) | D · **Indisponível** | `#68 VWAP ancorado` | **Regra prevista:** Compra acima do VWAP ancorado na data do último balanço trimestral.<br>**Motivo indisponível:** Requer calendário histórico oficial de divulgação de balanços (ITR/DFP CVM). | **Regra prevista:** Sai ao perder o VWAP ancorado.<br>**Parâm. saída/gestão:** *(Sem parâmetros ativos)*. | `{}` |
| **80** | **Force Index** (`force_index`) | C · Ativa | `#70 Force Index` (13), `#02 EMA` (50) | **Regra:** `Force Index(13)` cruza acima de `0` **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** Fixos (`13`, `0`, `EMA 50`). | **Regra:** `Force Index(13)` cruza abaixo de `0`.<br>**Parâm. saída/gestão:** Saída fixa no cruzamento `< 0`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **81** | **Oscilador de Chaikin** (`oscilador_chaikin`) | C · Ativa | `#75 Oscilador de Chaikin` (3, 10), `#02 EMA` (50) | **Regra:** `Oscilador de Chaikin` cruza acima de `0` **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** Fixos (`3, 10`, `0`, `EMA 50`). | **Regra:** `Oscilador de Chaikin` cruza abaixo de `0`.<br>**Parâm. saída/gestão:** Saída fixa no cruzamento `< 0`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **82** | **Volume seco no recuo** (`volume_seco_recuo`) | B · Ativa | `#61 Volume relativo` (20), `#02 EMA` (50), `#45 ATR` (14) *(+ `#81 Canal de Donchian` 10 na saída)* | **Regra:** 3 pregões seguidos em queda **E** `Vol. Relativo < 0,7x` nos 3 dias **E** `Fech > EMA(50)`.<br>**Parâm. entrada:** Fixos (`3d`, `< 0,7x`, `EMA 50`). | **Regra:** `Fech > Máxima(10)` **OU** stop inicial `2 ATR(14)`.<br>**Parâm. saída/gestão:** Alvo fixo na máxima `10d` e stop fixo `2 ATR`; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **83** | **Valor por negócio crescente** (`valor_por_negocio`) | C · Ativa | `#79 Valor médio por negócio` (20), `#02 EMA` (21) | **Regra:** `Valor/negócio >= 1,5x` **E** dia em alta (`C_t > C_{t-1}`) **E** `Fech > EMA(21)`.<br>**Parâm. entrada:** Fixos (`>= 1,5x`, `EMA 21`). | **Regra:** `Valor/negócio < 1,0x`.<br>**Parâm. saída/gestão:** Saída fixa `< 1,0x`; ranking por maior valor/negócio; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |

---

### 5.7 Regime e volatilidade (#84 a #92)

Estratégias de alocação tática e controle de risco que modulam exposição à bolsa vs. CDI conforme regime de mercado, amplitude, volatilidade ou correlação sistêmica.

| Nº | Estratégia (`id`) · Arquétipo | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **84** | **Índice de ações com média de 200** (`bova11_media_200`) · *Índice (top 10 ações)* | C · Ativa | `#99 Regime do índice (MM200)` | **Regra:** Aloca `99%` nas 10 ações mais líquidas quando o índice interno de ações está `> SMA(media)`.<br>**Parâm. entrada:** `media` (`int`, `200`, `50–300`, `10`). | **Regra:** Zera (`0%`, 100% em CDI) quando o índice fecha `< SMA(media)`.<br>**Parâm. saída/gestão:** Mesma `media`; cesta fixa de `10` ações líquidas. | `media: [150, 200, 250]` |
| **85** | **Amplitude de mercado** (`amplitude_mercado_regime`) · *Índice (top 10 ações)* | B · Ativa | `#91 Amplitude de mercado (% > MM200)` | **Regra:** Aloca `99%` nas 10 ações mais líquidas quando `% ações > SMA 200` excede `entrada`. *(Regra cruzada: `saida < entrada`)*.<br>**Parâm. entrada:** `entrada` (`float`, `0.50`, `0.35–0.75`, `0.05`). | **Regra:** Zera para CDI quando amplitude cai abaixo de `saida`.<br>**Parâm. saída/gestão:** `saida` (`float`, `0.40`, `0.20–0.60`, `0.05`). | `entrada: [0.45, 0.50, 0.55]` |
| **86** | **Impulso de amplitude** (`impulso_amplitude`) · *Índice (top 10 ações)* | C · Ativa | `#94 Oscilador de McClellan` (19, 39) | **Regra:** Aloca `99%` quando `McClellan` sai de sobrevendido (`prev < -30` e `cur > prev`).<br>**Parâm. entrada:** Fixos (`< -30` virando para cima). | **Regra:** Zera para CDI quando `McClellan` cruza `0` para baixo.<br>**Parâm. saída/gestão:** Limiar fixo `0`. | `{}` |
| **87** | **Novas máximas e mínimas** (`novas_maximas_minimas`) · *Índice (top 10 ações)* | C · Ativa | `#93 Novas máximas menos mínimas` (252) | **Regra:** Aloca `99%` quando o saldo `NH - NL` permanece positivo por `dias` pregões consecutivos.<br>**Parâm. entrada:** `dias` (`int`, `10`, `3–20`, `1`). | **Regra:** Zera para CDI após `dias` pregões consecutivos de saldo negativo.<br>**Parâm. saída/gestão:** Mesmo parâmetro `dias`. | `dias: [5, 10, 15]` |
| **88** | **Alvo de volatilidade** (`alvo_volatilidade`) · *Índice (top 10 ações)* | B · Ativa | `#47 Volatilidade histórica` (do índice B3) | **Regra:** Define peso semanal `min(0,99, vol_alvo / Vol_índice(janela_vol))` na cesta das 10 ações mais líquidas.<br>**Parâm. entrada:** `vol_alvo` (`float`, `0.12`, `0.05–0.30`, `0.02`); `janela_vol` (`int`, `20`, `10–60`, `5`). | **Regra:** Reajuste semanal (excedente fica em CDI; só rebalanceia se `Δpeso >= 0,03`).<br>**Parâm. saída/gestão:** Frequência fixa semanal. | `vol_alvo: [0.10, 0.12, 0.15]` |
| **89** | **Paridade de risco** (`paridade_risco`) · *Mensal* | B · Ativa | `#47 Volatilidade histórica`, `#80 Giro financeiro mediano` | **Regra:** Seleciona mensalmente as top `n_acoes` líquidas com peso proporcional a `1 / Volatilidade(janela_vol)`.<br>**Parâm. entrada:** `n_acoes` (`int`, `20`, `5–40`, `5`); `janela_vol` (`int`, `20`, `10–60`, `5`). | **Regra:** Rebalanceamento mensal (soma normalizada `0,99`).<br>**Parâm. saída/gestão:** Frequência fixa mensal. | `n_acoes: [15, 20, 30]` |
| **90** | **Troca por regime** (`troca_regime`) · *TrocaRegime* | B · Ativa | `#11 ADX` (14), `#81 Canal de Donchian` (20/10), `#25 RSI` (2) *(+ `#01 SMA` 200)* | **Regra:** Se `ADX > adx_tendencia` entra por **Tendência** (`Fech > Donchian 20` e `> SMA 200`); se `ADX < adx_reversao` entra por **Reversão** (`RSI 2 < 10` e `> SMA 200`). *(Regra cruzada: `adx_reversao < adx_tendencia`)*.<br>**Parâm. entrada:** `adx_tendencia` (`float`, `25.0`, `20.0–35.0`, `2.5`); `adx_reversao` (`float`, `20.0`, `10.0–25.0`, `2.5`). | **Regra:** Saída coerente com o modo de entrada do trade: `Fech < Mínima(10)` (se tendência) ou `RSI 2 > 60` (se reversão).<br>**Parâm. saída/gestão:** Saídas fixas por modo; `max_posicoes` (`10`, `1–30`). | `adx_tendencia: [22.0, 25.0, 28.0]` |
| **91** | **Volatilidade em queda** (`volatilidade_em_queda`) · *Sinal* | C · Ativa | `#57 Razão de volatilidade` (10/60), `#01 SMA` (50) | **Regra:** `Razão Vol(10/60) < 0,8` **E** `Fech > SMA(50)`.<br>**Parâm. entrada:** Fixos (`< 0,8`, `SMA 50`). | **Regra:** `Razão Vol(10/60) > 1,2`.<br>**Parâm. saída/gestão:** Limiar fixo `> 1,2`; ranking por menor razão de volatilidade; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **92** | **Correlação baixa** (`correlacao_baixa`) · *Mensal* | C · Ativa | `#98 Correlação média entre ações` (60), `#32 Retorno 12-1` | **Regra:** Executa Momentum 12-1 mensal **apenas se** `Correlação média(60) <= corr_max`.<br>**Parâm. entrada:** `corr_max` (`float`, `0.50`, `0.25–0.80`, `0.05`); `n_acoes` (`10`, `1–30`). | **Regra:** Rebalanceamento mensal; se `corr > corr_max`, zera e fica 100% em CDI.<br>**Parâm. saída/gestão:** Freio sistêmico via `corr_max`. | `corr_max: [0.40, 0.50, 0.60]` |

---

### 5.8 Calendário, eventos e combinações (#93 a #100)

Estratégias baseadas em sazonalidade de calendário, eventos corporativos/balanços, fundamentos e modelos combinados (*ensemble* de famílias e carteira multi-estratégia).

| Nº | Estratégia (`id`) · Arquétipo | Fase / Status | Indicadores Inclusos | Regra & Parâmetros de Entrada | Regra & Parâmetros de Saída / Gestão | Grade Walk-Forward |
|---:|---|---|---|---|---|---|
| **93** | **Virada do mês** (`virada_mes`) · *Índice (top 10 ações)* | B · Ativa | Nenhum (calendário puro, 100% causal) | **Regra:** Aloca `99%` nas 10 ações mais líquidas no último dia útil do mês.<br>**Parâm. entrada:** Fixo (último dia útil do mês). | **Regra:** Encerra no `dia_saida`-ésimo pregão do mês seguinte e retorna para CDI.<br>**Parâm. saída/gestão:** `dia_saida` (`int`, `4`, `2–10`, `1`). | `dia_saida: [3, 4, 5]` |
| **94** | **Antes de data ex** (`antes_data_ex`) | D · **Indisponível** | Nenhum (calendário de anúncio) | **Regra prevista:** Compra 10 pregões antes de provento já anunciado.<br>**Motivo indisponível:** Requer histórico oficial de datas de **ANÚNCIO** de proventos (yfinance fornece apenas data ex). | **Regra prevista:** Sai na véspera da data ex.<br>**Parâm. saída/gestão:** *(Sem parâmetros ativos)*. | `{}` |
| **95** | **Após o balanço** (`apos_balanco`) | D · **Indisponível** | `#45 ATR` | **Regra prevista:** *Post-earnings drift*: sobe `> 1 ATR` no pregão após divulgação do balanço.<br>**Motivo indisponível:** Requer calendário histórico oficial de divulgação de balanços trimestrais (CVM). | **Regra prevista:** Sai após 40 pregões ou na mínima do dia.<br>**Parâm. saída/gestão:** *(Sem parâmetros ativos)*. | `{}` |
| **96** | **Dividendos com qualidade** (`dividendos_qualidade`) | D · **Indisponível** | Nenhum (fundamentos CVM) | **Regra prevista:** Seleciona trimestralmente maiores *dividend yields* passados com lucro líquido positivo.<br>**Motivo indisponível:** Requer série histórica de demonstrações financeiras / lucro líquido (DFP/ITR CVM). | **Regra prevista:** Rebalanceamento trimestral.<br>**Parâm. saída/gestão:** *(Sem parâmetros ativos)*. | `{}` |
| **97** | **Valor com momentum** (`valor_com_momentum`) | D · **Indisponível** | `#32 Retorno 12-1` *(+ P/L e P/VP CVM)* | **Regra prevista:** Seleciona trimestralmente ações baratas (P/L e P/VP) combinadas com Momentum 12-1.<br>**Motivo indisponível:** Requer série histórica de lucro líquido e patrimônio líquido (DFP/ITR CVM). | **Regra prevista:** Rebalanceamento trimestral.<br>**Parâm. saída/gestão:** *(Sem parâmetros ativos)*. | `{}` |
| **98** | **Score atual do projeto** (`score_projeto_acoes`) · *Sinal* | D · Ativa | `#45 ATR` (stop) + `#02 EMA` (9, 21), `#01 SMA` (200), `#08 MACD`, `#25 RSI` (14), `#26 Estocástico` (14, 3), `#64 CMF` (20), `#61 Volume relativo` (20) | **Regra:** Soma até **8 pontos** de confluência (1 pt cada: `C>EMA21`, `EMA9>EMA21`, `C>SMA200`, `Hist MACD>0`, `40<RSI14<70`, `%K<75`, `CMF>0`, `Vol>=1,2x`); entra se `score >= score_min`.<br>**Parâm. entrada:** `score_min` (`int`, `6`, `4–8`, `1`). | **Regra:** Stop inicial fixo de `3 ATR(14)` **OU** saída temporal após `max_dias`.<br>**Parâm. saída/gestão:** `max_dias` (`int`, `15`, `5–30`, `5`); ranking por maior score; `max_posicoes` (`10`, `1–30`). | `score_min: [5, 6, 7]` |
| **99** | **Votação de famílias** (`votacao_familias`) · *Sinal* | C · Ativa | `#01 SMA` (200), `#33 Retorno de 6 meses`, `#64 Fluxo de Chaikin (CMF)` (20), `#99 Regime do índice (MM200)` | **Regra:** Soma **4 votos** (1 por família: `C>SMA200`, `Ret 6M>0`, `CMF>0`, `Índice>SMA200`); entra com `>= 3` votos.<br>**Parâm. entrada:** Limiar fixo `>= 3 de 4` votos. | **Regra:** Encerra quando total de votos cai para `< 2`.<br>**Parâm. saída/gestão:** Limiar fixo `< 2` votos; ranking por maior nº de votos; `max_posicoes` (`10`, `1–30`). | `max_posicoes: [8, 10, 15]` |
| **100** | **Carteira de estratégias** (`carteira_estrategias`) · *CarteiraRisco* | D · Ativa | `#47 Volatilidade histórica` *(+ indicadores das sub-estratégias `#05`, `#40`, `#58`, `#88`)* | **Regra:** Combina 4 sub-estratégias descorrelacionadas (`#05 Donchian 20/10`, `#40 RSI 2`, `#58 Momentum 12-1`, `#88 Alvo de Vol 12%`) seguindo os sinais individuais de cada uma.<br>**Parâm. entrada:** Parâmetros padrão de cada sub-estratégia. | **Regra:** Rebalanceamento mensal da alocação entre as 4 sub-estratégias proporcional a `1 / σ(janela_vol)` dos retornos sombra (mín. 20 pregões).<br>**Parâm. saída/gestão:** `janela_vol` (`int`, `60`, `20–120`, `20`). | `janela_vol: [40, 60, 90]` |

---

## 6. Parâmetros Globais de Execução, Custos e Contratos de API

### 6.1 Parâmetros Gerais da Simulação (`POST /laboratorio/execucoes`)

| Parâmetro | Tipo | Padrão | Faixa / Regra | Observação |
|---|---|---|---|---|
| `tipo` | `str` | `"backtest"` | `"backtest"`, `"backtest_lote"`, `"robustez"`, `"triagem"` | Define o fluxo executado pelo worker |
| `inicio` / `fim` | `YYYY-MM-DD` | Último `1A` | `fim > inicio` e `(fim - inicio) <= 366 dias` (e `inicio >= ultimo_pregao - 366 dias`) | Na UI: atalhos `1M`, `3M`, `6M`, `1A` ou campo **Nº de pregões (`5–252`)** |
| `capital` | `float` | `100000.0` | `1.000` a `1.000.000.000` | Capital inicial em reais |
| `custos.taxas_b3` | `float` | `0.0003` (`0,03%`) | Fração por lado | Emolumentos + liquidação B3 |
| `custos.corretagem` | `float` | `0.0` (`0,00%`) | Fração por lado | Corretagem percentual |
| `custos.slippage` | `float` | `0.0005` (`0,05%`) | Fração por lado | Deslizamento aplicado na abertura/stop |
| `custos.participacao_max` | `float` | `0.05` (`5%`) | `0.01` a `1.0` | Limite de participação sobre a média de volume 20d |

### 6.2 Parâmetros do Backtest em Lote (`tipo = "backtest_lote"`)

| Parâmetro | Tipo | Padrão | Regra |
|---|---|---|---|
| `modo` | `str` | `"todas"` | `"todas"` (executa todas as 95 estratégias ativas) ou `"categorias"` |
| `familias` | `list[str]` | `[]` | Obrigatório (≥ 1 família válida do catálogo) quando `modo == "categorias"` |
| `estrategias_ids` | `list[str] \| null` | `null` | Subconjunto explícito opcional de slugs válidos |

### 6.3 Parâmetros da Triagem Anti-Overfitting (`tipo = "triagem"`)

| Parâmetro | Tipo | Padrão | Faixa | Descrição |
|---|---|---|---|---|
| `fases` | `list[str]` | `["Pronta", "B", "C", "D"]` | Subconjunto não vazio | Filtra quais fases do catálogo entram na bateria |
| `dias_reserva` | `int` | `63` | `60–1008` | Pregões finais intocados como reserva fora da amostra (ajustado automaticamente para `max(60, 30%)` se base menor que `dias_reserva + 260`) |
| `min_trades` | `int` | `30` | `5–200` | Mínimo de operações encerradas na janela de seleção |
| `dsr_min` | `float` | `0.95` | `0.50–0.999` | Limiar mínimo do *Deflated Sharpe Ratio* |
| `correlacao_max` | `float` | `0.70` | `0.20–0.99` | Correlação máxima permitida para manter estratégias em clusters distintos |
| `testar_vizinhos` | `bool` | `true` | `true \| false` | Habilita o teste de estabilidade com variações de `±20%` nos parâmetros |

### 6.4 Endpoints Oficiais da API do Laboratório

| Método e Rota | Descrição |
|---|---|
| `GET /laboratorio/status` | Retorna `primeiro_pregao`, `ultimo_pregao`, total de `acoes` B3, `eventos_suspeitos`, `limite_dias_backtest` (`366`) e `max_pregoes_backtest` (`252`). |
| `GET /laboratorio/mercado` | Snapshot pré-calculado do último pregão (amplitude MM200, altas/baixas/estáveis e destaques líquidos). |
| `GET /laboratorio/indicadores` | Lista completa dos 100 indicadores (`numero`, `id`, `nome`, `familia`, `padrao`, `aquecimento`). |
| `GET /laboratorio/estrategias` | Lista completa das 100 estratégias (`numero`, `id`, `nome`, `familia`, `fase`, `indicadores`, `descricao`, `disponivel`, `motivo_indisponivel`, `parametros`). |
| `POST /laboratorio/execucoes` | Enfileira `backtest`, `backtest_lote`, `robustez` ou `triagem` (limite `MAX_FILA_PENDENTES = 20`, timeout `10 min`), devolvendo HTTP `202 { id }`. |
| `GET /laboratorio/execucoes/{id}` | Consulta progresso (`0.0–1.0`), status (`na_fila`, `rodando`, `concluida`, `falhou`) e payload de resultado completo. |
| `GET /laboratorio/aprovadas` | Consolida todas as estratégias aprovadas nos 3 níveis de rigor (`?origem=triagem\|robustez\|backtest&min_trades=1&limite=100`), incluindo `melhor_expectativa`, top 5 ações contribuintes e últimas 25 operações. |

---

> **Aviso obrigatório:** *Resultado passado não garante resultado futuro.* Todas as simulações do Laboratório servem para pesquisa quantitativa e validação estatística de regras objetivas, e não constituem recomendação de compra ou venda de ativos.
