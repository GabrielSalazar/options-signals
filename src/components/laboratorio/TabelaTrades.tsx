'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { fmtBrlBr, fmtDataBr, fmtFracaoPct } from '@/lib/laboratorio-api';
import type { TradeRegistro } from '@/types/laboratorio';

interface TabelaTradesProps {
  trades: TradeRegistro[];
  estrategia: string;
}

const POR_PAGINA = 20;

const MOTIVO_LABEL: Record<string, { texto: string; classe: string }> = {
  sinal: { texto: 'Sinal', classe: 'bg-slate-100 text-slate-800' },
  stop: { texto: 'Stop', classe: 'bg-rose-100 text-rose-800' },
  saiu_da_bolsa: { texto: 'Saiu da bolsa', classe: 'bg-amber-100 text-amber-900' },
  fracao: { texto: 'Fração', classe: 'bg-blue-100 text-blue-800' },
};

export function gerarCsvTrades(trades: TradeRegistro[]): string {
  const cabecalho = [
    'ticker',
    'entrada',
    'saida',
    'quantidade',
    'preco_medio',
    'preco_saida',
    'retorno_pct',
    'resultado_brl',
    'motivo',
  ];
  const linhas = trades.map((t) => [
    t.ticker,
    t.entrada,
    t.saida,
    String(t.quantidade),
    t.preco_medio.toFixed(4),
    t.preco_saida.toFixed(4),
    t.retorno != null ? (t.retorno * 100).toFixed(2) : '',
    t.resultado.toFixed(2),
    t.motivo,
  ]);
  return '\uFEFF' + [cabecalho.join(';'), ...linhas.map((l) => l.join(';'))].join('\n');
}

export default function TabelaTrades({ trades, estrategia }: TabelaTradesProps) {
  const [pagina, setPagina] = useState(1);
  const [ordem, setOrdem] = useState<'saida_desc' | 'resultado_desc' | 'resultado_asc'>('saida_desc');

  const ordenados = useMemo(() => {
    const copia = [...trades];
    if (ordem === 'resultado_desc') {
      copia.sort((a, b) => b.resultado - a.resultado);
    } else if (ordem === 'resultado_asc') {
      copia.sort((a, b) => a.resultado - b.resultado);
    } else {
      copia.sort((a, b) => b.saida.localeCompare(a.saida));
    }
    return copia;
  }, [trades, ordem]);

  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const fatia = ordenados.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA);

  const exportarCsv = () => {
    const csv = gerarCsvTrades(ordenados);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laboratorio-trades-${estrategia}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (trades.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-dw-ink">
            Operações Encerradas ({trades.length.toLocaleString('pt-BR')})
          </h3>
          <p className="text-xs text-dw-ink/70">
            Histórico completo de entradas, saídas, custos e motivos de encerramento
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Ordenar operações"
            value={ordem}
            onChange={(e) => {
              setOrdem(e.target.value as typeof ordem);
              setPagina(1);
            }}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
          >
            <option value="saida_desc">Mais recentes</option>
            <option value="resultado_desc">Maiores ganhos</option>
            <option value="resultado_asc">Maiores perdas</option>
          </select>

          <button
            type="button"
            onClick={exportarCsv}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
          >
            <Download className="w-3.5 h-3.5 text-blue-700" />
            Exportar CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
              <th className="py-2.5 px-3">Ativo</th>
              <th className="py-2.5 px-3">Entrada</th>
              <th className="py-2.5 px-3">Saída</th>
              <th className="py-2.5 px-3 text-right">Qtd</th>
              <th className="py-2.5 px-3 text-right">Preço Médio</th>
              <th className="py-2.5 px-3 text-right">Preço Saída</th>
              <th className="py-2.5 px-3 text-right">Retorno</th>
              <th className="py-2.5 px-3 text-right">Resultado</th>
              <th className="py-2.5 px-3">Motivo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
            {fatia.map((t, idx) => {
              const badge = MOTIVO_LABEL[t.motivo] ?? {
                texto: t.motivo,
                classe: 'bg-slate-100 text-slate-700',
              };
              return (
                <tr key={`${t.ticker}-${t.entrada}-${t.saida}-${idx}`} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono font-extrabold text-[#0F2440]">{t.ticker}</td>
                  <td className="py-2 px-3 font-mono text-dw-ink/80">{fmtDataBr(t.entrada)}</td>
                  <td className="py-2 px-3 font-mono text-dw-ink/80">{fmtDataBr(t.saida)}</td>
                  <td className="py-2 px-3 text-right font-mono">{t.quantidade.toLocaleString('pt-BR')}</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtBrlBr(t.preco_medio)}</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtBrlBr(t.preco_saida)}</td>
                  <td
                    className={`py-2 px-3 text-right font-mono font-bold ${
                      (t.retorno ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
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
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badge.classe}`}>
                      {badge.texto}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPaginas > 1 && (
        <div className="flex items-center justify-between pt-1 text-xs text-dw-ink/80">
          <span>
            Página <strong>{paginaSegura}</strong> de <strong>{totalPaginas}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={paginaSegura <= 1}
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-bold"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Anterior
            </button>
            <button
              type="button"
              disabled={paginaSegura >= totalPaginas}
              onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-bold"
            >
              Próxima
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
