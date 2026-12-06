# Arquitetura do Sinal — B3 Option Signals

Este documento descreve o pipeline completo de geração de sinais, o mapa dos **35 indicadores técnicos** nas **5 engines de confluência (`0–100`)**, a **estrutura de disparo dos 54 gatilhos (`G1–G28` / `B1–B28`)** e o **ciclo de vida automático** dos sinais no Supabase.

---

## 1. Visão Macro do Pipeline (Ponta a Ponta)

```mermaid
flowchart TD
    A["1. Universo B3 e Pré-Filtro\n65+ ativos líquidos · Vol >= 1M · Cooldown 3 DU"] --> B["2. Ingestão OHLCV 6 meses\nbrapi.dev -> yfinance -> Yahoo HTTP"]
    B --> C["3. Cálculo Vetorial de 35 Indicadores\nbackend/domain/indicators.py"]
    C --> D["4. Avaliação dos 54 Gatilhos\nCALL G1-G28 vs PUT B1-B28"]
    C --> E["5. Motor de Confluência 5 Engines\nTendência · Momentum · Reversão · Fluxo · Volatilidade"]
    D --> F{"Score >= Mínimo\ne Direção Vencedora?"}
    F -- "Não" --> X["Descartado"]
    F -- "Sim" --> G["6. Anti-Ruído, Vetos e Setups\nKER · CHOP · Estic. ATR · MTF Semanal · RS IBOV"]
    G --> H["7. Estrutura de Opções B3\nopcoes.net.br (Book B3) ou Black-Scholes 252 DU\nSéries ITM / ATM / OTM · Mensais e Semanais"]
    H --> I["8. 4 Métricas de Opções e Perfis\nEV · IV Skew · Term Structure · Liquidity Score\nConservador · Moderado · Agressivo"]
    E --> I
    I --> J["9. Persistência e Ciclo de Vida\nSupabase public.signals + APScheduler\nACTIVE -> TARGET_1 -> TARGET_2 / STOPPED / EXPIRED"]
    J --> K["10. Entrega na Plataforma\nScanner · Sinais · Montagem · Portfólio · Telegram"]
```

---

## 2. Mapa dos 35 Indicadores nas 5 Engines de Confluência (`0–100`)

```mermaid
flowchart LR
    subgraph IND_T["Tendência (10 indicadores)"]
        T1["EMA 9 / 21 / 50 / 200"]
        T2["SuperTrend (ATR x3)"]
        T3["ADX (14)"]
        T4["Regressão Linear 20D"]
        T5["Ichimoku Cloud (9/26/52)"]
        T6["Aroon (25) Up/Down/Osc"]
        T7["Parabolic SAR"]
        T8["MTF Semanal (EMA 8/21)"]
    end

    subgraph IND_M["Momentum (8 indicadores)"]
        M1["RSI (14)"]
        M2["Estocástico (14,3)"]
        M3["Stochastic RSI (14)"]
        M4["Williams %R (14)"]
        M5["MACD (12,26,9)"]
        M6["CCI (20)"]
        M7["TSI (25,13) e PPO (12,26,9)"]
        M8["ROC 10D e RS vs IBOV 20D"]
    end

    subgraph IND_R["Reversão e Estrutura (7 indicadores)"]
        R1["Suporte e Resistência 20D"]
        R2["Zonas Demanda/Oferta 60D"]
        R3["Pivôs Confirmados (anti-look-ahead)"]
        R4["Divergência RSI e Divergência MACD"]
        R5["Pivot Points (P, R1/R2, S1/S2)"]
        R6["Canal Donchian 20D"]
        R7["HC Institucional (PUCK) e VWAP 20D"]
    end

    subgraph IND_F["Fluxo Institucional (5 indicadores)"]
        F1["Volume Ratio vs Média 20D"]
        F2["MFI (14) e OBV"]
        F3["CMF (20) + Z-Fluxo + cmf_norm"]
        F4["CLV, Absorção e Persistência"]
        F5["Accumulation/Distribution (A/D Line)"]
    end

    subgraph IND_V["Volatilidade e Ruído (5 indicadores)"]
        V1["Bollinger (20,2) + %B + Bandwidth"]
        V2["Keltner Channels + TTM Squeeze"]
        V3["ATR (14) e Esticamento ATR"]
        V4["KER Kaufman (10) e CHOP (14)"]
        V5["HV 20/60D · IV Rank/Pct · IV-HV Spread"]
    end

    IND_T --> E1["Engine Tendência (0-100)"]
    IND_M --> E2["Engine Momentum (0-100)"]
    IND_R --> E3["Engine Reversão (0-100)"]
    IND_F --> E4["Engine Fluxo (0-100)"]
    IND_V --> E5["Engine Volatilidade (0-100)"]

    E1 & E2 & E3 & E4 & E5 --> W["Pesos Adaptativos por Estratégia"]
    W --> S1["MOMENTUM\nTend 30% · Mom 30% · Fluxo 20% · Vol 15% · Rev 5%"]
    W --> S2["REVERSÃO\nRev 35% · Mom 25% · Vol 20% · Fluxo 15% · Tend 5%"]
    W --> S3["EXPLOSÃO (Squeeze)\nVol 35% · Fluxo 25% · Mom 20% · Tend 15% · Rev 5%"]
```

---

## 3. Estrutura de Disparo dos Gatilhos (`G1–G28` CALL / `B1–B28` PUT)

```mermaid
flowchart TD
    subgraph L1["Camada 1 — Principal (Ativa no Score Clássico)"]
        P1["OSCILADOR: G1/B1 Estocástico (+3) · G2/B2 RSI (+2)"]
        P2["MOMENTUM: G6/B6 MACD Zero (+2) · G9/B9 Div. RSI (+3)"]
        P3["TENDÊNCIA: G4/B4 EMA9x21 (+2) · G7/B7 3 Pivôs (+2) · G11/B11 Canal Linear (+2)"]
        P4["ESTRUTURA: G3/B3 Sup/Res 20D (+2) · G8/B8 Bollinger (+1)"]
        P5["LIQUIDEZ: G5/B5 Vol >= 1.5x (+1) · G10/B8 Zona 60D (+3)"]
    end

    subgraph L2["Camada 2 — Matriz v2 (Telemetria / Classe A-B-C)"]
        V2A["G12/B12 CCI (+2) · G13/B13 MFI (+2) · G14/B14 OBV (+1) · G15/B15 CMF (+1)"]
        V2B["G16/B16 SuperTrend (+1) · G17/B17 EMA21 (+1) · G18/B18 ADX>=25 (+2) · G19/B19 Squeeze BW (+2)"]
    end

    subgraph L3["Camada 3 — PUCK Institucional"]
        PK["G20/B20 Rompimento HC (+3) · G21/B21 Absorção CMF (+2) · G22/B22 Reteste HC (+3)"]
    end

    subgraph L4["Camada 4 — Cobertura v3 (Tendência & Breakout)"]
        V3["G24/B24 Donchian 20D (+4) · G25/B25 Pullback Tendência (+3) · G26/B26 TTM Squeeze (+3) · G27/B27 VWAP+CMF (+2) · G28/B28 Continuação"]
    end

    L1 & L2 & L3 & L4 --> AGG["Agregação Direcional\nSoma CALL vs Soma PUT + Bônus Sessão"]
    AGG --> CAP["Teto por Família (Family Caps)\nExige consenso de >= 2 famílias independentes"]
    CAP --> SCORE["Score Clássico + Score Ponderado (0-100)\n+ Classificação de Setup Operacional"]
    SCORE --> VETO{"Checagem de Vetos\ne Qualidade Anti-Ruído"}
    VETO --> V1["VETO_BW: Bollinger comprimido contra breakout"]
    VETO --> V2["VETO_EST: Esticamento > 2.5x ATR da EMA21"]
    VETO --> V3["VETO_CHOP: Mercado lateral (CHOP > 61.8 / KER < 0.25)"]
    VETO --> V4["VETO_IV / Liquidez: IV Rank extremo, OI baixo, Spread alto, Evento COPOM"]
    V1 & V2 & V3 & V4 --> QUAL["Qualidade do Sinal: ALTA (Limpo) · MÉDIA (Atenção) · BAIXA (Ruidoso)"]
```

---

## 4. Ciclo de Vida Automático do Sinal no Supabase

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: Sinal emitido e salvo em public.signals
    ACTIVE --> TARGET_1: Prêmio atual >= Alvo 1
    ACTIVE --> TARGET_2: Prêmio atual >= Alvo 2
    TARGET_1 --> TARGET_2: Prêmio atual >= Alvo 2
    ACTIVE --> STOPPED: Prêmio atual <= Stop
    TARGET_1 --> STOPPED: Reverteu e atingiu Stop
    ACTIVE --> EXPIRED: Data atual > Vencimento sem atingir Alvo/Stop
    TARGET_2 --> [*]
    STOPPED --> [*]
    EXPIRED --> [*]
```

---

## 5. Arquivos-Chave no Repositório

| Camada | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **Indicadores (35)** | [indicators.py](../backend/domain/indicators.py) | Cálculo vetorial NaN-safe de todos os 35 indicadores |
| **Gatilhos & Score** | [scoring.py](../backend/domain/scoring.py) | Avaliação `G1–G28` / `B1–B28`, family caps, vetos e score ponderado |
| **Confluência & Métricas** | [confluence.py](../backend/domain/confluence.py) | 5 engines `0–100`, pesos adaptativos e `EV / Skew / Term / Liquidez` |
| **Orquestração do Sinal** | [core_engine.py](../backend/services/core_engine.py) | Montagem de séries `ITM/ATM/OTM`, Gregas, perfis e payload final |
| **Ciclo de Vida** | [signal_lifecycle.py](../backend/services/signal_lifecycle.py) | Transições `ACTIVE → TARGET_1 → TARGET_2 / STOPPED / EXPIRED` |
| **Visualização UI** | [SignalArchitectureDiagram.tsx](../src/components/metodologia/SignalArchitectureDiagram.tsx) | Diagrama interativo embutido em `/signals/sobre` |
