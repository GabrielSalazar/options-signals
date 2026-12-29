# Estado Atual do Projeto — B3 Options Signals

**Data:** 2026-12-28  
**Versão:** v4.2 (Next.js + FastAPI + Supabase + Redis + Laboratório de Ações B3)  
**Status:** Em produção — funcional (Laboratório B3 Fases 1 e 2 prontas)

---

## Stack em Produção

| Camada | Tecnologia | URL | Status |
|--------|-----------|-----|--------|
| Frontend | Next.js 16 + TypeScript + Tailwind | https://options-signals.vercel.app | ✅ Online |
| Backend | FastAPI + Python + APScheduler | https://options-signals-b79i.onrender.com | ✅ Online (free tier) |
| DB/Auth | Supabase PostgreSQL + Realtime | gbpiwddxqkpvpurbnjwv | ✅ Migração aplicada |
| Cache | Redis (via Render) | — | ✅ Ativo e Otimizado |

---

## Páginas Implementadas

| Rota | Componente | Backend Real | Status |
|------|-----------|-------------|--------|
| `/` | Dashboard + LiveFeed + MarketWidget | `/market` | ✅ Completo (paralelizado via Redis) |
| `/scanner` | SSE stream, ~90 tickers B3 | `/signals/scan/stream` | ✅ Completo |
| `/signals` | Filtro setor + stock picker + Realtime | Supabase | ✅ Completo |
| `/alerts` | Feed filtros + CSV + regras localStorage | `/signals/history` | ✅ Completo |
| `/backtest` | Equity curve Recharts (AreaChart) + Sortino/Calmar | `/backtest/run` | ✅ Completo |
| `/laboratorio` | Laboratório de Ações B3 (Mercado, Backtest, Robustez, Triagem 100, Aprovadas) | `/laboratorio/*` | ✅ Completo (Fases 1 e 2) |
| `/analytics` | Vol Smile + IV Surface 3D (Plotly) | `/signals/analytics/{ticker}` | ✅ Completo |
| `/portfolio` | Paper Trading + modal de encerramento | localStorage | ✅ Completo |
| `/strategies` | Biblioteca de estratégias | Motor local (17 estratégias) | ✅ Completo (UI Dinâmica + Gráficos Recharts) |
| `/login` | Autenticação | Supabase Auth | ❌ Rota inexistente |

---

## Endpoints Backend

| Endpoint | Método | Status | Notas |
|----------|--------|--------|-------|
| `/health` | GET | ✅ | Retorna status básico e monitoramento Redis |
| `/signals` | GET | ✅ | Filtros: tipo, min_score, limit, offset |
| `/signals/scan/{ticker}` | POST | ✅ | Input validado (Path regex) |
| `/signals/scan/stream` | GET | ✅ | SSE com progresso por ticker |
| `/signals/scan/all` | POST | ✅ | Scan completo ATIVOS_B3 |
| `/signals/history` | GET | ✅ | Filtros: ticker, tipo_sinal, limit |
| `/signals/analytics/{ticker}` | GET | ✅ | Total, calls, puts, avg_score |
| `/backtest/run` | POST | ✅ | Pydantic validado |
| `/laboratorio/estrategias` | GET | ✅ | Catálogo dinâmico das 100 estratégias B3 (95 executáveis + 5 Fase D) |
| `/laboratorio/indicadores` | GET | ✅ | Registro dos 100 indicadores causais (6 famílias) |
| `/laboratorio/mercado` | GET | ✅ | Leitura diária da B3 (amplitude, volume, quarentena) |
| `/laboratorio/aprovadas` | GET | ✅ | Estratégias e operações aprovadas (Triagem, Robustez e Backtest > CDI) |
| `/laboratorio/execucoes` | POST/GET | ✅ | Fila assíncrona (`backtest`, `robustez`, `triagem`) com rate limit |
| `/laboratorio/execucoes/{id}` | GET | ✅ | Status, progresso e resultado em JSON (frações) |
| `/market` | GET | ✅ | IBOV + 8 ações, cache Redis e ThreadPoolExecutor |
| `/config/telegram` | GET/POST | ⚠️ | Não persistido após restart |

---

## Infraestrutura

### Variáveis Vercel
- `NEXT_PUBLIC_SUPABASE_URL` ✅
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` ✅
- `SUPABASE_SERVICE_ROLE_KEY` ✅
- `NEXT_PUBLIC_API_URL` ✅

### Variáveis Render
- `SUPABASE_URL` ✅
- `SUPABASE_SERVICE_ROLE_KEY` ✅
- `ALLOWED_ORIGINS` ✅
- `PORT` ✅
- `REDIS_URL` ✅ Configurado e validado

### Supabase
- Migrations `001` a `024` aplicadas ✅ (inclui `020_rls_endurecimento.sql`, `021_signals_lifecycle_status.sql`, `023_laboratorio.sql` e `024_laboratorio_triagem.sql`)
- Tabelas do Laboratório: `eventos_corporativos` (6.587 eventos B3), `laboratorio_execucoes` (`backtest`/`robustez`/`triagem`), `laboratorio_mercado` e `laboratorio_quarentena`
- Storage bucket privado `laboratorio-cotacoes`: Parquets anuais COTAHIST (`2022–2026`, 694.904 linhas, 17,14 MB) sincronizados automaticamente
- Realtime habilitado em `signals`
- RLS endurecido: `anon` apenas leitura, escrita exclusiva `service_role`

---

## APScheduler (Backend)

| Job | Trigger | O que faz |
|-----|---------|-----------|
| `scan_job` | Mon-Fri 10:00–15:30, a cada 30min | Scan de 29 ativos, salva sinais, envia Telegram |
| `laboratorio_cotahist_job` | Mon-Fri 19:30 BRT | Atualiza COTAHIST diário da B3, envia Parquet para Supabase Storage e recalcula leitura de mercado |
| `cleanup_job` | Diário às 2h | Remove sinais com >30 dias |

---

## Algoritmo de Sinais

Motor de 21 gatilhos técnicos (incluindo ponderados):
- **11 gatilhos ALTA** (G1–G11): Stochastic, RSI, EMA, MACD, Bollinger, Volume, Divergência, Canal, Suporte
- **Novos Gatilhos Institucionais**: VWAP (Bônus +5) e TTM Squeeze (Bônus +8) no modo ponderado
- **8 gatilhos BAIXA** (B1–B8): equivalentes bearish
- **Bônus horário**: +0 a +3 pts conforme janela de liquidez
- **Score mínimo**: 5 (configurável)
- **R/R mínimo**: 0.8x

Performance histórica documentada: 82% win rate, +60.4% expectância por trade.

---

## Construtor de Estratégias (Frontend)

O motor de estratégias suporta as 17 operações estruturadas com cálculo dinâmico de payoff:

| Categoria | Estratégias |
|---|---|
| **Posições Puras** | Long Call, Short Call, Long Put, Short Put |
| **Com Ação** | Covered Call, Protective Put |
| **Spreads** | Bull Call Spread, Bear Put Spread, Bull Put Spread, Bear Call Spread |
| **Volatilidade** | Long Straddle, Long Strangle, Short Straddle, Short Strangle, Butterfly |
| **Complexas** | Iron Condor |

---

## Laboratório de Ações B3 (Fases 1 e 2 — Concluídas)

Motor causal exclusivo para **ações da B3** (`backend/backtest_acoes/` + `/laboratorio`):

- **Base real B3 (5 anos):** COTAHIST `2022-01-03` → `2026-12-28` (`1.244` pregões, `694.904` linhas, `17,14 MB` em 5 Parquets no bucket privado `laboratorio-cotacoes`), `6.587` eventos corporativos e quarentena com filtro de choques sistêmicos (`1.678` ações ativas, `194` em quarentena). Carga otimizada em **21,14s**.
- **100 Indicadores causais (`registro.py` + `adaptador.py`):** 6 famílias, `0/100` vazando futuro em `indicador_ve_futuro`; adaptador do projeto em **400 ações reais** de 2026 gera 51 colunas em **58,18s** (**38,2 MB**, cache hit **0,0000s**).
- **100 Estratégias (`catalogo_estrategias.py`):** 95 executáveis imediatamente (`4 Pronta`, `55 Fase B`, `31 Fase C`, `5 Fase D` com dados locais) — todas `95/95` aprovadas em `estrategia_ve_futuro` com desdobramento pós-corte; 5 de Fase D (`#79`, `#94`, `#95`, `#96`, `#97`) explicitamente bloqueadas aguardando fontes oficiais de balanços/anúncio/fundamentos CVM.
- **Robustez e Triagem Anti-Overfitting (`triagem.py`):**
  - *Tarefa 8 (100 sementes independentes da aleatória #4 em mercado neutro):* **`Resistiu` 5/100 (5%)**, `Frágil` 87/100, `Inconclusivo` 8/100.
  - *Tarefa 12 (dados embaralhados, 10 rodadas × 95 estratégias):* **≤ 1 aprovada em 10/10 rodadas (100%, média 0,00)**.
  - *Triagem real B3 2022–2026 (95 estratégias, 134,5s):* seleção `2022–2024` (CDI **12,15% a.a.**, BOVA11 **+6,92% a.a.**, Aleatória **-8,78% a.a.**) vs reserva `2025–2026` (CDI **14,21% a.a.**); Sharpe nulo DSR (`N=95`) **1,47**; top brutas `#66 Momentum sem índice` (+20,51% a.a., Sharpe `0,60`), `#68 Rotação de setores` (+18,97% a.a.) e `#58 Momentum 12-1` (+17,22% a.a.); **0/95** aprovadas após correção DSR.

---

## Próximos Passos Prioritários

### Em andamento — Refatoração Geral (jun/2026)
Ver spec em [superpowers/specs/2026-06-03-refatoracao-geral-design.md](superpowers/specs/2026-06-03-refatoracao-geral-design.md):
1. **Limpeza estrutural** — relatórios soltos da raiz movidos para `docs/archive/`; docs de estado atualizados.
2. **Qualidade do backend** — `main.py` (898 linhas) dividido em routers + camada de serviço.
3. **Testes de front-end** — setup Vitest + RTL e cobertura dos módulos puros (`lib/`).
4. **Paginação** — substituir limites hardcoded de 200 em `alerts`/`signals`.

### Backlog (fora da refatoração atual)
- **Página /login + `middleware.ts`** — autenticação e proteção de rotas (adiado).
- **Tab "Opções" MarketWidget** — precisaria endpoint de options pricing.
- **Alertas push/email** — backend não notifica proativamente.
- **Restart Render se adormecido** — render.com → options-signals-b79i → Restart (limitação do free tier).
