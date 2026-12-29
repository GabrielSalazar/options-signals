'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Download,
  Filter,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { fmtBrlBr, fmtDataBr, fmtFracaoPct, fmtNumeroBr } from '@/lib/laboratorio-api';
import type {
  ResultadoBacktestLote,
  ResultadoBacktestLoteItem,
} from '@/types/laboratorio';

interface ResultadoLotePanelProps {
  resultado: ResultadoBacktestLote;
  onAbrirEstrategia: (estrategiaId: string) => void;
  onValidarRobustez: (estrategiaId: string) => void;
  onIrParaAprovadas?: () => void;
}

type FiltroStatusLote = 'todas' | 'aprovada' | 'reprovada';
type OrdenacaoLote = 'ranking' | 'retorno' | 'sharpe' | 'drawdown' | 'acerto' | 'expectativa';

function tooltipExpectativa(r: ResultadoBacktestLoteItem): string {
  if (r.expectativa == null) {
    return 'Expectativa matemática indisponível (sem operações encerradas).';
  }
  const partes = [
    `Expectativa matemática por operação: ${fmtFracaoPct(r.expectativa, 2, true)}`,
  ];
  if (r.expectativa_brl != null) {
    partes.push(`${fmtBrlBr(r.expectativa_brl)}/op`);
  }
  if (r.ganho_medio != null || r.perda_media != null) {
    partes.push(
      `Ganho médio ${fmtFracaoPct(r.ganho_medio, 2, true)} · Perda média ${fmtFracaoPct(r.perda_media, 2)}`
    );
  }
  if (r.payoff != null) {
    partes.push(`Payoff ${fmtNumeroBr(r.payoff, 2)}×`);
  }
  return `${partes.join(' · ')} — Fórmula: (Acerto × Ganho médio) − (Erro × Perda média)`;
}

export function gerarCsvLote(itens: ResultadoBacktestLoteItem[]): string {
  const cab = [
    'numero',
    'id',
    'nome',
    'categoria',
    'fase',
    'status',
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
    'motivo',
  ];
  const linhas = itens.map((r) => [
    String(r.numero),
    r.id,
    r.nome,
    r.familia,
    r.fase,
    r.status,
    r.retorno_anual != null ? (r.retorno_anual * 100).toFixed(2) : '',
    r.cdi_anual != null ? (r.cdi_anual * 100).toFixed(2) : '',
    r.excesso_cdi != null ? (r.excesso_cdi * 100).toFixed(2) : '',
    r.sharpe != null ? r.sharpe.toFixed(2) : '',
    r.drawdown_max != null ? (r.drawdown_max * 100).toFixed(2) : '',
    String(r.trades),
    r.acerto != null ? (r.acerto * 100).toFixed(1) : '',
    r.expectativa != null ? (r.expectativa * 100).toFixed(2) : '',
    r.expectativa_brl != null ? r.expectativa_brl.toFixed(2) : '',
    r.payoff != null ? r.payoff.toFixed(2) : '',
    r.fator_lucro != null ? r.fator_lucro.toFixed(2) : '',
    r.motivos.join(' | ').replace(/;/g, ','),
  ]);
  return '\uFEFF' + [cab.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
}

export default function ResultadoLotePanel({
  resultado,
  onAbrirEstrategia,
  onValidarRobustez,
  onIrParaAprovadas,
}: ResultadoLotePanelProps) {
  const [statusFiltro, setStatusFiltro] = useState<FiltroStatusLote>('todas');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('Todas');
  const [busca, setBusca] = useState<string>('');
  const [ordenacao, setOrdenacao] = useState<OrdenacaoLote>('ranking');

  const categorias = useMemo(
    () => ['Todas', ...resultado.resumo_por_categoria.map((c) => c.familia)],
    [resultado.resumo_por_categoria]
  );

  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtradas = resultado.resultados.filter((r) => {
      if (statusFiltro === 'aprovada' && r.status !== 'aprovada') return false;
      if (statusFiltro === 'reprovada' && r.status === 'aprovada') return false;
      if (categoriaFiltro !== 'Todas' && r.familia !== categoriaFiltro) return false;
      if (!q) return true;
      return (
        r.nome.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.familia.toLowerCase().includes(q) ||
        String(r.numero) === q.replace(/^#/, '')
      );
    });

    const copia = [...filtradas];
    if (ordenacao === 'retorno') {
      copia.sort((a, b) => (b.retorno_anual ?? -999) - (a.retorno_anual ?? -999));
    } else if (ordenacao === 'sharpe') {
      copia.sort((a, b) => (b.sharpe ?? -999) - (a.sharpe ?? -999));
    } else if (ordenacao === 'drawdown') {
      copia.sort((a, b) => (b.drawdown_max ?? -999) - (a.drawdown_max ?? -999));
    } else if (ordenacao === 'acerto') {
      copia.sort((a, b) => (b.acerto ?? -999) - (a.acerto ?? -999));
    } else if (ordenacao === 'expectativa') {
      copia.sort((a, b) => (b.expectativa ?? -999) - (a.expectativa ?? -999));
    }
    return copia;
  }, [resultado.resultados, statusFiltro, categoriaFiltro, busca, ordenacao]);

  const exportarCsv = () => {
    const csv = gerarCsvLote(linhas);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laboratorio-backtest-lote-${resultado.periodo.fim}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const { resumo } = resultado;

  return (
    <div className="space-y-4">
      {/* Banner de aprovação em lote */}
      {resumo.aprovadas > 0 && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Award className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">
                {resumo.aprovadas} estratégia(s) aprovada(s) no backtest em lote · salvas na aba
                Aprovadas
              </p>
              <p className="mt-0.5 text-emerald-900/90">
                Executado exclusivamente sobre{' '}
                <strong>{resumo.total_acoes_universo} ações brasileiras da B3</strong> (sem BDRs,
                ETFs ou opções) de {fmtDataBr(resultado.periodo.inicio)} até{' '}
                {fmtDataBr(resultado.periodo.fim)}.
              </p>
            </div>
          </div>
          {onIrParaAprovadas && (
            <button
              type="button"
              onClick={onIrParaAprovadas}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition"
            >
              Ver na aba Aprovadas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* KPIs do lote */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
            Aprovadas / Executadas
          </div>
          <div className="text-2xl font-extrabold tabular-nums mt-1 text-emerald-300">
            {resumo.aprovadas}{' '}
            <span className="text-sm font-bold text-blue-200">/ {resumo.executadas}</span>
          </div>
          <div className="text-[11px] text-blue-100/80 mt-0.5">
            {resumo.total_acoes_universo} ações B3 · CDI {fmtFracaoPct(resumo.cdi_anual, 1)}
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
          <div className="text-[11px] text-dw-ink/70 mt-0.5 truncate" title={resumo.melhor_estrategia ?? ''}>
            {resumo.melhor_estrategia ?? '—'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
            Melhor Sharpe (CDI)
          </div>
          <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
            {fmtNumeroBr(resumo.melhor_sharpe, 2)}
          </div>
          <div className="text-[11px] text-dw-ink/70 mt-0.5">
            {resultado.periodo.pregoes} pregões avaliados
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
            Categorias Testadas
          </div>
          <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
            {resultado.resumo_por_categoria.length}
          </div>
          <div className="text-[11px] text-dw-ink/70 mt-0.5">
            {resumo.reprovadas} reprovadas{resumo.erros > 0 ? ` · ${resumo.erros} erro(s)` : ''}
          </div>
        </div>
      </div>

      {/* Resumo clicável por categoria */}
      {resultado.resumo_por_categoria.length > 1 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          {resultado.resumo_por_categoria.map((cat) => {
            const selecionada = categoriaFiltro === cat.familia;
            return (
              <button
                key={cat.familia}
                type="button"
                onClick={() =>
                  setCategoriaFiltro((atual) => (atual === cat.familia ? 'Todas' : cat.familia))
                }
                className={`text-left rounded-xl border p-3 transition shadow-sm ${
                  selecionada
                    ? 'border-[#0F2440] bg-[#0F2440] text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-dw-ink'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold truncate">{cat.familia}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold shrink-0 ${
                      selecionada
                        ? 'bg-emerald-400 text-[#0F2440]'
                        : cat.aprovadas > 0
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {cat.aprovadas}/{cat.executadas}
                  </span>
                </div>
                <div
                  className={`text-xs font-mono font-extrabold mt-1 ${
                    selecionada ? 'text-emerald-300' : 'text-emerald-700'
                  }`}
                >
                  Melhor: {fmtFracaoPct(cat.melhor_retorno_anual, 1, true)}
                </div>
                <div
                  className={`text-[10px] truncate mt-0.5 ${
                    selecionada ? 'text-blue-100/80' : 'text-dw-ink/65'
                  }`}
                >
                  {cat.melhor_estrategia ?? '—'}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Tabela completa do ranking */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#0F2440]" />
            <h3 className="text-sm font-extrabold text-dw-ink">
              Ranking do Backtest em Lote ({linhas.length} de {resultado.resultados.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'todas', label: `Todas (${resultado.resultados.length})` },
                { id: 'aprovada', label: `Aprovadas (${resumo.aprovadas})` },
                { id: 'reprovada', label: `Reprovadas (${resumo.reprovadas})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFiltro(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  statusFiltro === f.id
                    ? 'bg-[#0F2440] text-white border-[#0F2440]'
                    : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}

            <select
              aria-label="Filtrar lote por categoria"
              value={categoriaFiltro}
              onChange={(e) => setCategoriaFiltro(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-bold text-dw-ink"
            >
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c === 'Todas' ? 'Todas categorias' : c}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
              <input
                type="text"
                aria-label="Buscar estratégia no lote"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar # ou nome"
                className="h-8 w-36 rounded-lg border border-slate-300 bg-slate-50 pl-7 pr-2 text-[11px] font-semibold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
            </div>

            <select
              aria-label="Ordenar ranking do lote"
              value={ordenacao}
              onChange={(e) => setOrdenacao(e.target.value as OrdenacaoLote)}
              className="h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-bold text-dw-ink"
            >
              <option value="ranking">Ordenar: Ranking</option>
              <option value="retorno">Maior Retorno a.a.</option>
              <option value="sharpe">Maior Sharpe</option>
              <option value="drawdown">Menor Drawdown</option>
              <option value="acerto">Maior Acerto</option>
              <option value="expectativa">Maior Expectativa</option>
            </select>

            <button
              type="button"
              onClick={exportarCsv}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-dw-ink"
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
                <th className="py-2.5 px-2 text-right">Excesso CDI</th>
                <th className="py-2.5 px-2 text-right">Sharpe</th>
                <th className="py-2.5 px-2 text-right">Drawdown</th>
                <th className="py-2.5 px-2 text-right">Trades</th>
                <th className="py-2.5 px-2 text-right">Acerto</th>
                <th
                  className="py-2.5 px-2 text-right whitespace-nowrap"
                  title="Expectativa matemática por operação = (Acerto × Ganho médio) − (Erro × Perda média)"
                >
                  Expectativa
                </th>
                <th className="py-2.5 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
              {linhas.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50 align-middle">
                  <td className="py-2 px-2 font-mono text-dw-ink/70">{r.numero}</td>
                  <td className="py-2 px-2">
                    <div className="font-extrabold text-[#0F2440]">{r.nome}</div>
                    <div className="text-[10px] text-dw-ink/65">
                      {r.familia} · Fase {r.fase}
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    {r.status === 'aprovada' ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-extrabold">
                        Aprovada
                      </span>
                    ) : r.status === 'erro' ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 text-[10px] font-extrabold">
                        Erro
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-extrabold">
                        Reprovada
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-mono font-bold ${
                      (r.retorno_anual ?? 0) >= (r.cdi_anual ?? 0)
                        ? 'text-emerald-700'
                        : 'text-dw-ink'
                    }`}
                  >
                    {fmtFracaoPct(r.retorno_anual, 1, true)}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-mono ${
                      (r.excesso_cdi ?? 0) > 0 ? 'text-emerald-700 font-bold' : 'text-rose-700'
                    }`}
                  >
                    {fmtFracaoPct(r.excesso_cdi, 1, true)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono font-bold">
                    {fmtNumeroBr(r.sharpe, 2)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-rose-700">
                    {fmtFracaoPct(r.drawdown_max, 1)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono">{r.trades}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmtFracaoPct(r.acerto, 1)}</td>
                  <td
                    title={tooltipExpectativa(r)}
                    className={`py-2 px-2 text-right font-mono whitespace-nowrap ${
                      r.expectativa == null
                        ? 'text-dw-ink/60'
                        : r.expectativa > 0
                          ? 'text-emerald-700 font-bold'
                          : r.expectativa < 0
                            ? 'text-rose-700 font-bold'
                            : 'text-dw-ink'
                    }`}
                  >
                    {fmtFracaoPct(r.expectativa, 2, true)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onAbrirEstrategia(r.id)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-blue-700 hover:text-blue-900"
                      >
                        Abrir
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onValidarRobustez(r.id)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#0F2440] hover:underline"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        Robustez
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] font-bold text-dw-ink/70 text-center pt-1">{resultado.aviso}</p>
    </div>
  );
}
