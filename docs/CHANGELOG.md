# Changelog

All notable changes to this project will be documented in this file.

## [Não lançado]

### Added (Laboratório de Ações B3 — Fases 1 e 2, Tarefas 0 a 12)
- **Motor causal de backtest em ações da B3** ([backend/backtest_acoes/](../backend/backtest_acoes/)):
  - Regras anti-look-ahead (decisão no fechamento `t`, execução na abertura `t+1`, liquidez e limite de 5% do volume, stop no pior entre stop e abertura, fechamento por iliquidez com 50% de deságio, caixa livre remunerado pelo CDI diário do BCB, custos B3/slippage configuráveis) e suíte `estrategia_ve_futuro` / `indicador_ve_futuro`.
  - **Ingestão oficial B3 (COTAHIST) + Supabase Storage** ([cotacoes_store.py](../backend/services/cotacoes_store.py), [eventos_store.py](../backend/services/eventos_store.py)):
    parser streaming em bytes (`TIPREG=01`, `TPMERC=010`, `CODBDI 02/14`), Parquets anuais (`2022–2026`, `694.904` linhas, `17,14 MB`) sincronizados automaticamente no bucket privado `laboratorio-cotacoes`, `6.587` eventos corporativos na tabela `eventos_corporativos`, filtro de choques sistêmicos na quarentena (`>= 8` ativos com queda >35% no mesmo dia, ex.: `2026-10-26`) e carga otimizada dos 5 anos em **21,14s** (`1.244` pregões × `1.678` ações ativas, `194` em quarentena).
  - **Tarefa 10 — Adaptador causal dos indicadores do projeto** ([adaptador.py](../backend/backtest_acoes/leitura/adaptador.py)):
    envolve `calcular_indicadores` sempre sobre preços ajustados, atrasa pivôs confirmados por `pivot_ordem`, expõe via `Visao.leitura()` com cache por versão dos dados e do código (**0 colunas** com vazamento futuro em `indicador_ve_futuro`; benchmark em **400 ações reais** de 2026: 51 colunas em **58,18s**, **38,2 MB**, cache hit em **0,0000s**).
  - **Tarefa 11 — Catálogo completo de 100 indicadores e 100 estratégias** ([indicadores_extras.py](../backend/backtest_acoes/leitura/indicadores_extras.py), [registro.py](../backend/backtest_acoes/leitura/registro.py), [estrategias_base.py](../backend/backtest_acoes/estrategias_base.py), [catalogo_estrategias.py](../backend/backtest_acoes/catalogo_estrategias.py)):
    todos os **100 indicadores** causais (6 famílias, `0/100` vazando futuro) e todas as **100 estratégias** (4 `Pronta`, 55 `Fase B`, 31 `Fase C`, 10 `Fase D` — **95 executáveis agora** e aprovadas em `estrategia_ve_futuro` com desdobramento pós-corte; 5 de Fase D explicitamente sinalizadas como indisponíveis aguardando datas oficiais de balanços/anúncio/fundamentos CVM).
  - **Tarefa 12 — Protocolo anti-overfitting de Triagem** ([triagem.py](../backend/backtest_acoes/triagem.py)):
    reserva os últimos `504` pregões (~2 anos) sem tocar, compara com Entradas Aleatórias (#4), CDI e BOVA11, calcula **Deflated Sharpe Ratio** (Bailey & López de Prado, 2014) contabilizando variações de parâmetro, exige ≥ 30 trades, custos em dobro > CDI, estabilidade de vizinhos (±20%), agrupamento por correlação (> 0,70 mantendo 1 por cluster), avaliação única na reserva e placar completo (aprovadas + reprovadas).
  - **Medições empíricas de aceite registradas:**
    - *Tarefa 8 (Robustez — 100 sementes independentes da estratégia aleatória #4 em mercado sintético neutro):* **`Resistiu` 5/100 (5%)**, `Frágil` 87/100, `Inconclusivo` 8/100.
    - *Tarefa 12 (Dados embaralhados — 10 rodadas × 95 estratégias):* **≤ 1 aprovada em 10/10 rodadas (100%, média 0,00 aprovadas)**.
    - *Tarefa 12 (Triagem real B3 2022–2026 — 95 estratégias em 1.678 ações, seleção 2022–2024 vs reserva 2025–2026, 134,5s):* CDI seleção **12,15% a.a.** (reserva **14,21% a.a.**), BOVA11 **+6,92% a.a.**, Aleatória **-8,78% a.a.**; Sharpe nulo DSR (`N=95`) **1,47**; top brutas na seleção `#66 Momentum sem índice` (+20,51% a.a., Sharpe `0,60`), `#68 Rotação de setores` (+18,97% a.a.) e `#58 Momentum 12-1` (+17,22% a.a.); **0/95** aprovadas após correção DSR (resultado esperado sob Selic alta em janela de seleção de 3 anos).
  - **API, Fila, Scheduler e UI (`/laboratorio`)** ([laboratorio.py](../backend/api/routers/laboratorio.py), [laboratorio_service.py](../backend/services/laboratorio_service.py), [laboratorio_worker.py](../backend/services/laboratorio_worker.py), [023_laboratorio.sql](../supabase/migrations/023_laboratorio.sql), [024_laboratorio_triagem.sql](../supabase/migrations/024_laboratorio_triagem.sql), [025_laboratorio_backtest_lote.sql](../supabase/migrations/025_laboratorio_backtest_lote.sql), [page.tsx](../src/app/laboratorio/page.tsx), [BacktestTab.tsx](../src/components/laboratorio/BacktestTab.tsx), [ResultadoLotePanel.tsx](../src/components/laboratorio/ResultadoLotePanel.tsx), [TriagemTab.tsx](../src/components/laboratorio/TriagemTab.tsx), [AprovadasTab.tsx](../src/components/laboratorio/AprovadasTab.tsx)):
    escopo restrito exclusivamente a **ações brasileiras da B3** (`eh_acao_b3` via ISIN oficial `ACN`/`CDA`/`UNT` — removidos 1.005 BDRs, 315 ETFs, FIIs, opções e recibos; 544 ações limpas em 9,98 MB no Supabase Storage), **janela máxima de 1 ano para trás** (`366` dias corridos / até `252` pregões, com controle de nº de pregões na UI e hidratação do Storage limitada aos 2 anos mais recentes para aliviar memória e tráfego), endpoints `/laboratorio/estrategias`, `/laboratorio/indicadores`, `/laboratorio/mercado`, `/laboratorio/aprovadas` e `/laboratorio/execucoes` (`backtest`, `backtest_lote`, `robustez`, `triagem`), backtest em 3 modos (**1 Estratégia**, **Por Categoria** e **Backtest Inteiro** executando todas as 95 estratégias de uma única vez com integração automática na aba **Aprovadas**), coluna/KPI de **Expectativa Matemática** por operação (`%`, `R$/op`, ganho/perda médios e payoff com ordenação e exportação CSV), worker inline ou externo e tela `/laboratorio` com 5 abas.

### Added (Ciclo P0–P2 — Confiabilidade, Integração, Ciclo de Vida, Confluência & Estresse)
- **Fase 1 (P0 — Confiabilidade & Dados):**
  - Proxy Next.js `GET /api/market` e atualização de [TickerBar.tsx](../src/components/TickerBar.tsx) com cotações reais da B3 (selo `Mercado B3` online / `Referência (Offline)` em falha).
  - Selo explícito de origem do prêmio (**`Book B3`** vs **`Estimado BS`**) em [SignalCard.tsx](../src/components/SignalCard.tsx) e na tabela de [scanner/page.tsx](../src/app/scanner/page.tsx).
  - Adição das 8 reuniões do calendário **COPOM 2027** em [event_service.py](../backend/services/event_service.py).
- **Fase 2 (P1 — Integração Scanner → Montagem & Persistência):**
  - Botão **Simular na Montagem** em [SignalCard.tsx](../src/components/SignalCard.tsx) e [OpportunityInspector.tsx](../src/components/OpportunityInspector.tsx) com pré-carregamento via query params (`?tk=...&type=...&strike=...&exp=...`) em [montagem/page.tsx](../src/app/montagem/page.tsx).
  - Persistência automática em `localStorage` com botão **Restaurar exemplo** para `/montagem` e `/portfolio` ([montagem-link.ts](../src/lib/montagem-link.ts)).
- **Fase 3 (P1 — Ciclo de Vida Automático dos Sinais):**
  - Motor [signal_lifecycle.py](../backend/services/signal_lifecycle.py) (`ACTIVE` → `TARGET_1` → `TARGET_2` → `STOPPED` → `EXPIRED`), endpoint `POST /signals/lifecycle/refresh`, job no `APScheduler`, migration idempotente [021_signals_lifecycle_status.sql](../supabase/migrations/021_signals_lifecycle_status.sql) e badges/filtros de status em [signals/page.tsx](../src/app/signals/page.tsx).
- **Fase 4 (P1/P2 — 12 Indicadores, 4 Métricas de Opções & Motor de Confluência):**
  - 12 indicadores complementares em [indicators.py](../backend/domain/indicators.py) (`Ichimoku`, `Aroon`, `Parabolic SAR`, `Stoch RSI`, `Williams %R`, `TSI`, `PPO`, `Divergência MACD`, `Pivot Points`, `A/D Line`, `HV/IV Percentile`, `IV–HV Spread`).
  - Motor [confluence.py](../backend/domain/confluence.py) com 5 engines normalizadas (`0–100`) e pesos adaptativos (`MOMENTUM`, `REVERSAO`, `EXPLOSAO`), 4 métricas quantitativas (`EV`, `IV Skew`, `IV Term Structure`, `Liquidity Score`), bloco **Confluência Técnica** na UI e atualização de [metodologia-data.ts](../src/lib/metodologia-data.ts).
- **Fase 5 (P2 — Polimento do Scanner & Estresse no Portfólio):**
  - Filtros persistentes em `localStorage` no Scanner e gráfico SVG de **Payoff no vencimento** dentro de [OpportunityInspector.tsx](../src/components/OpportunityInspector.tsx).
  - **Matriz de Cenários de Estresse** (`Spot ±5%` × `IV ±10pp` + `+0/+1/+5/+10d` via Black-Scholes) e **Exposição por Faixa de Vencimento (DTE)** em [PortfolioDashboard.tsx](../src/components/PortfolioDashboard.tsx).

### Security (incidente de 2026-12-06)
- **Chave secreta do Supabase no JavaScript público**: `NEXT_PUBLIC_SUPABASE_ANON_KEY` no Vercel continha a chave
  `sb_secret_` (variável atualizada em 25/05), embutida no bundle do site. Ações fora do código: revogar a chave no
  Supabase, recriar a variável com a chave publicável (tipo Config) e remover `SUPABASE_SERVICE_ROLE_KEY` do Vercel.
- **Trava no build** ([public-env-guard.mjs](../scripts/public-env-guard.mjs)): `prebuild` falha se alguma
  `NEXT_PUBLIC_*` tiver chave `sb_secret_` ou JWT `service_role`; `postbuild` varre `.next/static` atrás do mesmo.
  Roda no Vercel e no CI via `npm run build`.
- **RLS de `signals`** ([020_rls_endurecimento.sql](../supabase/migrations/020_rls_endurecimento.sql)): removidas as
  policies de escrita abertas a `PUBLIC` (entre elas `service_role pode inserir` com `WITH CHECK (true)`) e as leituras
  duplicadas; ficam `anon_read_signals` e `service_role_full_access`. Já aplicado em produção; a migração registra o
  estado e liga RLS em todas as tabelas do app.
- **Removidas** as rotas `/api/auth/register` (cadastro aberto, e-mail já confirmado, sem limite) e `/api/db/signals`
  (POST inseria dados arbitrários com a chave de serviço), além de `supabase-admin.ts` e `supabase-db.ts` (sem uso;
  mutações direto do navegador). A remoção entrou no commit `dc1ab20` (mensagem de estilo de UI, feito em paralelo).

### Added (Montagem — Simulador de Opções B3)
- **Novo menu `Montagem` (`/montagem`)** ([page.tsx](../src/app/montagem/page.tsx), [SiteNav.tsx](../src/components/SiteNav.tsx), [SiteFooter.tsx](../src/components/SiteFooter.tsx)):
  simulador interativo de estruturas de opções B3 com motor Black-Scholes 252 DU ([montagem-engine.ts](../src/lib/montagem-engine.ts)),
  gestão de carteira e simulação estocástica GBM ([montagem-state.ts](../src/lib/montagem-state.ts)), gráficos SVG responsivos de payoff/POP/sparkline
  ([MontagemCharts.tsx](../src/components/montagem/MontagemCharts.tsx)) e 5 abas completas ([MontagemTabs.tsx](../src/components/montagem/MontagemTabs.tsx)):
  - **Visão geral**: KPIs com POP, gráfico de payoff (`No vencimento`/`Hoje`/`Ambos`), leitura rápida, Gregas + volatilidade (`IV/VH`), pernas, cenários de preço e evolução até o vencimento.
  - **Montagem**: 12 templates de estratégias, edição perna a perna com série B3, cadastro de novos ativos, prévia de payoff/taxas e modal animado de execução.
  - **Desmontagem**: total, parcial por pernas/% ou por alvo automático (`TP`/`SL`) com disparo automático na simulação.
  - **Rolagem**: tradicional, com ajuste de strike ou parcial, multiplicador de quantidade, comparativo de 3 curvas de payoff e impacto líquido.
  - **Histórico**: registro completo de montagens, desmontagens, rolagens, vencimentos e alvos por operação ou carteira inteira.

### Fixed
- **Gatilhos G24–G28/B24–B28 em shadow** ([core_engine.py](../backend/services/core_engine.py), [settings.py](../backend/core/settings.py)):
  os gatilhos de cobertura v3 somavam até +16 pts direto no score e suprimiam `G3`/`G8`/`B3`/`B11`
  sem recalibrar `min_score` (máximo 43 → 59). Novo flag `gatilhos_v3_mode` (default `shadow`,
  env `MOTOR_GATILHOS_V3_MODE`): em shadow pontuam 0, não suprimem contra-sinais, ficam fora das
  listas principais (texto do sinal, famílias, classe) e vão para `gatilhos_v2_ids`/`gatilhos_v2`
  como os PUCK, medidos na query 10 de `supabase/queries/fase4_monitor_shadow.sql`. O
  `setup_operacional` também lê `gatilhos_v2_ids`, então o selo/filtro de Setup não muda.
  `ativo` restaura o comportamento anterior.
- **Grade real de opções (`opcoes.net.br`)** ([backend/services/data_providers.py](../backend/services/data_providers.py)):
  `_fetch_chain` validava `data.get("success") != "data"`, mas a API retorna booleano
  `"success": True`, descartando todas as séries reais (inclusive `BOVA11`, semanais `W1–W5` e
  mensais). Corrigido para aceitar `True` e liberada a grade real completa de ações e ETFs.
- **Liquidez no sinal** ([backend/services/core_engine.py](../backend/services/core_engine.py)):
  `_montar_sinal` não propagava `oi`, `bid`, `ask`, `spread_pct`, `vxbr`, `evento_label` e
  `filtro_liquidez_*` da estrutura para o sinal — Supabase, SignalCard e Telegram recebiam
  `NULL` desde `ba78144` (02/jul). A telemetria shadow da Fase 4 recomeça a partir deste fix.
- **CI e build TypeScript**: instalado `pytest-asyncio` no workflow de CI para os testes async
  de `tests/test_mcp_agents.py`; corrigido `result.error.issues` (Zod v4) em
  `frontend/types/signal.ts` / `scripts/generate_ts_types.py` e excluído `tests/e2e` do
  `tsconfig.json`.

### Added (Scanner — Séries ITM / ATM / OTM)
- **Seleção híbrida por moneyness** ([backend/domain/moneyness.py](../backend/domain/moneyness.py)):
  suporte a séries `ITM` (Δ ~0,72, alvos +15%/+35%/+70%, stop -20%), `ATM` (Δ ~0,50, alvos
  +20%/+60%/+120%, stop -30%) e `OTM` (parâmetros atuais intactos). Prioriza `|delta|` na
  grade real do vencimento ([data_providers.py](../backend/services/data_providers.py)) com
  fallback determinístico por distância % do spot.
- **Perfis de risco calibrados por moneyness** ([risk_profiles.py](../backend/domain/risk_profiles.py)):
  faixas de `|delta|` ajustadas para `ATM` e `ITM` mantendo `OTM` inalterado.
- **API e isolamento da telemetria OTM**: `moneyness=ITM|ATM|OTM` nos endpoints de scan
  (único, batch e SSE); scans manuais `ITM`/`ATM` não poluem o cooldown nem a telemetria OTM.
- **Frontend**: seletor prévio `ITM · ATM · OTM` em `/scanner` ([MoneynessSelector.tsx](../src/components/MoneynessSelector.tsx))
  e badge/rótulo de strike e stop calibrado no [SignalCard.tsx](../src/components/SignalCard.tsx).
- **Filtro e selo de volatilidade**: classificação em 4 regimes (`Baixíssima`, `Baixa`, `Alta`,
  `Altíssima` por `iv_rank` com fallback para IV/HV anualizada em [volatility-filter.ts](../src/lib/volatility-filter.ts)),
  selo `Vol: ...` com tooltip detalhado no [SignalCard.tsx](../src/components/SignalCard.tsx) e
  filtro instantâneo [VolatilidadeSelector.tsx](../src/components/VolatilidadeSelector.tsx) em `/scanner`.
- **Scan único com filtragem instantânea em `/scanner`**: `analisar_ativo_todas_series` e
  `moneyness=ALL` carregam `OTM`, `ATM` e `ITM` em uma única passada sem custo extra de rede;
  o frontend guarda todos os sinais brutos em memória e `sessionStorage` para filtrar por
  série, direção (`CALL`/`PUT`), volatilidade, perfil, ticker e sliders numéricos na hora sem
  re-escanear.
- **Pacote Anti-Ruído v1** ([indicators.py](../backend/domain/indicators.py), [signal_quality.py](../backend/domain/signal_quality.py)):
  adicionados Kaufman Efficiency Ratio (`ker`), Choppiness Index (`chop`), esticamento em ATR
  (`atr_stretch`), TTM Squeeze (`squeeze_on`/`squeeze_release`), tendência semanal MTF via
  resample (`mtf_tendencia`/`mtf_alinhado`), Expected Move (1σ) + Breakeven da opção e
  classificação `qualidade_sinal` (`Sinal limpo` / `Atenção` / `Ruidoso`). Exibidos no
  [SignalCard.tsx](../src/components/SignalCard.tsx) e filtráveis instantaneamente em `/scanner`
  (`Sem ruído`, `Sem vetos`, `Semanal ✓`, `Squeeze ⚡`).
- **Vencimento mensal com rolagem automática, Presets de Estratégia e universo ampliado**:
  `_proximo_vencimento_b3` prioriza a 3ª sexta mensal com `DTE ≥ 15` (rolando para o mês seguinte
  para evitar o penhasco de Theta); sinais passam a carregar `setup_operacional` (`Rompimento 20D`,
  `Pullback Tendência`, `Explosão Squeeze`, `Reversão de Exaustão`, `Momentum / Continuação`),
  `premio_pct_spot`, `plano_gestao` e `alerta_rolagem`; adicionados presets instantâneos
  **Tendência (ATM/ITM)** e **Explosão (OTM)** em `/scanner` e incluídos `ASAI3`, `VBBR3`,
  `UGPA3`, `SIMH3`, `BOVA11` e `SMAL11` no universo do scanner.
- **Pacote Cobertura & Qualidade v2** ([indicators.py](../backend/domain/indicators.py), [scoring.py](../backend/domain/scoring.py), [signal_quality.py](../backend/domain/signal_quality.py), [core_engine.py](../backend/services/core_engine.py)):
  adicionados 4 pares de gatilhos direcionais (`G24`/`B24` Rompimento Donchian 20D confirmado +
  supressão de contra-sinais `B3`/`B11` e `G3`/`G8` em rompimentos válidos, `G25`/`B25` Pullback
  na Tendência na EMA21, `G26`/`B26` Disparo TTM Squeeze direcional, `G27`/`B27` VWAP 20D + CMF e
  `G28`/`B28` Tendência Estrutural Alinhada com +4 pts — impulso ≥ 1,2% acima/abaixo de EMA9/21/50/200
  + SuperTrend + OBV + ADX ≥ 18 e supressão de contra-sinais `G3`/`G8` e `B3`/`B11`),
  correção de volume direcional (`G5`/`B10` respeitando a direção do candle), `ROC 10d` e **Força
  Relativa 20d vs IBOV** (`BOVA11` cacheado por 15 min) integrados à `qualidade_sinal`, ao
  [SignalCard.tsx](../src/components/SignalCard.tsx) e aos filtros instantâneos de **Setup** e
  **RS vs IBOV ✓** em `/scanner`.
- **Redesign institucional do `/scanner` e `SignalCard`** ([SignalCard.tsx](../src/components/SignalCard.tsx), [OpportunityInspector.tsx](../src/components/OpportunityInspector.tsx), [ScannerFilterPanel.tsx](../src/components/ScannerFilterPanel.tsx), [page.tsx](../src/app/scanner/page.tsx)):
  novo layout cockpit master-detail com barra superior (`Novo scan` + 3 KPIs `Séries`, `Alta qualidade` e `Ativos`),
  painel compacto de filtros com dropdowns por categoria e chips removíveis de `Filtros ativos`,
  oportunidades agrupadas por ativo com `Comparação de vencimentos` lado a lado, alternância `Cards / Tabela`,
  ordenação (`Score`, `DTE`, `Prêmio`, `R/R`), `SignalCard` horizontal com faixa de 6 métricas + `Plano operacional`
  e painel lateral fixo **Análise da oportunidade** (`OpportunityInspector`).
- **Multi-vencimentos (Semanais + Mensais) e Painel de Filtros Unificado** ([options_math.py](../backend/domain/options_math.py), [data_providers.py](../backend/services/data_providers.py), [core_engine.py](../backend/services/core_engine.py), [ScannerFilterPanel.tsx](../src/components/ScannerFilterPanel.tsx)):
  `analisar_ativo_todas_series` passa a gerar oportunidades para os próximos 2 vencimentos semanais
  reais da B3 (apenas onde o ativo possui série semanal negociada) + 3 vencimentos mensais (até
  ~2,5 meses à frente) na mesma passada, com `vencimento_data`, `tipo_vencimento` (`SEMANAL`/`MENSAL`)
  e `codigo_semana` exibidos no [SignalCard.tsx](../src/components/SignalCard.tsx) e deduplicação
  canônica na persistência/Telegram ([scan.py](../backend/api/routers/scan.py)). Novo
  [ScannerFilterPanel.tsx](../src/components/ScannerFilterPanel.tsx) unifica todos os filtros em
  card próprio com títulos destacados (`Vencimento`, `Estratégia`, `Direção (CALL / PUT)`,
  `Moneyness`, `Volatilidade`, `Tendência & Setup`, `Perfil do Investidor`, `Anti-Ruído & Confirmações`)
  e revisa os `Filtros Avançados (Numéricos)` (`Score Mínimo`, `DTE` sem bug de `NaN`, `Faixa de Delta`,
  `Volume Médio da Ação` com unidade explícita e `Prêmio Máximo R$`).

### Added (Scanner — Etapa 1: perfis de risco, informativo)
- **Perfis Conservador/Moderado/Agressivo** ([backend/domain/risk_profiles.py](../backend/domain/risk_profiles.py)):
  avaliação por spread, OI, DTE, |delta|, cotação real, evento e VXBR, com motivo de cada
  reprovação e ressalvas. Não altera score, classe nem emissão.
- Sinal carrega `perfis_risco` (com proteção fail-safe em `analisar_ativo`); persistido na
  coluna JSONB `signals.perfis_risco` (migração 019).
- Frontend: selos de perfil no `SignalCard` (motivo no tooltip), ocultação do selo
  "Liquidez normal" quando não há dados de OI/spread, e seletor de perfil na página
  `/scanner` que refiltra sem novo scan.

### Added (Camada PUCK — shadow)
- **Indicadores PUCK** ([backend/domain/indicators.py](../backend/domain/indicators.py)):
  `ema50`, `clv` (Close Location Value), zona do High Candle institucional
  (`hc_max`/`hc_min`, volume > 1.5× média20; sentinela ±inf antes do primeiro candle
  institucional — fail-safe que não envenena o `dropna` do pipeline), `cmf_norm`
  (intensidade de fluxo vs. média do próprio ativo), `cmf_z` (z-score do CMF —
  threshold autocalibrado cross-asset, PUCK v4.4), `absorcao` e `fluxo_persist_pos/neg`.
- **Gatilhos shadow G20/B20** (rompimento do HC com z-fluxo e tendência EMA21>EMA50
  alinhados, família ESTRUTURA, 3 pts) e **G21/B21** (divergência de fluxo CMF×preço,
  família MOMENTUM, 2 pts) — 0 pontos até `puck_gatilhos_mode=ativo`; telemetria via
  `trigger_outcomes` como os demais gatilhos v2. Guard `_filtrar_ids_puck_shadow`
  impede que IDs PUCK vazem para famílias/classe se a matriz v2 ativar antes do PUCK.
- **Gatilhos shadow G22/B22 "Teste do HC"** (OPÇÕES B3 v8.2): pullback ao topo/fundo da
  zona institucional defendido no fechamento (`Low <= hc_max` e `Close > hc_max`, espelho
  na baixa), com z-fluxo, **aceleração de CMF em 3 barras** (`cmf_acel_pos/neg`) e lado da
  EMA21 — família ESTRUTURA, 3 pts (0 em shadow). Complementar e mutuamente exclusivo ao
  G20 (rompimento). Notas para a ativação (Fase 4): avaliar restringir o toque a
  `hc_min <= Low` se a telemetria mostrar falsos positivos de barras que varam a zona
  inteira; e observar que o cap da família ESTRUTURA (4) satura com gatilhos clássicos
  co-disparando — pontos PUCK podem ser marginais mesmo ativos.
- **Modificadores shadow de classe**: absorção no HC (rompimento testado e rejeitado
  com fluxo neutro) registra razão de downgrade; fluxo persistente ≥3d em classe C
  registra candidato a upgrade C→B (flags `absorcao_classe_mode`/`fluxo_upgrade_mode`).
- **Níveis ATR no ativo subjacente** (informativos): `ativo_entrada/stop/tp1/tp2`
  (stop 1.5×ATR, TP1 1.5×, TP2 3× → R:R 2:1) no payload, persistidos (migração
  `016`) e exibidos no SignalCard com a regra de gestão parcial (TP1 = realizar 50%
  e mover stop à entrada). Os alvos % sobre o prêmio da opção permanecem os oficiais.
- **SignalCard**: badge "Absorção HC" e tooltip do badge de classe relabelado para
  "Notas de classe:" (a lista carrega downgrades e candidatos a upgrade).
- **Decisões registradas**: agressão por tape reading e lote institucional são
  inviáveis sem dados intraday pagos (proxy = CLV/CMF); grid gradiente (v1.4) e
  VWAP de sessão ficam fora do escopo (spec v2 §7).

> **Pendências (Camada PUCK):** aplicar migração `016` no Supabase; medir
> G20/B20/G21/B21 e modificadores na janela shadow da Fase 4
> (query `fase4_monitor_shadow.sql`) antes de qualquer ativação; delta/DTE por
> classe adiado para pós-validação. Suíte: 720 testes backend + 138 frontend.

### Added (Matriz v2 — Fase 3: Dados Externos)
- **Coleta diária de OI via PriceReport (PR) da B3**
  (`https://www.b3.com.br/pesquisapregao/download?filelist=PRAAMMDD.zip`, formato AAMMDD):
  ZIP aninhado com XMLs BVBG.086.01; tag `<OpnIntrst>` extraída por `<TckrSymb>` e agregada
  por ticker base. Job diário (18h BRT, via scheduler) em `coletar_liquidity_diaria()`
  ([backend/services/liquidity_service.py](../backend/services/liquidity_service.py)),
  persistindo em `option_liquidity(ticker, data, oi, bid, ask, spread_pct, vxbr, evento_label)`
  (migração `013`).
- **Bid/ask de fechamento via COTAHIST diário**: arquivo posicional da B3; campos
  PREOFC/PREOFV extraídos dos registros de opções (TPMERC 070/080), agregados por
  ticker base (melhor bid, pior ask); spread calculado como `(ask-bid)/mid*100`.
- **VXBR diário**: `obter_vxbr_diaria()` ([backend/domain/indicators.py](../backend/domain/indicators.py))
  consulta a API brapi; fail-safe (`None` se indisponível, não bloqueia a coleta de OI/bid-ask).
- **Calendário de eventos (Copom 2026)**: tabela `calendar_events(data, label, descricao)`
  (migração `014`) com o calendário OFICIAL do BCB — 8 reuniões de 2 dias (27-28/jan,
  17-18/mar, 28-29/abr, 16-17/jun, 4-5/ago, 15-16/set, 3-4/nov, 8-9/dez), ambos os dias
  registrados; boot registra via `registrar_copom_datas()` (idempotente) e a emissão
  consulta `obter_evento_na_data()` como fallback
  ([backend/services/event_service.py](../backend/services/event_service.py)).
- **Tratamento diário dos arquivos B3 (PR/BVBG e COTAHIST)** em `coletar_liquidity_diaria()`:
  (1) skip-if-exists — se a data candidata já tem linhas em `option_liquidity`, nada é
  baixado (~11 MB poupados); (2) retrocesso por dias úteis (até 5) quando o arquivo do dia
  não existe (feriado ou publicação atrasada), persistindo sob a **data do pregão do
  arquivo**, não "hoje"; (3) job de retry às 21h30 BRT (`liquidity_job_retry`) para
  capturar publicações tardias do PR — no-op se a coleta das 18h já pegou o dia;
  (4) leitura tolerante em `obter_option_liquidity()`: linha mais recente `<= hoje`
  (janela de 7 dias) — o scan do dia D usa o fechamento de D-1.
- **Coleta por raiz de opção**: as séries usam a raiz de 4 letras do papel
  (PETR4 → PETRG360), então os parsers casam por raiz e papéis da mesma raiz
  (PETR3/PETR4) compartilham o dado da cadeia — antes o match era pelo ticker
  completo e nunca casava (nenhum OI/bid-ask seria coletado).
- **Veto shadow de executabilidade**: `avaliar_filtro_liquidez_shadow(oi, spread_pct, vxbr,
  evento_label, score)` ([backend/domain/scoring.py](../backend/domain/scoring.py)) —
  critérios: OI<500 (atenção), spread>10% (atenção), spread>15% (bloquear), VXBR>30
  (atenção), evento no DTE (atenção). Wired em `analisar_ativo()`
  ([backend/services/core_engine.py](../backend/services/core_engine.py)) **sem bloquear
  emissão** (ativação na Fase 4).
- **Telemetria no payload/persistência**: sinais carregam `oi`, `bid`, `ask`, `spread_pct`,
  `vxbr`, `evento_label`, `filtro_liquidez_decisao`, `filtro_liquidez_motivo` (todos `null`
  se dados indisponíveis), persistidos no Supabase (migração `015`).

- **SignalCard (frontend)**: exibe indicadores de executabilidade (OI, bid/ask + spread%),
  contexto (VXBR, evento) e classe v2 recebidos no payload do sinal
  ([src/components/SignalCard.tsx](../src/components/SignalCard.tsx)), com badge
  "desconhecido" quando os campos vêm `null`.

**Status: Fase 3 CONCLUÍDA (2026-07-02)** — migrações `013`/`014`/`015` aplicadas no
Supabase; 687 testes verdes, lint limpo. Tudo em shadow (vetos não bloqueiam emissão)
até a validação da Fase 4.

### Fixed
- **Look-ahead bias eliminado nos pivots locais (Camada 0.1):** `is_fundo_local`/
  `is_topo_local` passam a usar janela simétrica confirmada (`pivots_confirmados`,
  `CONFIG["pivot_ordem"]=1`) e os gatilhos de fundos/topos + zonas de demanda/oferta
  consomem apenas pivots confirmados (excluindo as últimas `ordem` linhas). O backtest
  deixa de enxergar o futuro. Backtest de referência (PETR4, 2025-06→2026-06):
  win-rate PENDENTE (medição não concluída — yfinance retornou zero dados em
  ambiente de execução; re-executar com BRAPI_TOKEN configurado), 0 sinais
  (indisponibilidade de dados, não regressão do motor). Guarda permanente em
  `tests/test_lookahead.py`.
- **Bônus de sessão fora do threshold de emissão (Camada 0.2):** a decisão de emitir
  passa a usar **apenas** o score técnico/direcional. O bônus de horário deixa de ser
  somado ao score antes do corte `min_score` e vira campo informativo `bonus_sessao`
  (priorização, não filtro). Sinais carregam `score_tecnico` + `bonus_sessao`,
  persistidos no Supabase (migração `002`) e exibidos separados no Telegram.
- **Cooldown de reentrada por (ticker, direção) (Camada 0.3):** o bloqueio deixa de ser
  cego à direção. Mesma direção dentro de `reentrada_mesma_direcao_dias` bloqueia; a
  direção oposta ao sinal vigente só emite se `score >= score_vigente +
  reentrada_direcao_oposta_delta_score`. `_historico_sinais` passa a guardar tipo+score;
  `rebuild_historico_sinais` reconstrói a partir do Supabase.
- **Higiene técnica (Camada 0.4):** `score_horario`/`dentro_horario_pregao` agora avaliam
  o horário em `America/Sao_Paulo` (antes `datetime.now()` naive, fuso do servidor);
  `tzdata` adicionado às dependências. A chave de cache de OHLCV inclui `period`
  (`ohlcv:{ticker}:{interval}:{period}`), evitando contaminação entre janelas. Config do
  Telegram persiste no Supabase (migração `003`) com fallback ao arquivo JSON.

> **Pendências da Camada 0 (não-bloqueantes):** aplicar as migrações `002`/`003` no
> Supabase (SQL Editor) e medir o delta de backtest pós-correção de look-ahead quando
> houver dados de mercado (`BRAPI_TOKEN`).

### Added (Camada 2 — Redesenho do Motor de Score)
- **Famílias de gatilhos com teto de contribuição** (`GATILHOS`, `calcular_familias`,
  [backend/domain/scoring.py](../backend/domain/scoring.py)): os 20 gatilhos canônicos
  (G1-G11 alta, B1-B9 baixa) ganham metadado de família (OSCILADOR, TENDENCIA,
  ESTRUTURA, DIVERGENCIA, LIQUIDEZ) e pontuação capada por família (`CONFIG`),
  evitando que múltiplos gatilhos correlacionados (ex.: vários osciladores)
  inflem o score sem informação nova. `_avaliar_gatilhos` passa a retornar também
  `ids_alta`/`ids_baixa`. Sinais carregam `gatilhos_ids`, `familias_ativas`,
  `score_familias_capped` e `consenso_decisao` ("passaria"/"bloquearia" — informativo,
  shadow, não altera a emissão real).
- **Classificação de setup Reversão × Continuação (shadow)** (`classificar_setup`,
  `parametros_setup_shadow`, [backend/domain/scoring.py](../backend/domain/scoring.py)):
  cada sinal é classificado como `REVERSAO`, `CONTINUACAO` ou `HIBRIDO` a partir do
  breakdown de famílias, e carrega os parâmetros de estrutura de opção (OTM, DTE,
  alvos, stop) que *seriam* usados por setup em `setup_params_shadow` — sem alterar a
  estrutura real da opção, que continua usando os parâmetros únicos atuais.
- **Assimetria CALL/PUT documentada** ([docs/ESTRATEGIAS_OPCOES_B3.md](../docs/ESTRATEGIAS_OPCOES_B3.md)):
  registrada a assimetria intencional de 11×9 gatilhos (23×21 pts) entre alta e
  baixa, citando os gatilhos espelho (volume/Bollinger superior) ainda não
  implementados do lado baixista.
- **Telemetria por gatilho** (`trigger_outcomes`, migração `006`,
  [backend/services/outcome_service.py](../backend/services/outcome_service.py)):
  ao resolver um sinal com desfecho terminal (alvo1/alvo2/alvo_final/stop/expirou),
  o resultado é explodido em uma linha por `gatilho_id` disparado, com retorno
  percentual (`retorno_pct_do_desfecho`), família, pontos e setup — base para validar
  empiricamente os caps e a classificação de setup na Camada 5.
- **Cobertura de testes do projeto elevada de 67% para 96%**: revisão completa da
  suíte com testes novos cobrindo routers (`market`, `config`, `signals`, `backtest`,
  `scan`), serviços (`core_engine`, `outcome_service`, `data_providers`,
  `signal_service`, `telegram_service`, `backtest`) e infraestrutura (`cache`,
  `options_math`, `indicators`). Revisão de qualidade consolidada confirmou ausência
  de testes vazios/frágeis; duplicação de fakes de Supabase entre arquivos de teste
  fica documentada como melhoria futura não-bloqueante.

> **Pendências da Camada 2 (não-bloqueantes):** aplicar a migração `006` no Supabase
> (SQL Editor); nenhuma promoção shadow→ativo nesta camada (`consenso_filter_mode`/
> `setup_filter_mode` não existem ainda — só serão introduzidos quando houver decisão
> real a controlar).

### Fixed (Camada 1 — Volatilidade Implícita)
- **Rótulo de IV corrigido**: o campo que era exibido como "IV" na verdade era
  volatilidade histórica de 20 dias. Renomeado para `hv_20d` em todo o backend
  (`signal_service`, `outcome_service`, `outcome.py`, `telegram_service`) e no frontend
  (`SignalCard`, `VolatilitySkew`, `alerts`/`analytics`/`scanner`/`signals` pages).

### Added (Camada 1 — Volatilidade Implícita)
- **Fallback chain de IV implícita real** (`resolver_iv`,
  [backend/domain/options_math.py](../backend/domain/options_math.py)): deriva a IV do
  prêmio real de tela quando disponível e válido (no-arbitrage), cai para a mediana da
  IV dos strikes líquidos vizinhos, depois para HV 20d × 1.1, e por último para um
  default de 0.40. Os Greeks do sinal (`iv_impl`, `iv_source`) agora usam essa cadeia em
  vez da HV histórica.
- **Histórico diário de IV e IV Rank** ([backend/services/iv_history_service.py](../backend/services/iv_history_service.py),
  migração `005`): job agendado pós-fechamento (18h BRT, dias úteis) persiste a IV ATM
  diária por ticker líquido em `iv_history`. `iv_rank()` calcula o percentil de 252 dias
  quando há ≥60 dias úteis de histórico (`confiavel=True`); caso contrário usa o proxy
  `iv_premium` (IV ATM / HV 20d).
- **Filtro de volatilidade na emissão de sinais** (`avaliar_filtro_iv`,
  [backend/domain/scoring.py](../backend/domain/scoring.py)): bloqueia ou exige score
  técnico ≥7 quando a IV Rank/premium indica opção "cara". Roda em **modo shadow** por
  padrão (`CONFIG["iv_filter_mode"]="shadow"` — loga a decisão sem filtrar); modo
  `"ativo"` filtra de fato. Sinais carregam `iv_rank`/`iv_premium`/`iv_filter_decisao`,
  persistidos no Supabase (migração `004`).

> **Pendências da Camada 1 (não-bloqueantes):** aplicar as migrações `004`/`005` no
> Supabase (SQL Editor) antes do deploy; manter `iv_filter_mode="shadow"` em produção
> até `iv_history` acumular ≥60 dias úteis de cobertura para a maioria do universo
> líquido (acompanhar via `iv_rank(...)["confiavel"]`).

### Added
- **Rastreamento de desfecho de sinais** ([backend/domain/outcome.py](../backend/domain/outcome.py),
  [backend/services/outcome_service.py](../backend/services/outcome_service.py)): reprecifica
  cada sinal via Black-Scholes ao longo do preço da ação (abordagem A) e classifica
  ganho/perda/aberto. Endpoint `GET /signals/outcomes?days=N` agrega o **win-rate do
  clássico** vs. o **efeito de filtrar pelo score ponderado** — base de dados para decidir
  o scoring (clássico × ponderado).

### Removido
- **Filtro de R/R retirado**: o gate `rr_alvo1 < rr_minimo` em `_montar_estrutura_opcao`
  e a config `rr_minimo` foram removidos. Como alvos e stop são percentuais fixos, o
  R/R era uma **constante** (~0.58) → o filtro nunca discriminava sinais (aceitava todos
  ou rejeitava todos). Os valores `rr_alvo1/2/final` continuam no sinal como **informação**
  (exibidos no card), apenas não filtram mais. A decisão de emissão fica com `score` + `delta`.

### Melhorias (rodada de refatoração jun/2026)
- **[P0] Cache com fallback em memória** ([backend/core/cache.py](../backend/core/cache.py)):
  quando o Redis está indisponível, o cache passa a usar um store TTL in-process em vez
  de virar no-op. Resolve a causa estrutural do rate-limit (cada scan rebaixava tudo).
  Também corrige `pd.read_json(str)` deprecado.
- **[P1] Logging central** ([backend/core/logging_config.py](../backend/core/logging_config.py)):
  silencia o ruído de providers (yfinance/urllib3/peewee) que poluía o log com
  "possibly delisted"/"Failed download"; aviso da brapi por-ticker rebaixado a debug.
- **[P1] Testes de integração HTTP** ([tests/test_api_integration.py](../tests/test_api_integration.py)):
  cobertura via `TestClient` de health, `/signals`, watchlist, strategies e history.
- **[P1] Fonte única de tickers no frontend** ([src/lib/tickers.ts](../src/lib/tickers.ts)):
  scanner e signals derivam de `SECTORS` (fim da duplicação que exigia editar 2 arquivos).
  Remove OIBR3 (deslistada).
- **[P2] `validar_config()`** ([backend/core/config.py](../backend/core/config.py)): fail-fast
  no boot para invariantes (rr_minimo ≤ R/R natural, DTE/delta válidos, stop<0, alvos crescentes).
- **[P3] Limpeza**: docstring do `scoring` reflete os pesos reais (118 bruto, cap 100);
  remove `calcular_dte` (morto após refactor de vencimentos) e variáveis órfãs.

### Added
- **Carregador dinâmico de tickers da B3** ([backend/services/ticker_loader.py](../backend/services/ticker_loader.py)):
  universo líquido = curados (`ATIVOS_B3`) + API oficial da B3 + brapi, com pré-filtro
  de **volume financeiro (R$)** e `top_n`. Cache TTL em processo (independe do Redis).
- `data_providers`: `fetch_b3_official_tickers()` (API oficial da B3, expansão de
  sufixos 3/4/11) e `filtrar_por_volume()` (volume financeiro médio em R$).
- `CONFIG`: `min_volume_rs`, `ticker_top_n`, `ticker_cache_segundos`, `scan_max_workers`,
  `telegram_throttle_s`.
- `ticker_loader.nome_ativo()`: resolve o nome da empresa (curados → API B3 → código). [B2]
- Testes: `test_ticker_loader`, `test_data_providers`, `test_signal_service`, `test_telegram`
  e **`test_core_engine`** (caracterização de `analisar_ativo`, que antes tinha cobertura zero).

### Changed
- Scan agendado passa a varrer o **universo líquido** por padrão
  (`run_scan(universe="liquido")`); `POST /signals/scan/all-b3` agora varre ~150 líquidos
  (antes ~400 crus). `POST /signals/scan/all` segue na lista curada.
- `get_all_b3_assets` movido de `config` (core) para `ticker_loader` (service) — fim da
  violação de camadas (core importava services). [A1]
- Telegram enviado em **lote com throttle**, fora do hot-loop de scan. [A3]
- Workers do scan configuráveis via `CONFIG["scan_max_workers"]` (era 10 fixo). [A2]
- `CONFIG`: `min_volume_diario` renomeado para `min_volume_acoes` (desambigua do
  `min_volume_rs`). [A5]
- **`analisar_ativo` decomposto** (~330 → ~40 linhas) em `_carregar_ohlcv`,
  `_avaliar_gatilhos`, `_montar_estrutura_opcao` e `_montar_sinal`, sem mudança de
  comportamento (travado por testes de caracterização). [B1]
- `scan_single`/`scan_batch` usam o nome de empresa enriquecido para tickers não-curados. [B2]

### Fixed
- Mensagens do Telegram usavam `\n` literal em vez de quebras de linha reais. [B3]
- **Nenhum sinal era emitido:** o gate de R/R exigia `rr_minimo=0.8`, mas a R/R do alvo1
  (`alvo1_pct/|stop_pct|` ≈ 0.58) é constante e sempre menor → todo sinal (teórico e real)
  era rejeitado. `rr_minimo` baixado para **0.5** (R/R natural da estratégia de scale-out,
  em que alvo1 é realização parcial e alvo2/final são os alvos de fato). Guard em
  `test_config` impede reintroduzir o bug (`rr_minimo <= alvo1_pct/|stop_pct|`).

## [4.2.0] - 2026-06-03

### Refatoração Geral (clean code, sem mudança de contrato)

#### Limpeza estrutural
- Relatórios de sessões antigas movidos da raiz para [docs/archive/](archive/)
  (REWRITE_ANALYSIS, README_REWRITE_SUMMARY, GITHUB_STRUCTURE, CLEANUP_LOG, STRUCTURE, .github-structure).
- `ESTADO_ATUAL.md` e `REPORT_COMPLETO.md` atualizados para refletir o estado real.

#### Backend — routers + camada de serviço
- `backend/api/main.py` reduzido de **898 → 81 linhas**: agora só `create_app()`,
  `lifespan` e `include_router`.
- Endpoints divididos em routers: `health`, `signals`, `scan`, `backtest`, `market`, `config`.
- Lógica de negócio extraída para serviços: `signal_service`, `telegram_service`,
  `supabase_client`, `scheduler`.
- Removido o router `/market` morto (nunca incluído) e a duplicação de endpoints inline.

### Fixed
- **Sombreamento de rotas:** `GET /signals/scan/stream`, `POST /signals/scan/all` e
  `POST /signals/scan/all-b3` eram capturados por `/signals/scan/{ticker}` (retornavam
  422 ou faziam scan errado). A ordenação correta dos routers restaura o comportamento
  esperado pelo frontend. Coberto por `tests/test_api_routing.py` (21 testes).

### Added
- **Testes de front-end:** Vitest + React Testing Library (happy-dom) com 36 testes
  cobrindo `black-scholes`, `strategies`, `monte-carlo`, `format` e smoke RTL.
  Scripts `npm test` / `npm run test:watch`.
- **Paginação real** no histórico de sinais: `offset` em `/signals/history`,
  `fetchSignalHistory(limit, offset)` e botão "Carregar mais" na página de alertas
  (no lugar do limite hardcoded de 200).

## [4.1.0] - 2026-05-29

### Added
- **Shadow mode do score ponderado:** [core_engine.py](../core_engine.py) calcula o score ponderado em paralelo ao clássico e persiste `score_ponderado` + `ponderado_passou` no Supabase, sem afetar a decisão (controlado por `CONFIG["scoring_mode"]`).
- **IV de mercado real:** quando `opcoes.net` retorna `preco_tela`, o pipeline deriva IV via Newton-Raphson e recalcula os Greeks com a IV real. Campo `iv_mercado` no JSON.
- **Filtro de liquidez:** `CONFIG["min_negocios_opcao"] = 10` rejeita opções com poucos negócios em [data_providers.py](../data_providers.py).
- **Fallback brapi:** `fetch_brapi_historical()` é usado quando `yfinance` falha ou retorna vazio.
- **CLI `--realtime`:** scanner v3 ganhou loop nativo com `--realtime --every N --all-b3`.
- **Endpoint `/signals/performance`:** dashboard agregado (win-rate por ticker, score médio clássico × ponderado, concordância, delta médio).
- **Frontend SignalCard:** exibe Delta/Theta/Vega/Gamma/POP/IV e o score ponderado em modo expandido.
- **`backtest_recalibracao.py`:** runner comparativo dos multiplicadores antigos vs novos.

### Fixed
- Removidos avisos do linter: `bb_up` unused em [core_engine.py](../core_engine.py); `interval` unused em `run_scan`; `app` unused no lifespan da FastAPI.

## [4.0.0] - 2026-05-29

### Added
- **Greeks no pipeline:** novo módulo [greeks.py](../greeks.py) com Delta, Gamma, Theta, Vega, Rho, POP e IV (Newton-Raphson). Greeks são anexados a cada sinal e persistidos no Supabase.
- **Filtro de qualidade por Delta:** sinais com `|Δ|` fora de `[delta_min, delta_max]` (0,15–0,45) são rejeitados, evitando deep-OTM sem liquidez.
- **Score ponderado 0–100:** novo módulo [scoring.py](../scoring.py) com pesos calibrados (MACD, RSI, Estocástico, ADX, Bollinger, volume, tendência). Coexiste com o score clássico via `CONFIG["scoring_mode"]`.
- **Indicadores extras:** ADX, Williams %R, CCI, `bb_pct`, `bb_width`, `vol_ratio`, `trend_up`/`trend_down` em [indicators.py](../indicators.py).
- **Universo completo B3:** `data_providers.fetch_all_b3_tickers()` puxa todos os tickers via brapi `/available` (cache 24h). Helper `config.get_all_b3_assets()` mescla com a lista curada. Novo endpoint `POST /signals/scan/all-b3` e flag `?all_b3=true` em `/signals/watchlist`.
- **Watchlist curada expandida:** +23 tickers (COGN3, EMBR3, RENT3, PRIO3, RAIL3, ENEV3, EQTL3, CSAN3, HAPV3, HYPE3, RDOR3, NTCO3, CPLE6, CYRE3, TIMS3, VBBR3, VIVT3, YDUQ3, MULT3, PCAR3, MRFG3, BBDC3, ITUB3).
- **Campo `book_until`** em cada sinal (data-limite da ordem no book, padrão 7 dias).
- **Docs:** [GREEKS_E_BLACK_SCHOLES.md](GREEKS_E_BLACK_SCHOLES.md) e [SCORING_PONDERADO.md](SCORING_PONDERADO.md).

### Changed
- **Alvos recalibrados sobre 31 sinais reais:** `alvo2_pct 1.50→2.50`, `alvo_final_pct 4.00→7.00`, `stop_pct -0.42→-0.43`.
- **Faixa de compra:** de ±10% (hardcoded) para `CONFIG["buy_band_pct"] = 0.035` (±3,5%), alinhado ao padrão observado.
- Removidas todas as menções a "TP Capital" em código, docs e UI.

## [2.1.0] - 2026-05-27

### Added
- **17 Novas Estratégias de Opções:** Adicionado suporte nativo no simulador (frontend) para posições puras, estratégias com ação, spreads, volatilidade e estruturas complexas. 
- **Integração de Preço da Ação-Objeto:** Motor de payoff agora suporta cálculo de Covered Call e Protective Put modelando o PL das ações (`stockOffset`).
- **Cards Dinâmicos:** Interface da página de estratégias reescrita usando um layout de cards responsivo dividido em 5 categorias, com labels inteligentes por strike.
- **Cache Redis no Backend:** Adicionado suporte a `REDIS_URL` para fazer cache dos retornos das APIs do `yfinance` e `opcoes.net.br`.
- **Parallel Scraping:** Endpoint `/market/opcoes` e processos de varredura refatorados para utilizar `ThreadPoolExecutor`, baixando o tempo de latência de varredura das opções.

### Changed
- Refatorado `strategies.ts` exportando metadados completos (`STRATEGY_META`) para serem facilmente consumidos pela UI.
- Otimizada inicialização (`lifespan`) do FastAPI para testar a conectividade do Redis logo no startup.
- Documentação limpa e movida para centralização em `docs/` e `README.md`.

### Fixed
- Corrigido `CORS` configurando corretamente as variáveis de ambiente em produção (Render e Vercel).
- Correção de timezone e timestamps no uso da biblioteca de options pricing.

## [2.0.0] - 2026-05-26

- Lançamento inicial da versão web com Next.js, FastAPI e Supabase.
- Motor com 19 gatilhos técnicos.
- Scanner em tempo real com SSE (Server-Sent Events).
