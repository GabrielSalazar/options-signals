'use client';

import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtBrlBr, fmtDataBr, fmtFracaoPct } from '@/lib/laboratorio-api';
import type { CurvaPonto } from '@/types/laboratorio';

interface CurvaPatrimonioProps {
  curva: CurvaPonto[];
  benchmarkNome: string | null;
}

export default function CurvaPatrimonio({ curva, benchmarkNome }: CurvaPatrimonioProps) {
  const temBenchmark = useMemo(
    () => Boolean(benchmarkNome && curva.some((p) => p.benchmark != null)),
    [benchmarkNome, curva]
  );

  // Reduz densidade visual em séries muito longas (> 600 pontos) sem perder extremos
  const dadosGrafico = useMemo(() => {
    if (curva.length <= 600) return curva;
    const passo = Math.ceil(curva.length / 600);
    return curva.filter((_, idx) => idx % passo === 0 || idx === curva.length - 1);
  }, [curva]);

  if (curva.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Gráfico 1: Patrimônio vs CDI vs BOVA11 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-dw-ink">
            Evolução do Patrimônio vs. CDI{temBenchmark ? ` e ${benchmarkNome}` : ''}
          </h3>
          <p className="text-xs text-dw-ink/70">
            Valores líquidos de taxas, corretagem e slippage, com caixa remunerado pelo CDI diário
          </p>
        </div>

        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dadosGrafico} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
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
                contentStyle={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="patrimonio"
                name="Estratégia"
                stroke="#0F2440"
                strokeWidth={2.4}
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
              {temBenchmark && (
                <Line
                  type="monotone"
                  dataKey="benchmark"
                  name={benchmarkNome || 'BOVA11'}
                  stroke="#2563EB"
                  strokeWidth={1.8}
                  dot={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Gráfico 2: Drawdown */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-dw-ink">Drawdown (Queda desde o Topo)</h3>
          <p className="text-xs text-dw-ink/70">
            Profundidade e duração das quedas acumuladas ao longo da simulação
          </p>
        </div>

        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dadosGrafico} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="labDdGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#DC2626" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#DC2626" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="data"
                tickFormatter={(v) => fmtDataBr(String(v)).slice(0, 5) + '/' + String(v).slice(2, 4)}
                fontSize={11}
                stroke="#475569"
                minTickGap={36}
              />
              <YAxis
                tickFormatter={(v) => fmtFracaoPct(Number(v), 0)}
                fontSize={11}
                stroke="#475569"
                width={52}
              />
              <Tooltip
                labelFormatter={(l) => `Pregão: ${fmtDataBr(String(l))}`}
                formatter={(val: unknown) => [
                  fmtFracaoPct(typeof val === 'number' ? val : Number(val), 2),
                  'Drawdown',
                ]}
                contentStyle={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Area
                type="monotone"
                dataKey="drawdown"
                name="Drawdown"
                stroke="#DC2626"
                strokeWidth={1.8}
                fill="url(#labDdGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
