'use client';

import React, { useEffect, useState } from 'react';
import { BarChart3, FlaskConical, ShieldCheck, Sliders } from 'lucide-react';
import AvisoDados from '@/components/laboratorio/AvisoDados';
import BacktestTab from '@/components/laboratorio/BacktestTab';
import MercadoTab from '@/components/laboratorio/MercadoTab';
import RobustezTab from '@/components/laboratorio/RobustezTab';
import { mensagemDeErro } from '@/lib/api-error';
import {
  fetchLaboratorioEstrategias,
  fetchLaboratorioMercado,
  fetchLaboratorioStatus,
} from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioMercado,
  LaboratorioStatus,
} from '@/types/laboratorio';

type AbaLaboratorio = 'mercado' | 'backtest' | 'robustez';

const CUSTOS_PADRAO = {
  taxas_b3: 0.0003,
  corretagem: 0.0,
  slippage: 0.0005,
  participacao_max: 0.05,
};

function parametrosPadrao(spec: EstrategiaDefinicao | undefined): Record<string, number | string> {
  if (!spec) return {};
  const mapa: Record<string, number | string> = {};
  for (const p of spec.parametros) {
    mapa[p.nome] = p.padrao;
  }
  return mapa;
}

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function anosAtrasIso(anos: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - anos);
  return d.toISOString().slice(0, 10);
}

export default function LaboratorioPage() {
  const [aba, setAba] = useState<AbaLaboratorio>('backtest');
  const [status, setStatus] = useState<LaboratorioStatus | null>(null);
  const [mercado, setMercado] = useState<LaboratorioMercado | null>(null);
  const [estrategias, setEstrategias] = useState<EstrategiaDefinicao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroStatus, setErroStatus] = useState<string | null>(null);

  const [config, setConfig] = useState<ConfiguracaoSimulacao>(() => ({
    estrategia: 'tendencia',
    parametros: {},
    inicio: anosAtrasIso(3),
    fim: hojeIso(),
    capital: 100_000,
    custos: CUSTOS_PADRAO,
  }));

  useEffect(() => {
    let cancelado = false;
    async function carregarInicial() {
      try {
        const [st, mkt, ests] = await Promise.all([
          fetchLaboratorioStatus(),
          fetchLaboratorioMercado(),
          fetchLaboratorioEstrategias(),
        ]);
        if (cancelado) return;
        setStatus(st);
        setMercado(mkt);
        setEstrategias(ests);
        setErroStatus(null);

        const primeira = ests[0];
        setConfig((atual) => ({
          ...atual,
          estrategia: primeira ? primeira.id : atual.estrategia,
          parametros: primeira ? parametrosPadrao(primeira) : atual.parametros,
          inicio: st.primeiro_pregao ?? atual.inicio,
          fim: st.ultimo_pregao ?? atual.fim,
        }));
      } catch (err: unknown) {
        if (cancelado) return;
        setErroStatus(
          mensagemDeErro(err, 'Erro de conexão com o backend do Laboratório de Ações.')
        );
      } finally {
        if (!cancelado) setCarregando(false);
      }
    }
    void carregarInicial();
    return () => {
      cancelado = true;
    };
  }, []);

  const handleSelecionarEstrategia = (id: string) => {
    const spec = estrategias.find((e) => e.id === id);
    setConfig((atual) => ({
      ...atual,
      estrategia: id,
      parametros: parametrosPadrao(spec),
    }));
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Cabeçalho (sem sticky top-0 para não colidir com SiteNav) */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-dw-ink leading-tight">
                Laboratório de Ações · B3
              </h1>
              <p className="text-xs font-medium text-dw-ink/75">
                Backtest rigoroso em ações e ETFs sobre o COTAHIST oficial, com custos B3, CDI diário e validação walk-forward
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-[#0F2440]">
              Ações B3 · COTAHIST Oficial
            </span>
          </div>
        </div>
      </div>

      {/* Conteúdo principal */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        <AvisoDados status={status} carregando={carregando} erroStatus={erroStatus} />

        {/* Navegação das 3 abas */}
        <div
          role="tablist"
          aria-label="Seções do Laboratório de Ações"
          className="inline-flex flex-wrap gap-1.5 rounded-xl bg-white border border-slate-200 p-1.5 shadow-sm"
        >
          {(
            [
              { id: 'mercado', label: 'Mercado', icone: BarChart3 },
              { id: 'backtest', label: 'Backtest', icone: Sliders },
              { id: 'robustez', label: 'Robustez', icone: ShieldCheck },
            ] as const
          ).map(({ id, label, icone: Icone }) => {
            const ativa = aba === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={ativa}
                onClick={() => setAba(id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition ${
                  ativa
                    ? 'bg-[#0F2440] text-white shadow-sm'
                    : 'text-dw-ink/80 hover:bg-slate-100 hover:text-dw-ink'
                }`}
              >
                <Icone className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Conteúdo da aba ativa */}
        {aba === 'mercado' && <MercadoTab mercado={mercado} carregando={carregando} />}

        {aba === 'backtest' && (
          <BacktestTab
            estrategias={estrategias}
            status={status}
            config={config}
            onChangeConfig={setConfig}
            onSelecionarEstrategia={handleSelecionarEstrategia}
            onIrParaRobustez={() => setAba('robustez')}
          />
        )}

        {aba === 'robustez' && (
          <RobustezTab estrategias={estrategias} status={status} config={config} />
        )}
      </div>
    </div>
  );
}
