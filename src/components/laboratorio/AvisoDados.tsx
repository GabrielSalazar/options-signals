'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Database,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { estaDesatualizado, fmtDataBr } from '@/lib/laboratorio-api';
import type { LaboratorioStatus } from '@/types/laboratorio';

interface AvisoDadosProps {
  status: LaboratorioStatus | null;
  carregando: boolean;
  erroStatus: string | null;
}

const SIMPLIFICACOES_FIXAS = [
  'Escopo exclusivo de ações brasileiras da B3 (ON/PN e Units de ações; sem BDRs, ETFs, FIIs ou opções).',
  'Janela de backtest limitada a no máximo 1 ano para trás (até ~252 pregões) para otimização de memória e tráfego de dados.',
  'Apenas posições compradas (sem venda a descoberto e sem alavancagem).',
  'Decisão no fechamento do pregão t e execução na abertura de t+1 (proibido operar no mesmo fechamento).',
  'Proventos creditados em caixa na data ex; desdobramentos ajustam quantidade e preço médio.',
  'Stops verificados contra a mínima diária; em gap de baixa, saída simulada na abertura.',
  'Ações sem negócio por 20 pregões consecutivos são encerradas com deságio de 50% (proteção contra viés de sobrevivência).',
];

export default function AvisoDados({ status, carregando, erroStatus }: AvisoDadosProps) {
  const [mostrarRegras, setMostrarRegras] = useState(false);

  const semDados = !carregando && (!status || !status.ultimo_pregao || status.acoes === 0);
  const desatualizado = Boolean(status?.ultimo_pregao && estaDesatualizado(status.ultimo_pregao));

  return (
    <div className="space-y-3">
      {/* Barra de metadados da base carregada */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#0F2440]" />
            <span className="font-bold text-dw-ink">Base COTAHIST B3:</span>
            {carregando ? (
              <span className="text-dw-ink/60">verificando base…</span>
            ) : semDados ? (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                Sem dados carregados
              </span>
            ) : (
              <span className="font-mono font-bold text-[#0F2440]">
                {status?.acoes.toLocaleString('pt-BR')} ativos
              </span>
            )}
          </div>

          {status?.ultimo_pregao && (
            <div className="flex items-center gap-1.5 text-dw-ink/85">
              <Calendar className="w-3.5 h-3.5 text-blue-700" />
              <span>Último pregão:</span>
              <strong className="font-mono text-dw-ink">{fmtDataBr(status.ultimo_pregao)}</strong>
              <span className="text-dw-ink/65">
                (janela máx. 1 ano · até {status.max_pregoes_backtest ?? 252} pregões)
              </span>
            </div>
          )}

          {status && status.eventos_suspeitos > 0 && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px]">
              <ShieldAlert className="w-3.5 h-3.5" />
              {status.eventos_suspeitos} evento(s) suspeito(s) em quarentena
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMostrarRegras((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900 transition"
        >
          <Info className="w-3.5 h-3.5" />
          Simplificações do motor
          {mostrarRegras ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Erro ao consultar status */}
      {erroStatus && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Não foi possível consultar o status da base de dados</p>
            <p className="mt-0.5 text-rose-800">{erroStatus}</p>
          </div>
        </div>
      )}

      {/* Estado obrigatório: sem dados */}
      {semDados && !erroStatus && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs text-amber-950 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold">
              Nenhuma cotação COTAHIST carregada ainda neste ambiente
            </p>
            <p className="text-amber-900/90 leading-relaxed">
              Para habilitar a leitura do mercado e os backtests em ações da B3, execute a carga histórica inicial no servidor:{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-[11px] font-bold">
                python -m backend.services.cotacoes_store --anos 5
              </code>{' '}
              e em seguida{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-[11px] font-bold">
                python -m backend.services.laboratorio_worker --pos-fechamento
              </code>
              .
            </p>
          </div>
        </div>
      )}

      {/* Estado obrigatório: dados desatualizados */}
      {desatualizado && status?.ultimo_pregao && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Dados desatualizados</p>
            <p className="text-amber-900/90 mt-0.5">
              O último pregão carregado é de <strong>{fmtDataBr(status.ultimo_pregao)}</strong>. A carga diária pós-fechamento pode estar pendente; resultados recentes podem não refletir os últimos pregões.
            </p>
          </div>
        </div>
      )}

      {/* Aviso das simplificações do motor */}
      {mostrarRegras && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-dw-ink space-y-1.5">
          <p className="font-extrabold text-[#0F2440]">
            Premissas e simplificações do motor de simulação
          </p>
          <ul className="list-disc pl-4 space-y-1 text-dw-ink/85">
            {SIMPLIFICACOES_FIXAS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="text-[11px] font-bold text-dw-ink/75 pt-1">
            Resultado passado não garante resultado futuro.
          </p>
        </div>
      )}
    </div>
  );
}
