# Dossiê Técnico e Racional Completo — 21 Estratégias Aprovadas no Laboratório B3

**Projeto:** Options Signals · Módulo Laboratório de Ações (`/laboratorio` → aba **Aprovadas**)  
**Base auditada:** Snapshot real do Supabase (`GET /laboratorio/aprovadas`, `28` execuções concluídas → **`21` aprovações**, **`15` estratégias únicas**)  
**Data de extração e auditoria:** 29/12/2026  
**Escopo do motor:** Somente ações brasileiras da B3 (ON/PN `ACN` e Units `CDA`/`UNT`, sem BDRs, ETFs, FIIs ou opções), custos B3 + *slippage*, caixa livre remunerado pelo CDI diário do Banco Central (SGS)  
**Documentação complementar:** Para o catálogo integral dos 100 indicadores e 100 estratégias, consulte [`DOCUMENTACAO_LABORATORIO_ACOES_B3.md`](DOCUMENTACAO_LABORATORIO_ACOES_B3.md).

---

## Sumário

1. [Resumo Executivo e Diagnóstico Estatístico](#1-resumo-executivo-e-diagnóstico-estatístico)
   - [1.1 Panorama Consolidado das 21 Aprovações](#11-panorama-consolidado-das-21-aprovações)
   - [1.2 Distribuição por Família e Leitura do Regime de Mercado B3](#12-distribuição-por-família-e-leitura-do-regime-de-mercado-b3)
   - [1.3 Consistência Temporal: As 6 Estratégias Bi-Aprovadas (1A e 2A)](#13-consistência-temporal-as-6-estratégias-bi-aprovadas-1a-e-2a)
   - [1.4 Notas Obrigatórias de Auditoria (Rigor, IC 90%, Amostras e Séries Legadas)](#14-notas-obrigatórias-de-auditoria-rigor-ic-90-amostras-e-séries-legadas)
2. [Tabela Comparativa Completa das 21 Aprovações](#2-tabela-comparativa-completa-das-21-aprovações)
3. [Fichas Completas e Racional de Cada Uma das 21 Aprovações](#3-fichas-completas-e-racional-de-cada-uma-das-21-aprovações)
   - [Rank #01 — #52 Desvio do VWAP (1A)](#rank-01--52-desvio-do-vwap-1a)
   - [Rank #02 — #57 Fisher (2A)](#rank-02--57-fisher-2a)
   - [Rank #03 — #86 Impulso de amplitude (2A)](#rank-03--86-impulso-de-amplitude-2a)
   - [Rank #04 — #56 Mercado lateral (2A)](#rank-04--56-mercado-lateral-2a)
   - [Rank #05 — #67 Reversão de 1 mês (1A)](#rank-05--67-reversão-de-1-mês-1a)
   - [Rank #06 — #57 Fisher (1A)](#rank-06--57-fisher-1a)
   - [Rank #07 — #37 Canal linear (1A)](#rank-07--37-canal-linear-1a)
   - [Rank #08 — #100 Carteira de estratégias (1A+)](#rank-08--100-carteira-de-estratégias-1a)
   - [Rank #09 — #13 Parabolic SAR com ADX (2A)](#rank-09--13-parabolic-sar-com-adx-2a)
   - [Rank #10 — #35 Zona de alto volume (1A)](#rank-10--35-zona-de-alto-volume-1a)
   - [Rank #11 — #86 Impulso de amplitude (1A)](#rank-11--86-impulso-de-amplitude-1a)
   - [Rank #12 — #35 Zona de alto volume (2A)](#rank-12--35-zona-de-alto-volume-2a)
   - [Rank #13 — #56 Mercado lateral (1A)](#rank-13--56-mercado-lateral-1a)
   - [Rank #14 — #67 Reversão de 1 mês (2A)](#rank-14--67-reversão-de-1-mês-2a)
   - [Rank #15 — #39 Preço mais negociado (1A)](#rank-15--39-preço-mais-negociado-1a)
   - [Rank #16 — #84 Índice de ações com média de 200 (2A)](#rank-16--84-índice-de-ações-com-média-de-200-2a)
   - [Rank #17 — #42 RSI 14 sobrevendido (2A)](#rank-17--42-rsi-14-sobrevendido-2a)
   - [Rank #18 — #34 Gap de alta sustentado (1A)](#rank-18--34-gap-de-alta-sustentado-1a)
   - [Rank #19 — #42 RSI 14 sobrevendido (1A)](#rank-19--42-rsi-14-sobrevendido-1a)
   - [Rank #20 — #82 Volume seco no recuo (2A)](#rank-20--82-volume-seco-no-recuo-2a)
   - [Rank #21 — #51 MFI sobrevendido (1A)](#rank-21--51-mfi-sobrevendido-1a)
4. [Síntese Transversal e Plano de Priorização para Validação de Robustez](#4-síntese-transversal-e-plano-de-priorização-para-validação-de-robustez)

---

## 1. Resumo Executivo e Diagnóstico Estatístico

### 1.1 Panorama Consolidado das 21 Aprovações

Todas as 21 execuções listadas neste dossiê superaram o **CDI anualizado** do respectivo período (`14,2% a.a.` na janela de 1 ano; `14,3% a.a.` na janela de 2 anos) **líquidas de emolumentos B3 (`0,03%`/lado) e *slippage* (`0,05%`/lado)**, com **Sharpe sobre CDI > 0** e capital inicial simulado de **R\$ 100.000,00**.

| Indicador Global | Valor Auditado | Destaque / Referência |
|---|---|---|
| **Aprovações consolidadas** | **21** | `0` Triagem · `0` Robustez · `21` Backtest (`18` em Lote + `3` Individuais) |
| **Estratégias únicas representadas** | **15** | `6` aprovadas simultaneamente em **1A e 2A** + `9` em janela única |
| **Melhor Retorno Anual (CAGR)** | **+32,9% a.a.** | `#52 Desvio do VWAP` (1A) · Excesso de `+18,7 pp` sobre CDI |
| **Melhor Sharpe (sobre CDI)** | **1,27** | `#57 Fisher` (2A) · Retorno `+26,9% a.a.` com DD `-8,9%` |
| **Menor Drawdown Máximo (≥ 30 trades)** | **-1,8%** | `#34 Gap de alta sustentado` (1A) · Calmar `8,62` em `55` trades |
| **Melhor Expectativa Mat. (≥ 30 trades)** | **+4,55%** / **R\$ 416,61/op** | `%`: `#13` (2A, legado) e `#67` (`+4,26%`, 1A) · `R$`: `#67 Reversão de 1 mês` (1A) |
| **Aprovações com ≥ 30 operações** | **18 de 21** | `3` sinalizadas com alerta `Amostra < 30 trades` (`#84`, `#42 1A`, `#51`) |
| **Aprovações com `IC 90%` do Sharpe > 0** | **0 de 21** | Mais próximas: `#56 Mercado lateral` 2A (`[-0,02; 1,94]`) e `#57 Fisher` 2A (`[-0,21; 2,53]`) |

### 1.2 Distribuição por Família e Leitura do Regime de Mercado B3

| Família do Catálogo | Aprovações | Estratégias Únicas | Participação | Estratégias Aprovadas |
|---|---:|---:|---:|---|
| **Reversão à média** | **8** | 5 | 38,1% | `#52`, `#57` (2A/1A), `#56` (2A/1A), `#42` (2A/1A), `#51` |
| **Rompimento** | **5** | 4 | 23,8% | `#37`, `#35` (1A/2A), `#39`, `#34` |
| **Regime e volatilidade** | **3** | 2 | 14,3% | `#86` (2A/1A), `#84` |
| **Momentum entre ações** | **2** | 1 | 9,5% | `#67` (1A/2A — *natureza contrarian mensal*) |
| **Seguir tendência** | **1** | 1 | 4,8% | `#13` |
| **Volume e fluxo** | **1** | 1 | 4,8% | `#82` |
| **Calendário, eventos e combinações** | **1** | 1 | 4,8% | `#100` |
| **Referência** | **0** | 0 | 0,0% | — |
| **Total** | **21** | **15** | **100,0%** | — |

> [!IMPORTANT]
> **Leitura de Regime (Selic ~14,2%–14,3% a.a. em 2025–2026):** Das 21 aprovações, **10 são explicitamente contrárias / de reversão** (`#52`, `#57`×2, `#56`×2, `#67`×2, `#42`×2, `#51`), e mais **2 (`#86`×2)** compram exaustões de amplitude de mercado via McClellan. Em contrapartida, apenas **1 de 20** estratégias clássicas de seguir tendência (`#13`) superou o CDI. Esse padrão é clássico de bolsa brasileira em ciclo de juro real muito alto: tendências longas sofrem realizações frequentes, enquanto **desvios estatísticos exagerados para baixo e repiques rápidos** (mantendo o caixa ocioso rendendo `14,2%` no CDI nos dias sem sinal!) extraem o maior alfa líquido.

### 1.3 Consistência Temporal: As 6 Estratégias Bi-Aprovadas (1A e 2A)

Estratégias que bateram o CDI tanto na janela longa de **2 anos** (`28/12/2024 → 28/12/2026`) quanto na janela recente de **1 ano** (`28/12/2025 → 28/12/2026`) demonstram maior persistência estrutural e menor risco de dependerem de um único trimestre atípico:

| Estratégia | Família | Retorno 2A | Sharpe 2A | Retorno 1A | Sharpe 1A | Diagnóstico de Persistência |
|---|---|---:|---:|---:|---:|---|
| **#57 Fisher** | Reversão à média | `+26,9%` | `1,27` | `+20,6%` | `0,64` | **Líder em consistência:** > 70% acerto e DD estável em `-8,9%` nas duas janelas |
| **#86 Impulso de amplitude** | Regime e volatilidade | `+25,0%` | `0,62` | `+17,4%` | `0,24` | Forte em 2A; DD subiu de `-9,3%` para `-16,8%` em 1A |
| **#56 Mercado lateral** | Reversão à média | `+24,1%` | `0,92` | `+16,9%` | `0,34` | **DD idêntico (`-7,8%`)** e FL sólido (`3,05` / `1,74`) nos dois horizontes |
| **#67 Reversão de 1 mês** | Momentum (contrarian) | `+16,5%` | `0,20` | `+20,7%` | `0,33` | Acelerou no último ano, mas carrega o maior DD do grupo (`-20,5%` a `-24,6%`) |
| **#35 Zona de alto volume** | Rompimento | `+17,1%` | `0,23` | `+17,4%` | `0,24` | Extremamente estável em retorno/DD, porém giro altíssimo (`806–1978` trades) |
| **#42 RSI 14 sobrevendido** | Reversão à média | `+15,7%` | `0,33` | `+14,8%` | `0,15` | Ultra-seletiva (`38` trades em 2A; apenas `9` em 1A), DD mínimo (`-3,2%`) |

### 1.4 Notas Obrigatórias de Auditoria (Rigor, IC 90%, Amostras e Séries Legadas)

Para transparência quantitativa total, quatro ressalvas técnicas acompanham estas 21 aprovações:

1. **Nível de rigor atual = Nível 1 (`Backtest > CDI`):** Todas as 21 entradas foram aprovadas pelo filtro inicial (`retorno_anual > cdi_anual` e `sharpe > 0`). **Nenhuma** passou ainda pelo teste de **Robustez** (`custos 2×`, `atraso +1d`, `IC 90% > 0`, `>= 30 trades`) nem pela **Triagem anti-overfitting** (`DSR >= 0,95` + reserva fora da amostra).
2. **Significância estatística (`IC 90%` do Sharpe):** Em todas as 21 execuções, o limite inferior do intervalo de confiança de 90% do Sharpe (via *bootstrap* em blocos de 20 pregões) ainda cruza zero. As mais próximas de romper significância são **`#56 Mercado lateral` (2A: `[-0,02; 1,94]`)** e **`#57 Fisher` (2A: `[-0,21; 2,53]`)**.
3. **Execuções pré vs. pós-calibração da Expectativa Matemática Ponderada (`commit c682796`):**
   - As `9` execuções de 2 anos salvas às `15:02 UTC` (`#57 2A`, `#86 2A`, `#56 2A`, `#13 2A`, `#35 2A`, `#67 2A`, `#84 2A`, `#42 2A`, `#82 2A`) e as `2` individuais das `03:11–03:20 UTC` (`#100`, `#39`) foram gravadas **antes** da atualização da fórmula ponderada por capital em `metricas.py`. Por isso:
     - Em **`#56 Mercado lateral` (2A)**, o registro persistido exibe `Expectativa = -0,14%` e `Payoff = 0,72×` apesar de **Expectativa em reais de `+R\$ 124,48/op`** e **Fator de Lucro `3,05`** (efeito de micro-ajustes de 2–5 ações pesando igual a posições cheias na média percentual simples antiga). Na fórmula ponderada atual, o sinal coincide com o Fator de Lucro (`> 1` ⇒ Expectativa `%` sempre `> 0`, ~`+2,5%`).
     - Em **`#57 Fisher` (2A)**, **`#13` (2A)** e **`#35` (2A)**, o `Payoff` gravado (`2,57×`, `2,19×`, `1,85×`) era o *payoff* percentual simples antigo; o *payoff* financeiro real (coerente com `FL = (W/L) × Payoff`) é `0,68×` (`#57 2A`), `0,45×` (`#13 2A`) e `0,55×` (`#35 2A`).
   - As `10` execuções em lote de 1 ano salvas às `22:12–22:18 UTC` (`#52`, `#67 1A`, `#57 1A`, `#37`, `#35 1A`, `#86 1A`, `#56 1A`, `#34`, `#42 1A`, `#51`) já usam a fórmula **ponderada por capital** atual, e já estão populadas no banco de dados (por isso este dossiê apresenta os valores exatos de Expectativa e Payoff onde prints anteriores ainda mostravam `—`).
4. **Execução legada `#100 Carteira de estratégias` (`03:11 UTC`):** Rodou antes da limpeza estrita dos Parquets para ações puras B3 (`commit 1764e21`), mantendo `BOVA11` como ativo principal (`+R\$ 3.104,23`). Em qualquer reexecução hoje, a sub-estratégia `#88` aloca automaticamente na cesta das 10 ações mais líquidas da B3.

---

## 2. Tabela Comparativa Completa das 21 Aprovações

Ordenada por **Retorno Anual (CAGR) decrescente**, espelhando exatamente a ordem dos prints da aba **Aprovadas** (`Ordenar: Maior Retorno a.a.`):

| Rank | # / Estratégia | Família · Fase | Janela | Ret. Anual | CDI | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. | Calmar | Trades (`Acerto`) | Exp. Mat. `%` (`R\$/op`) | Fator Lucro | Payoff | Alerta / Tag |
|---:|---|---|---|---:|---:|---:|---|---:|---:|---|---:|---:|---:|---|
| **01** | **#52 Desvio do VWAP** | Reversão · B | 1A | `+32,9%` | `14,2%` | `+18,7 pp` | `0,88` (`[-0,34; 2,28]`) | `-11,0%` | `2,99` | `272` (`54,4%`) | `+2,79%` (`R\$ 101,43`) | `2,69` | `2,25×` | Líder CAGR |
| **02** | **#57 Fisher** | Reversão · C | 2A | `+26,9%` | `14,3%` | `+12,7 pp` | `1,27` (`[-0,21; 2,53]`) | `-8,9%` | `3,03` | `463` (`72,6%`) | `+4,10%`* (`R\$ 68,69`) | `1,82` | `2,57×`* | Bi-aprov. · Líder Sharpe |
| **03** | **#86 Impulso de amplitude** | Regime · C | 2A | `+25,0%` | `14,3%` | `+10,7 pp` | `0,62` (`[-0,45; 1,75]`) | `-9,3%` | `2,67` | `180` (`55,6%`) | `+1,85%`* (`R\$ 221,86`) | `1,83` | `1,44×`* | Bi-aprovada |
| **04** | **#56 Mercado lateral** | Reversão · B | 2A | `+24,1%` | `14,3%` | `+9,9 pp` | `0,92` (`[-0,02; 1,94]`) | `-7,8%` | `3,08` | `240` (`56,7%`) | `-0,14%`* (`R\$ 124,48`) | `3,05` | `0,72×`* | Bi-aprov. · Melhor IC90 |
| **05** | **#67 Reversão de 1 mês** | Momentum · B | 1A | `+20,7%` | `14,2%` | `+6,4 pp` | `0,33` (`[-0,90; 1,96]`) | `-20,5%` | `1,01` | `75` (`56,0%`) | `+4,26%` (`R\$ 416,61`) | `1,99` | `1,56×` | Bi-aprov. · DD alto |
| **06** | **#57 Fisher** | Reversão · C | 1A | `+20,6%` | `14,2%` | `+6,4 pp` | `0,64` (`[-1,68; 2,70]`) | `-8,9%` | `2,31` | `252` (`70,6%`) | `+0,67%` (`R\$ 27,07`) | `1,34` | `0,56×` | Bi-aprovada |
| **07** | **#37 Canal linear** | Rompimento · B | 1A | `+19,7%` | `14,2%` | `+5,5 pp` | `0,39` (`[-2,04; 1,78]`) | `-10,4%` | `1,90` | `216` (`67,6%`) | `+0,75%` (`R\$ 36,56`) | `1,36` | `0,65×` | Líder Rompimento |
| **08** | **#100 Carteira de estratégias** | Combinações · D | 1A+ | `+18,6%` | `14,2%` | `+4,4 pp` | `0,81` (`[-0,72; 3,28]`) | `-3,6%` | `5,14` | `112` (`79,5%`) | `+2,88%`* (`R\$ 29,19`) | `2,38` | `—` | Legado c/ BOVA11 |
| **09** | **#13 Parabolic SAR c/ ADX** | Tendência · B | 2A | `+18,3%` | `14,3%` | `+4,0 pp` | `0,27` (`[-0,71; 1,78]`) | `-16,6%` | `1,10` | `1.002` (`74,6%`) | `+4,55%`* (`R\$ 28,04`) | `1,33` | `2,19×`* | Única de Tendência |
| **10** | **#35 Zona de alto volume** | Rompimento · B | 1A | `+17,4%` | `14,2%` | `+3,2 pp` | `0,24` (`[-1,16; 1,50]`) | `-10,8%` | `1,61` | `806` (`66,0%`) | `+0,25%` (`R\$ 11,19`) | `1,15` | `0,59×` | Bi-aprov. · Giro alto |
| **11** | **#86 Impulso de amplitude** | Regime · C | 1A | `+17,4%` | `14,2%` | `+3,2 pp` | `0,24` (`[-1,94; 1,95]`) | `-16,8%` | `1,04` | `90` (`53,3%`) | `+1,23%` (`R\$ 121,85`) | `1,37` | `1,20×` | Bi-aprovada |
| **12** | **#35 Zona de alto volume** | Rompimento · B | 2A | `+17,1%` | `14,3%` | `+2,8 pp` | `0,23` (`[-0,86; 1,41]`) | `-11,1%` | `1,54` | `1.978` (`67,8%`) | `+1,99%`* (`R\$ 12,64`) | `1,17` | `1,85×`* | Bi-aprov. · Giro alto |
| **13** | **#56 Mercado lateral** | Reversão · B | 1A | `+16,9%` | `14,2%` | `+2,6 pp` | `0,34` (`[-1,90; 2,58]`) | `-7,8%` | `2,15` | `76` (`59,2%`) | `+1,56%` (`R\$ 66,60`) | `1,74` | `1,20×` | Bi-aprovada |
| **14** | **#67 Reversão de 1 mês** | Momentum · B | 2A | `+16,5%` | `14,3%` | `+2,3 pp` | `0,20` (`[-0,90; 1,56]`) | `-24,6%` | `0,67` | `170` (`53,5%`) | `+2,84%`* (`R\$ 251,08`) | `1,57` | `1,49×`* | Bi-aprov. · DD alto |
| **15** | **#39 Preço mais negociado** | Rompimento · B | 1A | `+16,5%` | `14,2%` | `+2,3 pp` | `0,20` (`[-1,26; 1,82]`) | `-16,9%` | `0,98` | `633` (`70,8%`) | `+0,37%`* (`R\$ 13,07`) | `1,22` | `—` | Giro alto |
| **16** | **#84 Índice ações c/ MM200** | Regime · C | 2A | `+15,9%` | `14,3%` | `+1,6 pp` | `0,17` (`[-0,86; 2,01]`) | `-16,9%` | `0,94` | `20` (`55,0%`) | `+6,78%`* (`R\$ 608,49`) | `1,67` | `1,61×`* | `⚠️ Amostra < 30` |
| **17** | **#42 RSI 14 sobrevendido** | Reversão · B | 2A | `+15,7%` | `14,3%` | `+1,4 pp` | `0,33` (`[-0,86; 1,26]`) | `-3,2%` | `4,84` | `38` (`63,2%`) | `+1,31%`* (`R\$ 195,30`) | `5,14` | `1,20×`* | Bi-aprov. · Baixo DD |
| **18** | **#34 Gap de alta sustentado** | Rompimento · C | 1A | `+15,7%` | `14,2%` | `+1,4 pp` | `0,33` (`[-1,53; 1,41]`) | `-1,8%` | `8,62` | `55` (`60,0%`) | `+0,51%` (`R\$ 34,00`) | `1,45` | `0,97×` | Melhor Calmar (`8,62`) |
| **19** | **#42 RSI 14 sobrevendido** | Reversão · B | 1A | `+14,8%` | `14,2%` | `+0,6 pp` | `0,15` (`[-1,00; 0,81]`) | `-3,2%` | `4,68` | `9` (`66,7%`) | `+7,98%` (`R\$ 314,79`) | `102,55` | `51,28×` | `⚠️ Amostra < 30` |
| **20** | **#82 Volume seco no recuo** | Volume/Fluxo · B | 2A | `+14,4%` | `14,3%` | `+0,1 pp` | `0,06` (`[-1,53; 1,40]`) | `-2,7%` | `5,32` | `31` (`54,8%`) | `+1,39%`* (`R\$ 83,61`) | `1,35` | `1,38×`* | Margem mínima (`+0,1 pp`) |
| **21** | **#51 MFI sobrevendido** | Reversão · B | 1A | `+14,2%` | `14,2%` | `+0,01 pp` | `0,02` (`[-0,63; 0,62]`) | `-1,6%` | `8,64` | `1` (`100,0%`) | `+12,11%` (`R\$ 1.387,11`) | `—` | `—` | `⚠️ 1 único trade` |

*\* Valores marcados com asterisco referem-se a execuções persistidas antes da migração para Expectativa Matemática ponderada por capital (`commit c682796`); veja a Seção 1.4 e o diagnóstico individual de cada ficha.*

---

## 3. Fichas Completas e Racional de Cada Uma das 21 Aprovações

Cada ficha abaixo documenta: **(a)** métricas auditadas do backtest; **(b)** indicadores inclusos com fórmula causal; **(c)** parâmetros exatos de entrada e saída/gestão; **(d)** racional econômico, comportamental e operacional completo na B3; **(e)** top 5 ações contribuintes; e **(f)** diagnóstico crítico e recomendação de validação.

---

### Rank #01 — #52 Desvio do VWAP (1A)

- **Identificação:** `#52 Desvio do VWAP` (`desvio_vwap`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** Líder absoluta em Retorno Anual (`+32,9% a.a.`)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+32,9%`** | `14,2%` / `+32,0%` | **`+18,7 pp`** | `0,88` (`[-0,34; 2,28]`) | `-11,0%` / `2,99` | `272` (`148W / 124L` · `54,4%`) | **`+2,79%`** (`R\$ 101,43/op`) | **`2,69`** / **`2,25×`** |

#### Indicadores Inclusos
- **`#67 VWAP móvel` (`20` pregões):** preço médio ponderado pelo volume financeiro real do COTAHIST nos últimos `20` pregões: $\text{VWAP}_{20} = \frac{\sum_{20} \text{Financeiro}_t}{\sum_{20} Q_{\text{ajust},t}}$. Representa o custo médio institucional recente no papel.
- **`#45 ATR` (`14` pregões):** *Average True Range* de Wilder (`alpha = 1/14`), medindo a volatilidade diária típica em reais.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `atrs = 2.0` *(faixa configurável: `1.0–4.0`, passo `0.25`; Walk-Forward: `[1.5, 2.0, 2.5]`)*. `VWAP(20)` e `ATR(14)` fixos.
  - **Regra exata:** $\text{Fechamento}_t < \text{VWAP}_{20,t} - 2{,}0 \times \text{ATR}_{14,t}$.
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`, peso `10%` por vaga; capital ocioso rende CDI)*.
  - **Regra exata de saída:** $\text{Fechamento}_t \ge \text{VWAP}_{20,t}$ (retorno integral ao preço justo institucional de 20 pregões). Sem stop fixo de ATR ou limite temporal.
  - **Critério de desempate (ranking):** quando há mais sinais do que vagas, prioriza o maior desvio padronizado $\frac{\text{VWAP}_{20} - \text{Fechamento}}{\text{ATR}_{14}}$ (compra as distorções mais extremas primeiro).

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Grandes participantes institucionais da B3 executam ordens usando benchmarks de **VWAP**. Quando uma ação líquida sofre uma venda abrupta que afasta seu fechamento em mais de **2 ATRs abaixo do VWAP de 20 pregões**, ocorre uma dislocação aguda frente ao preço médio ponderado por volume do último mês — frequentemente causada por liquidação forçada de fundos, *stop hunting* ou reação exagerada a manchetes pontuais. Assim que a pressão vendedora se dissipa, o fluxo comprador de arbitragem e recomposição puxa o preço de volta à âncora de liquidez (`VWAP 20`).
- **Diferencial frente a outras reversões:** Ao contrário de `RSI 2` ou `Bollinger`, o `VWAP(20)` incorpora o **volume financeiro real** onde o dinheiro grande de fato negociou, e a distância medida em `ATR(14)` adapta automaticamente o gatilho à volatilidade de cada papel (exigindo quedas maiores em ações voláteis e menores em defensivas).
- **Cenário favorável vs. risco estrutural:** Brilha em mercados laterais, voláteis ou de tendência moderada com correções rápidas. O principal risco é a **ausência de filtro de tendência longa (`SMA 200`) e de stop de emergência**: em quedas contínuas por evento corporativo grave (*falling knife*), a posição permanece aberta até o VWAP móvel descer ao encontro do preço.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`ASAI3`** | 9 | `77,8%` | `+R\$ 3.640,20` |
| **`BEEF3`** | 1 | `100,0%` | `+R\$ 3.308,53` |
| **`CURY3`** | 8 | `87,5%` | `+R\$ 3.101,00` |
| **`ABEV3`** | 14 | `78,6%` | `+R\$ 2.981,81` |
| **`BBSE3`** | 16 | `81,3%` | `+R\$ 2.854,10` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Perfil excepcional na janela de 1 ano — combina **amostra robusta (`272` trades)**, **Expectativa Matemática muito alta (`+2,79%` / `R\$ 101,43/op`)**, **Fator de Lucro `2,69`** e **Payoff `2,25×`** com lucros bem distribuídos entre varejo alimentar, consumo, construção e seguros.
- **Ressalva:** Não foi aprovada na janela de 2 anos (sinalizando sensibilidade ao regime de 2025 vs. 2026) e seu `IC 90%` ainda inclui zero (`[-0,34; 2,28]`). **Ação recomendada:** prioridade máxima (Tier 1) na aba **Robustez** para testar custos em dobro, atraso de +1 pregão e estabilidade de `atrs ∈ {1,5; 2,0; 2,5}`.

---

### Rank #02 — #57 Fisher (2A)

- **Identificação:** `#57 Fisher` (`fisher`) · **Família:** Reversão à média · **Fase:** C · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Líder absoluta em Sharpe (`1,27`)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+26,9%`** | `14,3%` / **`+59,8%`** | **`+12,7 pp`** | **`1,27`** (`[-0,21; 2,53]`) | **`-8,9%`** / **`3,03`** | **`463`** (`336W / 126L` · **`72,6%`**) | `+4,10%`* (`R\$ 68,69/op`) | **`1,82`** / `2,57×`* *(fin. `0,68×`)* |

#### Indicadores Inclusos
- **`#40 Transformada de Fisher` (`10` pregões):** normaliza o ponto médio do candle $HL2 = (H+L)/2$ na faixa mínima/máxima de `10` pregões para $[-1, +1]$, aplica suavização exponencial (`alpha = 0,33`), transforma via $F = \frac{1}{2}\ln\frac{1+x}{1-x}$ (expandindo extremos em caudas gaussianas agudas) e suaviza novamente (`alpha = 0,5`).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`janela = 10`, limiar `-1,5`).
  - **Regra exata:** $\text{Fisher}_{10,t} < -1{,}5$ **E** ponto de inflexão ascendente confirmado ($F_t > F_{t-1}$ e $F_{t-1} \le F_{t-2}$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** primeira inflexão descendente do Fisher ($F_t < F_{t-1}$ e $F_{t-1} \ge F_{t-2}$).
  - **Critério de desempate (ranking):** menor valor de Fisher (`rank = -Fisher`), priorizando os extremos negativos mais profundos.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Os preços de ações não seguem distribuição normal, o que faz osciladores clássicos (RSI, Estocástico) ficarem "colados" em regiões extremas durante quedas fortes. A **Transformada de Fisher** (John Ehlers) converte a distribuição de preços em aproximadamente gaussiana, produzindo **picos e vales muito nítidos** nos pontos exatos de reversão. Ao exigir simultaneamente sobrevenda estatística severa (`Fisher < -1,5`) **e** a primeira virada positiva (`F_t > F_{t-1}`), a estratégia **não tenta aparar faca caindo** — ela entra somente no primeiro pregão em que a pressão vendedora efetivamente cede, e realiza o lucro no primeiro sinal de perda de impulso (`F_t < F_{t-1}`).
- **Por que liderou o Sharpe em 2 anos:** O giro de curto prazo com confirmação de inflexão gerou `72,6%` de acerto em `463` operações e segurou o *drawdown* máximo em apenas `-8,9%` durante 24 meses inteiros, enquanto mantinha alta proporção de capital em CDI nos momentos sem estresse.
- **Cenário favorável vs. risco estrutural:** Excelente em mercados oscilatórios e com correções técnicas limpas. O risco principal é a **assimetria de cauda negativa** (como o *payoff* financeiro real é `~0,68×`, ela depende de manter taxa de acerto elevada `> 60%` para cobrir perdas pontuais em quedas seguidas de *gap*) e a sensibilidade a custos se a janela de 1A (`FL = 1,34`) sofrer estresse `2×`.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`BEEF3`** | 16 | `75,0%` | `+R\$ 4.668,75` |
| **`CEAB3`** | 12 | `83,3%` | `+R\$ 3.001,82` |
| **`EMBR3`** | 9 | `100,0%` | `+R\$ 2.583,06` |
| **`COGN3`** | 9 | `100,0%` | `+R\$ 2.561,54` |
| **`USIM5`** | 7 | `100,0%` | `+R\$ 2.440,97` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** **Candidata nº 1 do Laboratório inteiro.** Entrega o maior Sharpe (`1,27`), enorme relevância amostral (`463` trades), baixíssimo DD (`-8,9%`), lucros diversificados em 5 setores distintos (proteínas, varejo, aeroespacial, educação, siderurgia) e **consistência comprovada também na janela de 1A** (Rank #06).
- **Nota de auditoria:** Valores de Expectativa `%` (`+4,10%`) e Payoff (`2,57×`) provêm da fórmula pré-`c682796`; o ganho médio financeiro líquido verificado é **`+R\$ 68,69/op`** com `FL = 1,82`. **Ação recomendada:** submeter imediatamente à aba **Robustez** (Tier 1).

---

### Rank #03 — #86 Impulso de amplitude (2A)

- **Identificação:** `#86 Impulso de amplitude` (`impulso_amplitude`) · **Família:** Regime e volatilidade · **Fase:** C · **Arquétipo:** `EstrategiaIndice`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Líder de Regime e Volatilidade

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+25,0%`** | `14,3%` / **`+55,0%`** | **`+10,7 pp`** | `0,62` (`[-0,45; 1,75]`) | `-9,3%` / `2,67` | `180` (`100W / 80L` · `55,6%`) | `+1,85%`* (`R\$ 221,86/op`) | **`1,83`** / `1,44×`* |

#### Indicadores Inclusos
- **`#94 Oscilador de McClellan` (`19, 39`):** calcula diariamente a amplitude normalizada $\text{RANA}_t = 1000 \cdot \frac{\text{Altas}_t - \text{Baixas}_t}{\text{Altas}_t + \text{Baixas}_t}$ sobre todas as ações B3 da base, e toma a diferença entre duas médias exponenciais: $\text{McClellan} = \text{EMA}_{19}(\text{RANA}) - \text{EMA}_{39}(\text{RANA})$.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** **0 parâmetros livres** (zero risco de sobreajuste paramétrico!). Limiares fixos no código.
  - **Regra exata:** quando o Oscilador de McClellan sai de zona de sobrevenda sistêmica ($\text{McClellan}_{t-1} < -30{,}0$ **E** $\text{McClellan}_t > \text{McClellan}_{t-1}$), muda o peso-alvo para **`99%` em ações**, distribuídos igualmente (`9,9%` cada) na **cesta das 10 ações brasileiras mais líquidas do dia** (sem ETFs).
- **Parâmetros de saída e gestão:** fixos (`n_acoes_cesta = 10`).
  - **Regra exata de saída:** quando $\text{McClellan}$ cruza `0` para baixo ($\text{McClellan}_{t-1} \ge 0$ e $\text{McClellan}_t < 0$), zera todas as 10 posições (`0%`) e estaciona **100% do capital no CDI**. Enquanto o oscilador permanece entre `-30` e `0` sem disparar novo gatilho, mantém o estado anterior.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Inspirada nos *breadth thrusts* (impulsos de amplitude) de Sherman & Marian McClellan, a estratégia lê a **saúde interna de toda a B3**, não de um papel isolado. Quando a esmagadora maioria das ações brasileiras cai simultaneamente por vários pregões (`McClellan < -30`), ocorre capitulação generalizada de fluxo. No primeiro dia em que o saldo de altas/baixas vira para cima a partir dessa capitulação, cria-se uma onda de cobertura de vendidos e realocação institucional que costuma puxar primeiro as **blue chips de máxima liquidez** (`B3SA3`, `BPAC11`, `ITUB4`, `BBDC4`). Assim que o fôlego de amplitude se esgota (McClellan perde o eixo zero), a estratégia sai inteira da bolsa e volta a capturar `14,3% a.a.` no CDI.
- **Vantagem operacional:** Por operar somente o **top 10 de liquidez da B3** (altíssimo giro financeiro diário), tem execução trivial na vida real, quase nenhum impacto de mercado e **zero parâmetros otimizados**.
- **Risco estrutural:** Os `180` trades registrados representam ~`18` ciclos completos de entrada/saída da cesta de 10 ações (cerca de 9 ciclos/ano), ou seja, as 10 posições são altamente correlacionadas entre si. Se um fundo de capitulação falhar (*dead cat bounce* em crise macro severa), toda a cesta cai junta até o oscilador recuar abaixo de zero — exatamente o que elevou o DD para `-16,8%` na janela de 1A.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`B3SA3`** | 18 | `72,2%` | `+R\$ 12.456,45` |
| **`BPAC11`** | 15 | `66,7%` | `+R\$ 10.996,61` |
| **`ITUB4`** | 18 | `66,7%` | `+R\$ 5.485,93` |
| **`BBDC4`** | 18 | `66,7%` | `+R\$ 5.063,10` |
| **`AXIA3`** | 11 | `72,7%` | `+R\$ 3.828,56` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Uma das estratégias mais elegantes e executáveis do catálogo — **zero graus de liberdade**, altíssima liquidez, `R\$ 221,86/op`, `FL = 1,83` e **bi-aprovada em 2A e 1A** (Rank #11). Excelente candidata para compor carteira combinada por ter lógica puramente *top-down* (amplitude de mercado), descorrelacionada de sinais *bottom-up*.
- **Ação recomendada:** Validar na aba **Robustez** (Tier 1), observando especialmente o comportamento com `atraso +1 pregão` (já que impulsos de amplitude costumam ter forte movimento logo na abertura seguinte).

---

### Rank #04 — #56 Mercado lateral (2A)

- **Identificação:** `#56 Mercado lateral` (`mercado_lateral`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Melhor limite inferior do `IC 90%` (`-0,02`) e maior FL robusto (`3,05`)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+24,1%`** | `14,3%` / **`+52,9%`** | **`+9,9 pp`** | **`0,92`** (`[-0,02; 1,94]`) | **`-7,8%`** / **`3,08`** | `240` (`136W / 104L` · `56,7%`) | `-0,14%`* *(real `~+2,5%`)* / **`R\$ 124,48/op`** | **`3,05`** / `0,72×`* *(fin. `2,33×`)* |

#### Indicadores Inclusos
- **`#21 Choppiness` (`14` pregões):** índice de lateralidade $100 \cdot \frac{\log_{10}(\sum TR_{14} / (\max H_{14} - \min L_{14}))}{\log_{10}(14)} \in [0, 100]$. Acima de `61` (próximo da razão áurea `61,8`) confirma consolidação sem tendência direcional.
- **`#52 Bandas de Bollinger (%B)` (`20, 2`):** posição normalizada do fechamento dentro das bandas $\text{SMA}_{20} \pm 2\sigma_{20}$: $\%B = \frac{C - \text{Banda}_{\text{inf}}}{\text{Banda}_{\text{sup}} - \text{Banda}_{\text{inf}}}$.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`Choppiness(14) > 61`, `Bollinger %B(20, 2) < 0,1`).
  - **Regra exata:** entra quando a ação está comprovadamente em **regime lateral** (`Choppiness > 61`) **E** o preço testa a extremidade inferior da faixa de oscilação (`%B < 0,1`).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** `%B > 0,8` (preço atravessa a congestão e alcança o topo da banda superior de Bollinger).
  - **Critério de desempate (ranking):** menor `%B` (`rank = -%B`), priorizando papéis mais encostados ou abaixo da banda inferior.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** O grande defeito de estratégias simples de Bandas de Bollinger é comprar na banda inferior **no início de uma forte tendência de baixa** (*band walking*). O filtro de **Choppiness > 61** resolve exatamente esse problema na raiz: ele bloqueia compras quando o ativo está em queda direcional forte (onde `Choppiness` despenca para `< 40`) e **autoriza a reversão à média apenas quando a ação está travada em canal lateral**. Além disso, ao carregar o trade até `%B > 0,8` (em vez de sair cedo na média central `%B = 0,5`), captura quase toda a largura do canal, gerando um **Fator de Lucro excepcional de `3,05`** (`payoff` financeiro real de `2,33×`).
- **Cenário favorável vs. risco estrutural:** Ideal para o perfil típico de ações brasileiras de utilidades, bancos e indústria (`EQTL3`, `ENGI11`, `WEGE3`, `BPAC11`), que passam meses consolidando entre suportes e resistências. O risco ocorre quando uma consolidação longa finalmente rompe **para baixo** com força após a entrada — sem stop de ATR, a posição aguarda novo repique até `%B > 0,8`.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MGLU3`** | 6 | `66,7%` | `+R\$ 2.999,41` |
| **`BPAC11`** | 6 | `100,0%` | `+R\$ 2.131,61` |
| **`ENGI11`** | 4 | `75,0%` | `+R\$ 2.095,03` |
| **`WEGE3`** | 10 | `50,0%` | `+R\$ 2.088,43` |
| **`EQTL3`** | 13 | `61,5%` | `+R\$ 2.039,33` |

#### Diagnóstico Crítico e Próximo Passo
- **Nota importante sobre a Expectativa `-0,14%` exibida neste card:** Esta execução foi salva antes da correção da expectativa ponderada por capital (`commit c682796`). Pequenos ajustes parciais de rebalanceamento (`2–5` ações) com leve perda percentual inverteram o sinal da média simples antiga, embora o resultado financeiro médio real seja **`+R\$ 124,48/op`**, o **Fator de Lucro seja `3,05`** e o **Payoff financeiro real seja `2,33×`**. Na execução irmã de 1A (Rank #13, já na fórmula nova), a expectativa ponderada confirma `+1,56%`.
- **Avaliação:** Uma das **top 3 candidatas mais fortes do projeto**: `IC 90%` praticamente positivo (`[-0,02; 1,94]`), **DD máximo idêntico (`-7,8%`) em 1A e 2A**, Calmar `3,08` e alta racionalidade econômica. **Ação recomendada:** prioridade máxima (Tier 1) na aba **Robustez**.

---

### Rank #05 — #67 Reversão de 1 mês (1A)

- **Identificação:** `#67 Reversão de 1 mês` (`reversao_1_mes`) · **Família:** Momentum entre ações *(subtipo contrarian mensal)* · **Fase:** B · **Arquétipo:** `EstrategiaMensal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · Maior Expectativa em reais (`R\$ 416,61/op`) entre estratégias com ≥ 30 trades

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+20,7%`** | `14,2%` / `+20,1%` | `+6,4 pp` | `0,33` (`[-0,90; 1,96]`) | `-20,5%` / `1,01` | `75` (`42W / 33L` · `56,0%`) | **`+4,26%`** (**`R\$ 416,61/op`**) | **`1,99`** / **`1,56×`** |

#### Indicadores Inclusos
- **`#31 Taxa de variação (ROC)` (`21` pregões):** retorno percentual simples no último mês útil: $\text{ROC}_{21} = \frac{C_t}{C_{t-21}} - 1$.
- **`#80 Giro financeiro mediano` (`60` pregões):** filtro de liquidez do universo (`top 60` ações com presença ≥ 90% e giro mediano ≥ `R\$ 5M/dia`).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `janela = 21` *(faixa `10–42`, passo `5`; Walk-Forward: `[15, 21]`)*; `n_acoes = 10` *(faixa `1–30`; Walk-Forward: `[10, 15]`)*.
  - **Regra exata:** no **1º pregão de cada mês**, filtra apenas ações líquidas com **retorno negativo** nos últimos `21` pregões (`ROC_21 < 0`) e seleciona as **`10` maiores quedas do mês**, com peso fixo `10%` cada (se menos de 10 ações caíram no mês, o saldo excedente fica em CDI).
- **Parâmetros de saída e gestão:** rebalanceamento **mensal fixo** no 1º pregão do mês seguinte (sem stop intradiário).

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Explora o famoso efeito acadêmico de **reversão de curto prazo (*short-term reversal*, Jegadeesh 1990 / Lehmann 1990)** — o mesmo motivo pelo qual o *Momentum 12-1* (`#58`) pula o último mês! Na B3, no fechamento de cada mês, fundos multimercado e de ações realizam *window dressing* (vendem as piores ações do mês para não exibi-las na carteira) ou enfrentam resgates que pressionam artificialmente os papéis mais penalizados. No mês seguinte, quando o fluxo técnico de venda cessa, essas ações experimentam fortes repiques (como `MGLU3` `+130,4%` e `CYRE3` `+29,9%` no ciclo de nov→dez/2026).
- **Perfil operacional:** Baixo giro relativo (`75` trades em 1 ano — ~6 trocas/mês), **Expectativa Matemática fortíssima (`+4,26%` / `R\$ 416,61/op`)** e custos transacionais muito bem diluídos.
- **Risco estrutural grave:** **Altíssima concentração em papéis de alto beta e risco de cauda.** Nos dois horizontes, `MGLU3` respondeu sozinha por grande parte do lucro (`+R\$ 18.078,76` em 1A), e o *drawdown* máximo atingiu **`-20,5%` (1A)** e **`-24,6%` (2A)** porque, sem stop e sem filtro fundamentalista, a estratégia inevitavelmente compra empresas em deterioração real de crédito ou balanço.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MGLU3`** | 3 | `66,7%` | `+R\$ 18.078,76` |
| **`CSAN3`** | 3 | `33,3%` | `+R\$ 5.597,47` |
| **`BEEF3`** | 1 | `100,0%` | `+R\$ 4.800,92` |
| **`CYRE3`** | 3 | `100,0%` | `+R\$ 4.275,12` |
| **`ASAI3`** | 1 | `100,0%` | `+R\$ 4.224,71` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Bi-aprovada (Rank #05 em 1A e Rank #14 em 2A) com **expectativa por trade de destaque**, porém com forte **dependência de *outliers*** (`MGLU3`) e *drawdown* elevado (`-20,5%`).
- **Ação recomendada:** Tier 2 — testar na aba **Robustez** com `n_acoes = 15` (para diluir risco idiossincrático de um único papel) e verificar se o retorno permanece acima do CDI sem depender de 1 ou 2 trades extremos.

---

### Rank #06 — #57 Fisher (1A)

- **Identificação:** `#57 Fisher` (`fisher`) · **Família:** Reversão à média · **Fase:** C · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · Confirmação recente da líder de Sharpe (Rank #02)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+20,6%`** | `14,2%` / `+20,1%` | `+6,4 pp` | `0,64` (`[-1,68; 2,70]`) | **`-8,9%`** / `2,31` | `252` (`178W / 74L` · **`70,6%`**) | `+0,67%` (`R\$ 27,07/op`) | `1,34` / `0,56×` |

#### Indicadores Inclusos
- **`#40 Transformada de Fisher` (`10` pregões):** transformação logarítmica gaussiana de $HL2$ normalizado em `10` pregões (mesmo indicador detalhado no [Rank #02](#rank-02--57-fisher-2a)).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`Fisher(10) < -1,5` com virada ascendente confirmada $F_t > F_{t-1}$ e $F_{t-1} \le F_{t-2}$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*. Saída na primeira inflexão descendente ($F_t < F_{t-1}$ e $F_{t-1} \ge F_{t-2}$). Desempate por menor Fisher (`rank = -Fisher`).

#### Racional Completo da Estratégia
- **Comportamento na janela recente (1A vs. 2A):** Esta execução confirma a integridade da tese do `#57 Fisher` no ano mais recente (`2026`), mesmo sob juros altos e maior compressão de margens de swing trade:
  - A **taxa de acerto manteve-se praticamente intacta** (`70,6%` em 1A vs. `72,6%` em 2A).
  - O **drawdown máximo foi idêntico** (`-8,9%` em ambas as janelas), provando disciplina estrutural na gestão de risco.
  - Por outro lado, o **Fator de Lucro reduziu de `1,82` (2A) para `1,34` (1A)** e a **Expectativa ponderada ficou em `+0,67%` (`R\$ 27,07/op`)** com *payoff* financeiro de `0,56×` — evidenciando que a estratégia gera lucro via **alta frequência de acertos curtos** (`~1` operação encerrada por pregão na carteira), onde algumas poucas perdas mais fundas absorvem parte dos ganhos.
- **Leitura operacional:** Por já usar a fórmula ponderada atual (`commit c682796`), este card mostra a fotografia real de margem por trade (`+0,67%` líquido de `0,16%` de custos ida+volta). Isso significa que **dobrar custos (`+0,16%` extra) ainda deixaria margem teórica positiva (`~+0,51%`)**, o que é promissor para o teste de Robustez.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`CEAB3`** | 3 | `100,0%` | `+R\$ 1.980,45` |
| **`USIM5`** | 8 | `100,0%` | `+R\$ 1.890,68` |
| **`BRAV3`** | 12 | `100,0%` | `+R\$ 1.879,54` |
| **`CURY3`** | 4 | `100,0%` | `+R\$ 1.577,28` |
| **`BBDC3`** | 11 | `100,0%` | `+R\$ 1.403,48` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Todos os 5 maiores ativos contribuintes fecharam com **100% de acerto** sem concentração exagerada em nenhum papel individual (o líder `CEAB3` somou menos de `R\$ 2.000`). A consistência 1A + 2A mantém o `#57 Fisher` no **Tier 1 absoluto**.
- **Ação recomendada:** Rodar na aba **Robustez** para confirmar se `FL = 1,34` sobrevive a `custos 2×` e `atraso +1 pregão` dentro da janela oficial de 1 ano.

---

### Rank #07 — #37 Canal linear (1A)

- **Identificação:** `#37 Canal linear` (`canal_linear`) · **Família:** Rompimento · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** Líder da família **Rompimento** (`+19,7% a.a.`)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+19,7%`** | `14,2%` / `+19,2%` | `+5,5 pp` | `0,39` (`[-2,04; 1,78]`) | `-10,4%` / `1,90` | `216` (`146W / 70L` · `67,6%`) | `+0,75%` (`R\$ 36,56/op`) | `1,36` / `0,65×` |

#### Indicadores Inclusos
- **`#88 Canal linear` (`20` pregões, `±2σ`):** regressão linear ordinária causal dos fechamentos dos últimos `20` pregões contra o tempo, fornecendo a linha central ($\hat{C}_t$), a inclinação ($\beta$), o topo ($\hat{C}_t + 2\sigma_{\text{resíduos}}$) e o fundo ($\hat{C}_t - 2\sigma_{\text{resíduos}}$).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`janela = 20`, banda `±2σ`).
  - **Regra exata:** tendência de curto prazo inclinada para cima ($\text{inclinação}_{20} > 0$) **E** fechamento rompe acima do topo estatístico do canal ($\text{Fechamento}_t > \text{Topo}_t$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** fechamento recua abaixo da linha central de regressão ($\text{Fechamento}_t < \text{Centro}_t$).
  - **Critério de desempate (ranking):** sem escore próprio → prioriza as ações de **maior liquidez financeira** do universo (`top 60`).

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Ao contrário de rompimentos horizontais (Donchian/resistência fixa), o **Canal de Regressão Linear** mede a trajetória média e o ruído normal de um movimento de alta. Quando uma ação que já está em canal ascendente (`inclinação > 0`) fecha **mais de 2 desvios-padrão acima de sua própria reta de tendência**, ela sinaliza uma **aceleração anômala de fluxo comprador** (*breakaway momentum* / reprecificação rápida após notícia ou balanço). A estratégia surfa essa aceleração e encerra de forma limpa assim que o preço perde a linha central de regressão — travando lucros antes de devoluções profundas.
- **Mecânica de acerto vs. payoff:** Como o canal continua inclinando-se para cima durante o trade, a linha central sobe junto com o preço (funcionando como um *trailing stop* estatístico dinâmico). Isso explica a **alta taxa de acerto (`67,6%`)**, mas também limita o *payoff* (`0,65×`), pois falsos rompimentos que voltam rápido abaixo do centro geram perdas médias maiores do que os ganhos médios curtos.
- **Cenário favorável vs. risco estrutural:** Funciona muito bem em fases de rotação setorial com surtos de força (varejo, logística, papel, bancos). Sofre em mercados sem continuidade (*whipsaws*), onde o preço rompe `+2σ` por 1 dia e devolve tudo no pregão seguinte.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MGLU3`** | 4 | `75,0%` | `+R\$ 4.015,19` |
| **`CEAB3`** | 3 | `100,0%` | `+R\$ 2.203,72` |
| **`RAIL3`** | 7 | `85,7%` | `+R\$ 1.876,13` |
| **`SUZB3`** | 10 | `80,0%` | `+R\$ 1.311,14` |
| **`ITUB4`** | 6 | `83,3%` | `+R\$ 1.170,23` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Melhor representante de **Rompimento** na janela oficial de 1 ano, com `216` trades, retorno de `+19,7% a.a.` e DD controlado (`-10,4%`). Contudo, não foi aprovada na janela de 2 anos e apresenta `IC 90%` muito largo (`[-2,04; 1,78]`) e margem moderada (`+0,75%`/trade).
- **Ação recomendada:** Tier 2 — testar na aba **Robustez** com foco em `custos 2×` e `atraso +1 pregão` (rompimentos de `+2σ` são particularmente sensíveis à execução na abertura seguinte).

---

### Rank #08 — #100 Carteira de estratégias (1A+)

- **Identificação:** `#100 Carteira de estratégias` (`carteira_estrategias`) · **Família:** Calendário, eventos e combinações · **Fase:** D · **Arquétipo:** `EstrategiaCarteiraRisco`
- **Execução:** `Backtest (> CDI)` individual · **Janela:** `04/12/2025 → 28/12/2026` (~13 meses) · **Capital:** `R\$ 100.000,00` · **Status:** **2º menor DD com ≥ 100 trades (`-3,6%`)** e **Calmar `5,14`** *(atenção: execução legada com `BOVA11`)*

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+18,6%`** | `14,2%` / `+19,3%` | `+4,4 pp` | **`0,81`** (`[-0,72; 3,28]`) | **`-3,6%`** / **`5,14`** | `112` (`89W / 23L` · **`79,5%`**) | `+2,88%`* (`R\$ 29,19/op`) | **`2,38`** / `—` |

#### Indicadores Inclusos
- **`#47 Volatilidade histórica` (`janela_vol = 60` pregões):** aplicada ao retorno diário sombra de cada uma das 4 sub-estratégias para cálculo de paridade de risco (`1 / σ`).
- **Indicadores herdados das 4 sub-estratégias:** `#81 Donchian (20/10)`, `#01 SMA (200)`, `#45 ATR (14)`, `#25 RSI (2)`, `#32 Retorno 12-1`, `#80 Giro mediano` e `#47 Volatilidade (20)` do índice.

#### Parâmetros de Entrada e Saída / Gestão
- **Composição interna fixa (4 sub-estratégias descorrelacionadas):**
  1. **`#05 Donchian 20/10`** (Tendência · `canal=20, saida=10, longa=200, stop_atr=3,0`);
  2. **`#40 RSI 2`** (Reversão à média · `n_rsi=2, entrada=10, saida=60, longa=200`);
  3. **`#58 Momentum 12-1`** (Momentum mensal · `janela=252, pular=21, n_acoes=10`);
  4. **`#88 Alvo de volatilidade 12%`** (Regime/volatilidade · `vol_alvo=0,12`).
- **Parâmetro de gestão (usado na aprovação):** `janela_vol = 60` *(faixa `20–120`, passo `20`; Walk-Forward: `[40, 60, 90]`)*.
  - **Regra exata de alocação:** acompanha diariamente o retorno sombra (*causal*) de cada sub-estratégia (incluindo CDI sobre caixa ocioso). No **1º pregão de cada mês**, recalcula os pesos de capital entre as 4 sub-estratégias de forma **inversamente proporcional à volatilidade dos últimos `60` pregões** ($w_k \propto 1 / \sigma_{k, 60}$), combina os pesos finais por ticker (descartando posições `< 0,5%`) e limita a soma a `99,5%`.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Materializa o princípio quantitativo de **Paridade de Risco entre Estilos (*Risk Parity Multi-Strategy*)**. Nenhuma estratégia isolada funciona em todos os regimes da B3: Tendência e Momentum brilham em ciclos direcionais de alta, Reversão à média brilha em mercados laterais e Alvo de Volatilidade reduz exposição automaticamente em crises. Ao combinar 4 motores de famílias ortogonais e **dar mais peso automaticamente às estratégias menos voláteis do momento**, o *drawdown* de uma família é amortecido pelo ganho (ou caixa em CDI) das outras três — produzindo um **DD máximo extraordinariamente baixo de `-3,6%`**, **Calmar de `5,14`**, **Sharpe `0,81`** e **`79,5%` de acerto**.
- **Risco estrutural:** Pode diluir ganhos explosivos em *bull markets* fortes (porque sub-estratégias mais defensivas/voláteis baixas absorvem grande fatia do capital) e gera muitas ordens pequenas de ajuste quando os pesos mensais são recombinados (`R\$ 29,19/op`).

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`BOVA11`** *(legado)* | 6 | `100,0%` | `+R\$ 3.104,23` |
| **`UGPA3`** | 5 | `80,0%` | `+R\$ 255,79` |
| **`MGLU3`** | 8 | `87,5%` | `+R\$ 234,04` |
| **`SUZB3`** | 3 | `100,0%` | `+R\$ 182,96` |
| **`GGBR4`** | 4 | `75,0%` | `+R\$ 167,21` |

#### Diagnóstico Crítico e Próximo Passo
- **Nota obrigatória de auditoria (`BOVA11`):** Esta execução foi realizada às `03:11 UTC` de `29/12/2026`, **antes** da remoção definitiva de ETFs/BDRs da base (`commit 1764e21`). Por isso `BOVA11` concentrou a maior parte do lucro (via sub-estratégia `#88 Alvo de volatilidade`).
- **Avaliação e ação recomendada:** Conceitualmente é uma peça central (Tier 1) para construção de carteira com baixo *drawdown*, **mas precisa ser reexecutada hoje na janela limpa de 1 ano (somente ações B3)** e validada na aba **Robustez** para confirmar que o desempenho permanece acima do CDI quando `#88` opera a cesta das 10 ações mais líquidas no lugar de `BOVA11`.

---

### Rank #09 — #13 Parabolic SAR com ADX (2A)

- **Identificação:** `#13 Parabolic SAR com ADX` (`psar_com_adx`) · **Família:** Seguir tendência · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Única estratégia da família Seguir tendência aprovada** entre as 20 do catálogo

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+18,3%`** | `14,3%` / `+39,1%` | `+4,0 pp` | `0,27` (`[-0,71; 1,78]`) | `-16,6%` / `1,10` | **`1.002`** (`747W / 255L` · **`74,6%`**) | `+4,55%`* (`R\$ 28,04/op`) | `1,33` / `2,19×`* *(fin. `0,45×`)* |

#### Indicadores Inclusos
- **`#14 Parabolic SAR` (`AF inicial 0,02`, passo `0,02`, máximo `0,20`):** algoritmo *Stop and Reverse* de Wilder que acelera o ponto de stop parabólico à medida que o ativo renova máximas; retorna direção `+1` (alta) ou `-1` (baixa).
- **`#11 ADX` (`14` pregões):** *Average Directional Index* (suavização de Wilder), medindo a **intensidade** da tendência independentemente da direção.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `adx_min = 25.0` *(faixa `15.0–40.0`, passo `2.5`; Walk-Forward: `[20.0, 25.0, 30.0]`)*. `PSAR(0,02–0,20)` e `ADX(14)` fixos.
  - **Regra exata:** direção do Parabolic SAR vira de `-1` para `+1` ($\text{PSAR}_t = +1$ e $\text{PSAR}_{t-1} = -1$) **E** a tendência tem força confirmada ($\text{ADX}_{14,t} > 25{,}0$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`)*.
  - **Regra exata de saída:** Parabolic SAR vira de volta para `-1`. Desempate por maior liquidez financeira no universo.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** O Parabolic SAR isolado é famoso por ser "serrado" (*whipsaw*) em mercados laterais, pois vira constantemente entre compra e venda. O filtro **`ADX > 25`** (desenvolvido pelo próprio criador de ambos os indicadores, J. Welles Wilder) corta a entrada quando a ação está sem força direcional e só autoriza compras quando há **momentum direcional consolidado**. Uma vez dentro da operação, a aceleração parabólica do SAR aperta rapidamente o ponto de saída conforme o movimento amadurece, preservando lucro e gerando **74,6% de acerto** em `1.002` trades.
- **Por que não passou na janela de 1A:** No lote de 1 ano (`2026`), `#13` fechou logo abaixo do corte (`+11,3% a.a.`, `Sharpe 0,00`, `336` trades — visível no print de ranking do lote de 1A!), provando que seu excesso de `+4,0 pp` em 2A dependeu fortemente do ciclo direcional de 2025.
- **Risco estrutural:** **Altíssimo giro (`1.002` trades em 2 anos ≈ `500`/ano)** com ganho líquido financeiro médio estreito (`R\$ 28,04/op`, `FL = 1,33` e *payoff* financeiro real de apenas `0,45×`). Qualquer aumento de *slippage* ou corretagem corrói rapidamente a margem líquida.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`RDOR3`** | 32 | `100,0%` | `+R\$ 4.994,80` |
| **`CSMG3`** | 31 | `83,9%` | `+R\$ 4.135,01` |
| **`B3SA3`** | 20 | `75,0%` | `+R\$ 3.541,06` |
| **`PETR4`** | 22 | `90,9%` | `+R\$ 3.506,43` |
| **`GGBR4`** | 24 | `79,2%` | `+R\$ 2.875,70` |

#### Diagnóstico Crítico e Próximo Passo
- **Nota de auditoria:** `Expectativa +4,55%` e `Payoff 2,19×` são da fórmula pré-`c682796`; financeiramente, `FL = 1,33` com `747W / 255L` equivale a *payoff* financeiro `0,45×` e `R\$ 28,04/op`.
- **Avaliação:** Única representante de Seguir Tendência a bater o CDI em 2A, mas reprovada em 1A (`+11,3%`), com DD relevante (`-16,6%`) e giro elevado. **Tier 2** — testar se `adx_min = 30` reduz o giro e melhora a sobrevivência a custos em dobro.

---

### Rank #10 — #35 Zona de alto volume (1A)

- **Identificação:** `#35 Zona de alto volume` (`zona_alto_volume`) · **Família:** Rompimento · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · Maior frequência de operações do ranking (`806` trades/ano)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+17,4%`** | `14,2%` / `+17,0%` | `+3,2 pp` | `0,24` (`[-1,16; 1,50]`) | `-10,8%` / `1,61` | **`806`** (`532W / 272L` · `66,0%`) | `+0,25%` (`R\$ 11,19/op`) | `1,15` / `0,59×` |

#### Indicadores Inclusos
- **`#87 Zona do candle de alto volume` (`1,5×`, `20` pregões):** identifica todo candle cuja quantidade negociada atingiu `>= 1,5×` a mediana dos `20` pregões anteriores (`shift(1)`) e propaga adiante (`ffill`, estritamente causal) a **máxima** (`hc_max`) e a **mínima** (`hc_min`) do candle de alto volume mais recente.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`volume relativo >= 1,5x`, janela `20`).
  - **Regra exata:** fechamento **cruza para cima** da máxima do último candle de alto volume ($\text{Fechamento}_t > \text{hc\_max}_t$ e $\text{Fechamento}_{t-1} \le \text{hc\_max}_{t-1}$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** fechamento volta para dentro ou abaixo da zona ($\text{Fechamento}_t < \text{hc\_max}_t$). Desempate por maior liquidez.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Candles de volume anormal (`>= 1,5×` a mediana) marcam **pegadas institucionais** (*institutional footprints*) — regiões onde grandes gestores montaram ou defenderam posições pesadas. Enquanto o preço fica preso abaixo da máxima desse candle, há oferta institucional retendo a alta. Quando o fechamento **rompe acima dessa máxima**, os vendedores daquele dia ficam presos no prejuízo (*short squeeze* / capitulação da oferta) e o rompimento tende a gerar continuidade. Ao retornar abaixo do teto da zona, a tese de rompimento é invalidada imediatamente e a posição é encerrada.
- **Calcanhar de Aquiles operacional (micro-margem e hiper-giro):** Como o nível de entrada (`> hc_max`) e o nível de saída (`< hc_max`) são o **exato mesmo preço sem banda de histerese**, qualquer oscilação de centavos em torno de `hc_max` gera disparos repetidos de entrada e saída (`806` trades em 1 ano — mais de `3` operações encerradas por pregão!). O resultado é uma **Expectativa Matemática muito fina (`+0,25%` ou `R\$ 11,19/op`)** e **Fator de Lucro `1,15`**, extremamente vulnerável a *slippage* real ou aumento de custos.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`BPAC11`** | 31 | `87,1%` | `+R\$ 6.643,87` |
| **`MOTV3`** | 14 | `78,6%` | `+R\$ 3.100,41` |
| **`RDOR3`** | 11 | `100,0%` | `+R\$ 1.958,20` |
| **`ENEV3`** | 7 | `100,0%` | `+R\$ 1.628,35` |
| **`GGBR4`** | 21 | `71,4%` | `+R\$ 1.588,81` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Apesar da notável estabilidade entre 1A (`+17,4%`, DD `-10,8%`) e 2A (`+17,1%`, DD `-11,1%`, Rank #12), a margem líquida de apenas **`+0,25%` por trade** (contra custo padrão ida+volta de `0,16%`) torna **muito improvável que sobreviva a `custos 2×` (`0,32%`)** na bateria de Robustez.
- **Ação recomendada:** Tier 2 — rodar **Robustez** para medir a quebra sob custos dobrados; se reprovar por atrito operacional, o sinal tem valor conceitual como filtro combinado (ou com saída na `hc_min` / banda de histerese, em vez de `hc_max`).

---

### Rank #11 — #86 Impulso de amplitude (1A)

- **Identificação:** `#86 Impulso de amplitude` (`impulso_amplitude`) · **Família:** Regime e volatilidade · **Fase:** C · **Arquétipo:** `EstrategiaIndice`
- **Execução:** `Backtest (> CDI)` individual · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · Versão 1 ano do Rank #03

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+17,4%`** | `14,2%` / `+17,0%` | `+3,2 pp` | `0,24` (`[-1,94; 1,95]`) | `-16,8%` / `1,04` | `90` (`48W / 42L` · `53,3%`) | `+1,23%` (`R\$ 121,85/op`) | `1,37` / `1,20×` |

#### Indicadores Inclusos
- **`#94 Oscilador de McClellan` (`19, 39`):** $\text{EMA}_{19}(\text{RANA}) - \text{EMA}_{39}(\text{RANA})$ sobre o universo de ações B3 (detalhado no [Rank #03](#rank-03--86-impulso-de-amplitude-2a)).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros:** `0` parâmetros livres. Entrada `99%` distribuída nas 10 ações mais líquidas quando `McClellan_{t-1} < -30` e `McClellan_t > McClellan_{t-1}`; saída total para CDI (`0%`) quando `McClellan` cruza `0` para baixo.

#### Racional Completo da Estratégia
- **Comparativo 1A vs. 2A:** Na janela mais curta (`2026`), a estratégia manteve exatamente o ritmo de ~`9` ciclos completos no ano (`90` operações = `9` ciclos × `10` blue chips) e continuou entregando **Expectativa Matemática ponderada sólida (`+1,23%` / `R\$ 121,85/op`)** e **Payoff positivo (`1,20×`)**, com a mesma base de bancos e infraestrutura financeira (`BPAC11`, `B3SA3`, `ITUB4`, `BBDC4`, `AXIA3`) puxando o resultado.
- **Ponto de atenção na janela recente:** O *drawdown* máximo subiu de `-9,3%` (em 2A) para **`-16,8%`** (em 1A), e o `IC 90%` abriu para `[-1,94; 1,95]`, refletindo uma reversão de mercado em que o repique após `McClellan < -30` sofreu novo mergulho antes de o oscilador cruzar zero. Ainda assim, terminou o ano `+3,2 pp` acima de um CDI de `14,2%`.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`BPAC11`** | 8 | `62,5%` | `+R\$ 5.826,92` |
| **`B3SA3`** | 8 | `75,0%` | `+R\$ 5.168,53` |
| **`ITUB4`** | 8 | `75,0%` | `+R\$ 2.862,20` |
| **`BBDC4`** | 8 | `75,0%` | `+R\$ 2.714,50` |
| **`AXIA3`** | 8 | `75,0%` | `+R\$ 2.329,20` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Confirma a estabilidade de `+1,23%` por operação em ativos de altíssima liquidez (margem mais de `7×` superior ao custo ida+volta de `0,16%`, o que favorece a resistência a custos em dobro).
- **Ação recomendada:** Tier 1 (junto com a visão 2A) — submeter à aba **Robustez** e avaliar sua correlação contra `#57 Fisher`, `#52 Desvio do VWAP` e `#56 Mercado lateral` para uso em portfólio combinado.

---

### Rank #12 — #35 Zona de alto volume (2A)

- **Identificação:** `#35 Zona de alto volume` (`zona_alto_volume`) · **Família:** Rompimento · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Maior número total de operações de todo o dossiê (`1.978` trades)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+17,1%`** | `14,3%` / `+36,3%` | `+2,8 pp` | `0,23` (`[-0,86; 1,41]`) | `-11,1%` / `1,54` | **`1.978`** (`1.340W / 634L` · `67,8%`) | `+1,99%`* (`R\$ 12,64/op`) | `1,17` / `1,85×`* *(fin. `0,55×`)* |

#### Indicadores Inclusos
- **`#87 Zona do candle de alto volume` (`1,5×`, `20` pregões):** máxima propagada (`hc_max`) do candle mais recente com volume `>= 1,5×` a mediana dos `20` pregões anteriores (detalhado no [Rank #10](#rank-10--35-zona-de-alto-volume-1a)).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros:** entrada no cruzamento `Fech > hc_max`; saída imediata em `Fech < hc_max`; `max_posicoes = 10` *(Walk-Forward: `[8, 10, 15]`)*. Desempate por maior liquidez.

#### Racional Completo da Estratégia
- **Consistência 2A vs. 1A:** É impressionante a simetria estatística entre as duas janelas: `+17,1%` (2A) vs. `+17,4%` (1A), Sharpe `0,23` vs. `0,24`, DD `-11,1%` vs. `-10,8%`, acerto `67,8%` vs. `66,0%`, FL `1,17` vs. `1,15` e ganho financeiro médio quase igual (`R\$ 12,64/op` vs. `R\$ 11,19/op`). Os mesmos líderes (`MOTV3`, `BPAC11`, `GGBR4`, `ENEV3`, `RDOR3`) figuram no Top 5 das duas janelas.
- **Limitação crítica:** Quase **2.000 trades em 2 anos (`~4` encerramentos/pregão)** geram um atrito operacional pesadíssimo; o excesso sobre o CDI (`+2,8 pp`) é inteiramente dependente de custos mínimos e ausência de *slippage* adicional.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MOTV3`** | 36 | `80,6%` | `+R\$ 5.523,61` |
| **`BPAC11`** | 57 | `73,7%` | `+R\$ 4.864,14` |
| **`GGBR4`** | 42 | `81,0%` | `+R\$ 4.785,76` |
| **`ENEV3`** | 26 | `96,2%` | `+R\$ 3.731,09` |
| **`RDOR3`** | 16 | `68,8%` | `+R\$ 2.968,84` |

#### Diagnóstico Crítico e Próximo Passo
- **Nota de auditoria:** `Expectativa +1,99%` e `Payoff 1,85×` são da fórmula pré-`c682796`; financeiramente, `1.340W / 634L` com `FL = 1,17` corresponde a *payoff* financeiro `0,55×` e `R\$ 12,64/op` (confirmado pelos `+0,25%` ponderados na janela de 1A).
- **Avaliação:** Tier 2 — boa estabilidade de sinal, porém **Fator de Lucro muito fino (`1,17`)** para uso isolado em conta real sem teste severo de custos em dobro.

---

### Rank #13 — #56 Mercado lateral (1A)

- **Identificação:** `#56 Mercado lateral` (`mercado_lateral`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · Confirmação da expectativa positiva ponderada do Rank #04

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+16,9%`** | `14,2%` / `+16,4%` | `+2,6 pp` | `0,34` (`[-1,90; 2,58]`) | **`-7,8%`** / `2,15` | `76` (`45W / 31L` · `59,2%`) | **`+1,56%`** (`R\$ 66,60/op`) | **`1,74`** / **`1,20×`** |

#### Indicadores Inclusos
- **`#21 Choppiness` (`14` pregões)** e **`#52 Bandas de Bollinger (%B)` (`20, 2`)** (detalhados no [Rank #04](#rank-04--56-mercado-lateral-2a)).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros:** entrada fixa em `Choppiness(14) > 61` **E** `%B(20, 2) < 0,1`; saída fixa em `%B > 0,8`; `max_posicoes = 10` *(Walk-Forward: `[8, 10, 15]`)*. Desempate por menor `%B`.

#### Racional Completo da Estratégia
- **Validação na janela recente (1A vs. 2A):** Esta execução é estratégica porque **valida com a fórmula ponderada atual** a integridade do `#56 Mercado lateral`:
  - **Expectativa Matemática `+1,56%` (`R\$ 66,60/op`)**, **Fator de Lucro `1,74`** e **Payoff financeiro `1,20×`** — ou seja, vence mais vezes do que perde (`59,2%`) **E** ganha mais quando acerta do que perde quando erra (`1,20×`), uma combinação rara em reversão à média!
  - **Giro moderado (`76` trades/ano ≈ `6` trades/mês)** com margem média quase **10× maior que o custo ida+volta (`0,16%`)**, tornando-a uma fortíssima candidata a **resistir a custos em dobro**.
  - **Drawdown exatamente idêntico ao da janela de 2A (`-7,8%`)**, evidenciando que o filtro de `Choppiness > 61` cumpre consistentemente seu papel defensivo.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`EQTL3`** | 4 | `100,0%` | `+R\$ 1.609,02` |
| **`CEAB3`** | 2 | `50,0%` | `+R\$ 1.230,69` |
| **`GGBR4`** | 3 | `100,0%` | `+R\$ 1.227,09` |
| **`RADL3`** | 3 | `100,0%` | `+R\$ 918,24` |
| **`WEGE3`** | 3 | `100,0%` | `+R\$ 867,50` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** **Tier 1 absoluto** (em par com a visão 2A no Rank #04). Lucros muito bem pulverizados (nenhum papel superou `R\$ 1.610`), giro baixo, payoff `> 1,2×`, DD `-7,8%` e zero parâmetros otimizados fora `max_posicoes`.
- **Ação recomendada:** Rodar imediatamente na aba **Robustez** (e posteriormente **Triagem**).

---

### Rank #14 — #67 Reversão de 1 mês (2A)

- **Identificação:** `#67 Reversão de 1 mês` (`reversao_1_mes`) · **Família:** Momentum entre ações *(contrarian mensal)* · **Fase:** B · **Arquétipo:** `EstrategiaMensal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Maior *drawdown* máximo do dossiê (`-24,6%`)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+16,5%`** | `14,3%` / `+35,1%` | `+2,3 pp` | `0,20` (`[-0,90; 1,56]`) | **`-24,6%`** / **`0,67`** | `170` (`91W / 79L` · `53,5%`) | `+2,84%`* (`R\$ 251,08/op`) | `1,57` / `1,49×`* |

#### Indicadores Inclusos
- **`#31 Taxa de variação (ROC)` (`21` pregões)** e **`#80 Giro financeiro mediano` (`60` pregões)** (detalhados no [Rank #05](#rank-05--67-reversão-de-1-mês-1a)).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros:** `janela = 21` pregões; `n_acoes = 10` (compra mensalmente as 10 maiores quedas líquidas do mês anterior; rebalanceamento fixo no 1º pregão de cada mês).

#### Racional Completo da Estratégia
- **Leitura de 2 anos vs. 1 ano:** Em 24 meses, a estratégia confirmou **Expectativa em reais muito alta (`R\$ 251,08/op`)**, `FL = 1,57` e giro baixo (`170` trades ≈ `7` trocas/mês). Entretanto, a janela mais longa expôs a sua vulnerabilidade central: **`Calmar = 0,67`** (DD de `-24,6%` para um excesso líquido de apenas `+2,3 pp` sobre o CDI) e **dependência extrema de `MGLU3`**, que sozinha gerou `+R\$ 23.786,47` — mais de dois terços de todo o lucro total da estratégia em 2 anos (`~R\$ 35.081`)!
- **Risco estrutural:** Sem um filtro de qualidade ou de tendência/solvência, comprar sistematicamente as maiores quedas do mês é equivalente a vender seguro contra falência/crise de governança.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MGLU3`** | 8 | `75,0%` | `+R\$ 23.786,47` |
| **`CYRE3`** | 4 | `100,0%` | `+R\$ 7.308,27` |
| **`ASAI3`** | 3 | `66,7%` | `+R\$ 6.607,42` |
| **`ECOR3`** | 1 | `100,0%` | `+R\$ 6.042,46` |
| **`CSAN3`** | 5 | `40,0%` | `+R\$ 5.646,80` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Tier 2 — risco-retorno fraco isoladamente (`Calmar 0,67`, alta concentração em `MGLU3`). Só faz sentido operar após **teste de Robustez com carteira mais diversificada (`n_acoes = 15` ou `20`)** ou combinada com estratégia defensiva para conter o DD de `-24,6%`.

---

### Rank #15 — #39 Preço mais negociado (1A)

- **Identificação:** `#39 Preço mais negociado` (`preco_mais_negociado`) · **Família:** Rompimento · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest (> CDI)` individual · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** Aprovada apenas em 1A com alto giro (`633` trades)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+16,5%`** | `14,2%` / `+16,1%` | `+2,3 pp` | `0,20` (`[-1,26; 1,82]`) | `-16,9%` / `0,98` | `633` (`448W / 184L` · **`70,8%`**) | `+0,37%`* (`R\$ 13,07/op`) | `1,22` / `—` *(fin. `0,50×`)* |

#### Indicadores Inclusos
- **`#69 Perfil de volume e preço mais negociado (POC)` (`60` pregões):** aproximação causal do *Point of Control* (*Volume Profile*): divide o intervalo `[mínima, máxima]` dos últimos `60` pregões em `10` faixas iguais de preço, acumula o volume negociado em cada faixa e retorna o **ponto central da faixa de maior volume acumulado**.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`janela = 60`, `10` faixas de preço).
  - **Regra exata:** fechamento **cruza acima** do `POC(60)` ($\text{Fechamento}_t > \text{POC}_t$ e $\text{Fechamento}_{t-1} \le \text{POC}_{t-1}$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** fechamento volta abaixo do `POC(60)` ($\text{Fechamento}_t < \text{POC}_t$). Desempate por maior liquidez.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Baseada em *Market Profile / Volume Profile*, o **POC** representa a zona de "valor justo" consensual onde compradores e vendedores mais trocaram lotes nos últimos 3 meses. Quando o preço rompe para cima desse polo de equilíbrio, quem vendeu no preço médio mais negociado passa a carregar prejuízo e precisa recomprar, enquanto compradores institucionais passam a defender o POC como novo suporte. Se o preço cai novamente abaixo do POC, o rompimento falhou e a operação é encerrada imediatamente.
- **Limitação estrutural (idêntica à `#35`):** Entrada (`> POC`) e saída (`< POC`) compartilham a **mesma linha sem margem de tolerância**. Em papéis consolidando em torno do POC, isso gera `633` trades/ano (`~2,5` encerramentos por pregão), diluindo o lucro médio para apenas **`R\$ 13,07/op`** (`+0,37%`, `FL = 1,22`), além de um DD relevante de **`-16,9%`** (`Calmar 0,98`).

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`MGLU3`** | 15 | `93,3%` | `+R\$ 6.729,71` |
| **`B3SA3`** | 36 | `77,8%` | `+R\$ 4.135,93` |
| **`RAIL3`** | 23 | `91,3%` | `+R\$ 2.995,80` |
| **`UGPA3`** | 20 | `90,0%` | `+R\$ 2.075,33` |
| **`BPAC11`** | 14 | `85,7%` | `+R\$ 1.986,84` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Tier 2 — taxa de acerto alta (`70,8%`), porém margem por trade muito estreita (`+0,37%`, `R\$ 13,07/op`), DD de `-16,9%` e risco elevado de quebrar no teste de **custos em dobro (`0,32%`)**. Note também que foi executada às `03:20 UTC` (antes do lote final de `22:16 UTC`, onde não apareceu aprovada na mesma bateria com o novo Parquet limpo — **recomenda-se reexecutar em 1A limpo antes de investir tempo na Robustez**).

---

### Rank #16 — #84 Índice de ações com média de 200 (2A)

- **Identificação:** `#84 Índice de ações com média de 200` (`bova11_media_200`) · **Família:** Regime e volatilidade · **Fase:** C · **Arquétipo:** `EstrategiaIndice`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Alerta:** **`⚠️ Amostra reduzida (20 operações < 30)`**

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+15,9%`** | `14,3%` / `+33,6%` | `+1,6 pp` | `0,17` (`[-0,86; 2,01]`) | `-16,9%` / `0,94` | **`20`** `⚠️` (`11W / 9L` · `55,0%`) | `+6,78%`* (**`R\$ 608,49/op`**) | `1,67` / `1,61×`* |

#### Indicadores Inclusos
- **`#99 Regime do índice (média de 200)` (`media = 200`):** constrói internamente o índice equiponderado das ações B3 da base (`_serie_indice`) e compara seu nível diário com sua `SMA(200)`.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `media = 200` *(faixa `50–300`, passo `10`; Walk-Forward: `[150, 200, 250]`)*.
  - **Regra exata:** quando `Índice B3 > SMA(200)`, aloca **`99%`** igualmente distribuídos na **cesta das 10 ações brasileiras mais líquidas do dia**.
- **Parâmetros de saída e gestão:** quando `Índice B3 <= SMA(200)`, zera a carteira (`0%`) e aplica **100% em CDI**.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Versão brasileira (adaptada exclusivamente para ações B3) do clássico filtro de tendência secular de **Meb Faber (2007, *A Quantitative Approach to Tactical Asset Allocation*)** e Jeremy Siegel. A média móvel de 200 pregões (~10 meses) separa ciclos macroeconômicos expansivos (*bull markets*, onde a volatilidade é menor e o prêmio de risco acionário compensa o CDI) de *bear markets* prolongados (onde ficar 100% em CDI protege o patrimônio e ainda entrega ~`14% a.a.`).
- **Por que teve apenas `20` trades (equivalente a `2` ciclos completos!):** Como cada entrada/saída movimenta simultaneamente a cesta de 10 ações (`PETR3`, `PETR4`, `VALE3`, `ABEV3`, `B3SA3`, etc.), **`20` trades encerrados significam apenas `2` viradas de regime em 2 anos**! Isso explica o altíssimo retorno por operação (`+6,78%` / `R\$ 608,49/op`), mas também significa **poder estatístico quase nulo** na janela de 2 anos (e explica por que o filtro de Robustez reprovaria automaticamente como **`Inconclusivo`** por `< 30` trades).

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`PETR3`** | 2 | `100,0%` | `+R\$ 7.346,98` |
| **`PETR4`** | 2 | `100,0%` | `+R\$ 6.464,11` |
| **`ABEV3`** | 1 | `100,0%` | `+R\$ 4.279,38` |
| **`VALE3`** | 2 | `50,0%` | `+R\$ 3.012,38` |
| **`B3SA3`** | 2 | `50,0%` | `+R\$ 1.584,11` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Tier 3 (amostra `< 30` trades e apenas `2` ciclos efetivos de regime). Apesar de ter embasamento teórico sólido como **filtro macro de regime** (por exemplo, para ligar/desligar outras estratégias), como estratégia isolada em janela curta de 1–2 anos não gera trades suficientes para validação estatística (`IC 90%` em `[-0,86; 2,01]`, DD `-16,9%` para `+1,6 pp` de excesso).

---

### Rank #17 — #42 RSI 14 sobrevendido (2A)

- **Identificação:** `#42 RSI 14 sobrevendido` (`rsi_14_sobrevendido`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (2A + 1A)** · Maior Fator de Lucro entre estratégias com ≥ 30 trades (**`5,14`**) e DD ultrabaixo (**`-3,2%`**)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+15,7%`** | `14,3%` / `+33,2%` | `+1,4 pp` | `0,33` (`[-0,86; 1,26]`) | **`-3,2%`** / **`4,84`** | `38` (`24W / 14L` · `63,2%`) | `+1,31%`* (`R\$ 195,30/op`) | **`5,14`** / `1,20×`* *(fin. `3,00×`)* |

#### Indicadores Inclusos
- **`#25 RSI` (`14` pregões):** Índice de Força Relativa clássico de Wilder (`alpha = 1/14`).
- **`#01 Média móvel simples (SMA)` (`200` pregões):** filtro de tendência primária de longo prazo.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `entrada = 30.0` *(faixa `15.0–40.0`, passo `2.5`; Walk-Forward: `[25.0, 30.0, 35.0]`)*. `RSI(14)` e `SMA(200)` fixos.
  - **Regra exata:** ação em sobrevenda profunda de médio prazo ($\text{RSI}_{14,t} < 30{,}0$) **E** preservando tendência primária de alta ($\text{Fechamento}_t > \text{SMA}_{200,t}$).
- **Parâmetros de saída e gestão:** `saida = 50.0` *(faixa `45.0–80.0`, passo `5.0`)*; `max_posicoes = 10` *(faixa `1–30`)*.
  - **Regra exata de saída:** normalização do oscilador ($\text{RSI}_{14,t} > 50{,}0$). Desempate por menor `RSI(14)` (`rank = -RSI14`).

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** É extremamente raro uma ação em tendência primária de alta (`Fech > SMA 200`) cair o suficiente para derrubar o **`RSI(14)` abaixo de `30`** (ao contrário do `RSI(2)`, que dispara com 2 dias de queda, o `RSI(14)` só rompe 30 após uma correção severa de 1–3 semanas!). Quando essa condição rara acontece **sem que o papel tenha perdido sua MM200**, trata-se quase sempre de uma realização técnica extrema em empresas estruturalmente sólidas (`ENEV3`, `USIM5`, `CPLE3`, `PRIO3`, `CURY3`). Comprando apenas nesses pontos "sniper" e mantendo o capital ocioso remunerado a `14,3% a.a.` no CDI durante a maior parte do tempo, a estratégia obteve **DD máximo de apenas `-3,2%`**, **Calmar `4,84`**, **`R\$ 195,30/op`** e **Fator de Lucro de `5,14`**.
- **Limitação (baixa frequência de sinais):** Pela própria raridade da confluência `RSI(14) < 30` **E** `Fech > SMA(200)`, gerou apenas `38` trades em 2 anos (e só `9` trades na janela de 1 ano — Rank #19), fazendo com que o excesso anual sobre o CDI seja modesto (`+1,4 pp`) porque o portfólio fica a maior parte do tempo em caixa (CDI).

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`ENEV3`** | 2 | `100,0%` | `+R\$ 1.429,40` |
| **`USIM5`** | 1 | `100,0%` | `+R\$ 1.247,41` |
| **`CPLE3`** | 3 | `66,7%` | `+R\$ 1.211,19` |
| **`PRIO3`** | 3 | `66,7%` | `+R\$ 920,06` |
| **`CURY3`** | 1 | `100,0%` | `+R\$ 841,41` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Excelente qualidade por operação (`FL = 5,14`, `R\$ 195,30/op`, DD `-3,2%`), ideal como **estratégia satélite de baixíssimo risco** em portfólio com CDI. Porém, na janela oficial de 1 ano cai abaixo do mínimo estatístico (`9` trades < `30`).
- **Ação recomendada:** Tier 2 — testar `entrada = 35` (vizinho superior na grade WF `[25, 30, 35]`) para verificar se aumenta o número de trades em 1A para `>= 30` preservando o baixíssimo *drawdown*.

---

### Rank #18 — #34 Gap de alta sustentado (1A)

- **Identificação:** `#34 Gap de alta sustentado` (`gap_alta_sustentado`) · **Família:** Rompimento · **Fase:** C · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Menor *drawdown* máximo (`-1,8%`) e maior Calmar (`8,62`)** entre estratégias com ≥ 30 trades

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+15,7%`** | `14,2%` / `+15,3%` | `+1,4 pp` | `0,33` (`[-1,53; 1,41]`) | **`-1,8%`** / **`8,62`** | `55` (`33W / 22L` · `60,0%`) | `+0,51%` (`R\$ 34,00/op`) | `1,45` / `0,97×` |

#### Indicadores Inclusos
- **`#85 Gap de abertura em ATR` (`14` pregões):** amplitude do salto de abertura padronizada pelo ATR da véspera: $\text{Gap\_ATR}_t = \frac{\text{Abertura}_t - \text{Fechamento}_{t-1}}{\text{ATR}_{14, t-1}}$.
- **`#45 ATR` (`14` pregões):** *Average True Range* de Wilder (normaliza o tamanho mínimo do gap para cada ação).

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada (usados na aprovação):** `gap_min_atr = 1.0` *(faixa `0.5–3.0`, passo `0.25`; Walk-Forward: `[0.75, 1.0, 1.5]`)*.
  - **Regra exata:** abre em *gap* de alta superior a `1 ATR` ($\text{Gap\_ATR}_t > 1{,}0$) **E** sustenta a força até o fim do pregão fechando acima da abertura ($\text{Fechamento}_t > \text{Abertura}_t$).
- **Parâmetros de saída e gestão:** `max_dias = 10` *(faixa `3–20`, passo `1`)*; `max_posicoes = 10` *(faixa `1–30`)*.
  - **Regra exata de saída (tripla proteção):** encerra se **(1)** fechar abaixo do fechamento anterior ao gap (`Fech < Fech_{t-1}`, fechamento do gap), **(2)** atingir **stop fixo intradiário** em `Fech_{t-1}`, **OU** **(3)** completar `10` pregões (`max_dias`). Desempate por maior liquidez.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Captura o fenômeno de **deriva pós-choque informacional (*Breakaway Gap / Post-Announcement Drift*)**. Quando uma empresa brasileira divulga resultado forte, recompra de ações, venda de ativo ou revisão de *guidance* fora do pregão, o papel abre em *gap* de alta (`> 1 ATR`). O filtro `Fechamento > Abertura` é crucial: ele descarta *gaps* de exaustão que são vendidos ao longo do dia e entra somente quando **compradores institucionais continuam acumulando durante todo o pregão**, gerando deriva positiva nos `5–10` pregões seguintes (ex.: `SUZB3` `+12,2%` em 8 pregões, `ENGI11` `+9,4%` em 7 pregões).
- **Por que teve DD de apenas `-1,8%` e Calmar `8,62`:** O stop fixo imediato na base do gap (`Fech_{t-1}`) corta perdas rapidamente quando o gap fecha, enquanto o horizonte curto (`max_dias = 10`) mantém a maior parte do capital rendendo `14,2%` no CDI e evita exposição prolongada a crises macro.
- **Risco estrutural:** Margem unitária moderada (`+0,51%` ou `R\$ 34,00/op`) e baixa exposição média, resultando em excesso anual discreto (`+1,4 pp` sobre o CDI) e alta sensibilidade a `atraso +1 pregão` (pois a entrada já ocorre na abertura do dia seguinte ao gap).

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`SUZB3`** | 1 | `100,0%` | `+R\$ 1.349,75` |
| **`CPFE3`** | 4 | `100,0%` | `+R\$ 1.057,02` |
| **`ENGI11`** | 5 | `80,0%` | `+R\$ 796,44` |
| **`BBDC3`** | 3 | `100,0%` | `+R\$ 733,09` |
| **`ISAE4`** | 3 | `100,0%` | `+R\$ 545,02` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Perfil defensivo impecável (`DD -1,8%`, `Calmar 8,62`, `60%` de acerto em `55` trades, `Payoff 0,97×`), com lucros muito bem distribuídos em utilidades, papel e bancos.
- **Ação recomendada:** Tier 2 — submeter à aba **Robustez** para verificar se `+0,51%`/op resiste a `custos 2×` (`0,32%`) e ao `atraso +1 pregão` (teste crítico para estratégias de gap).

---

### Rank #19 — #42 RSI 14 sobrevendido (1A)

- **Identificação:** `#42 RSI 14 sobrevendido` (`rsi_14_sobrevendido`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Status:** **Bi-aprovada (1A + 2A)** · **`⚠️ Amostra reduzida (9 operações < 30)`**

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+14,8%`** | `14,2%` / `+14,5%` | `+0,6 pp` | `0,15` (`[-1,00; 0,81]`) | **`-3,2%`** / `4,68` | **`9`** `⚠️` (`6W / 3L` · `66,7%`) | `+7,98%` (`R\$ 314,79/op`) | `102,55` / `51,28×` *(distorção amostral)* |

#### Indicadores Inclusos e Parâmetros
- **Indicadores:** `#25 RSI (14)` e `#01 SMA (200)`.
- **Parâmetros:** `entrada = 30.0`, `saida = 50.0`, `max_posicoes = 10` (idênticos ao [Rank #17](#rank-17--42-rsi-14-sobrevendido-2a)).

#### Racional Completo e Leitura Estatística
- **Por que `Fator de Lucro = 102,55` e `Payoff = 51,28×` não devem ser tomados ao pé da letra:** Em 1 ano inteiro, a condição `RSI(14) < 30` **E** `Fech > SMA(200)` disparou apenas **`9` operações** (`6` ganhos e `3` perdas). As 3 operações perdedoras incluíram ajustes residuais minúsculos (ex.: `PETR3` `4` ações = `-R\$ 1,02`), fazendo com que a soma total das perdas fosse quase zero (~`R\$ 28`) frente a ~`R\$ 2.860` de ganhos (`ENEV3`, `CPLE3`, `UGPA3`) — inflando artificialmente o quociente `Fator de Lucro = Ganhos / |Perdas|` para `102,55`.
- **Leitura correta:** A estratégia manteve o **mesmo DD ultrabaixo (`-3,2%`)** da janela de 2 anos, mas passou quase o ano inteiro 100% estacionada em CDI, gerando apenas `+0,6 pp` de excesso.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`ENEV3`** | 2 | `100,0%` | `+R\$ 1.227,41` |
| **`CPLE3`** | 3 | `66,7%` | `+R\$ 1.041,78` |
| **`UGPA3`** | 2 | `50,0%` | `+R\$ 564,20` |
| **`PETR4`** | 1 | `100,0%` | `+R\$ 0,72` |
| **`PETR3`** | 1 | `0,0%` | `-R\$ 1,02` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Tier 3 (com os parâmetros padrão `30/50` em 1A, será automaticamente marcada como **`Inconclusivo`** na Robustez por ter apenas `9` trades < `30`). Se houver interesse em operar este conceito na janela de 1A, testar flexibilizar `entrada = 35` para ampliar a amostra.

---

### Rank #20 — #82 Volume seco no recuo (2A)

- **Identificação:** `#82 Volume seco no recuo` (`volume_seco_recuo`) · **Família:** Volume e fluxo · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2024 → 28/12/2026` (2A) · **Capital:** `R\$ 100.000,00` · **Status:** **Única estratégia da família Volume e fluxo aprovada** (no limite exato da amostra: `31` trades)

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| **`+14,4%`** | `14,3%` / `+30,3%` | **`+0,1 pp`** | `0,06` (`[-1,53; 1,40]`) | **`-2,7%`** / **`5,32`** | `31` (`17W / 14L` · `54,8%`) | `+1,39%`* (`R\$ 83,61/op`) | `1,35` / `1,38×`* |

#### Indicadores Inclusos
- **`#61 Volume relativo` (`20` pregões):** razão entre a quantidade negociada no dia e a mediana dos `20` pregões anteriores (`shift(1)`).
- **`#02 Média móvel exponencial (EMA)` (`50` pregões):** filtro de tendência intermediária de alta.
- **`#45 ATR` (`14` pregões):** dimensionamento do stop inicial de proteção (`2 ATR`).
- **`#81 Canal de Donchian` (`10` pregões, na saída):** máxima dos `10` pregões anteriores usada como alvo de realização.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`3` quedas consecutivas, `volume relativo < 0,7x` nos 3 dias, `Fech > EMA 50`).
  - **Regra exata:** três fechamentos seguidos em queda ($C_t < C_{t-1} < C_{t-2} < C_{t-3}$) **E** volume contraído abaixo de `70%` da mediana em **todos os 3 pregões** ($VR_t, VR_{t-1}, VR_{t-2} < 0{,}7$) **E** tendência de alta preservada ($\text{Fechamento}_t > \text{EMA}_{50,t}$).
- **Parâmetros de saída e gestão:** `max_posicoes = 10` *(faixa `1–30`; Walk-Forward: `[8, 10, 15]`)*.
  - **Regra exata de saída:** realiza lucro ao romper a **máxima de `10` pregões** ($\text{Fechamento}_t > \max H_{10, t-1}$) **OU** encerra por **stop inicial de `2 × ATR(14)`**. Desempate por maior liquidez.

#### Racional Completo da Estratégia
- **Tese econômica e comportamental:** Conceito clássico de *Price & Volume Analysis* (Wyckoff / Mark Minervini — *VCP / Dry-Up Pullback*). Quando uma ação em tendência de alta (`Fech > EMA 50`) recua por 3 dias seguidos **com volume secando (`< 0,7x`) em todos os dias da queda**, o recuo revela **ausência de vendedores institucionais** — é apenas realização leve de varejo enquanto os grandes compradores mantêm suas posições intactas. Assim que a demanda retorna, o papel retoma a tendência com pouca resistência e busca rapidamente a máxima de 10 pregões (`ASAI3` `+12,0%`, `RDOR3` 3/3 acertos), protegido por um stop curto de `2 ATR`.
- **Por que o excesso foi quase zero (`+0,1 pp`):** A tríplice conjunção (`3 quedas` + `3 dias de volume < 0,7x` + `acima da EMA 50`) é altamente restritiva — gerou apenas `31` trades em 2 anos (`~15` trades/ano). Com exposição média muito baixa, o patrimônio andou quase colado ao CDI (`+14,4%` vs. `14,3%`), embora com **DD mínimo (`-2,7%`)** e **Calmar `5,32`**.

#### Principais Ações Contribuintes (`Top 5`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`RDOR3`** | 3 | `100,0%` | `+R\$ 2.541,89` |
| **`ASAI3`** | 1 | `100,0%` | `+R\$ 1.480,19` |
| **`USIM5`** | 3 | `100,0%` | `+R\$ 1.389,08` |
| **`CPFE3`** | 2 | `100,0%` | `+R\$ 1.051,30` |
| **`MOTV3`** | 1 | `100,0%` | `+R\$ 789,61` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** Tier 2/3 — tese gráfica/volumétrica elegante e super defensiva (`DD -2,7%`, `Payoff 1,38×`, 100% de acerto no Top 5), porém **margem sobre o CDI praticamente nula (`+0,1 pp`, Sharpe `0,06`)** e reprovada na janela de 1A (`+13,4% a.a.`, abaixo dos `14,2%` do CDI). Na aba **Robustez**, qualquer aumento de custo (`custos 2×`) derrubaria o retorno abaixo do CDI.

---

### Rank #21 — #51 MFI sobrevendido (1A)

- **Identificação:** `#51 MFI sobrevendido` (`mfi_sobrevendido`) · **Família:** Reversão à média · **Fase:** B · **Arquétipo:** `EstrategiaSinal`
- **Execução:** `Backtest em Lote (> CDI)` · **Janela:** `28/12/2025 → 28/12/2026` (1A) · **Capital:** `R\$ 100.000,00` · **Alerta Crítico:** **`⚠️ Apenas 1 única operação encerrada (`UGPA3`)`**

#### Métricas Auditadas

| Retorno Anual | CDI / Total | Excesso CDI | Sharpe (`IC 90%`) | DD Máx. / Calmar | Operações (`Acerto`) | Expectativa Mat. | Fator de Lucro / Payoff |
|---:|---:|---:|---|---:|---|---:|---:|
| `+14,2%` | `14,2%` / `+13,9%` | **`+0,01 pp`** | `0,02` (`[-0,63; 0,62]`) | `-1,6%` / `8,64` | **`1`** `⚠️` (`1W / 0L` · `100,0%`) | `+12,11%` (`R\$ 1.387,11/op`) *(1 trade!)* | `—` / `—` |

#### Indicadores Inclusos
- **`#66 Money Flow Index (MFI)` (`14` pregões):** versão do RSI ponderada pelo volume financeiro típico ($MF = \frac{H+L+C}{3} \cdot Q$) em `14` pregões: $100 - \frac{100}{1 + MF^+_{14} / MF^-_{14}}$.
- **`#01 Média móvel simples (SMA)` (`200` pregões):** filtro de tendência longa de alta.

#### Parâmetros de Entrada e Saída / Gestão
- **Parâmetros de entrada:** fixos (`MFI(14) < 20`, `Fech > SMA 200`).
- **Parâmetros de saída e gestão:** saída fixa em `MFI(14) > 50`; `max_posicoes = 10` *(Walk-Forward: `[8, 10, 15]`)*. Desempate por menor `MFI(14)`.

#### Racional Completo e Diagnóstico Estatístico
- **Tese econômica:** Busca o equivalente com volume da estratégia `#42 RSI 14 sobrevendido` — comprar uma ação em tendência primária de alta (`Fech > SMA 200`) somente quando o fluxo financeiro de 14 dias seca ao extremo (`MFI < 20`), indicando exaustão vendedora confirmada por volume.
- **Por que NÃO deve ser considerada aprovada na prática:** Exigir simultaneamente `MFI(14) < 20` **E** `Fech > SMA(200)` revelou-se restritivo ao extremo em 2026: **houve literalmente `1` única operação no ano inteiro** (`UGPA3`, comprada em `05/11/2026` a `R\$ 30,70` e vendida em `27/11/2026` a `R\$ 34,43`, lucro de `+12,15%` = `+R\$ 1.387,11`). Em 99% do ano, a carteira ficou 100% em CDI, terminando `0,01 pp` acima do CDI (`14,245%` vs. `14,233%`).
- **Atenção ao KPI "Melhor Expectativa":** É exatamente esse único trade vencedor de `+12,11%` em `UGPA3` que faz a base viva reportar `melhor_expectativa = +12,11%` quando o filtro **`Exigir ≥ 30 trades`** está desmarcado! Por isso, **marque sempre `Exigir ≥ 30 trades`** na aba **Aprovadas** ao ranquear por Expectativa Matemática.

#### Principais Ações Contribuintes (`Top 1`)

| Ticker | Trades | Acerto | Resultado Líquido |
|---|---:|---:|---:|
| **`UGPA3`** | 1 | `100,0%` | `+R\$ 1.387,11` |

#### Diagnóstico Crítico e Próximo Passo
- **Avaliação:** **Tier 3 — descartar para alocação real** (amostra `N = 1`, zero significância estatística; automaticamente reprovada como `Inconclusivo` na Robustez e na Triagem).

---

## 4. Síntese Transversal e Plano de Priorização para Validação de Robustez

### 4.1 Ações B3 Mais Recorrentes no Top 5 das 21 Aprovações

Analisando os ativos que mais geraram lucro líquido entre as 15 estratégias únicas aprovadas, emerge um padrão claro de **liquidez institucional + amplitude de swing** na B3:

| Ticker | Setor B3 | Aparições no Top 5 (das 21) | Estratégias onde mais brilhou |
|---|---|---:|---|
| **`BPAC11`** | Financeiro | **6** | `#86` (2A/1A), `#56` (2A), `#35` (1A/2A), `#39` (1A) |
| **`MGLU3`** | Consumo / Varejo | **6** | `#67` (1A/2A — líder isolada), `#39` (1A), `#37` (1A), `#56` (2A), `#100` |
| **`B3SA3`** | Financeiro | **5** | `#86` (2A/1A), `#13` (2A), `#39` (1A), `#84` (2A) |
| **`GGBR4`** | Materiais / Siderurgia | **5** | `#35` (1A/2A), `#13` (2A), `#56` (1A), `#100` |
| **`ASAI3`** | Consumo / Varejo | **4** | `#52` (1A — líder), `#67` (1A/2A), `#82` (2A) |
| **`CEAB3`** | Consumo / Varejo | **4** | `#57` (2A/1A), `#37` (1A), `#56` (1A) |
| **`USIM5`** | Materiais / Siderurgia | **4** | `#57` (2A/1A), `#42` (2A), `#82` (2A) |
| **`UGPA3`** | Petróleo e Gás | **4** | `#100`, `#39` (1A), `#42` (1A), `#51` (1A) |
| **`RDOR3`** | Saúde | **4** | `#13` (2A — líder), `#35` (1A/2A), `#82` (2A — líder) |
| **`ENEV3`** | Utilidades / Energia | **4** | `#42` (2A/1A — líder), `#35` (1A/2A) |

> [!TIP]
> **Sinal de alerta de concentração:** Estratégias cujo lucro vem espalhado em `5` ativos de setores distintos com resultados equilibrados (como `#52 Desvio do VWAP`, `#57 Fisher` e `#56 Mercado lateral`) têm **muito mais chance de sobreviver fora da amostra** do que estratégias dominadas por um único *outlier* (como `#67 Reversão de 1 mês` com `MGLU3`).

### 4.2 Mapa de Priorização (Tiers 1, 2 e 3) para Próxima Etapa no Laboratório

```mermaid
flowchart LR
    T["21 Aprovações (15 Estratégias Únicas)\nNível 1: Backtest > CDI"]

    T --> T1["TIER 1 — Prioridade Máxima\n(Validar Robustez Agora)\n• #57 Fisher (Bi-aprov., Sharpe 1,27)\n• #56 Mercado lateral (Bi-aprov., IC90 -0,02)\n• #52 Desvio do VWAP (CAGR +32,9%, FL 2,69)\n• #86 Impulso de amplitude (Bi-aprov., 0 parâm.)\n• #100 Carteira de estratégias (Reexecutar s/ BOVA11)"]

    T --> T2["TIER 2 — Acompanhamento / Stress Test\n(Atenção a Giro, Custos ou DD)\n• #37 Canal linear (Romp. líder, IC90 largo)\n• #34 Gap de alta sustentado (Calmar 8,62, atraso +1d)\n• #67 Reversão de 1 mês (DD -24,6%, foco MGLU3)\n• #42 RSI 14 (2A forte FL 5,14; testar entrada=35 em 1A)\n• #13 PSAR+ADX / #35 Zona Vol / #39 POC (giro muito alto)\n• #82 Volume seco (+0,1 pp sobre CDI)"]

    T --> T3["TIER 3 — Descartar p/ Alocação Isolada\n(Amostra < 30 Trades)\n• #84 Índice MM200 (20 trades = 2 ciclos)\n• #42 RSI 14 em 1A (9 trades, FL distorcido)\n• #51 MFI sobrevendido (1 único trade)"]
```

### 4.3 Roteiro Objetivo de Validação Recomendado (na aba Robustez)

Antes de considerar qualquer uma das 21 aprovações para acompanhamento em dinheiro real, execute o seguinte roteiro na aba **Robustez** (`/laboratorio` → **Robustez**, janela de 1 ano, ações puras B3):

1. **Rodar primeiro as 5 candidatas do Tier 1** (`#57 Fisher`, `#56 Mercado lateral`, `#52 Desvio do VWAP`, `#86 Impulso de amplitude` e reexecução limpa de `#100 Carteira de estratégias`):
   - Verificar se atingem veredicto **`Resistiu`**: `trades >= 30`, `sharpe_ic90[0] > 0` e `retorno(custos 2×) >= CDI`.
   - Inspecionar o cenário **`atraso +1 pregão`** (crítico especialmente para `#52`, `#57` e `#86`).
2. **Ativar sempre o filtro `Exigir ≥ 30 trades`** na aba **Aprovadas** para eliminar automaticamente as distorções de `#51` (`1` trade), `#42 1A` (`9` trades) e `#84` (`20` trades).
3. **Executar a `Triagem (100)`** com foco nas famílias vencedoras (`Reversão à média`, `Rompimento` e `Regime e volatilidade`) para testar correção de múltiplas tentativas (**Deflated Sharpe Ratio ≥ 0,95**), estabilidade de parâmetros vizinhos (`±20%`), descorrelacionamento (`ρ <= 0,70`) e validação final na janela de reserva fora da amostra.

---

> **Aviso obrigatório:** *Resultado passado não garante resultado futuro.* Todas as 21 aprovações documentadas neste dossiê representam resultados de simulação histórica em **Nível 1 (`Backtest > CDI`)** e exigem aprovação nas etapas de **Robustez** e **Triagem fora da amostra** para evidência estatística mais sólida. Este material tem finalidade exclusivamente educacional e quantitativa, não constituindo recomendação de investimento.
