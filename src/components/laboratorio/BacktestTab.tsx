'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  Play,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import CurvaPatrimonio from '@/components/laboratorio/CurvaPatrimonio';
import ResultadoLotePanel from '@/components/laboratorio/ResultadoLotePanel';
import TabelaTrades from '@/components/laboratorio/TabelaTrades';
import { useExecucao } from '@/hooks/useExecucao';
import {
  diasCalendarioPeriodo,
  estimarPregoesPeriodo,
  fmtBrlBr,
  fmtFracaoPct,
  fmtNumeroBr,
  limitarJanelaUmAno,
  MAX_DIAS_BACKTEST,
  MAX_PREGOES_BACKTEST,
  MIN_PREGOES_BACKTEST,
  subtrairAnosIso,
  subtrairMesesIso,
  subtrairPregoesIso,
} from '@/lib/laboratorio-api';
import type {
  ConfiguracaoSimulacao,
  EstrategiaDefinicao,
  LaboratorioStatus,
  ResultadoBacktest,
  ResultadoBacktestLote,
} from '@/types/laboratorio';

type ModoBacktest = 'individual' | 'categorias' | 'todas';

interface BacktestTabProps {
  estrategias: EstrategiaDefinicao[];
  status: LaboratorioStatus | null;
  config: ConfiguracaoSimulacao;
  onChangeConfig: (nova: ConfiguracaoSimulacao) => void;
  onSelecionarEstrategia: (id: string) => void;
  onIrParaRobustez: () => void;
  onAbrirRobustezEstrategia?: (id: string) => void;
  onIrParaAprovadas?: () => void;
  onExecucaoConcluida?: () => void;
}

export default function BacktestTab({
  estrategias,
  status,
  config,
  onChangeConfig,
  onSelecionarEstrategia,
  onIrParaRobustez,
  onAbrirRobustezEstrategia,
  onIrParaAprovadas,
  onExecucaoConcluida,
}: BacktestTabProps) {
  const [modo, setModo] = useState<ModoBacktest>('individual');
  const [categoriasSel, setCategoriasSel] = useState<string[]>([]);
  const [mostrarCustos, setMostrarCustos] = useState(false);
  const [familiaFiltro, setFamiliaFiltro] = useState<string>('Todas');
  const [busca, setBusca] = useState<string>('');
  const { execucao, emAndamento, erro, iniciar, cancelar } = useExecucao<
    ResultadoBacktest | ResultadoBacktestLote
  >();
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
  const specAtual = estrategias.find((e) => e.id === config.estrategia) ?? estrategias[0] ?? null;
  const estrategiaIndisponivel = Boolean(specAtual && !specAtual.disponivel);

  const familias = useMemo(() => {
    const unicas = Array.from(new Set(estrategias.map((e) => e.familia)));
    return ['Todas', ...unicas];
  }, [estrategias]);

  const estrategiasFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return estrategias.filter((e) => {
      if (familiaFiltro !== 'Todas' && e.familia !== familiaFiltro) return false;
      if (!q) return true;
      return (
        e.nome.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.familia.toLowerCase().includes(q) ||
        String(e.numero) === q.replace(/^#/, '')
      );
    });
  }, [estrategias, familiaFiltro, busca]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, EstrategiaDefinicao[]>();
    for (const e of estrategiasFiltradas) {
      const lista = mapa.get(e.familia) ?? [];
      lista.push(e);
      mapa.set(e.familia, lista);
    }
    // Garante que a estratégia selecionada permaneça acessível no <select> mesmo se filtrada
    if (specAtual && !estrategiasFiltradas.some((e) => e.id === specAtual.id)) {
      const lista = mapa.get(specAtual.familia) ?? [];
      lista.unshift(specAtual);
      mapa.set(specAtual.familia, lista);
    }
    return Array.from(mapa.entries());
  }, [estrategiasFiltradas, specAtual]);

  const totalDisponiveis = useMemo(
    () => estrategias.filter((e) => e.disponivel).length,
    [estrategias]
  );

  const categoriasDisponiveis = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const e of estrategias) {
      if (!e.disponivel) continue;
      mapa.set(e.familia, (mapa.get(e.familia) ?? 0) + 1);
    }
    return Array.from(mapa.entries()).map(([familia, qtd]) => ({ familia, qtd }));
  }, [estrategias]);

  const qtdCategoriasSelecionadas = useMemo(
    () =>
      estrategias.filter((e) => e.disponivel && categoriasSel.includes(e.familia)).length,
    [estrategias, categoriasSel]
  );

  const toggleCategoria = (fam: string) => {
    setCategoriasSel((atual) =>
      atual.includes(fam) ? atual.filter((f) => f !== fam) : [...atual, fam]
    );
  };

  const atualizarParametro = (nome: string, tipo: 'int' | 'float' | 'str', raw: string) => {
    const proximo: Record<string, number | string> = { ...config.parametros };
    if (tipo === 'str') {
      proximo[nome] = raw.toUpperCase();
    } else if (raw === '') {
      proximo[nome] = 0;
    } else {
      const parsed = tipo === 'int' ? parseInt(raw, 10) : parseFloat(raw);
      proximo[nome] = Number.isFinite(parsed) ? parsed : 0;
    }
    onChangeConfig({ ...config, parametros: proximo });
  };

  const limiteJanela = useMemo(
    () =>
      limitarJanelaUmAno(
        config.inicio,
        config.fim,
        status?.primeiro_pregao,
        status?.ultimo_pregao
      ),
    [config.inicio, config.fim, status?.primeiro_pregao, status?.ultimo_pregao]
  );

  const pregoesEstimados = useMemo(
    () => estimarPregoesPeriodo(config.inicio, config.fim),
    [config.inicio, config.fim]
  );

  const diasSelecionados = useMemo(
    () => diasCalendarioPeriodo(config.inicio, config.fim),
    [config.inicio, config.fim]
  );

  const periodoInvalido =
    diasSelecionados <= 0 || diasSelecionados > MAX_DIAS_BACKTEST;

  const aplicarAtalhoPeriodo = (atalho: '1M' | '3M' | '6M' | '1A') => {
    const fim = status?.ultimo_pregao ?? config.fim;
    const inicioMinimo = subtrairAnosIso(fim, 1, status?.primeiro_pregao);
    const inicio =
      atalho === '1A'
        ? inicioMinimo
        : subtrairMesesIso(
            fim,
            atalho === '1M' ? 1 : atalho === '3M' ? 3 : 6,
            inicioMinimo
          );
    onChangeConfig({ ...config, inicio, fim });
  };

  const aplicarPregoes = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(MIN_PREGOES_BACKTEST, Math.min(MAX_PREGOES_BACKTEST, parsed));
    const fim = status?.ultimo_pregao && config.fim > status.ultimo_pregao ? status.ultimo_pregao : config.fim;
    const inicioMinimo = subtrairAnosIso(status?.ultimo_pregao ?? fim, 1, status?.primeiro_pregao);
    const inicio = subtrairPregoesIso(fim, clamped, inicioMinimo);
    onChangeConfig({ ...config, inicio, fim });
  };

  const alterarInicio = (novoInicio: string) => {
    if (!novoInicio) return;
    const janela = limitarJanelaUmAno(
      novoInicio,
      config.fim,
      status?.primeiro_pregao,
      status?.ultimo_pregao
    );
    onChangeConfig({ ...config, inicio: janela.inicio, fim: janela.fim });
  };

  const alterarFim = (novoFim: string) => {
    if (!novoFim) return;
    const janela = limitarJanelaUmAno(
      config.inicio,
      novoFim,
      status?.primeiro_pregao,
      status?.ultimo_pregao
    );
    onChangeConfig({ ...config, inicio: janela.inicio, fim: janela.fim });
  };

  const handleExecutar = (e: React.FormEvent) => {
    e.preventDefault();
    if (semDados || emAndamento || periodoInvalido) return;
    if (modo === 'todas') {
      void iniciar({
        tipo: 'backtest_lote',
        estrategia: 'lote:todas',
        parametros: { modo: 'todas', familias: [] },
        inicio: config.inicio,
        fim: config.fim,
        capital: config.capital,
        custos: config.custos,
      });
      return;
    }
    if (modo === 'categorias') {
      if (categoriasSel.length === 0) return;
      void iniciar({
        tipo: 'backtest_lote',
        estrategia: 'lote:categorias',
        parametros: { modo: 'categorias', familias: categoriasSel },
        inicio: config.inicio,
        fim: config.fim,
        capital: config.capital,
        custos: config.custos,
      });
      return;
    }
    if (estrategiaIndisponivel) return;
    void iniciar({
      tipo: 'backtest',
      estrategia: config.estrategia,
      parametros: config.parametros,
      inicio: config.inicio,
      fim: config.fim,
      capital: config.capital,
      custos: config.custos,
    });
  };

  const resultadoBruto = execucao?.status === 'concluida' ? execucao.resultado : null;
  const resultado = resultadoBruto?.tipo === 'backtest' ? resultadoBruto : null;
  const resultadoLote = resultadoBruto?.tipo === 'backtest_lote' ? resultadoBruto : null;
  const zeroTrades = Boolean(resultado && resultado.metricas.trades === 0);
  const aprovadaNoBacktest = Boolean(
    resultado &&
      resultado.metricas.trades >= 1 &&
      resultado.metricas.retorno_anual != null &&
      resultado.metricas.cdi_anual != null &&
      resultado.metricas.retorno_anual > resultado.metricas.cdi_anual &&
      resultado.metricas.sharpe != null &&
      resultado.metricas.sharpe > 0
  );

  const desabilitarExecucao =
    semDados ||
    emAndamento ||
    periodoInvalido ||
    (modo === 'individual' && estrategiaIndisponivel) ||
    (modo === 'categorias' && categoriasSel.length === 0);

  const textoBotaoExecutar = emAndamento
    ? modo === 'individual'
      ? 'Simulação em andamento…'
      : 'Executando lote…'
    : modo === 'todas'
      ? `Executar Backtest Inteiro (${totalDisponiveis})`
      : modo === 'categorias'
        ? `Executar Categorias (${qtdCategoriasSelecionadas})`
        : 'Executar Backtest';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Formulário dinâmico (4 cols) */}
      <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-dw-ink flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F2440]" />
            Configuração do Backtest
          </div>
          {estrategias.length > 0 && (
            <span className="text-[10px] font-mono font-bold text-dw-ink/65">
              {totalDisponiveis}/{estrategias.length} ativas
            </span>
          )}
        </div>

        <form onSubmit={handleExecutar} className="space-y-4">
          {/* Seletor de modo: 1 Estratégia | Por Categoria | Backtest Inteiro */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
              Modo de execução
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: 'individual', label: '1 Estratégia' },
                  { id: 'categorias', label: 'Por Categoria' },
                  { id: 'todas', label: 'Inteiro (Todas)' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setModo(id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold transition ${
                    modo === id
                      ? 'bg-[#0F2440] text-white shadow-sm'
                      : 'text-dw-ink/75 hover:text-dw-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {modo === 'todas' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-dw-ink space-y-1">
              <p className="font-extrabold text-[#0F2440]">
                Backtest completo em 1 clique ({totalDisponiveis} estratégias ativas)
              </p>
              <p className="text-[11px] text-dw-ink/80 leading-relaxed">
                Executa todas as estratégias executáveis sobre todas as{' '}
                <strong>ações brasileiras da B3</strong> (sem BDRs, ETFs ou opções). Todas as
                aprovadas são gravadas automaticamente na aba <strong>Aprovadas</strong>.
              </p>
            </div>
          )}

          {modo === 'categorias' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-dw-ink">
                  Categorias ({categoriasSel.length}/{categoriasDisponiveis.length})
                </span>
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() =>
                      setCategoriasSel(categoriasDisponiveis.map((c) => c.familia))
                    }
                    className="text-blue-700 hover:underline"
                  >
                    Marcar todas
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoriasSel([])}
                    className="text-dw-ink/60 hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {categoriasDisponiveis.map(({ familia, qtd }) => {
                  const ativa = categoriasSel.includes(familia);
                  return (
                    <button
                      key={familia}
                      type="button"
                      onClick={() => toggleCategoria(familia)}
                      aria-pressed={ativa}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-bold transition ${
                        ativa
                          ? 'bg-[#0F2440] text-white border-[#0F2440]'
                          : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{familia}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${
                          ativa ? 'bg-emerald-400 text-[#0F2440]' : 'bg-white text-dw-ink/75'
                        }`}
                      >
                        {qtd}
                      </span>
                    </button>
                  );
                })}
              </div>
              {categoriasSel.length === 0 && (
                <p className="text-[11px] font-semibold text-amber-800">
                  Selecione ao menos uma categoria para executar o backtest em lote.
                </p>
              )}
            </div>
          )}

          {/* Filtro por família + busca + seletor individual */}
          {modo === 'individual' && estrategias.length > 6 && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="lab-familia" className="block text-[11px] font-bold text-dw-ink/75 mb-1">
                  Família
                </label>
                <select
                  id="lab-familia"
                  value={familiaFiltro}
                  onChange={(e) => setFamiliaFiltro(e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-bold text-dw-ink"
                >
                  {familias.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lab-busca" className="block text-[11px] font-bold text-dw-ink/75 mb-1">
                  Buscar (# ou nome)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                  <input
                    id="lab-busca"
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Ex: RSI, 12, VWAP"
                    className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 pl-7 pr-2 text-[11px] font-semibold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Estratégia (agrupada por família, vinda 100% do registro) */}
          {modo === 'individual' && (
          <div>
            <label htmlFor="lab-estrategia" className="block text-xs font-bold text-dw-ink mb-1">
              Estratégia
            </label>
            <select
              id="lab-estrategia"
              value={config.estrategia}
              onChange={(e) => onSelecionarEstrategia(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
            >
              {grupos.map(([fam, itens]) => (
                <optgroup key={fam} label={fam}>
                  {itens.map((est) => (
                    <option key={est.id} value={est.id}>
                      #{String(est.numero).padStart(2, '0')} · {est.nome} [{est.fase}]
                      {est.disponivel ? '' : ' (aguarda dados)'}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {specAtual && (
              <div className="mt-2 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-dw-ink font-extrabold">
                    #{specAtual.numero} · {specAtual.familia}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 font-extrabold">
                    Fase {specAtual.fase}
                  </span>
                  {specAtual.indicadores.length > 0 && (
                    <span className="text-dw-ink/65 font-mono">
                      Ind.: {specAtual.indicadores.join(', ')}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-dw-ink/75 leading-relaxed">{specAtual.descricao}</p>
                {estrategiaIndisponivel && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950 font-semibold">
                    Indisponível no momento: {specAtual.motivo_indisponivel}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* Parâmetros dinâmicos da estratégia */}
          {modo === 'individual' && specAtual && specAtual.parametros.length > 0 && (
            <div className="space-y-2.5 pt-1 border-t border-slate-100">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-dw-ink/70">
                Parâmetros da estratégia
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {specAtual.parametros.map((p) => {
                  const valor = config.parametros[p.nome] ?? p.padrao;
                  return (
                    <div key={p.nome}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label htmlFor={`param-${p.nome}`} className="text-xs font-bold text-dw-ink">
                          {p.label}
                        </label>
                        {p.tipo !== 'str' && p.min != null && p.max != null && (
                          <span className="text-[10px] font-mono text-dw-ink/60">
                            {p.min}–{p.max}
                          </span>
                        )}
                      </div>
                      <input
                        id={`param-${p.nome}`}
                        type={p.tipo === 'str' ? 'text' : 'number'}
                        min={p.tipo !== 'str' && p.min != null ? p.min : undefined}
                        max={p.tipo !== 'str' && p.max != null ? p.max : undefined}
                        step={p.passo ?? (p.tipo === 'float' ? 0.1 : 1)}
                        value={String(valor)}
                        onChange={(e) => atualizarParametro(p.nome, p.tipo, e.target.value)}
                        className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-xs font-bold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Período (máximo 1 ano para trás) */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-dw-ink flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
                Período
              </span>
              <div className="flex items-center gap-1">
                {(['1M', '3M', '6M', '1A'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => aplicarAtalhoPeriodo(p)}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-extrabold text-dw-ink"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="lab-pregoes" className="text-[11px] font-semibold text-dw-ink/75">
                  Nº de pregões
                </label>
                <span className="text-[10px] font-mono text-dw-ink/60">
                  {MIN_PREGOES_BACKTEST}–{MAX_PREGOES_BACKTEST} (máx. 1 ano)
                </span>
              </div>
              <input
                id="lab-pregoes"
                type="number"
                min={MIN_PREGOES_BACKTEST}
                max={MAX_PREGOES_BACKTEST}
                step={1}
                value={pregoesEstimados}
                onChange={(e) => aplicarPregoes(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-xs font-bold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="lab-inicio" className="block text-[11px] font-semibold text-dw-ink/75 mb-1">
                  Início
                </label>
                <input
                  id="lab-inicio"
                  type="date"
                  min={limiteJanela.inicioMinimo}
                  max={config.fim}
                  value={config.inicio}
                  onChange={(e) => alterarInicio(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink"
                />
              </div>
              <div>
                <label htmlFor="lab-fim" className="block text-[11px] font-semibold text-dw-ink/75 mb-1">
                  Fim
                </label>
                <input
                  id="lab-fim"
                  type="date"
                  min={limiteJanela.inicioMinimo}
                  max={status?.ultimo_pregao ?? undefined}
                  value={config.fim}
                  onChange={(e) => alterarFim(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink"
                />
              </div>
            </div>

            <p className="text-[10px] text-dw-ink/65 leading-snug">
              Janela limitada a <strong>no máximo 1 ano para trás</strong> (até {MAX_PREGOES_BACKTEST}{' '}
              pregões) para otimizar memória e tráfego de dados.
            </p>

            {periodoInvalido && (
              <p className="text-[11px] font-semibold text-amber-800">
                Selecione um período válido de no máximo 1 ano (366 dias corridos).
              </p>
            )}
          </div>

          {/* Capital inicial */}
          <div>
            <label htmlFor="lab-capital" className="block text-xs font-bold text-dw-ink mb-1">
              Capital Inicial (R$)
            </label>
            <input
              id="lab-capital"
              type="number"
              min={1000}
              step={1000}
              value={config.capital}
              onChange={(e) =>
                onChangeConfig({ ...config, capital: Number(e.target.value) || 100000 })
              }
              className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-xs font-bold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
            />
          </div>

          {/* Custos B3 (expansível) */}
          <div className="border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setMostrarCustos((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-dw-ink/80 hover:text-dw-ink"
            >
              <span>Custos operacionais e liquidez</span>
              {mostrarCustos ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {mostrarCustos && (
              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Taxas B3 (%)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={5}
                    value={Number((config.custos.taxas_b3 * 100).toFixed(4))}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        custos: { ...config.custos, taxas_b3: (parseFloat(e.target.value) || 0) / 100 },
                      })
                    }
                    className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Corretagem (%)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={5}
                    value={Number((config.custos.corretagem * 100).toFixed(4))}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        custos: { ...config.custos, corretagem: (parseFloat(e.target.value) || 0) / 100 },
                      })
                    }
                    className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Slippage (%)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={5}
                    value={Number((config.custos.slippage * 100).toFixed(4))}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        custos: { ...config.custos, slippage: (parseFloat(e.target.value) || 0) / 100 },
                      })
                    }
                    className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-dw-ink/75 mb-1">Part. máx. vol (%)</label>
                  <input
                    type="number"
                    step={1}
                    min={1}
                    max={100}
                    value={Number((config.custos.participacao_max * 100).toFixed(2))}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        custos: {
                          ...config.custos,
                          participacao_max: Math.max(0.01, (parseFloat(e.target.value) || 5) / 100),
                        },
                      })
                    }
                    className="w-full h-8 rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={desabilitarExecucao}
            className="w-full h-10 rounded-xl bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition shadow-sm"
          >
            {emAndamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {textoBotaoExecutar}
          </button>
        </form>
      </div>

      {/* Área de Resultados (8 cols) */}
      <div className="lg:col-span-8 space-y-4">
        {erro && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">Erro ao executar simulação</p>
              <p className="mt-0.5 text-rose-800">{erro}</p>
            </div>
          </div>
        )}

        {execucao?.status === 'na_fila' && (
          <div
            role="status"
            className="rounded-2xl border border-blue-200 bg-blue-50/70 p-6 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <Clock className="w-6 h-6 text-blue-700 animate-pulse" />
              <div>
                <p className="text-sm font-extrabold text-[#0F2440]">Simulação na fila</p>
                <p className="text-xs text-dw-ink/80">
                  Aguardando o worker disponível para processar a estratégia sobre o COTAHIST…
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={cancelar}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50"
            >
              Parar acompanhamento
            </button>
          </div>
        )}

        {execucao?.status === 'rodando' && (
          <div role="status" className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Loader2 className="w-5 h-5 text-[#0F2440] animate-spin" />
                <div>
                  <p className="text-sm font-extrabold text-dw-ink">Rodando backtest…</p>
                  <p className="text-xs text-dw-ink/70">
                    Simulando pregão a pregão com eventos corporativos, custos B3 e CDI no caixa
                  </p>
                </div>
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

        {!resultado && !resultadoLote && !emAndamento && !erro && (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm space-y-2">
            <BarChart2 className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-extrabold text-dw-ink">
              {semDados
                ? 'Carregue os dados COTAHIST para executar simulações'
                : 'Escolha 1 estratégia, categorias específicas ou o Backtest Inteiro'}
            </div>
            <p className="text-xs text-dw-ink/75 max-w-md mx-auto">
              O motor opera exclusivamente sobre <strong>ações brasileiras da B3</strong> (sem BDRs,
              ETFs ou opções), executa na abertura seguinte ao sinal e aplica custos B3, proventos,
              desdobramentos e CDI diário no caixa livre.
            </p>
          </div>
        )}

        {resultadoLote && (
          <ResultadoLotePanel
            resultado={resultadoLote}
            onAbrirEstrategia={(id) => {
              onSelecionarEstrategia(id);
              setModo('individual');
            }}
            onValidarRobustez={(id) => {
              if (onAbrirRobustezEstrategia) {
                onAbrirRobustezEstrategia(id);
              } else {
                onSelecionarEstrategia(id);
                onIrParaRobustez();
              }
            }}
            onIrParaAprovadas={onIrParaAprovadas}
          />
        )}

        {resultado && (
          <>
            {aprovadaNoBacktest && (
              <div
                role="status"
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <Award className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">
                      Aprovada no Backtest · registrada automaticamente na aba Aprovadas
                    </p>
                    <p className="mt-0.5 text-emerald-900/90">
                      Superou o CDI do período com Sharpe positivo ({fmtNumeroBr(resultado.metricas.sharpe, 2)}) em{' '}
                      {resultado.metricas.trades} operação(ões).
                      {resultado.metricas.trades < 30
                        ? ' Atenção: amostra abaixo de 30 trades — valide na aba Robustez.'
                        : ' Recomenda-se validar na aba Robustez.'}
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

            {zeroTrades && (
              <div
                role="status"
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Nenhuma operação encerrada no período</p>
                  <p className="mt-0.5 text-amber-900/90">
                    A estratégia não gerou trades fechados com esses parâmetros na janela selecionada (o capital permaneceu remunerado em CDI). Tente ampliar o período ou relaxar os filtros de entrada.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                  Retorno Anual (CAGR)
                </div>
                <div
                  className={`text-2xl font-extrabold tabular-nums mt-1 flex items-center gap-1 ${
                    (resultado.metricas.retorno_anual ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {(resultado.metricas.retorno_anual ?? 0) >= 0 ? (
                    <TrendingUp className="w-4 h-4" />
                  ) : (
                    <TrendingDown className="w-4 h-4" />
                  )}
                  {fmtFracaoPct(resultado.metricas.retorno_anual, 1, true)}
                </div>
                <div className="text-[11px] text-blue-100/80 mt-0.5">
                  CDI anual: {fmtFracaoPct(resultado.metricas.cdi_anual, 1)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                  Sharpe (sobre CDI)
                </div>
                <div className="text-2xl font-extrabold text-dw-ink tabular-nums mt-1">
                  {fmtNumeroBr(resultado.metricas.sharpe, 2)}
                </div>
                <div className="text-[11px] text-dw-ink/70 mt-0.5">
                  IC 90%: [{fmtNumeroBr(resultado.metricas.sharpe_ic90[0], 2)},{' '}
                  {fmtNumeroBr(resultado.metricas.sharpe_ic90[1], 2)}]
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                  Drawdown Máximo
                </div>
                <div className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1">
                  {fmtFracaoPct(resultado.metricas.drawdown_max, 1)}
                </div>
                <div className="text-[11px] text-dw-ink/70 mt-0.5">
                  Calmar: {fmtNumeroBr(resultado.metricas.calmar, 2)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                  Patrimônio Final
                </div>
                <div className="text-xl font-extrabold text-dw-ink tabular-nums mt-1">
                  {fmtBrlBr(resultado.patrimonio_final)}
                </div>
                <div className="text-[11px] text-dw-ink/70 mt-0.5">
                  Total: {fmtFracaoPct(resultado.metricas.retorno_total, 1, true)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-[11px] font-bold text-dw-ink/70">Operações · Acerto</div>
                <div className="text-base font-extrabold text-dw-ink tabular-nums mt-0.5">
                  {resultado.metricas.trades}{' '}
                  <span className="text-xs font-bold text-emerald-700">
                    ({fmtFracaoPct(resultado.metricas.acerto, 1)})
                  </span>
                </div>
              </div>

              <div
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
                title="Expectativa matemática por operação = (Acerto × Ganho médio) − (Erro × Perda média)"
              >
                <div className="text-[11px] font-bold text-dw-ink/70">Expectativa Matemática</div>
                <div
                  className={`text-base font-extrabold tabular-nums mt-0.5 ${
                    resultado.metricas.expectativa == null
                      ? 'text-dw-ink'
                      : resultado.metricas.expectativa > 0
                        ? 'text-emerald-700'
                        : resultado.metricas.expectativa < 0
                          ? 'text-rose-700'
                          : 'text-dw-ink'
                  }`}
                >
                  {fmtFracaoPct(resultado.metricas.expectativa, 2, true)}{' '}
                  {resultado.metricas.expectativa_brl != null && (
                    <span className="text-xs font-semibold text-dw-ink/70">
                      · {fmtBrlBr(resultado.metricas.expectativa_brl)}/op
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-[11px] font-bold text-dw-ink/70">Payoff · Ganho/Perda</div>
                <div className="text-base font-extrabold text-dw-ink tabular-nums mt-0.5">
                  {resultado.metricas.payoff != null
                    ? `${fmtNumeroBr(resultado.metricas.payoff, 2)}×`
                    : '—'}{' '}
                  {(resultado.metricas.ganho_medio != null ||
                    resultado.metricas.perda_media != null) && (
                    <span className="text-xs font-semibold text-dw-ink/70">
                      · {fmtFracaoPct(resultado.metricas.ganho_medio, 1, true)} /{' '}
                      {fmtFracaoPct(resultado.metricas.perda_media, 1)}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-[11px] font-bold text-dw-ink/70">Fator de Lucro</div>
                <div className="text-base font-extrabold text-dw-ink tabular-nums mt-0.5">
                  {fmtNumeroBr(resultado.metricas.fator_lucro, 2)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-[11px] font-bold text-dw-ink/70">Exposição · Vol.</div>
                <div className="text-base font-extrabold text-dw-ink tabular-nums mt-0.5">
                  {fmtFracaoPct(resultado.metricas.exposicao_media, 0)}{' '}
                  <span className="text-xs font-semibold text-dw-ink/70">
                    · {fmtFracaoPct(resultado.metricas.volatilidade, 1)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-[11px] font-bold text-dw-ink/70">Custos · Giro/ano</div>
                <div className="text-base font-extrabold text-dw-ink tabular-nums mt-0.5">
                  {fmtBrlBr(resultado.metricas.custos_totais)}{' '}
                  <span className="text-xs font-semibold text-dw-ink/70">
                    · {fmtNumeroBr(resultado.metricas.giro_anual, 1)}×
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-dw-ink">
                <span className="font-extrabold text-[#0F2440]">Próximo passo recomendado:</span>{' '}
                teste se este resultado sobrevive a custos em dobro, atraso de execução e walk-forward fora da amostra.
              </div>
              <button
                type="button"
                onClick={onIrParaRobustez}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition"
              >
                Abrir teste de Robustez
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <CurvaPatrimonio curva={resultado.curva} benchmarkNome={resultado.benchmark_nome} />
            <TabelaTrades trades={resultado.trades} estrategia={resultado.estrategia} />

            <p className="text-[11px] font-bold text-dw-ink/70 text-center pt-1">{resultado.aviso}</p>
          </>
        )}
      </div>
    </div>
  );
}
