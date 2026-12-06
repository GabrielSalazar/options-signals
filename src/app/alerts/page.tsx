'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronDown,
  Download,
  Filter,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { fetchSignalHistory } from '@/lib/api';
import { getTickerSector, SECTORS } from '@/lib/tickers';
import { Signal } from '@/types/signals';

const PAGE_SIZE = 50;

interface AlertRule {
  id: string;
  ticker: string;
  tipo_sinal: 'CALL' | 'PUT' | '';
  min_score: number;
}

const RULES_KEY = 'b3_alert_rules_v1';

function loadRules(): AlertRule[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(RULES_KEY) || '[]') as AlertRule[];
  } catch {
    return [];
  }
}

function saveRules(rules: AlertRule[]) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage quota errors
  }
}

function ruleMatches(rule: AlertRule, s: Signal): boolean {
  return (
    (!rule.ticker || s.ticker.toUpperCase() === rule.ticker.toUpperCase()) &&
    (!rule.tipo_sinal || s.tipo_sinal === rule.tipo_sinal) &&
    s.score >= rule.min_score
  );
}

function exportCSV(signals: Signal[]) {
  const headers = [
    'Horário',
    'Ticker',
    'Setor',
    'Tipo',
    'Direção',
    'Score',
    'Preço Ação',
    'Strike',
    'DTE',
    'IV Hist%',
    'RR Alvo1',
    'Premio Est',
  ];
  const rows = signals.map((s) =>
    [
      new Date(s.timestamp || s.created_at || '').toLocaleString('pt-BR'),
      s.ticker,
      getTickerSector(s.ticker),
      s.tipo_sinal,
      s.direcao,
      s.score,
      s.preco_acao?.toFixed(2) ?? '',
      s.strike_ref?.toFixed(2) ?? '',
      s.dte ?? '',
      s.hv_20d?.toFixed(1) ?? '',
      s.rr_alvo1?.toFixed(2) ?? '',
      s.premio_est?.toFixed(2) ?? '',
    ].join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `alertas_sinais_b3_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AlertsPage() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [filterTicker, setFilterTicker] = useState('');
  const [filterSector, setFilterSector] = useState('Todos');
  const [filterTipo, setFilterTipo] = useState<'CALL' | 'PUT' | ''>('');
  const [filterScore, setFilterScore] = useState(0);
  const [filterDays, setFilterDays] = useState(30);
  const [onlyRuleMatches, setOnlyRuleMatches] = useState(false);

  // Alert Rules
  const [rules, setRules] = useState<AlertRule[]>(() => loadRules());
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [newRule, setNewRule] = useState<Omit<AlertRule, 'id'>>({
    ticker: '',
    tipo_sinal: '',
    min_score: 6,
  });

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSignalHistory(PAGE_SIZE, 0);
      setSignals(data);
      setHasMore(data.length === PAGE_SIZE);
    } catch {
      setError('Falha ao carregar histórico de alertas. Verifique se o backend está online.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const data = await fetchSignalHistory(PAGE_SIZE, signals.length);
      setSignals((prev) => [...prev, ...data]);
      setHasMore(data.length === PAGE_SIZE);
    } catch {
      setError('Falha ao carregar mais sinais.');
    } finally {
      setLoadingMore(false);
    }
  }, [signals.length]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHistory();
    }, 0);
    return () => clearTimeout(t);
  }, [loadHistory]);

  const addRule = (e: React.FormEvent) => {
    e.preventDefault();
    const created: AlertRule = {
      id: `r-${Date.now()}`,
      ticker: newRule.ticker.trim().toUpperCase(),
      tipo_sinal: newRule.tipo_sinal,
      min_score: newRule.min_score,
    };
    const next = [...rules, created];
    setRules(next);
    saveRules(next);
    setNewRule({ ticker: '', tipo_sinal: '', min_score: 6 });
    setShowRuleForm(false);
  };

  const removeRule = (id: string) => {
    const next = rules.filter((r) => r.id !== id);
    setRules(next);
    saveRules(next);
  };

  const filtered = useMemo(() => {
    const cutoffMs = filterDays > 0 ? Date.now() - filterDays * 86_400_000 : 0;
    const q = filterTicker.trim().toUpperCase();
    return signals.filter((s) => {
      if (cutoffMs > 0) {
        const ts = new Date(s.timestamp || s.created_at || 0).getTime();
        if (Number.isFinite(ts) && ts > 0 && ts < cutoffMs) return false;
      }
      if (q && !s.ticker.toUpperCase().includes(q) && !(s.ticker_opcao ?? '').toUpperCase().includes(q)) {
        return false;
      }
      if (filterSector !== 'Todos' && getTickerSector(s.ticker) !== filterSector) return false;
      if (filterTipo && s.tipo_sinal !== filterTipo) return false;
      if (filterScore > 0 && s.score < filterScore) return false;
      if (onlyRuleMatches && rules.length > 0 && !rules.some((r) => ruleMatches(r, s))) return false;
      return true;
    });
  }, [signals, filterDays, filterTicker, filterSector, filterTipo, filterScore, onlyRuleMatches, rules]);

  const matchedCount = useMemo(
    () => (rules.length ? filtered.filter((s) => rules.some((r) => ruleMatches(r, s))).length : 0),
    [filtered, rules]
  );
  const callsCount = filtered.filter((s) => s.tipo_sinal === 'CALL').length;
  const putsCount = filtered.filter((s) => s.tipo_sinal === 'PUT').length;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Sticky Top Bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Central de Alertas &amp; Histórico B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Regras personalizadas de monitoramento, auditoria de sinais emitidos e exportação CSV
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 disabled:opacity-60 transition"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => exportCSV(filtered)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 disabled:opacity-50 transition"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              Exportar CSV ({filtered.length})
            </button>
            <button
              type="button"
              onClick={() => setShowRuleForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Regra
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Sinais Filtrados
            </div>
            <div className="text-2xl font-extrabold tabular-nums mt-1">{filtered.length}</div>
            <div className="text-[11px] text-blue-100/90 mt-1">de {signals.length} carregados</div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Disparos de Regras
            </div>
            <div className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
              {matchedCount}
            </div>
            <div className="text-xs text-dw-ink/75 mt-1">{rules.length} regra(s) ativa(s)</div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">CALL · Alta</div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 flex items-center gap-1.5">
              <TrendingUp className="w-5 h-5" />
              {callsCount}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">PUT · Baixa</div>
            <div className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1 flex items-center gap-1.5">
              <TrendingDown className="w-5 h-5" />
              {putsCount}
            </div>
          </div>
        </section>

        {/* Alert Rules Panel */}
        {(showRuleForm || rules.length > 0) && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-dw-ink flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-600" />
                Minhas Regras de Alerta ({rules.length})
              </div>
              {rules.length > 0 && (
                <label className="inline-flex items-center gap-2 text-xs font-bold text-dw-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyRuleMatches}
                    onChange={(e) => setOnlyRuleMatches(e.target.checked)}
                    className="accent-[#0F2440]"
                  />
                  Mostrar apenas sinais que batem nas regras
                </label>
              )}
            </div>

            {showRuleForm && (
              <form
                onSubmit={addRule}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 items-end"
              >
                <div>
                  <label className="block text-[11px] font-bold text-dw-ink mb-1">
                    Ticker (vazio = qualquer)
                  </label>
                  <input
                    value={newRule.ticker}
                    onChange={(e) => setNewRule((p) => ({ ...p, ticker: e.target.value.toUpperCase() }))}
                    placeholder="Ex: PETR4"
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs uppercase text-dw-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-dw-ink mb-1">Direção</label>
                  <select
                    value={newRule.tipo_sinal}
                    onChange={(e) =>
                      setNewRule((p) => ({ ...p, tipo_sinal: e.target.value as AlertRule['tipo_sinal'] }))
                    }
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
                  >
                    <option value="">CALL ou PUT</option>
                    <option value="CALL">Somente CALL</option>
                    <option value="PUT">Somente PUT</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-dw-ink mb-1">
                    Score mínimo ({newRule.min_score})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={newRule.min_score}
                    onChange={(e) => setNewRule((p) => ({ ...p, min_score: Number(e.target.value) || 0 }))}
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-dw-ink"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 h-8 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d]"
                  >
                    Salvar regra
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRuleForm(false)}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            )}

            {rules.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {rules.map((r) => {
                  const hits = signals.filter((s) => ruleMatches(r, s)).length;
                  return (
                    <div
                      key={r.id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-bold text-dw-ink"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        {r.ticker || 'Todos'} · {r.tipo_sinal || 'CALL/PUT'} · Score ≥ {r.min_score}
                      </span>
                      <span className="px-1.5 py-0.2 rounded-full bg-white text-[10px] font-extrabold text-amber-800 border border-amber-200">
                        {hits}
                      </span>
                      <button
                        type="button"
                        aria-label="Remover regra"
                        onClick={() => removeRule(r.id)}
                        className="text-rose-700 hover:text-rose-900"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Filters */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-dw-ink absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={filterTicker}
                onChange={(e) => setFilterTicker(e.target.value.toUpperCase())}
                placeholder="Filtrar ticker ou série..."
                className="h-8 w-48 rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-2.5 font-mono text-xs uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
              />
            </div>

            <select
              aria-label="Filtrar por setor"
              value={filterSector}
              onChange={(e) => setFilterSector(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
            >
              {Object.keys(SECTORS).map((sec) => (
                <option key={sec} value={sec}>
                  Setor: {sec}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              {(['', 'CALL', 'PUT'] as const).map((t) => (
                <button
                  key={t || 'ALL'}
                  type="button"
                  onClick={() => setFilterTipo(t)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                    filterTipo === t
                      ? t === 'CALL'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : t === 'PUT'
                          ? 'bg-rose-700 text-white border-rose-700'
                          : 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-white text-dw-ink border-slate-200'
                  }`}
                >
                  {t || 'Todos'}
                </button>
              ))}
            </div>

            <select
              aria-label="Janela de período"
              value={filterDays}
              onChange={(e) => setFilterDays(Number(e.target.value))}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
            >
              <option value={7}>Últimos 7 dias</option>
              <option value={15}>Últimos 15 dias</option>
              <option value={30}>Últimos 30 dias</option>
              <option value={90}>Últimos 90 dias</option>
              <option value={0}>Todo o histórico</option>
            </select>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-dw-ink ml-auto">
              <Filter className="w-3.5 h-3.5 text-blue-700" />
              Score ≥ <span className="font-mono text-blue-800">{filterScore}</span>
              <input
                type="range"
                min={0}
                max={10}
                value={filterScore}
                onChange={(e) => setFilterScore(Number(e.target.value))}
                className="w-24 accent-[#0F2440]"
              />
            </label>
          </div>
        </section>

        {/* History Table */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-extrabold text-dw-ink">
                  <th className="py-3 px-3">Data / Hora</th>
                  <th className="py-3 px-3">Ativo</th>
                  <th className="py-3 px-3">Setor</th>
                  <th className="py-3 px-3">Tipo</th>
                  <th className="py-3 px-3">Série</th>
                  <th className="py-3 px-3 text-right">Spot</th>
                  <th className="py-3 px-3 text-right">Strike</th>
                  <th className="py-3 px-3 text-right">Prêmio</th>
                  <th className="py-3 px-3 text-right">DTE</th>
                  <th className="py-3 px-3 text-right">Score</th>
                  <th className="py-3 px-3 text-center">Regra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums text-dw-ink">
                {loading ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-xs font-semibold text-dw-ink/70">
                      Carregando histórico de alertas…
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-xs font-semibold text-dw-ink/70">
                      Nenhum alerta encontrado para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s, idx) => {
                    const matched = rules.some((r) => ruleMatches(r, s));
                    const dt = s.timestamp || s.created_at;
                    return (
                      <tr
                        key={`${s.ticker}-${dt ?? idx}-${idx}`}
                        className={matched ? 'bg-amber-50/50 hover:bg-amber-50' : 'hover:bg-slate-50'}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap text-dw-ink/80">
                          {dt ? new Date(dt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-extrabold">{s.ticker}</td>
                        <td className="py-2.5 px-3 text-dw-ink/80">{getTickerSector(s.ticker)}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                              s.tipo_sinal === 'CALL'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {s.tipo_sinal}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-800">
                          {s.ticker_opcao ?? '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {s.preco_acao != null ? `R$ ${s.preco_acao.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {s.strike_ref != null ? `R$ ${s.strike_ref.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          R$ {(s.preco_tela ?? s.premio_est ?? 0).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{s.dte ?? '—'}d</td>
                        <td className="py-2.5 px-3 text-right font-mono font-extrabold">{s.score}</td>
                        <td className="py-2.5 px-3 text-center">
                          {matched ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                              <Bell className="w-3 h-3" />
                              Match
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="p-3 border-t border-slate-100 flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                {loadingMore ? 'Carregando mais…' : 'Carregar mais sinais'}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
