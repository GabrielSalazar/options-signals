'use client';

import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useExecucao } from '@/hooks/useExecucao';
import {
  fmtBrlBr,
  fmtDataBr,
  fmtFracaoPct,
  fmtNumeroBr,
} from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioStatus,
  ResultadoRobustez,
} from '@/types/laboratorio';

interface RobustezTabProps {
  estrategias: EstrategiaDefinicao[];
  status: LaboratorioStatus | null;
  config: ConfiguracaoSimulacao;
  onIrParaAprovadas?: () => void;
  onExecucaoConcluida?: () => void;
}

const VEREDICTO_ESTILO = {
  Resistiu: {
    box: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    badge: 'bg-emerald-700 text-white',
    icone: CheckCircle2,
  },
  Frágil: {
    box: 'border-rose-300 bg-rose-50 text-rose-950',
    badge: 'bg-rose-700 text-white',
    icone: XCircle,
  },
  Inconclusivo: {
    box: 'border-amber-300 bg-amber-50 text-amber-950',
    badge: 'bg-amber-600 text-white',
    icone: HelpCircle,
  },
} as const;

export default function RobustezTab({
  estrategias,
  status,
  config,
  onIrParaAprovadas,
  onExecucaoConcluida,
}: RobustezTabProps) {
  const { execucao, emAndamento, erro, iniciar, cancelar } = useExecucao<ResultadoRobustez>();
  const ultimoNotificadoRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      execucao?.status === 'concluida' &&
      execucao.id &&
      ultimoNotificadoRef.current !== execucao.id
    ) {
      ultimoNotificadoRef.current = execucao.id;
      onExecucaoConcluida?.();
    }
  }, [execucao?.id, execucao?.status, onExecucaoConcluida]);
  const semDados = !status || !status.ultimo_pregao || status.acoes === 0;
  const specAtual = estrategias.find((e) => e.id === config.estrategia);

  const handleExecutar = () => {
    if (semDados || emAndamento) return;
    void iniciar({
      tipo: 'robustez',
      estrategia: config.estrategia,
      parametros: config.parametros,
      inicio: config.inicio,
      fim: config.fim,
      capital: config.capital,
      custos: config.custos,
    });
  };

  const resultado = execucao?.status === 'concluida' ? execucao.resultado : null;
  const icLo = resultado?.metricas_base.sharpe_ic90[0] ?? null;
  const icHi = resultado?.metricas_base.sharpe_ic90[1] ?? null;
  const icIncluiZero = icLo == null || icLo <= 0;

  return (
    <div className="space-y-5">
      {/* Cabeçalho de disparo da bateria de robustez */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F2440]" />
            <h2 className="text-sm font-extrabold text-dw-ink">
              Bateria de Robustez · {specAtual?.nome ?? config.estrategia}
            </h2>
          </div>
          <p className="text-xs text-dw-ink/75">
            Período <strong className="font-mono">{fmtDataBr(config.inicio)}</strong> até{' '}
            <strong className="font-mono">{fmtDataBr(config.fim)}</strong> · Capital{' '}
            <strong className="font-mono">{fmtBrlBr(config.capital)}</strong> · Avalia estresse de custos,
            atraso de execução, intervalo de confiança de 90% do Sharpe e walk-forward fora da amostra.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExecutar}
          disabled={semDados || emAndamento}
          className="h-10 px-4 rounded-xl bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 transition shadow-sm"
        >
          {emAndamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          {emAndamento ? 'Executando bateria…' : 'Executar Teste de Robustez'}
        </button>
      </div>

      {/* Erro */}
      {erro && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Erro no teste de robustez</p>
            <p className="mt-0.5 text-rose-800">{erro}</p>
          </div>
        </div>
      )}

      {/* Na fila */}
      {execucao?.status === 'na_fila' && (
        <div
          role="status"
          className="rounded-2xl border border-blue-200 bg-blue-50/70 p-6 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <Clock className="w-6 h-6 text-blue-700 animate-pulse" />
            <div>
              <p className="text-sm font-extrabold text-[#0F2440]">Teste de robustez na fila</p>
              <p className="text-xs text-dw-ink/80">
                Aguardando o worker para rodar estresse e walk-forward fora da amostra…
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelar}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink"
          >
            Parar acompanhamento
          </button>
        </div>
      )}

      {/* Rodando */}
      {execucao?.status === 'rodando' && (
        <div role="status" className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Loader2 className="w-5 h-5 text-[#0F2440] animate-spin" />
              <p className="text-sm font-extrabold text-dw-ink">
                Calculando estresse, bootstrap do Sharpe e walk-forward…
              </p>
            </div>
            <span className="font-mono text-xs font-extrabold text-[#0F2440]">
              {Math.round((execucao.progresso || 0) * 100)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-[#0F2440] transition-all duration-300"
              style={{ width: `${Math.max(15, Math.round((execucao.progresso || 0) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Estado inicial sem resultado */}
      {!resultado && !emAndamento && !erro && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm space-y-2">
          <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-extrabold text-dw-ink">
            Tente derrubar a estratégia antes de confiar no backtest
          </div>
          <p className="text-xs text-dw-ink/75 max-w-xl mx-auto">
            A regra do veredicto é fixa e objetiva: <strong>Inconclusivo</strong> com menos de 30 operações;{' '}
            <strong>Frágil</strong> se o IC 90% do Sharpe incluir zero ou se custos em dobro deixarem o retorno abaixo do CDI;{' '}
            <strong>Resistiu</strong> nos demais casos.
          </p>
        </div>
      )}

      {/* Resultado da Robustez */}
      {resultado && (
        <>
          {/* 1. Veredicto */}
          {(() => {
            const estilo = VEREDICTO_ESTILO[resultado.veredicto.status];
            const Icone = estilo.icone;
            return (
              <div className={`rounded-2xl border p-5 shadow-sm space-y-2.5 ${estilo.box}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Icone className="w-5 h-5 shrink-0" />
                    <span className="text-sm font-extrabold">Veredicto objetivo da robustez</span>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${estilo.badge}`}>
                    {resultado.veredicto.status}
                  </span>
                </div>
                <ul className="list-disc pl-5 text-xs space-y-1">
                  {resultado.veredicto.motivos.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
                {resultado.veredicto.status === 'Resistiu' && onIrParaAprovadas && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onIrParaAprovadas}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition"
                    >
                      Ver na aba Aprovadas
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 2. Intervalo de Confiança do Sharpe (90%) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-dw-ink">
                Intervalo de Confiança do Sharpe (90% · bootstrap em blocos)
              </h3>
              <span className="font-mono text-sm font-extrabold text-[#0F2440]">
                Sharpe {fmtNumeroBr(resultado.metricas_base.sharpe, 2)} · IC [{fmtNumeroBr(icLo, 2)},{' '}
                {fmtNumeroBr(icHi, 2)}]
              </span>
            </div>
            {icIncluiZero ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  O limite inferior do intervalo inclui zero — estatisticamente, o retorno excedente sobre o CDI pode ser fruto de sorte na amostra.
                </span>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                Todo o intervalo de 90% permanece acima de zero, indicando evidência estatística de retorno excedente sobre o CDI nessa amostra.
              </div>
            )}
          </div>

          {/* 3. Tabela de Estresse */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">
                Teste de Estresse (Custos em Dobro e Atraso de 1 Pregão)
              </h3>
              <p className="text-xs text-dw-ink/70">
                Se a vantagem desaparecer com custos dobrados ou atraso na execução, a estratégia é frágil na prática.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-2.5 px-3">Cenário</th>
                    <th className="py-2.5 px-3 text-right">Retorno Anual</th>
                    <th className="py-2.5 px-3 text-right">CDI Anual</th>
                    <th className="py-2.5 px-3 text-right">Sharpe</th>
                    <th className="py-2.5 px-3 text-right">Drawdown Máx.</th>
                    <th className="py-2.5 px-3 text-right">Operações</th>
                    <th className="py-2.5 px-3 text-right">Acerto</th>
                    <th className="py-2.5 px-3 text-right">Custos Totais</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                  {resultado.estresse.map((c) => {
                    const abaixoCdi =
                      c.retorno_anual != null &&
                      c.cdi_anual != null &&
                      c.retorno_anual < c.cdi_anual;
                    return (
                      <tr key={c.cenario} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-extrabold capitalize">{c.cenario}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold ${
                            abaixoCdi ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {fmtFracaoPct(c.retorno_anual, 1, true)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-dw-ink/80">
                          {fmtFracaoPct(c.cdi_anual, 1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {fmtNumeroBr(c.sharpe, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                          {fmtFracaoPct(c.drawdown_max, 1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{c.trades}</td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {fmtFracaoPct(c.acerto, 1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {fmtBrlBr(c.custos_totais)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. Walk-forward fora da amostra */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-dw-ink">
                Validação Walk-Forward (Fora da Amostra)
              </h3>
              <p className="text-xs text-dw-ink/70">
                Escolhe parâmetros apenas nos pregões passados (treino) e mede o desempenho real no bloco seguinte (teste).
              </p>
            </div>

            {resultado.walk_forward ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[11px] font-bold text-dw-ink/70">Retorno Anual OOS</div>
                    <div className="text-lg font-extrabold text-dw-ink tabular-nums mt-0.5">
                      {fmtFracaoPct(resultado.walk_forward.metricas_fora_amostra.retorno_anual, 1, true)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[11px] font-bold text-dw-ink/70">CDI Anual OOS</div>
                    <div className="text-lg font-extrabold text-dw-ink tabular-nums mt-0.5">
                      {fmtFracaoPct(resultado.walk_forward.metricas_fora_amostra.cdi_anual, 1)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[11px] font-bold text-dw-ink/70">Sharpe OOS</div>
                    <div className="text-lg font-extrabold text-dw-ink tabular-nums mt-0.5">
                      {fmtNumeroBr(resultado.walk_forward.metricas_fora_amostra.sharpe, 2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="text-[11px] font-bold text-dw-ink/70">Drawdown OOS</div>
                    <div className="text-lg font-extrabold text-rose-700 tabular-nums mt-0.5">
                      {fmtFracaoPct(resultado.walk_forward.metricas_fora_amostra.drawdown_max, 1)}
                    </div>
                  </div>
                </div>

                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={resultado.walk_forward.curva}
                      margin={{ top: 8, right: 16, bottom: 0, left: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="data"
                        tickFormatter={(v) => fmtDataBr(String(v)).slice(0, 5) + '/' + String(v).slice(2, 4)}
                        fontSize={11}
                        stroke="#475569"
                        minTickGap={36}
                      />
                      <YAxis
                        tickFormatter={(v) => `R$ ${(Number(v) / 1000).toFixed(0)}k`}
                        fontSize={11}
                        stroke="#475569"
                        width={64}
                      />
                      <Tooltip
                        labelFormatter={(l) => `Pregão: ${fmtDataBr(String(l))}`}
                        formatter={(val: unknown, name: unknown) => [
                          fmtBrlBr(typeof val === 'number' ? val : Number(val)),
                          String(name),
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line
                        type="monotone"
                        dataKey="patrimonio"
                        name="Fora da amostra"
                        stroke="#0F2440"
                        strokeWidth={2.2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="cdi"
                        name="CDI"
                        stroke="#64748B"
                        strokeWidth={1.8}
                        strokeDasharray="5 4"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {resultado.walk_forward.janelas.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                          {Object.keys(resultado.walk_forward.janelas[0]).map((col) => (
                            <th key={col} className="py-2 px-3">
                              {col === 'inicio_teste'
                                ? 'Início do Teste'
                                : col === 'sharpe_treino'
                                  ? 'Sharpe Treino'
                                  : col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                        {resultado.walk_forward.janelas.map((j, idx) => (
                          <tr key={idx}>
                            {Object.entries(j).map(([k, v]) => (
                              <td key={k} className="py-2 px-3 font-mono">
                                {k === 'inicio_teste'
                                  ? fmtDataBr(String(v))
                                  : k === 'sharpe_treino'
                                    ? fmtNumeroBr(typeof v === 'number' ? v : null, 2)
                                    : String(v ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                {resultado.walk_forward_aviso || 'Walk-forward indisponível para esta janela.'}
              </div>
            )}
          </div>

          {/* Aviso fixo obrigatório */}
          <p className="text-xs font-extrabold text-dw-ink/80 text-center py-2">
            {resultado.aviso || 'Resultado passado não garante resultado futuro.'}
          </p>
        </>
      )}
    </div>
  );
}
