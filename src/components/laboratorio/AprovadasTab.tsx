'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { gerarCsvTrades } from '@/components/laboratorio/TabelaTrades';
import {
  fmtBrlBr,
  fmtDataBr,
  fmtFracaoPct,
  fmtNumeroBr,
} from '@/lib/laboratorio-api';
import type {
  LaboratorioAprovadasResposta,
  OperacaoAprovadaItem,
  OrigemAprovacao,
} from '@/types/laboratorio';

interface AprovadasTabProps {
  dados: LaboratorioAprovadasResposta | null;
  carregando: boolean;
  erro: string | null;
  onAtualizar: () => void;
  onAbrirNoBacktest: (item: OperacaoAprovadaItem) => void;
  onValidarRobustez: (item: OperacaoAprovadaItem) => void;
  onIrParaBacktest: () => void;
  onIrParaTriagem: () => void;
}

type OrdenacaoAprovadas = 'rigor' | 'retorno' | 'sharpe' | 'expectativa' | 'recentes';

const ORIGEM_ESTILO: Record<
  OrigemAprovacao,
  { badge: string; borda: string; labelCurto: string }
> = {
  triagem: {
    badge: 'bg-emerald-700 text-white',
    borda: 'border-emerald-200',
    labelCurto: 'Triagem (Reserva)',
  },
  robustez: {
    badge: 'bg-[#0F2440] text-white',
    borda: 'border-blue-200',
    labelCurto: 'Robustez (Resistiu)',
  },
  backtest: {
    badge: 'bg-teal-700 text-white',
    borda: 'border-slate-200',
    labelCurto: 'Backtest (> CDI)',
  },
};

const ORDEM_ORIGEM: Record<OrigemAprovacao, number> = {
  triagem: 0,
  robustez: 1,
  backtest: 2,
};

export function gerarCsvAprovadas(itens: OperacaoAprovadaItem[]): string {
  const cab = [
    'origem',
    'nivel_rigor',
    'numero',
    'estrategia_id',
    'nome',
    'familia',
    'fase',
    'inicio',
    'fim',
    'retorno_anual_pct',
    'cdi_anual_pct',
    'excesso_cdi_pp',
    'sharpe',
    'drawdown_max_pct',
    'trades',
    'acerto_pct',
    'expectativa_pct',
    'expectativa_brl',
    'payoff',
    'fator_lucro',
    'dsr',
    'parametros',
  ];
  const linhas = itens.map((item) => [
    item.origem,
    item.nivel_rigor,
    String(item.numero),
    item.estrategia_id,
    item.nome,
    item.familia,
    item.fase,
    item.inicio,
    item.fim,
    item.metricas.retorno_anual != null ? (item.metricas.retorno_anual * 100).toFixed(2) : '',
    item.metricas.cdi_anual != null ? (item.metricas.cdi_anual * 100).toFixed(2) : '',
    item.metricas.excesso_cdi != null ? (item.metricas.excesso_cdi * 100).toFixed(2) : '',
    item.metricas.sharpe != null ? item.metricas.sharpe.toFixed(2) : '',
    item.metricas.drawdown_max != null ? (item.metricas.drawdown_max * 100).toFixed(2) : '',
    String(item.metricas.trades),
    item.metricas.acerto != null ? (item.metricas.acerto * 100).toFixed(1) : '',
    item.metricas.expectativa != null ? (item.metricas.expectativa * 100).toFixed(2) : '',
    item.metricas.expectativa_brl != null ? item.metricas.expectativa_brl.toFixed(2) : '',
    item.metricas.payoff != null ? item.metricas.payoff.toFixed(2) : '',
    item.metricas.fator_lucro != null ? item.metricas.fator_lucro.toFixed(2) : '',
    item.metricas.dsr != null ? item.metricas.dsr.toFixed(3) : '',
    JSON.stringify(item.parametros).replace(/;/g, ','),
  ]);
  return '\uFEFF' + [cab.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
}

function baixarCsv(nomeArquivo: string, conteudo: string) {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AprovadasTab({
  dados,
  carregando,
  erro,
  onAtualizar,
  onAbrirNoBacktest,
  onValidarRobustez,
  onIrParaBacktest,
  onIrParaTriagem,
}: AprovadasTabProps) {
  const [origemFiltro, setOrigemFiltro] = useState<'todas' | OrigemAprovacao>('todas');
  const [familiaFiltro, setFamiliaFiltro] = useState<string>('Todas');
  const [busca, setBusca] = useState<string>('');
  const [exigir30Trades, setExigir30Trades] = useState<boolean>(false);
  const [ordenacao, setOrdenacao] = useState<OrdenacaoAprovadas>('rigor');
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});

  const itens = useMemo(() => dados?.itens ?? [], [dados]);

  const familias = useMemo(() => {
    const unicas = Array.from(new Set(itens.map((i) => i.familia)));
    return ['Todas', ...unicas];
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtrados = itens.filter((item) => {
      if (origemFiltro !== 'todas' && item.origem !== origemFiltro) return false;
      if (familiaFiltro !== 'Todas' && item.familia !== familiaFiltro) return false;
      if (exigir30Trades && item.metricas.trades < 30) return false;
      if (!q) return true;
      const temTicker =
        item.top_ativos.some((a) => a.ticker.toLowerCase().includes(q)) ||
        item.ultimas_operacoes.some((t) => t.ticker.toLowerCase().includes(q));
      return (
        item.nome.toLowerCase().includes(q) ||
        item.estrategia_id.toLowerCase().includes(q) ||
        item.familia.toLowerCase().includes(q) ||
        String(item.numero) === q.replace(/^#/, '') ||
        temTicker
      );
    });

    const ordenados = [...filtrados];
    ordenados.sort((a, b) => {
      if (ordenacao === 'retorno') {
        return (b.metricas.retorno_anual ?? -999) - (a.metricas.retorno_anual ?? -999);
      }
      if (ordenacao === 'sharpe') {
        return (b.metricas.sharpe ?? -999) - (a.metricas.sharpe ?? -999);
      }
      if (ordenacao === 'expectativa') {
        return (b.metricas.expectativa ?? -999) - (a.metricas.expectativa ?? -999);
      }
      if (ordenacao === 'recentes') {
        return String(b.concluida_em ?? '').localeCompare(String(a.concluida_em ?? ''));
      }
      const pDiff = ORDEM_ORIGEM[a.origem] - ORDEM_ORIGEM[b.origem];
      if (pDiff !== 0) return pDiff;
      return (b.metricas.sharpe ?? -999) - (a.metricas.sharpe ?? -999);
    });
    return ordenados;
  }, [itens, origemFiltro, familiaFiltro, busca, exigir30Trades, ordenacao]);

  const toggleExpandir = (id: string) => {
    setAbertos((atual) => ({ ...atual, [id]: !atual[id] }));
  };

  const resumo = dados?.resumo;

  return (
    <div className="space-y-5">
      {/* Cabeçalho + critérios objetivos */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-extrabold text-dw-ink">
                Operações e Estratégias Aprovadas no Backtest
              </h2>
            </div>
            <p className="text-xs text-dw-ink/75">
              Consolida automaticamente todas as simulações concluídas que venceram o CDI com
              Sharpe positivo, resistiram à bateria de Robustez ou passaram na Triagem fora da
              amostra.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAtualizar}
              disabled={carregando}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-dw-ink inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() =>
                baixarCsv(
                  `laboratorio-aprovadas-${new Date().toISOString().slice(0, 10)}.csv`,
                  gerarCsvAprovadas(itensFiltrados)
                )
              }
              disabled={itensFiltrados.length === 0}
              className="h-9 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
          </div>
        </div>

        {/* Critérios objetivos por nível de rigor */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-[11px]">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
            <div className="font-extrabold text-emerald-900">1. Triagem (Reserva)</div>
            <p className="text-emerald-900/85 mt-0.5">
              {dados?.criterios.triagem ??
                'Passou no DSR, custos em dobro, estabilidade de vizinhos, filtro de correlação e na janela de reserva fora da amostra.'}
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2">
            <div className="font-extrabold text-[#0F2440]">2. Robustez (Resistiu)</div>
            <p className="text-dw-ink/80 mt-0.5">
              {dados?.criterios.robustez ??
                'Veredicto objetivo Resistiu: ≥ 30 operações, IC 90% do Sharpe > 0 e custos em dobro ≥ CDI.'}
            </p>
          </div>
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2">
            <div className="font-extrabold text-teal-900">3. Backtest (&gt; CDI)</div>
            <p className="text-teal-950/80 mt-0.5">
              {dados?.criterios.backtest ??
                'Retorno anual líquido acima do CDI do período e Sharpe > 0 (recomenda-se validar na aba Robustez).'}
            </p>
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
            <p className="font-extrabold">Não foi possível carregar as operações aprovadas</p>
            <p className="mt-0.5 text-rose-800">{erro}</p>
          </div>
        </div>
      )}

      {/* Carregando */}
      {carregando && !dados && (
        <div
          role="status"
          className="rounded-2xl border border-slate-200 bg-white p-10 flex items-center justify-center gap-3 text-xs font-bold text-dw-ink"
        >
          <Loader2 className="w-5 h-5 animate-spin text-[#0F2440]" />
          Carregando operações aprovadas no histórico do Laboratório…
        </div>
      )}

      {/* KPIs de resumo */}
      {resumo && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Aprovadas no Histórico
            </div>
            <div className="text-2xl font-extrabold tabular-nums mt-1 text-emerald-300">
              {resumo.total_aprovadas}
            </div>
            <div className="text-[11px] text-blue-100/80 mt-0.5">
              {resumo.por_triagem} triagem · {resumo.por_robustez} robustez · {resumo.por_backtest}{' '}
              backtest
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Estratégias Únicas
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {resumo.estrategias_unicas}
            </div>
            <div className="text-[11px] text-dw-ink/70 mt-0.5">
              de {resumo.total_execucoes_concluidas} execução(ões) concluída(s)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Melhor Retorno Anual
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 flex items-center gap-1">
              <TrendingUp className="w-4 h-4" />
              {fmtFracaoPct(resumo.melhor_retorno_anual, 1, true)}
            </div>
            <div className="text-[11px] text-dw-ink/70 mt-0.5">Líquido de custos B3 e slippage</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Melhor Sharpe (sobre CDI)
            </div>
            <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
              {fmtNumeroBr(resumo.melhor_sharpe, 2)}
            </div>
            <div className="text-[11px] text-dw-ink/70 mt-0.5">
              Ordenação padrão prioriza maior rigor
            </div>
          </div>

          <div
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            title="Maior expectativa matemática ponderada pelo capital alocado por operação entre as estratégias aprovadas."
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Melhor Expectativa
            </div>
            <div
              className={`text-2xl font-extrabold tabular-nums mt-1 ${
                resumo.melhor_expectativa == null
                  ? 'text-dw-ink'
                  : resumo.melhor_expectativa > 0
                    ? 'text-emerald-700'
                    : 'text-rose-700'
              }`}
            >
              {fmtFracaoPct(resumo.melhor_expectativa, 2, true)}
            </div>
            <div className="text-[11px] text-dw-ink/70 mt-0.5">
              Retorno esperado por operação
            </div>
          </div>
        </div>
      )}

      {/* Estado vazio (nenhuma operação aprovada ainda) */}
      {!carregando && dados && itens.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm space-y-3">
          <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-extrabold text-dw-ink">
            Nenhuma operação aprovada registrada ainda
          </div>
          <p className="text-xs text-dw-ink/75 max-w-xl mx-auto">
            {resumo && resumo.total_execucoes_concluidas > 0
              ? `Foram analisadas ${resumo.total_execucoes_concluidas} execução(ões) concluída(s), mas nenhuma atingiu os critérios mínimos de aprovação (vencer o CDI com Sharpe > 0 no backtest, receber Resistiu na Robustez ou sobreviver à Triagem).`
              : 'Execute simulações nas abas Backtest, Robustez ou Triagem (100). Toda estratégia que passar nos critérios objetivos aparecerá automaticamente aqui com suas operações detalhadas.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onIrParaBacktest}
              className="h-9 px-4 rounded-xl bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-extrabold"
            >
              Ir para Backtest
            </button>
            <button
              type="button"
              onClick={onIrParaTriagem}
              className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-dw-ink text-xs font-extrabold"
            >
              Rodar Triagem (100)
            </button>
          </div>
        </div>
      )}

      {/* Barra de filtros + lista de operações aprovadas */}
      {itens.length > 0 && (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-dw-ink/60 mr-1" />
              {(
                [
                  { id: 'todas', label: `Todas (${itens.length})` },
                  { id: 'triagem', label: `Triagem (${resumo?.por_triagem ?? 0})` },
                  { id: 'robustez', label: `Robustez (${resumo?.por_robustez ?? 0})` },
                  { id: 'backtest', label: `Backtest (${resumo?.por_backtest ?? 0})` },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOrigemFiltro(id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                    origemFiltro === id
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar aprovadas por família"
                value={familiaFiltro}
                onChange={(e) => setFamiliaFiltro(e.target.value)}
                className="h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-bold text-dw-ink"
              >
                {familias.map((fam) => (
                  <option key={fam} value={fam}>
                    {fam === 'Todas' ? 'Todas as famílias' : fam}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                <input
                  type="text"
                  aria-label="Buscar aprovadas por estratégia ou ativo"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Estratégia ou ticker…"
                  className="h-8 w-44 rounded-lg border border-slate-300 bg-slate-50 pl-7 pr-2 text-[11px] font-semibold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-dw-ink cursor-pointer px-2 py-1 rounded-lg border border-slate-200 bg-slate-50">
                <input
                  type="checkbox"
                  checked={exigir30Trades}
                  onChange={(e) => setExigir30Trades(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Exigir ≥ 30 trades
              </label>

              <select
                aria-label="Ordenar aprovadas"
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value as OrdenacaoAprovadas)}
                className="h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-bold text-dw-ink"
              >
                <option value="rigor">Ordenar: Rigor + Sharpe</option>
                <option value="retorno">Maior Retorno a.a.</option>
                <option value="sharpe">Maior Sharpe</option>
                <option value="expectativa">Maior Expectativa</option>
                <option value="recentes">Mais recentes</option>
              </select>
            </div>
          </div>

          {itensFiltrados.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-dw-ink/75">
              Nenhuma operação aprovada corresponde aos filtros selecionados.
            </div>
          ) : (
            <div className="space-y-3">
              {itensFiltrados.map((item) => {
                const estilo = ORIGEM_ESTILO[item.origem];
                const expandido = Boolean(abertos[item.id]);
                const paramsEntradas = Object.entries(item.parametros);
                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm space-y-4 ${estilo.borda}`}
                  >
                    {/* Cabeçalho do card */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${estilo.badge}`}
                          >
                            {item.nivel_rigor}
                          </span>
                          <span className="font-mono text-xs font-extrabold text-dw-ink/70">
                            #{String(item.numero).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-extrabold text-dw-ink">{item.nome}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-dw-ink">
                            {item.familia} · Fase {item.fase}
                          </span>
                          {item.amostra_reduzida && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 text-[10px] font-extrabold">
                              <AlertTriangle className="w-3 h-3" />
                              Amostra &lt; 30 trades
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-dw-ink/70 flex flex-wrap items-center gap-3">
                          <span>
                            Período:{' '}
                            <strong className="font-mono text-dw-ink">
                              {fmtDataBr(item.inicio)} → {fmtDataBr(item.fim)}
                            </strong>
                          </span>
                          <span>
                            Capital:{' '}
                            <strong className="font-mono text-dw-ink">
                              {fmtBrlBr(item.capital)}
                            </strong>
                          </span>
                          {item.concluida_em && (
                            <span>Aprovada em {fmtDataBr(item.concluida_em)}</span>
                          )}
                        </div>
                      </div>

                      {/* Ações rápidas */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAbrirNoBacktest(item)}
                          className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-extrabold text-dw-ink inline-flex items-center gap-1"
                        >
                          Abrir no Backtest
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        {item.origem === 'backtest' && (
                          <button
                            type="button"
                            onClick={() => onValidarRobustez(item)}
                            className="h-8 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-[11px] font-extrabold inline-flex items-center gap-1"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Validar Robustez
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExpandir(item.id)}
                          aria-expanded={expandido}
                          className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-extrabold text-dw-ink inline-flex items-center gap-1"
                        >
                          {expandido ? (
                            <>
                              Ocultar detalhes
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Ver operações ({item.metricas.trades})
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Grid de métricas principais (todas frações formatadas via fmtFracaoPct) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 tabular-nums">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">Retorno Anual</div>
                        <div className="text-sm font-extrabold text-emerald-700 font-mono">
                          {fmtFracaoPct(item.metricas.retorno_anual, 1, true)}
                        </div>
                        <div className="text-[10px] text-dw-ink/65">
                          Excesso CDI: {fmtFracaoPct(item.metricas.excesso_cdi, 1, true)}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">CDI no Período</div>
                        <div className="text-sm font-extrabold text-dw-ink font-mono">
                          {fmtFracaoPct(item.metricas.cdi_anual, 1)}
                        </div>
                        {item.metricas.retorno_total != null && (
                          <div className="text-[10px] text-dw-ink/65">
                            Total: {fmtFracaoPct(item.metricas.retorno_total, 1, true)}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">Sharpe</div>
                        <div className="text-sm font-extrabold text-dw-ink font-mono">
                          {fmtNumeroBr(item.metricas.sharpe, 2)}
                        </div>
                        <div className="text-[10px] text-dw-ink/65">
                          {item.metricas.dsr != null
                            ? `DSR: ${fmtNumeroBr(item.metricas.dsr, 3)}`
                            : `IC90: [${fmtNumeroBr(item.metricas.sharpe_ic90[0], 2)}, ${fmtNumeroBr(item.metricas.sharpe_ic90[1], 2)}]`}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">Drawdown Máx.</div>
                        <div className="text-sm font-extrabold text-rose-700 font-mono">
                          {fmtFracaoPct(item.metricas.drawdown_max, 1)}
                        </div>
                        <div className="text-[10px] text-dw-ink/65">
                          Calmar: {fmtNumeroBr(item.metricas.calmar, 2)}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">
                          Operações · Acerto
                        </div>
                        <div className="text-sm font-extrabold text-dw-ink font-mono">
                          {item.metricas.trades}{' '}
                          <span className="text-xs text-emerald-700">
                            ({fmtFracaoPct(item.metricas.acerto, 1)})
                          </span>
                        </div>
                        {item.total_operacoes_positivas + item.total_operacoes_negativas > 0 && (
                          <div className="text-[10px] text-dw-ink/65">
                            {item.total_operacoes_positivas}W / {item.total_operacoes_negativas}L
                          </div>
                        )}
                      </div>

                      <div
                        className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2"
                        title="Expectativa matemática por operação (ponderada pelo capital alocado) = Resultado total líquido / Capital total alocado nas operações"
                      >
                        <div className="text-[10px] font-bold text-dw-ink/65">
                          Expectativa Mat.
                        </div>
                        <div
                          className={`text-sm font-extrabold font-mono ${
                            item.metricas.expectativa == null
                              ? 'text-dw-ink'
                              : item.metricas.expectativa > 0
                                ? 'text-emerald-700'
                                : item.metricas.expectativa < 0
                                  ? 'text-rose-700'
                                  : 'text-dw-ink'
                          }`}
                        >
                          {fmtFracaoPct(item.metricas.expectativa, 2, true)}
                        </div>
                        {item.metricas.expectativa_brl != null && (
                          <div className="text-[10px] text-dw-ink/65">
                            {fmtBrlBr(item.metricas.expectativa_brl)}/op
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold text-dw-ink/65">
                          {item.origem === 'backtest' ? 'Fator de Lucro' : 'Custos 2× / OOS'}
                        </div>
                        <div className="text-sm font-extrabold text-dw-ink font-mono">
                          {item.origem === 'backtest'
                            ? fmtNumeroBr(item.metricas.fator_lucro, 2)
                            : fmtFracaoPct(
                                item.metricas.reserva_retorno_anual ??
                                  item.metricas.retorno_custos_dobro,
                                1,
                                true
                              )}
                        </div>
                        {item.origem === 'backtest' && item.metricas.payoff != null && (
                          <div className="text-[10px] text-dw-ink/65">
                            Payoff: {fmtNumeroBr(item.metricas.payoff, 2)}×
                          </div>
                        )}
                        {item.origem !== 'backtest' &&
                          item.metricas.retorno_custos_dobro != null && (
                            <div className="text-[10px] text-dw-ink/65">
                              2× custos: {fmtFracaoPct(item.metricas.retorno_custos_dobro, 1, true)}
                            </div>
                          )}
                      </div>
                    </div>

                    {/* Detalhes expandidos: motivos, parâmetros, top ativos e trades */}
                    {expandido && (
                      <div className="pt-3 border-t border-slate-200 space-y-4">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                              Por que passou no teste
                            </div>
                            <ul className="list-disc pl-4 text-xs text-dw-ink/85 space-y-1">
                              {item.motivos_aprovacao.map((m) => (
                                <li key={m}>{m}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                              Parâmetros aprovados
                            </div>
                            {paramsEntradas.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {paramsEntradas.map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono text-[11px] font-bold text-dw-ink"
                                  >
                                    {k} = {String(v)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-dw-ink/70">
                                Parâmetros padrão do catálogo (sem ajuste posterior).
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Top ativos do backtest */}
                        {item.top_ativos.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                              Principais ações contribuintes (top 5 por resultado)
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {item.top_ativos.map((a) => (
                                <div
                                  key={a.ticker}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs flex items-center gap-2 tabular-nums"
                                >
                                  <span className="font-mono font-extrabold text-[#0F2440]">
                                    {a.ticker}
                                  </span>
                                  <span className="text-dw-ink/70">{a.trades} ops</span>
                                  <span className="text-dw-ink/70">
                                    ({fmtFracaoPct(a.acerto, 0)})
                                  </span>
                                  <span
                                    className={`font-mono font-extrabold ${
                                      (a.resultado_total ?? 0) >= 0
                                        ? 'text-emerald-700'
                                        : 'text-rose-700'
                                    }`}
                                  >
                                    {fmtBrlBr(a.resultado_total)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Tabela das últimas operações do backtest */}
                        {item.ultimas_operacoes.length > 0 ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                                Operações recentes do backtest (últimas{' '}
                                {item.ultimas_operacoes.length})
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  baixarCsv(
                                    `operacoes-${item.estrategia_id}-${item.fim}.csv`,
                                    gerarCsvTrades(item.ultimas_operacoes)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-dw-ink"
                              >
                                <Download className="w-3 h-3" />
                                CSV operações
                              </button>
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                                    <th className="py-2 px-3">Ação</th>
                                    <th className="py-2 px-3">Entrada</th>
                                    <th className="py-2 px-3">Saída</th>
                                    <th className="py-2 px-3 text-right">Qtd.</th>
                                    <th className="py-2 px-3 text-right">P. Médio</th>
                                    <th className="py-2 px-3 text-right">P. Saída</th>
                                    <th className="py-2 px-3 text-right">Retorno</th>
                                    <th className="py-2 px-3 text-right">Resultado</th>
                                    <th className="py-2 px-3">Motivo</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                                  {item.ultimas_operacoes.map((t, idx) => (
                                    <tr
                                      key={`${t.ticker}-${t.entrada}-${t.saida}-${idx}`}
                                      className="hover:bg-slate-50"
                                    >
                                      <td className="py-2 px-3 font-mono font-extrabold text-[#0F2440]">
                                        {t.ticker}
                                      </td>
                                      <td className="py-2 px-3 font-mono">{fmtDataBr(t.entrada)}</td>
                                      <td className="py-2 px-3 font-mono">{fmtDataBr(t.saida)}</td>
                                      <td className="py-2 px-3 text-right font-mono">
                                        {t.quantidade}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono">
                                        {fmtBrlBr(t.preco_medio)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono">
                                        {fmtBrlBr(t.preco_saida)}
                                      </td>
                                      <td
                                        className={`py-2 px-3 text-right font-mono font-bold ${
                                          (t.retorno ?? 0) >= 0
                                            ? 'text-emerald-700'
                                            : 'text-rose-700'
                                        }`}
                                      >
                                        {fmtFracaoPct(t.retorno, 2, true)}
                                      </td>
                                      <td
                                        className={`py-2 px-3 text-right font-mono font-bold ${
                                          t.resultado >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                        }`}
                                      >
                                        {fmtBrlBr(t.resultado)}
                                      </td>
                                      <td className="py-2 px-3 text-dw-ink/80">{t.motivo}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-dw-ink/75 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Para inspecionar o histórico individual de cada trade desta estratégia,
                              abra-a na aba Backtest.
                            </span>
                            <button
                              type="button"
                              onClick={() => onAbrirNoBacktest(item)}
                              className="text-xs font-extrabold text-[#0F2440] hover:underline"
                            >
                              Abrir no Backtest →
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <p className="text-[11px] font-bold text-dw-ink/70 text-center pt-1">
            {dados?.aviso ?? 'Resultado passado não garante resultado futuro.'}
          </p>
        </>
      )}
    </div>
  );
}
