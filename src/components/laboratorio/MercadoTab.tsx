'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Flame,
  TrendingUp,
} from 'lucide-react';
import {
  fmtBrlBr,
  fmtBrlCompacto,
  fmtDataBr,
  fmtFracaoPct,
  fmtNumeroBr,
} from '@/lib/laboratorio-api';
import type { LaboratorioMercado } from '@/types/laboratorio';

interface MercadoTabProps {
  mercado: LaboratorioMercado | null;
  carregando: boolean;
}

type FiltroMercado = 'todos' | 'altas' | 'baixas' | 'volume' | 'maximas' | 'mm200';

export default function MercadoTab({ mercado, carregando }: MercadoTabProps) {
  const [filtro, setFiltro] = useState<FiltroMercado>('todos');

  const linhasFiltradas = useMemo(() => {
    const lista = mercado?.destaques ?? [];
    switch (filtro) {
      case 'altas':
        return [...lista]
          .filter((d) => (d.variacao_dia ?? 0) > 0)
          .sort((a, b) => (b.variacao_dia ?? -99) - (a.variacao_dia ?? -99));
      case 'baixas':
        return [...lista]
          .filter((d) => (d.variacao_dia ?? 0) < 0)
          .sort((a, b) => (a.variacao_dia ?? 99) - (b.variacao_dia ?? 99));
      case 'volume':
        return [...lista]
          .filter((d) => (d.volume_relativo ?? 0) >= 1.5)
          .sort((a, b) => (b.volume_relativo ?? 0) - (a.volume_relativo ?? 0));
      case 'maximas':
        return lista.filter((d) => d.nova_maxima_20d);
      case 'mm200':
        return lista.filter((d) => d.acima_mm200);
      default:
        return lista;
    }
  }, [mercado, filtro]);

  if (carregando) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <div className="w-7 h-7 border-2 border-slate-300 border-t-[#0F2440] rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-bold text-dw-ink/75">Carregando leitura do último pregão…</p>
      </div>
    );
  }

  if (!mercado || !mercado.data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm space-y-2">
        <BarChart3 className="w-10 h-10 text-slate-300 mx-auto" />
        <h2 className="text-sm font-extrabold text-dw-ink">Leitura de mercado ainda indisponível</h2>
        <p className="text-xs text-dw-ink/75 max-w-lg mx-auto">
          A leitura do pregão é pré-calculada após o fechamento da B3 sobre a base COTAHIST.
          Assim que a carga inicial e o snapshot pós-fechamento forem executados, os indicadores de amplitude,
          volume anormal, CMF e novas máximas aparecerão aqui.
        </p>
      </div>
    );
  }

  const totalAb = mercado.altas + mercado.baixas + mercado.estaveis;
  const pctAltas = totalAb > 0 ? (mercado.altas / totalAb) * 100 : 0;
  const pctBaixas = totalAb > 0 ? (mercado.baixas / totalAb) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* KPIs de leitura do mercado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#0F2440] text-white p-5 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            Amplitude · Acima da MM200
          </div>
          <div className="text-3xl font-extrabold tabular-nums mt-2">
            {fmtFracaoPct(mercado.amplitude_200, 1)}
          </div>
          <p className="text-[11px] text-blue-100/80 mt-1">
            Fração do mercado negociando acima da média de 200 pregões
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
            Altas vs. Baixas ({fmtDataBr(mercado.data)})
          </div>
          <div className="flex items-baseline gap-3 mt-2 tabular-nums">
            <span className="text-2xl font-extrabold text-emerald-700">
              {mercado.altas}
            </span>
            <span className="text-xs font-bold text-dw-ink/50">/</span>
            <span className="text-2xl font-extrabold text-rose-700">
              {mercado.baixas}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex mt-2.5">
            <div className="bg-emerald-600 h-full" style={{ width: `${pctAltas}%` }} />
            <div className="bg-rose-600 h-full" style={{ width: `${pctBaixas}%` }} />
          </div>
          <p className="text-[11px] text-dw-ink/70 mt-1">
            {mercado.estaveis} estáveis · {mercado.total_ativos} papéis no pregão
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            Volume Anormal (≥ 1,5×)
          </div>
          <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-2">
            {mercado.destaques.filter((d) => (d.volume_relativo ?? 0) >= 1.5).length}
          </div>
          <p className="text-[11px] text-dw-ink/70 mt-1">
            Ativos líquidos com volume acima de 1,5× a mediana de 20 pregões
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-blue-700" />
              Novas Máximas (20D)
            </div>
            <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-2">
              {mercado.destaques.filter((d) => d.nova_maxima_20d).length}
            </div>
          </div>
          <p className="text-[11px] text-dw-ink/70 mt-1">
            Ações rompendo a máxima dos últimos 20 pregões
          </p>
        </div>
      </div>

      {/* Destaques do pregão */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-dw-ink">
              Destaques de Preço, Volume e Fluxo (CMF)
            </h2>
            <p className="text-xs text-dw-ink/70">
              Universo líquido do pregão de {fmtDataBr(mercado.data)} — dados pré-calculados do COTAHIST
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'altas', label: 'Maiores altas' },
                { id: 'baixas', label: 'Maiores baixas' },
                { id: 'volume', label: 'Volume ≥ 1,5×' },
                { id: 'maximas', label: 'Novas máximas 20D' },
                { id: 'mm200', label: 'Acima MM200' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  filtro === f.id
                    ? 'bg-[#0F2440] text-white border-[#0F2440]'
                    : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {linhasFiltradas.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-dw-ink/75">
            Nenhum ativo atende ao filtro selecionado neste pregão.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                  <th className="py-2.5 px-3">Ativo</th>
                  <th className="py-2.5 px-3 text-right">Fechamento</th>
                  <th className="py-2.5 px-3 text-right">Var. Dia</th>
                  <th className="py-2.5 px-3 text-right">Vol. Rel. (20D)</th>
                  <th className="py-2.5 px-3 text-right">CMF (20D)</th>
                  <th className="py-2.5 px-3 text-right">Financeiro</th>
                  <th className="py-2.5 px-3">Leituras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                {linhasFiltradas.map((d) => {
                  const alta = (d.variacao_dia ?? 0) > 0;
                  const baixa = (d.variacao_dia ?? 0) < 0;
                  return (
                    <tr key={d.ticker} className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3 font-mono font-extrabold text-[#0F2440]">
                        {d.ticker}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {fmtBrlBr(d.fechamento)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold ${
                          alta ? 'text-emerald-700' : baixa ? 'text-rose-700' : 'text-dw-ink'
                        }`}
                      >
                        <span className="inline-flex items-center justify-end gap-0.5">
                          {alta && <ArrowUpRight className="w-3.5 h-3.5" />}
                          {baixa && <ArrowDownRight className="w-3.5 h-3.5" />}
                          {fmtFracaoPct(d.variacao_dia, 2, true)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <span
                          className={
                            (d.volume_relativo ?? 0) >= 1.5
                              ? 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold'
                              : ''
                          }
                        >
                          {d.volume_relativo != null ? `${fmtNumeroBr(d.volume_relativo, 2)}×` : '—'}
                        </span>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold ${
                          (d.cmf ?? 0) > 0.1
                            ? 'text-emerald-700'
                            : (d.cmf ?? 0) < -0.1
                              ? 'text-rose-700'
                              : 'text-dw-ink/80'
                        }`}
                      >
                        {fmtNumeroBr(d.cmf, 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-dw-ink/80">
                        {fmtBrlCompacto(d.financeiro)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {d.nova_maxima_20d && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[10px] font-extrabold">
                              Máx. 20D
                            </span>
                          )}
                          {d.acima_mm200 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold">
                              &gt; MM200
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
