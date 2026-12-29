'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Download,
  Filter,
  Loader2,
  Play,
  ShieldAlert,
} from 'lucide-react';
import { useExecucao } from '@/hooks/useExecucao';
import { fmtDataBr, fmtFracaoPct, fmtNumeroBr } from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioStatus,
  PlacarTriagemItem,
  ResultadoTriagem,
  StatusPlacarTriagem,
} from '@/types/laboratorio';

interface TriagemTabProps {
  estrategias: EstrategiaDefinicao[];
  status: LaboratorioStatus | null;
  config: ConfiguracaoSimulacao;
  onAbrirNoBacktest: (estrategiaId: string) => void;
  onExecucaoConcluida?: () => void;
}

const STATUS_BADGE: Record<StatusPlacarTriagem, { label: string; classe: string }> = {
  aprovada: { label: 'Aprovada (Reserva)', classe: 'bg-emerald-700 text-white' },
  reprovada_reserva: { label: 'Reprovada na reserva', classe: 'bg-rose-100 text-rose-900' },
  eliminada_correlacao: { label: 'Eliminada (corr. > 70%)', classe: 'bg-amber-100 text-amber-900' },
  reprovada_selecao: { label: 'Reprovada na seleção', classe: 'bg-slate-100 text-slate-700' },
  indisponivel: { label: 'Aguarda dados', classe: 'bg-slate-100 text-slate-500' },
};

function gerarCsvPlacar(placar: PlacarTriagemItem[]): string {
  const cab = [
    'numero',
    'id',
    'nome',
    'familia',
    'fase',
    'status',
    'cluster',
    'retorno_anual_pct',
    'retorno_2x_custos_pct',
    'sharpe',
    'dsr',
    'drawdown_max_pct',
    'trades',
    'reserva_retorno_anual_pct',
    'reserva_sharpe',
    'motivos',
  ];
  const linhas = placar.map((r) => [
    String(r.numero),
    r.id,
    r.nome,
    r.familia,
    r.fase,
    r.status,
    r.cluster != null ? `G${r.cluster}` : '',
    r.retorno_anual != null ? (r.retorno_anual * 100).toFixed(2) : '',
    r.retorno_custos_dobro != null ? (r.retorno_custos_dobro * 100).toFixed(2) : '',
    r.sharpe != null ? r.sharpe.toFixed(2) : '',
    r.dsr != null ? r.dsr.toFixed(3) : '',
    r.drawdown_max != null ? (r.drawdown_max * 100).toFixed(2) : '',
    String(r.trades),
    r.reserva?.retorno_anual != null ? (r.reserva.retorno_anual * 100).toFixed(2) : '',
    r.reserva?.sharpe != null ? r.reserva.sharpe.toFixed(2) : '',
    r.motivos.join(' | ').replace(/;/g, ','),
  ]);
  return '\uFEFF' + [cab.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
}

export default function TriagemTab({
  estrategias,
  status,
  config,
  onAbrirNoBacktest,
  onExecucaoConcluida,
}: TriagemTabProps) {
  const [fasesSel, setFasesSel] = useState<string[]>(['Pronta', 'B', 'C', 'D']);
  const [diasReserva, setDiasReserva] = useState<number>(504);
  const [minTrades, setMinTrades] = useState<number>(30);
  const [dsrMin, setDsrMin] = useState<number>(0.95);
  const [filtroStatus, setFiltroStatus] = useState<'todas' | StatusPlacarTriagem>('todas');

  const { execucao, emAndamento, erro, iniciar, cancelar } = useExecucao<ResultadoTriagem>();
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

  const toggleFase = (fase: string) => {
    setFasesSel((atual) =>
      atual.includes(fase) ? atual.filter((f) => f !== fase) : [...atual, fase]
    );
  };

  const qtdSelecionadas = useMemo(
    () => estrategias.filter((e) => e.disponivel && fasesSel.includes(e.fase)).length,
    [estrategias, fasesSel]
  );

  const handleExecutar = () => {
    if (semDados || emAndamento || fasesSel.length === 0) return;
    void iniciar({
      tipo: 'triagem',
      estrategia: 'catalogo_triagem',
      parametros: {
        fases: fasesSel,
        dias_reserva: diasReserva,
        min_trades: minTrades,
        dsr_min: dsrMin,
        correlacao_max: 0.7,
        testar_vizinhos: true,
      },
      inicio: config.inicio,
      fim: config.fim,
      capital: config.capital,
      custos: config.custos,
    });
  };

  const resultado = execucao?.status === 'concluida' ? execucao.resultado : null;

  const linhasPlacar = useMemo(() => {
    if (!resultado) return [];
    if (filtroStatus === 'todas') return resultado.placar;
    return resultado.placar.filter((r) => r.status === filtroStatus);
  }, [resultado, filtroStatus]);

  const exportarCsv = () => {
    if (!resultado) return;
    const csv = gerarCsvPlacar(resultado.placar);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laboratorio-triagem-${resultado.periodo_reserva.fim}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Aviso estatístico obrigatório da Tarefa 12 */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-extrabold">
            Protocolo anti-overfitting: quem testa 100 estratégias encontra uma boa por acaso
          </p>
          <p className="text-amber-900/90 leading-relaxed">
            A triagem separa os últimos pregões como <strong>janela de reserva intocada</strong>, exige
            mínimo de operações, retorno acima do CDI com <strong>custos em dobro</strong>, estabilidade
            em parâmetros vizinhos, correção por múltiplas tentativas (<strong>Deflated Sharpe Ratio</strong>)
            e agrupamento por correlação (&gt; 70%). Só as finalistas vão ao teste único na reserva.
          </p>
        </div>
      </div>

      {/* Painel de disparo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-dw-ink">
              Triagem em Lote do Catálogo ({qtdSelecionadas} estratégias executáveis selecionadas)
            </h2>
            <p className="text-xs text-dw-ink/70">
              Período total <strong className="font-mono">{fmtDataBr(config.inicio)}</strong> até{' '}
              <strong className="font-mono">{fmtDataBr(config.fim)}</strong> · mesmos universo e custos para todas
            </p>
          </div>

          <button
            type="button"
            onClick={handleExecutar}
            disabled={semDados || emAndamento || fasesSel.length === 0}
            className="h-10 px-4 rounded-xl bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 transition shadow-sm"
          >
            {emAndamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {emAndamento ? 'Executando triagem…' : 'Executar Triagem'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <span className="block text-[11px] font-bold text-dw-ink/75 mb-1.5">Fases incluídas</span>
            <div className="flex flex-wrap gap-1.5">
              {(['Pronta', 'B', 'C', 'D'] as const).map((fase) => {
                const ativa = fasesSel.includes(fase);
                return (
                  <button
                    key={fase}
                    type="button"
                    onClick={() => toggleFase(fase)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition ${
                      ativa
                        ? 'bg-[#0F2440] text-white border-[#0F2440]'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {fase}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="tri-reserva" className="block text-[11px] font-bold text-dw-ink/75 mb-1">
              Janela de reserva (pregões)
            </label>
            <input
              id="tri-reserva"
              type="number"
              min={60}
              max={1008}
              step={21}
              value={diasReserva}
              onChange={(e) => setDiasReserva(Number(e.target.value) || 504)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold text-dw-ink"
            />
          </div>

          <div>
            <label htmlFor="tri-trades" className="block text-[11px] font-bold text-dw-ink/75 mb-1">
              Mínimo de trades
            </label>
            <input
              id="tri-trades"
              type="number"
              min={5}
              max={200}
              value={minTrades}
              onChange={(e) => setMinTrades(Number(e.target.value) || 30)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold text-dw-ink"
            />
          </div>

          <div>
            <label htmlFor="tri-dsr" className="block text-[11px] font-bold text-dw-ink/75 mb-1">
              DSR mínimo (0,50–0,99)
            </label>
            <input
              id="tri-dsr"
              type="number"
              min={0.5}
              max={0.999}
              step={0.01}
              value={dsrMin}
              onChange={(e) => setDsrMin(parseFloat(e.target.value) || 0.95)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold text-dw-ink"
            />
          </div>
        </div>
      </div>

      {/* Erro */}
      {erro && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Erro na execução da triagem</p>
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
              <p className="text-sm font-extrabold text-[#0F2440]">Triagem na fila</p>
              <p className="text-xs text-dw-ink/80">
                Aguardando worker para avaliar o catálogo completo com reserva fora da amostra…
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
                Executando triagem, Deflated Sharpe, agrupamento por correlação e teste na reserva…
              </p>
            </div>
            <span className="font-mono text-xs font-extrabold text-[#0F2440]">
              {Math.round((execucao.progresso || 0) * 100)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-[#0F2440] transition-all duration-300"
              style={{ width: `${Math.max(10, Math.round((execucao.progresso || 0) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Placar Completo */}
      {resultado && (
        <>
          {/* KPIs do funil */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">Avaliadas</div>
              <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
                {resultado.resumo.avaliadas}
              </div>
              <div className="text-[11px] text-dw-ink/70 mt-0.5">
                {resultado.parametros_triagem.tentativas_contabilizadas} testes contados no DSR
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                Passaram Seleção + DSR
              </div>
              <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
                {resultado.resumo.passaram_selecao}
              </div>
              <div className="text-[11px] text-dw-ink/70 mt-0.5">
                Sharpe nulo esperado: {fmtNumeroBr(resultado.parametros_triagem.sharpe_nulo_esperado, 2)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                Finalistas (pós-correlação)
              </div>
              <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
                {resultado.resumo.finalistas_pos_correlacao}
              </div>
              <div className="text-[11px] text-dw-ink/70 mt-0.5">
                1 por grupo com corr. &gt; {fmtFracaoPct(resultado.parametros_triagem.correlacao_max, 0)}
              </div>
            </div>

            <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Aprovadas na Reserva
              </div>
              <div className="text-2xl font-extrabold text-emerald-300 tabular-nums mt-1">
                {resultado.resumo.aprovadas_reserva}
              </div>
              <div className="text-[11px] text-blue-100/80 mt-0.5">
                Reserva: {fmtDataBr(resultado.periodo_reserva.inicio)} → {fmtDataBr(resultado.periodo_reserva.fim)}
              </div>
            </div>
          </div>

          {/* Réguas de referência */}
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs flex flex-wrap items-center gap-x-6 gap-y-2 text-dw-ink/85">
            <span>
              <strong>Seleção:</strong> {fmtDataBr(resultado.periodo_selecao.inicio)} →{' '}
              {fmtDataBr(resultado.periodo_selecao.fim)} ({resultado.periodo_selecao.pregoes} pregões)
            </span>
            <span>
              <strong>CDI Seleção:</strong>{' '}
              <span className="font-mono font-bold">{fmtFracaoPct(resultado.referencias.cdi_anual_selecao, 1)}</span>
            </span>
            <span>
              <strong>CDI Reserva:</strong>{' '}
              <span className="font-mono font-bold">{fmtFracaoPct(resultado.referencias.cdi_anual_reserva, 1)}</span>
            </span>
            <span>
              <strong>BOVA11 Seleção:</strong>{' '}
              <span className="font-mono font-bold">{fmtFracaoPct(resultado.referencias.bova11_anual_selecao, 1, true)}</span>
            </span>
            <span>
              <strong>Aleatória (#4):</strong>{' '}
              <span className="font-mono font-bold">
                {fmtFracaoPct(resultado.referencias.aleatoria_retorno_anual, 1, true)} (Sharpe{' '}
                {fmtNumeroBr(resultado.referencias.aleatoria_sharpe, 2)})
              </span>
            </span>
          </div>

          {resultado.resumo.aprovadas_reserva === 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Nenhuma estratégia sobreviveu a todos os filtros e à reserva fora da amostra nesta janela. Isso é um resultado honesto e útil — evita operar estratégias que só funcionam no passado.
              </span>
            </div>
          )}

          {/* Tabela do placar completo */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#0F2440]" />
                <h3 className="text-sm font-extrabold text-dw-ink">
                  Placar Completo ({linhasPlacar.length} de {resultado.placar.length})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'todas', label: 'Todas' },
                    { id: 'aprovada', label: 'Aprovadas' },
                    { id: 'reprovada_reserva', label: 'Reprov. reserva' },
                    { id: 'eliminada_correlacao', label: 'Correlacionadas' },
                    { id: 'reprovada_selecao', label: 'Reprov. seleção' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroStatus(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                      filtroStatus === f.id
                        ? 'bg-[#0F2440] text-white border-[#0F2440]'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={exportarCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-dw-ink"
                >
                  <Download className="w-3.5 h-3.5 text-blue-700" />
                  CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                    <th className="py-2.5 px-2">#</th>
                    <th className="py-2.5 px-2">Estratégia</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-2 text-right">Ret. Anual</th>
                    <th className="py-2.5 px-2 text-right">2× Custos</th>
                    <th className="py-2.5 px-2 text-right">Sharpe</th>
                    <th className="py-2.5 px-2 text-right">DSR</th>
                    <th className="py-2.5 px-2 text-right">Trades</th>
                    <th className="py-2.5 px-2 text-right">Reserva OOS</th>
                    <th className="py-2.5 px-2">Diagnóstico</th>
                    <th className="py-2.5 px-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                  {linhasPlacar.map((r) => {
                    const b = STATUS_BADGE[r.status];
                    return (
                      <tr key={r.id} className="hover:bg-slate-50 align-top">
                        <td className="py-2 px-2 font-mono text-dw-ink/70">{r.numero}</td>
                        <td className="py-2 px-2">
                          <div className="font-extrabold text-[#0F2440]">{r.nome}</div>
                          <div className="text-[10px] text-dw-ink/65">
                            {r.familia} · Fase {r.fase}
                            {r.cluster != null ? ` · Grupo ${r.cluster}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${b.classe}`}>
                            {b.label}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold">
                          {fmtFracaoPct(r.retorno_anual, 1, true)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          {fmtFracaoPct(r.retorno_custos_dobro, 1, true)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold">
                          {fmtNumeroBr(r.sharpe, 2)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          {fmtNumeroBr(r.dsr, 2)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{r.trades}</td>
                        <td className="py-2 px-2 text-right font-mono">
                          {r.reserva ? (
                            <div>
                              <div className="font-bold">
                                {fmtFracaoPct(r.reserva.retorno_anual, 1, true)}
                              </div>
                              <div className="text-[10px] text-dw-ink/65">
                                Sh {fmtNumeroBr(r.reserva.sharpe, 2)}
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2 px-2 text-[11px] text-dw-ink/80 max-w-xs">
                          {r.motivos.length > 0 ? r.motivos[0] : 'Aprovada em todos os critérios.'}
                        </td>
                        <td className="py-2 px-2 text-right">
                          {r.status !== 'indisponivel' && (
                            <button
                              type="button"
                              onClick={() => onAbrirNoBacktest(r.id)}
                              className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-blue-700 hover:text-blue-900"
                            >
                              Backtest
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs font-extrabold text-dw-ink/80 text-center py-2">
            {resultado.aviso}
          </p>
        </>
      )}
    </div>
  );
}
