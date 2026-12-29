'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, BarChart3, FlaskConical, Layers, ShieldCheck, Sliders } from 'lucide-react';
import AprovadasTab from '@/components/laboratorio/AprovadasTab';
import AvisoDados from '@/components/laboratorio/AvisoDados';
import BacktestTab from '@/components/laboratorio/BacktestTab';
import MercadoTab from '@/components/laboratorio/MercadoTab';
import RobustezTab from '@/components/laboratorio/RobustezTab';
import TriagemTab from '@/components/laboratorio/TriagemTab';
import { mensagemDeErro } from '@/lib/api-error';
import {
  fetchLaboratorioAprovadas,
  fetchLaboratorioEstrategias,
  fetchLaboratorioMercado,
  fetchLaboratorioStatus,
  limitarJanelaUmAno,
} from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioAprovadasResposta,
  LaboratorioMercado,
  LaboratorioStatus,
  OperacaoAprovadaItem,
} from '@/types/laboratorio';

type AbaLaboratorio = 'mercado' | 'backtest' | 'robustez' | 'triagem' | 'aprovadas';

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
  const [aprovadas, setAprovadas] = useState<LaboratorioAprovadasResposta | null>(null);
  const [carregandoAprovadas, setCarregandoAprovadas] = useState(false);
  const [erroAprovadas, setErroAprovadas] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroStatus, setErroStatus] = useState<string | null>(null);

  const recarregarAprovadas = useCallback(async () => {
    setCarregandoAprovadas(true);
    try {
      const resp = await fetchLaboratorioAprovadas();
      setAprovadas(resp);
      setErroAprovadas(null);
    } catch (err: unknown) {
      setErroAprovadas(mensagemDeErro(err, 'Erro ao carregar operações aprovadas.'));
    } finally {
      setCarregandoAprovadas(false);
    }
  }, []);

  const [config, setConfig] = useState<ConfiguracaoSimulacao>(() => ({
    estrategia: 'tendencia',
    parametros: {},
    inicio: anosAtrasIso(1),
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

        const padrao =
          ests.find((e) => e.id === 'tendencia' && e.disponivel) ??
          ests.find((e) => e.disponivel) ??
          ests[0];
        setConfig((atual) => {
          const fimAlvo = st.ultimo_pregao ?? atual.fim;
          const janela = limitarJanelaUmAno(
            st.primeiro_pregao ?? atual.inicio,
            fimAlvo,
            st.primeiro_pregao,
            st.ultimo_pregao
          );
          return {
            ...atual,
            estrategia: padrao ? padrao.id : atual.estrategia,
            parametros: padrao ? parametrosPadrao(padrao) : atual.parametros,
            inicio: janela.inicio,
            fim: janela.fim,
          };
        });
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
    void recarregarAprovadas();
    return () => {
      cancelado = true;
    };
  }, [recarregarAprovadas]);

  const handleSelecionarEstrategia = (id: string) => {
    const spec = estrategias.find((e) => e.id === id);
    setConfig((atual) => ({
      ...atual,
      estrategia: id,
      parametros: parametrosPadrao(spec),
    }));
  };

  const handleAbrirDoPlacar = (id: string) => {
    handleSelecionarEstrategia(id);
    setAba('backtest');
  };

  const handleAplicarAprovada = (
    item: OperacaoAprovadaItem,
    destino: 'backtest' | 'robustez'
  ) => {
    const spec = estrategias.find((e) => e.id === item.estrategia_id);
    const params =
      Object.keys(item.parametros).length > 0 ? item.parametros : parametrosPadrao(spec);
    setConfig((atual) => {
      const janela = limitarJanelaUmAno(
        item.inicio || atual.inicio,
        item.fim || atual.fim,
        status?.primeiro_pregao,
        status?.ultimo_pregao
      );
      return {
        ...atual,
        estrategia: item.estrategia_id,
        parametros: params,
        inicio: janela.inicio,
        fim: janela.fim,
        capital: item.capital || atual.capital,
      };
    });
    setAba(destino);
  };

  const handleTrocarAba = (novaAba: AbaLaboratorio) => {
    setAba(novaAba);
    if (novaAba === 'aprovadas') {
      void recarregarAprovadas();
    }
  };

  const totalAprovadas = aprovadas?.resumo.total_aprovadas ?? 0;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Cabeçalho 100% focado em Ações B3 (sem sticky top-0 para não colidir com SiteNav) */}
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
                Catálogo de 100 estratégias e 100 indicadores sobre o COTAHIST oficial, com custos B3, CDI diário, robustez e triagem anti-overfitting
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-[#0F2440]">
              Somente Ações B3 · Máx. 1 ano (~252 pregões)
            </span>
          </div>
        </div>
      </div>

      {/* Conteúdo principal */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        <AvisoDados status={status} carregando={carregando} erroStatus={erroStatus} />

        {/* Navegação das 5 abas */}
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
              { id: 'triagem', label: 'Triagem (100)', icone: Layers },
              { id: 'aprovadas', label: 'Aprovadas', icone: Award },
            ] as const
          ).map(({ id, label, icone: Icone }) => {
            const ativa = aba === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={ativa}
                onClick={() => handleTrocarAba(id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition ${
                  ativa
                    ? 'bg-[#0F2440] text-white shadow-sm'
                    : 'text-dw-ink/80 hover:bg-slate-100 hover:text-dw-ink'
                }`}
              >
                <Icone className="w-3.5 h-3.5" />
                {label}
                {id === 'aprovadas' && totalAprovadas > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold leading-none ${
                      ativa ? 'bg-emerald-400 text-[#0F2440]' : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {totalAprovadas}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {aba === 'mercado' && <MercadoTab mercado={mercado} carregando={carregando} />}

        {aba === 'backtest' && (
          <BacktestTab
            estrategias={estrategias}
            status={status}
            config={config}
            onChangeConfig={setConfig}
            onSelecionarEstrategia={handleSelecionarEstrategia}
            onIrParaRobustez={() => handleTrocarAba('robustez')}
            onAbrirRobustezEstrategia={(id) => {
              handleSelecionarEstrategia(id);
              handleTrocarAba('robustez');
            }}
            onIrParaAprovadas={() => handleTrocarAba('aprovadas')}
            onExecucaoConcluida={recarregarAprovadas}
          />
        )}

        {aba === 'robustez' && (
          <RobustezTab
            estrategias={estrategias}
            status={status}
            config={config}
            onIrParaAprovadas={() => handleTrocarAba('aprovadas')}
            onExecucaoConcluida={recarregarAprovadas}
          />
        )}

        {aba === 'triagem' && (
          <TriagemTab
            estrategias={estrategias}
            status={status}
            config={config}
            onAbrirNoBacktest={handleAbrirDoPlacar}
            onExecucaoConcluida={recarregarAprovadas}
          />
        )}

        {aba === 'aprovadas' && (
          <AprovadasTab
            dados={aprovadas}
            carregando={carregandoAprovadas}
            erro={erroAprovadas}
            onAtualizar={() => void recarregarAprovadas()}
            onAbrirNoBacktest={(item) => handleAplicarAprovada(item, 'backtest')}
            onValidarRobustez={(item) => handleAplicarAprovada(item, 'robustez')}
            onIrParaBacktest={() => handleTrocarAba('backtest')}
            onIrParaTriagem={() => handleTrocarAba('triagem')}
          />
        )}
      </div>
    </div>
  );
}
