'use client';

import React, { useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  GitBranch,
  Layers,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

type DiagramView = 'macro' | 'engines' | 'triggers' | 'lifecycle';

interface EngineSpec {
  id: 'tendencia' | 'momentum' | 'reversao' | 'fluxo' | 'volatilidade';
  title: string;
  count: number;
  accent: string;
  bg: string;
  border: string;
  weights: { MOMENTUM: number; REVERSAO: number; EXPLOSAO: number };
  indicators: string[];
}

const ENGINES_SPEC: EngineSpec[] = [
  {
    id: 'tendencia',
    title: 'Tendência',
    count: 10,
    accent: '#1D4ED8',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    weights: { MOMENTUM: 30, REVERSAO: 5, EXPLOSAO: 15 },
    indicators: [
      'EMA 9 / 21 / 50 / 200',
      'SuperTrend (ATR ×3)',
      'ADX (14)',
      'Regressão Linear 20D',
      'Ichimoku Cloud (9/26/52)',
      'Aroon (25) Up/Down/Osc',
      'Parabolic SAR',
      'MTF Semanal (EMA 8/21)',
    ],
  },
  {
    id: 'momentum',
    title: 'Momentum',
    count: 8,
    accent: '#047857',
    bg: '#ECFDF5',
    border: '#A7F3D0',
    weights: { MOMENTUM: 30, REVERSAO: 25, EXPLOSAO: 20 },
    indicators: [
      'RSI (14)',
      'Estocástico (14,3)',
      'Stochastic RSI (14)',
      'Williams %R (14)',
      'MACD (12,26,9)',
      'CCI (20)',
      'TSI (25,13) & PPO (12,26,9)',
      'ROC 10D & RS vs IBOV 20D',
    ],
  },
  {
    id: 'reversao',
    title: 'Reversão & Estrutura',
    count: 7,
    accent: '#B45309',
    bg: '#FFFBEB',
    border: '#FDE68A',
    weights: { MOMENTUM: 5, REVERSAO: 35, EXPLOSAO: 5 },
    indicators: [
      'Suporte / Resistência 20D',
      'Zonas Demanda / Oferta 60D',
      'Pivôs Confirmados (anti-look-ahead)',
      'Divergência RSI (5D/20D)',
      'Divergência MACD',
      'Pivot Points (P, R1/R2, S1/S2)',
      'Canal Donchian 20D · HC (PUCK) · VWAP 20D',
    ],
  },
  {
    id: 'fluxo',
    title: 'Fluxo Institucional',
    count: 5,
    accent: '#6D28D9',
    bg: '#F5F3FF',
    border: '#DDD6FE',
    weights: { MOMENTUM: 20, REVERSAO: 15, EXPLOSAO: 25 },
    indicators: [
      'Volume Ratio vs Média 20D',
      'MFI (14) & OBV',
      'CMF (20) + Z-Fluxo + cmf_norm',
      'CLV, Absorção & Persistência',
      'Accumulation / Distribution (A/D Line)',
    ],
  },
  {
    id: 'volatilidade',
    title: 'Volatilidade & Ruído',
    count: 5,
    accent: '#0E7490',
    bg: '#ECFEFF',
    border: '#A5F3FC',
    weights: { MOMENTUM: 15, REVERSAO: 20, EXPLOSAO: 35 },
    indicators: [
      'Bollinger (20,2) + %B + Bandwidth',
      'Keltner Channels + TTM Squeeze',
      'ATR (14) & Esticamento ATR',
      'KER Kaufman (10) & CHOP (14)',
      'HV 20/60D · IV Rank/Pct · IV–HV Spread',
    ],
  },
];

const TRIGGER_LAYERS = [
  {
    title: 'Camada 1 · Principal (Score Clássico)',
    badge: 'G1–G11 / B1–B11',
    tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    items: [
      'OSCILADOR: Estocástico (+3), RSI (+2)',
      'MOMENTUM: MACD Zero (+2), Divergência RSI (+3)',
      'TENDÊNCIA: EMA9×21 (+2), 3 Pivôs (+2), Canal Linear (+2)',
      'ESTRUTURA: Sup/Res 20D (+2), Bollinger (+1)',
      'LIQUIDEZ: Volume ≥ 1,5× (+1), Zona 60D (+3)',
    ],
  },
  {
    title: 'Camada 2 · Matriz v2 (Classe A / B / C)',
    badge: 'G12–G19 / B12–B19',
    tone: 'bg-blue-50 border-blue-200 text-blue-900',
    items: [
      'CCI extremo (+2), MFI (+2), OBV 5D (+1), CMF (+1)',
      'SuperTrend (+1), Preço vs EMA21 (+1), ADX ≥ 25 (+2)',
      'Compressão Bollinger BW < 10% + Oscilador (+2)',
    ],
  },
  {
    title: 'Camada 3 · PUCK Institucional',
    badge: 'G20–G22 / B20–B22',
    tone: 'bg-purple-50 border-purple-200 text-purple-900',
    items: [
      'G20/B20: Rompimento do HC Institucional + Z-Fluxo (+3)',
      'G21/B21: Divergência de Fluxo / Absorção CMF (+2)',
      'G22/B22: Reteste defendido do HC (Pullback) (+3)',
    ],
  },
  {
    title: 'Camada 4 · Cobertura v3 (Breakout & Tendência)',
    badge: 'G24–G28 / B24–B28',
    tone: 'bg-amber-50 border-amber-200 text-amber-900',
    items: [
      'G24/B24: Rompimento Donchian 20D com volume (+4)',
      'G25/B25: Pullback na tendência de alta/baixa (+3)',
      'G26/B26: Disparo TTM Squeeze (+3)',
      'G27/B27: Defesa / rompimento VWAP 20D + CMF (+2)',
    ],
  },
];

export default function SignalArchitectureDiagram() {
  const [view, setView] = useState<DiagramView>('macro');
  const [strategy, setStrategy] = useState<'MOMENTUM' | 'REVERSAO' | 'EXPLOSAO'>('MOMENTUM');

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      {/* Header + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F2440] text-white grid place-items-center shrink-0">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-dw-ink">
              Diagrama Interativo da Arquitetura do Sinal
            </h2>
            <p className="text-xs text-dw-ink/75">
              Explore visualmente o fluxo completo, os 35 indicadores nas 5 engines, o disparo dos gatilhos e o ciclo de vida
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-slate-50 p-0.5 gap-0.5">
          {(
            [
              { id: 'macro' as const, label: 'Pipeline Macro' },
              { id: 'engines' as const, label: '35 Indicadores → 5 Engines' },
              { id: 'triggers' as const, label: 'Disparo & Vetos' },
              { id: 'lifecycle' as const, label: 'Ciclo de Vida' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${
                view === item.id
                  ? 'bg-[#0F2440] text-white shadow-sm'
                  : 'text-dw-ink hover:bg-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── VIEW 1: PIPELINE MACRO ── */}
      {view === 'macro' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0F2440] text-white">
                  Etapas 01–02
                </span>
                <Activity className="w-4 h-4 text-blue-700" />
              </div>
              <h3 className="text-xs font-extrabold text-dw-ink">Universo B3 &amp; Ingestão OHLCV</h3>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                65+ ativos líquidos (Vol ≥ 1M, cooldown 3 DU). Série diária 6M com fallback: <strong>brapi.dev → yfinance → Yahoo HTTP</strong>.
              </p>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-700 text-white">
                  Etapa 03
                </span>
                <Cpu className="w-4 h-4 text-blue-700" />
              </div>
              <h3 className="text-xs font-extrabold text-dw-ink">35 Indicadores + 5 Engines (0–100)</h3>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                Cálculo vetorial NaN-safe alimentando <strong>Tendência, Momentum, Reversão, Fluxo e Volatilidade</strong> com pesos adaptativos.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-700 text-white">
                  Etapas 04–05
                </span>
                <Sparkles className="w-4 h-4 text-emerald-700" />
              </div>
              <h3 className="text-xs font-extrabold text-dw-ink">54 Gatilhos + Tetos + Anti-Ruído</h3>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                G1–G28 (CALL) vs B1–B28 (PUT), teto por família, consenso ≥ 2 famílias e <strong>4 vetos técnicos</strong> (BW, Estic. ATR, CHOP, IV/Liquidez).
              </p>
            </div>
          </div>

          <div className="flex justify-center">
            <ArrowDown className="w-5 h-5 text-slate-400" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-700 text-white">
                  Etapas 06–07
                </span>
                <Layers className="w-4 h-4 text-amber-700" />
              </div>
              <h3 className="text-xs font-extrabold text-dw-ink">Opções B3 (Book B3 / BS 252 DU)</h3>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                Grade real <code>opcoes.net.br</code> (selo <strong>Book B3</strong>) ou Black-Scholes (<strong>Estimado BS</strong>) para séries <strong>ITM, ATM e OTM</strong> (mensais e semanais).
              </p>
            </div>

            <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-700 text-white">
                  Etapa 08
                </span>
                <TrendingUp className="w-4 h-4 text-purple-700" />
              </div>
              <h3 className="text-xs font-extrabold text-dw-ink">4 Métricas &amp; Perfis de Risco</h3>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                <strong>EV, IV Skew, Term Structure e Liquidity Score</strong> + elegibilidade automática para Conservador, Moderado e Agressivo.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F2440] text-white p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 text-blue-100">
                  Pós-Emissão
                </span>
                <Database className="w-4 h-4 text-blue-200" />
              </div>
              <h3 className="text-xs font-extrabold">Supabase, Ciclo de Vida &amp; UI</h3>
              <p className="text-[11px] text-blue-100/90 leading-relaxed">
                Persistido em <code>public.signals</code> com atualização automática <strong>ACTIVE → TARGET_1 → TARGET_2 / STOPPED / EXPIRED</strong> e envio direto para <code>/montagem</code>.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── VIEW 2: 35 INDICADORES → 5 ENGINES ── */}
      {view === 'engines' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
            <span className="text-xs font-bold text-dw-ink">
              Simular pesos adaptativos por estratégia detectada:
            </span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              {(['MOMENTUM', 'REVERSAO', 'EXPLOSAO'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStrategy(s)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    strategy === s ? 'bg-[#0F2440] text-white' : 'text-dw-ink hover:bg-slate-100'
                  }`}
                >
                  {s === 'MOMENTUM' ? 'Momentum' : s === 'REVERSAO' ? 'Reversão' : 'Explosão (Squeeze)'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {ENGINES_SPEC.map((eng) => {
              const weight = eng.weights[strategy];
              return (
                <div
                  key={eng.id}
                  className="rounded-xl border p-3.5 flex flex-col justify-between gap-3"
                  style={{ background: eng.bg, borderColor: eng.border }}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <h3 className="text-xs font-extrabold" style={{ color: eng.accent }}>
                        {eng.title}
                      </h3>
                      <span
                        className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-white border"
                        style={{ color: eng.accent, borderColor: eng.border }}
                      >
                        Peso {weight}%
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-white/80 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, weight * 2.5)}%`, background: eng.accent }}
                      />
                    </div>

                    <ul className="space-y-1 pt-1">
                      {eng.indicators.map((ind) => (
                        <li key={ind} className="text-[11px] font-medium text-dw-ink flex items-start gap-1.5">
                          <CheckCircle2
                            className="w-3 h-3 shrink-0 mt-0.5"
                            style={{ color: eng.accent }}
                          />
                          <span>{ind}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2 border-t border-black/5 flex items-center justify-between text-[10px] font-bold text-dw-ink/80">
                    <span>{eng.count} indicadores</span>
                    <span className="font-mono">0 – 100</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── VIEW 3: ESTRUTURA DE DISPARO DOS GATILHOS & VETOS ── */}
      {view === 'triggers' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TRIGGER_LAYERS.map((layer) => (
              <div key={layer.title} className={`rounded-xl border p-3.5 space-y-2 ${layer.tone}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold">{layer.title}</h3>
                  <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded bg-white/80 border border-current/20">
                    {layer.badge}
                  </span>
                </div>
                <ul className="space-y-1">
                  {layer.items.map((it) => (
                    <li key={it} className="text-[11px] font-medium text-dw-ink flex items-start gap-1.5">
                      <ArrowRight className="w-3 h-3 shrink-0 mt-0.5 opacity-70" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-900">
              <ShieldAlert className="w-4 h-4 text-rose-700" />
              Portões de Proteção: Consenso de Famílias + 4 Vetos Anti-Ruído
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-lg bg-white border border-rose-200 p-2.5">
                <span className="font-mono font-extrabold text-rose-700 block">VETO_BW</span>
                <span className="text-dw-ink">Bollinger Bandwidth &gt; 25% (volatilidade já expandida / prêmio caro)</span>
              </div>
              <div className="rounded-lg bg-white border border-rose-200 p-2.5">
                <span className="font-mono font-extrabold text-rose-700 block">VETO_ADX / SUPERTREND</span>
                <span className="text-dw-ink">Tendência forte contra o sinal (ADX ≥ 25) ou SuperTrend oposto</span>
              </div>
              <div className="rounded-lg bg-white border border-rose-200 p-2.5">
                <span className="font-mono font-extrabold text-rose-700 block">VETO_EST / CHOP</span>
                <span className="text-dw-ink">Preço esticado &gt; 2,5× ATR ou mercado lateral (CHOP &gt; 61,8 / KER &lt; 0,25)</span>
              </div>
              <div className="rounded-lg bg-white border border-rose-200 p-2.5">
                <span className="font-mono font-extrabold text-rose-700 block">VETO_IV / LIQUIDEZ</span>
                <span className="text-dw-ink">IV Rank extremo, OI baixo, spread largo ou dia de evento (COPOM)</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── VIEW 4: CICLO DE VIDA DO SINAL ── */}
      {view === 'lifecycle' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            {[
              {
                code: 'ACTIVE',
                label: 'Ativo',
                desc: 'Sinal emitido e monitorado em public.signals (12h15, 15h15 e 18h15 BRT)',
                cls: 'bg-blue-50 border-blue-300 text-blue-900',
              },
              {
                code: 'TARGET_1',
                label: 'Alvo 1 ✓',
                desc: 'Prêmio atual atingiu Alvo 1 (realização parcial de 50%)',
                cls: 'bg-emerald-50 border-emerald-300 text-emerald-900',
              },
              {
                code: 'TARGET_2',
                label: 'Alvo 2 ✓',
                desc: 'Prêmio atual atingiu Alvo 2 — estado final vencedor',
                cls: 'bg-emerald-100 border-emerald-400 text-emerald-950',
              },
              {
                code: 'STOPPED',
                label: 'Stop',
                desc: 'Prêmio recuou até o nível de Stop — encerrado por proteção',
                cls: 'bg-rose-50 border-rose-300 text-rose-900',
              },
              {
                code: 'EXPIRED',
                label: 'Expirado',
                desc: 'Vencimento ultrapassado sem atingir Alvo ou Stop',
                cls: 'bg-slate-100 border-slate-300 text-slate-800',
              },
            ].map((st, idx, arr) => (
              <React.Fragment key={st.code}>
                <div className={`flex-1 rounded-xl border p-3.5 space-y-1 ${st.cls}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold">{st.label}</span>
                    <span className="font-mono text-[10px] font-bold opacity-80">{st.code}</span>
                  </div>
                  <p className="text-[11px] leading-snug opacity-90">{st.desc}</p>
                </div>
                {idx < arr.length - 1 && (
                  <ArrowRight className="hidden md:block w-4 h-4 text-slate-400 shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
          <p className="text-[11px] text-dw-ink/75">
            O motor <code>signal_lifecycle.py</code> reprecifica cada sinal contra a cotação atual via Black-Scholes calibrado na vol implícita do prêmio de entrada (spot parado ≈ 0%), calcula o <code>resultado_final_pct</code> e atualiza automaticamente os filtros de status em <code>/signals</code>.
          </p>
        </div>
      )}
    </section>
  );
}
