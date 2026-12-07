'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Layers,
  LineChart,
  Pencil,
  RefreshCw,
  Scissors,
  Target,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  type SimConfig,
  type SimEvent,
  type SimTrigger,
  describeProfitRegions,
  fmtBrl,
  fmtDateBr,
  fmtN,
  fmtPct,
  fmtSigned,
  opToPos,
} from '@/lib/montagem-engine';
import type { SimState } from '@/lib/montagem-state';
import { buildMontagemOpUrl } from '@/lib/montagem-link';
import { type EvaluatedOperation, previewCloseOperation } from '@/lib/portfolio-wallet';
import { Sparkline } from '@/components/montagem/MontagemCharts';
import { LegsTable, PositionPayoffChart, valTone } from '@/components/montagem/MontagemShared';

interface PortfolioOperationCardProps {
  item: EvaluatedOperation;
  state: SimState;
  cfg: SimConfig;
  events: SimEvent[];
  expanded: boolean;
  onToggleExpand: () => void;
  onCloseAtMarket: (opId: string) => void;
  onUpdateTrigger: (opId: string, trigger: SimTrigger | null) => void;
  onRename: (opId: string, newName: string) => void;
  onDelete: (opId: string) => void;
}

type DetailTab = 'legs' | 'payoff' | 'history';

export default function PortfolioOperationCard({
  item,
  state,
  cfg,
  events,
  expanded,
  onToggleExpand,
  onCloseAtMarket,
  onUpdateTrigger,
  onRename,
  onDelete,
}: PortfolioOperationCardProps) {
  const { op, asset, analysis } = item;
  const isOpen = op.status === 'open';

  const [detailTab, setDetailTab] = useState<DetailTab>('legs');
  const [showClosedLegs, setShowClosedLegs] = useState(!isOpen);

  // Estados inline de gestão
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingTrigger, setEditingTrigger] = useState(false);
  const [tpInput, setTpInput] = useState<string>(String(op.trigger?.tp ?? 30));
  const [slInput, setSlInput] = useState<string>(String(op.trigger?.sl ?? 35));
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(op.name);

  const closePlan = useMemo(
    () => (confirmClose && isOpen ? previewCloseOperation(state, op.id) : null),
    [confirmClose, isOpen, state, op.id]
  );

  const isExpired = isOpen && item.nextExpiry != null && item.nextExpiry <= state.simDate;
  const isExpiringSoon = isOpen && !isExpired && item.dte > 0 && item.dte <= 5;
  const nearTrigger = Boolean(item.triggerProgress?.nearAlert);

  const handleOpenTriggerEditor = () => {
    setTpInput(String(op.trigger?.tp ?? 30));
    setSlInput(String(op.trigger?.sl ?? 35));
    setConfirmClose(false);
    setConfirmDelete(false);
    setEditingName(false);
    setEditingTrigger((v) => !v);
  };

  const handleSaveTrigger = (e: React.FormEvent) => {
    e.preventDefault();
    const tp = Number(tpInput);
    const sl = Number(slInput);
    if (!Number.isFinite(tp) || tp <= 0 || !Number.isFinite(sl) || sl <= 0) return;
    onUpdateTrigger(op.id, { tp, sl });
    setEditingTrigger(false);
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim();
    if (!clean) return;
    onRename(op.id, clean);
    setEditingName(false);
  };

  const projectedRealized = closePlan
    ? op.cash + closePlan.proceeds - (op.fees + closePlan.fs.total)
    : item.pnl;

  return (
    <article
      className={`rounded-2xl border bg-white shadow-sm transition ${
        expanded
          ? 'border-blue-300 ring-1 ring-blue-100'
          : isExpired
            ? 'border-rose-300 hover:border-rose-400'
            : nearTrigger || isExpiringSoon
              ? 'border-amber-300 hover:border-amber-400'
              : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* ── CABEÇALHO RESUMIDO DA OPERAÇÃO ── */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 cursor-pointer select-none"
      >
        {/* Esquerda: Identidade + Badges */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#0F2440] text-white font-mono text-xs font-extrabold tracking-wide">
              {op.tk}
            </span>
            <h3 className="text-sm font-extrabold text-dw-ink truncate">{op.name}</h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                isOpen
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {isOpen ? 'Aberta' : 'Encerrada'}
            </span>

            {isOpen && item.nextExpiry != null && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  isExpired
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : isExpiringSoon
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-slate-50 text-dw-ink/80 border-slate-200'
                }`}
              >
                {isExpired
                  ? 'Vencida (liquidar)'
                  : `${item.dte} DU · Venc. ${fmtDateBr(item.nextExpiry).slice(0, 5)}`}
              </span>
            )}

            {isOpen && op.trigger && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  nearTrigger
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                }`}
              >
                <Target className="w-3 h-3" />
                TP +{op.trigger.tp}% / SL −{op.trigger.sl}%
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dw-ink/75 tabular-nums">
            <span>
              Montada em <strong className="text-dw-ink">{fmtDateBr(op.created)}</strong>
            </span>
            {isOpen ? (
              <>
                <span>
                  Spot <strong className="font-mono text-dw-ink">R$ {fmtN(asset.spot)}</strong> · IV{' '}
                  <strong className="font-mono text-dw-ink">{fmtN(asset.iv * 100, 1)}%</strong>
                </span>
                <span>
                  <strong className="text-dw-ink">{item.openLegsCount}</strong> perna(s) ·{' '}
                  <strong className="font-mono text-dw-ink">
                    {item.totalContracts.toLocaleString('pt-BR')}
                  </strong>{' '}
                  contratos
                </span>
              </>
            ) : (
              <span>
                {op.closedAt ? `Encerrada em ${fmtDateBr(op.closedAt)}` : 'Posição encerrada'} ·{' '}
                {op.legs.length} perna(s) no histórico
              </span>
            )}
          </div>
        </div>

        {/* Direita: Sparkline + Métricas + P&L + Toggle */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 shrink-0">
          {op.hist.length >= 2 && (
            <div className="hidden sm:block" title="Evolução do resultado da operação">
              <Sparkline values={op.hist} width={72} height={26} />
            </div>
          )}

          {isOpen && (
            <div className="hidden md:flex items-center gap-4 text-right tabular-nums">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  Capital
                </span>
                <span className="font-mono text-xs font-bold text-dw-ink">
                  {fmtBrl(item.capitalAtRisk)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  POP
                </span>
                <span className="font-mono text-xs font-bold text-dw-ink">
                  {Math.round(item.pop * 100)}%
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  Theta/dia
                </span>
                <span className={`font-mono text-xs font-bold ${valTone(item.greeks.th)}`}>
                  {fmtBrl(item.greeks.th, { sign: true })}
                </span>
              </div>
            </div>
          )}

          <div className="text-right tabular-nums min-w-[118px]">
            <div className={`font-mono text-base font-extrabold leading-tight ${valTone(item.pnl)}`}>
              {fmtBrl(item.pnl, { sign: true, compact: false })}
            </div>
            <div className={`font-mono text-[11px] font-bold ${valTone(item.pnlPct)}`}>
              {fmtPct(item.pnlPct)} {item.isCredit ? 'crédito' : 'débito'}
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
              expanded
                ? 'bg-[#0F2440] text-white border-[#0F2440]'
                : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
            }`}
          >
            {expanded ? 'Recolher' : 'Gerenciar'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </div>
      </div>

      {/* ── PAINEL EXPANDIDO DE GESTÃO E DETALHES ── */}
      {expanded && (
        <div className="border-t border-slate-200 bg-slate-50/40 p-4 space-y-4 rounded-b-2xl">
          {/* Barra de ações de gerenciamento */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {isOpen && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTrigger(false);
                      setEditingName(false);
                      setConfirmDelete(false);
                      setConfirmClose((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-sm"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Encerrar a mercado
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenTriggerEditor}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition ${
                      op.trigger
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                        : 'bg-white border-slate-300 text-dw-ink hover:bg-slate-50'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {op.trigger ? `Editar Alvo (${op.trigger.tp}%/${op.trigger.sl}%)` : 'Armar Alvo TP/SL'}
                  </button>

                  <Link
                    href={buildMontagemOpUrl(op.id, 'unwind')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
                  >
                    <Scissors className="w-3.5 h-3.5 text-amber-700" />
                    Desmontagem parcial
                  </Link>

                  <Link
                    href={buildMontagemOpUrl(op.id, 'roll')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
                    Rolar vencimento
                  </Link>
                </>
              )}

              <Link
                href={buildMontagemOpUrl(op.id, 'overview')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-blue-700" />
                Abrir na Montagem
              </Link>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNameInput(op.name);
                  setConfirmClose(false);
                  setConfirmDelete(false);
                  setEditingTrigger(false);
                  setEditingName((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
                title="Renomear operação"
              >
                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                Renomear
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmClose(false);
                  setEditingTrigger(false);
                  setEditingName(false);
                  setConfirmDelete((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-xs font-bold text-rose-700 transition"
                title="Excluir operação da carteira"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            </div>
          </div>

          {/* ── PAINEL INLINE: CONFIRMAR ENCERRAMENTO A MERCADO ── */}
          {confirmClose && isOpen && closePlan && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1 text-xs text-dw-ink">
                <div className="font-extrabold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  Confirmar encerramento total a mercado ({closePlan.trades.length} perna(s))
                </div>
                <p className="text-dw-ink/85 tabular-nums">
                  Fluxo líquido de saída:{' '}
                  <strong className="font-mono">
                    {fmtBrl(closePlan.proceeds - closePlan.fs.total, { sign: true, compact: false })}
                  </strong>{' '}
                  (taxas est.: {fmtBrl(closePlan.fs.total)}) · Resultado realizado final estimado:{' '}
                  <strong className={`font-mono ${valTone(projectedRealized)}`}>
                    {fmtBrl(projectedRealized, { sign: true, compact: false })}
                  </strong>
                  .
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onCloseAtMarket(op.id);
                    setConfirmClose(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Check className="w-3.5 h-3.5" />
                  Confirmar encerramento
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClose(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink transition"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* ── PAINEL INLINE: EDITAR / ARMAR ALVO TP/SL ── */}
          {editingTrigger && isOpen && (
            <form
              onSubmit={handleSaveTrigger}
              className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 flex flex-wrap items-end justify-between gap-3"
            >
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Meta de Lucro — TP (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    step={5}
                    value={tpInput}
                    onChange={(e) => setTpInput(e.target.value)}
                    className="h-8 w-24 rounded-lg border border-indigo-300 bg-white px-2.5 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Stop de Perda — SL (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={5}
                    value={slInput}
                    onChange={(e) => setSlInput(e.target.value)}
                    className="h-8 w-24 rounded-lg border border-indigo-300 bg-white px-2.5 font-mono text-xs font-bold text-dw-ink"
                  />
                </div>
                <p className="text-[11px] text-indigo-950/80 max-w-xs leading-snug">
                  Percentual sobre o capital base ({fmtBrl(item.capitalAtRisk)}). Dispara ao atualizar cotações ou avançar o simulador.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Salvar alvo
                </button>
                {op.trigger && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateTrigger(op.id, null);
                      setEditingTrigger(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-xs font-bold text-rose-700 inline-flex items-center gap-1"
                  >
                    <BellOff className="w-3.5 h-3.5" />
                    Desarmar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingTrigger(false)}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {/* ── PAINEL INLINE: RENOMEAR OPERAÇÃO ── */}
          {editingName && (
            <form
              onSubmit={handleSaveName}
              className="rounded-xl border border-slate-300 bg-white p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <label htmlFor={`rename-${op.id}`} className="text-xs font-bold text-dw-ink shrink-0">
                  Nome da operação:
                </label>
                <input
                  id={`rename-${op.id}`}
                  type="text"
                  maxLength={60}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="h-8 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d]"
                >
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* ── PAINEL INLINE: CONFIRMAR EXCLUSÃO ── */}
          {confirmDelete && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-rose-900">
                Remover <strong>{op.name} ({op.tk})</strong> definitivamente da carteira e da Montagem?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete(op.id)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  Confirmar exclusão
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-dw-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* ── FAIXA DE MÉTRICAS & GREGAS DA OPERAÇÃO (ABERTA) ── */}
          {isOpen && analysis && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  {item.isCredit ? 'Crédito Base' : 'Capital em Risco'}
                </span>
                <span className="block font-mono text-sm font-extrabold text-dw-ink mt-0.5">
                  {fmtBrl(item.capitalAtRisk, { compact: false })}
                </span>
                <span className="block text-[11px] text-dw-ink/70 mt-0.5">
                  Taxas acumuladas: {fmtBrl(op.fees)}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  Perda Máx. / Ganho Máx.
                </span>
                <div className="flex items-baseline gap-1.5 mt-0.5 font-mono text-sm font-extrabold">
                  <span className="text-rose-700">
                    {item.unlimLoss ? 'Ilimitada' : fmtBrl(item.maxLoss)}
                  </span>
                  <span className="text-slate-400 font-normal">/</span>
                  <span className="text-emerald-700">
                    {item.unlimGain ? 'Ilimitado' : fmtBrl(item.maxGain, { sign: true })}
                  </span>
                </div>
                <span className="block text-[11px] text-dw-ink/70 mt-0.5">
                  No vencimento ({fmtDateBr(analysis.E)})
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  Chance de Lucro (POP)
                </span>
                <span className="block font-mono text-sm font-extrabold text-dw-ink mt-0.5">
                  {Math.round(item.pop * 100)}%
                </span>
                <span className="block text-[11px] text-dw-ink/70 mt-0.5 truncate" title={describeProfitRegions(analysis)}>
                  Lucra {describeProfitRegions(analysis)}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-dw-ink/60">
                  Gregas da Estrutura
                </span>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 mt-0.5 font-mono text-xs font-bold">
                  <span className="text-dw-ink">Δ {fmtSigned(item.greeks.de, 0)}</span>
                  <span className={valTone(item.greeks.th)}>
                    Θ {fmtBrl(item.greeks.th, { sign: true })}/d
                  </span>
                  <span className="text-dw-ink">Γ {fmtSigned(item.greeks.ga, 2)}</span>
                  <span className={valTone(item.greeks.ve)}>
                    ν {fmtBrl(item.greeks.ve, { sign: true })}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ── ABAS INTERNAS: PERNAS / PAYOFF / HISTÓRICO ── */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-3 py-2">
              <button
                type="button"
                onClick={() => setDetailTab('legs')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  detailTab === 'legs'
                    ? 'bg-[#0F2440] text-white'
                    : 'text-dw-ink hover:bg-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Pernas ({op.legs.length})
              </button>

              {isOpen && analysis && (
                <button
                  type="button"
                  onClick={() => setDetailTab('payoff')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    detailTab === 'payoff'
                      ? 'bg-[#0F2440] text-white'
                      : 'text-dw-ink hover:bg-white'
                  }`}
                >
                  <LineChart className="w-3.5 h-3.5" />
                  Curva de Payoff
                </button>
              )}

              <button
                type="button"
                onClick={() => setDetailTab('history')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  detailTab === 'history'
                    ? 'bg-[#0F2440] text-white'
                    : 'text-dw-ink hover:bg-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Histórico ({events.length})
              </button>
            </div>

            <div className="p-3.5">
              {detailTab === 'legs' && (
                <LegsTable
                  op={op}
                  asset={asset}
                  cfg={cfg}
                  simDate={state.simDate}
                  showClosed={showClosedLegs}
                  onToggleClosed={() => setShowClosedLegs((v) => !v)}
                />
              )}

              {detailTab === 'payoff' && isOpen && analysis && (
                <div className="space-y-3">
                  <div className="rounded-lg bg-blue-50/70 border border-blue-200 px-3 py-2 text-xs text-dw-ink flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Para lucrar no vencimento:</strong> {op.tk} precisa estar{' '}
                      <strong>{describeProfitRegions(analysis)}</strong>.
                    </span>
                    <span className="font-mono font-bold text-blue-900">
                      Spot atual: R$ {fmtN(asset.spot)}
                    </span>
                  </div>
                  <PositionPayoffChart
                    pos={opToPos(op)}
                    an={analysis}
                    asset={asset}
                    cfg={cfg}
                    simDate={state.simDate}
                    mode="both"
                    height={250}
                  />
                </div>
              )}

              {detailTab === 'history' && (
                <div className="space-y-2">
                  {events.length === 0 ? (
                    <p className="text-xs text-dw-ink/70 py-2">
                      Nenhum evento registrado para esta operação.
                    </p>
                  ) : (
                    events.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-bold text-dw-ink/70">
                            {fmtDateBr(ev.t)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white border border-slate-200 text-dw-ink">
                            {ev.type}
                          </span>
                          <span className="text-dw-ink truncate">{ev.text}</span>
                        </div>
                        {ev.cash != null && (
                          <span className={`font-mono font-extrabold shrink-0 ${valTone(ev.cash)}`}>
                            {fmtBrl(ev.cash, { sign: true, compact: false })}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
