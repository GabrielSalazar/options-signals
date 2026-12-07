'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  Layers,
  List,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  type EventCategory,
  type EventImpact,
  type MarketCalendarEvent,
  diffDaysIso,
  formatIsoBr,
  generateMarketCalendarEvents,
  toIsoDate,
  todayIsoLocal,
  weekdayShort,
} from '@/lib/calendario-eventos';

const CUSTOM_EVENTS_KEY = 'b3_custom_calendar_events_v1';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const CATEGORY_LABEL: Record<EventCategory, string> = {
  juros: 'Juros (COPOM / FOMC)',
  vencimento: 'Vencimentos B3',
  macro: 'Macro (IPCA / Payroll / CPI)',
  corporativo: 'Corporativo / Balanços',
};

const IMPACT_STYLE: Record<EventImpact, { label: string; badge: string; dot: string }> = {
  critico: {
    label: 'Crítico',
    badge: 'bg-rose-100 text-rose-800 border-rose-200',
    dot: 'bg-rose-600',
  },
  alto: {
    label: 'Alto',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  medio: {
    label: 'Médio',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
    dot: 'bg-blue-600',
  },
};

function isValidImpact(val: unknown): val is EventImpact {
  return val === 'critico' || val === 'alto' || val === 'medio';
}

function loadCustomEvents(): MarketCalendarEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_EVENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is MarketCalendarEvent =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as MarketCalendarEvent).id === 'string' &&
          typeof (item as MarketCalendarEvent).date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test((item as MarketCalendarEvent).date) &&
          typeof (item as MarketCalendarEvent).title === 'string'
      )
      .map((item) => ({
        ...item,
        impact: isValidImpact(item.impact) ? item.impact : 'medio',
        affectedSectors: Array.isArray(item.affectedSectors) ? item.affectedSectors : [],
      }));
  } catch {
    return [];
  }
}

function saveCustomEvents(list: MarketCalendarEvent[]) {
  try {
    localStorage.setItem(CUSTOM_EVENTS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function countdownLabel(days: number): string {
  if (days < 0) return `Há ${Math.abs(days)}d`;
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  return `Em ${days} dias`;
}

interface AutoCorporateEventDto {
  id: string;
  date: string;
  ticker: string;
  kind: 'balanco' | 'dividendo';
  title: string;
  impact: EventImpact;
  source?: string;
  dividend_yield_pct?: number | null;
}

function dtoToCalendarEvent(dto: AutoCorporateEventDto): MarketCalendarEvent {
  const isDiv = dto.kind === 'dividendo';
  const dyText =
    isDiv && dto.dividend_yield_pct != null ? ` (DY aprox. ${dto.dividend_yield_pct.toFixed(1)}%)` : '';
  return {
    id: dto.id,
    date: dto.date,
    title: `${dto.title}${dyText}`,
    category: 'corporativo',
    impact: dto.impact,
    region: 'B3',
    ticker: dto.ticker,
    affectedSectors: [dto.ticker, 'Auto · B3'],
    optionsEffect: isDiv
      ? 'Na Data-Ex, o preço à vista e os strikes das opções na B3 são ajustados pelo valor do provento — atenção a exercício antecipado de Calls ITM.'
      : 'Divulgação de balanço costuma inflar a IV antes do resultado e provocar IV Crush imediato no pregão seguinte.',
    actionTip: isDiv
      ? 'Revise Calls vendidas dentro do dinheiro na véspera da data-ex para evitar exercício indesejado.'
      : 'Prefira travas (spreads) ou aguarde a abertura pós-balanço para evitar pagar volatilidade cara.',
  };
}

export default function CalendarioPage() {
  const todayIso = useMemo(() => todayIsoLocal(), []);
  const [initYear, initMonth] = useMemo(() => {
    const [y, m] = todayIso.split('-').map(Number);
    return [y || 2026, (m || 12) - 1];
  }, [todayIso]);

  const [customEvents, setCustomEvents] = useState<MarketCalendarEvent[]>([]);
  const [autoEvents, setAutoEvents] = useState<MarketCalendarEvent[]>([]);
  const [autoLoading, setAutoLoading] = useState(true);
  const [lookupTicker, setLookupTicker] = useState('');
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'month'>('list');
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90 | 'month'>(30);
  const [catFilter, setCatFilter] = useState<'all' | EventCategory>('all');
  const [impactFilter, setImpactFilter] = useState<'all' | EventImpact>('all');
  const [monthYear, setMonthYear] = useState({
    year: initYear,
    month0: initMonth,
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  // Form para evento corporativo/dividendo
  const [showAddForm, setShowAddForm] = useState(false);
  const [formTicker, setFormTicker] = useState('PETR4');
  const [formKind, setFormKind] = useState<'Balanço' | 'Data-Com / Dividendo' | 'Evento Corporativo'>('Balanço');
  const [formDate, setFormDate] = useState(todayIso);
  const [formImpact, setFormImpact] = useState<EventImpact>('alto');
  const [formNote, setFormNote] = useState('');

  const fetchAutoEvents = useCallback(async (tickersCsv?: string, signal?: AbortSignal) => {
    setAutoLoading(true);
    setLookupMsg(null);
    try {
      const qs = tickersCsv ? `?tickers=${encodeURIComponent(tickersCsv)}` : '';
      const res = await fetch(`/api/market/events${qs}`, { cache: 'no-store', signal });
      if (!res.ok) {
        if (tickersCsv) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          setLookupMsg(
            body.error ?? `Serviço de eventos corporativos indisponível (HTTP ${res.status}).`
          );
        }
        return;
      }
      const data = (await res.json()) as { events?: AutoCorporateEventDto[] };
      const mapped = (data.events ?? []).map(dtoToCalendarEvent);
      setAutoEvents((prev) => {
        const byId = new Map<string, MarketCalendarEvent>();
        for (const e of prev) byId.set(e.id, e);
        for (const e of mapped) byId.set(e.id, e);
        return Array.from(byId.values());
      });
      if (tickersCsv) {
        setLookupMsg(
          mapped.length > 0
            ? `${mapped.length} evento(s) encontrado(s) para ${tickersCsv.toUpperCase()}.`
            : `Nenhum balanço ou data-ex futura divulgada para ${tickersCsv.toUpperCase()} no momento.`
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (tickersCsv) {
        setLookupMsg(`Não foi possível consultar eventos de ${tickersCsv.toUpperCase()} agora.`);
      }
    } finally {
      setAutoLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setCustomEvents(loadCustomEvents());
      void fetchAutoEvents(undefined, controller.signal);
    }, 0);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [fetchAutoEvents]);

  const allEvents = useMemo(() => {
    const years = Array.from(new Set([initYear, initYear + 1, monthYear.year]));
    const base = generateMarketCalendarEvents(years);
    const impactRank: Record<EventImpact, number> = { critico: 0, alto: 1, medio: 2 };
    return [...base, ...autoEvents, ...customEvents].sort((a, b) => {
      const dCmp = a.date.localeCompare(b.date);
      if (dCmp !== 0) return dCmp;
      const iCmp = (impactRank[a.impact] ?? 2) - (impactRank[b.impact] ?? 2);
      if (iCmp !== 0) return iCmp;
      return (a.timeBrt ?? '99h').localeCompare(b.timeBrt ?? '99h');
    });
  }, [autoEvents, customEvents, initYear, monthYear.year]);

  // KPIs de Radar (captura TODOS os eventos críticos na mesma data — ex.: Super Quarta COPOM + FOMC)
  const radar = useMemo(() => {
    const upcoming = allEvents.filter((e) => e.date >= todayIso);
    const firstCritical = upcoming.find((e) => e.impact === 'critico') ?? upcoming[0] ?? null;
    const nextCriticalDayEvents = firstCritical
      ? upcoming
          .filter((e) => e.date === firstCritical.date && e.impact === firstCritical.impact)
          .sort((a, b) => (a.timeBrt ?? '99h').localeCompare(b.timeBrt ?? '99h'))
      : [];
    const nextMonthlyExp =
      upcoming.find((e) => e.id.startsWith('venc-mensal-')) ?? null;
    const highNext30 = upcoming.filter(
      (e) =>
        (e.impact === 'critico' || e.impact === 'alto') &&
        diffDaysIso(todayIso, e.date) <= 30
    ).length;
    const futureAuto = autoEvents.filter((e) => e.date >= todayIso).length;
    const futureCustom = customEvents.filter((e) => e.date >= todayIso).length;
    return {
      nextCritical: nextCriticalDayEvents[0] ?? null,
      nextCriticalDayEvents,
      nextMonthlyExp,
      highNext30,
      futureAuto,
      futureCustom,
    };
  }, [allEvents, autoEvents, customEvents, todayIso]);

  const filteredEvents = useMemo(() => {
    const monthPrefix = `${monthYear.year}-${String(monthYear.month0 + 1).padStart(2, '0')}`;
    return allEvents.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (impactFilter !== 'all' && e.impact !== impactFilter) return false;
      if (viewMode === 'month' || rangeDays === 'month') {
        if (!e.date.startsWith(monthPrefix)) return false;
      } else {
        const diff = diffDaysIso(todayIso, e.date);
        if (diff < 0 || diff > rangeDays) return false;
      }
      return true;
    });
  }, [allEvents, catFilter, impactFilter, viewMode, rangeDays, monthYear, todayIso]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, MarketCalendarEvent[]>();
    for (const e of filteredEvents) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [filteredEvents]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(monthYear.year, monthYear.month0 + delta, 1));
    setMonthYear({ year: d.getUTCFullYear(), month0: d.getUTCMonth() });
    setSelectedDayIso(null);
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const tk = formTicker.trim().toUpperCase();
    if (!tk || !formDate) return;
    const isDiv = formKind === 'Data-Com / Dividendo';
    const created: MarketCalendarEvent = {
      id: `custom-${Date.now()}`,
      date: formDate,
      title: `${tk} — ${formKind}`,
      category: 'corporativo',
      impact: formImpact,
      region: 'B3',
      ticker: tk,
      affectedSectors: [tk],
      optionsEffect: isDiv
        ? 'Na Data-Ex, o preço da ação e o strike das opções na B3 são ajustados pelo valor do provento — atenção a exercício antecipado de Calls ITM.'
        : 'Resultados trimestrais elevam fortemente a IV antes da divulgação e geram IV Crush imediato no pregão seguinte.',
      actionTip:
        formNote.trim() ||
        (isDiv
          ? 'Se estiver vendido em Call ITM, monitore risco de exercício na véspera da data-ex.'
          : 'Prefira estruturas travadas para se proteger contra queda abrupta de volatilidade pós-balanço.'),
      custom: true,
    };
    const next = [...customEvents, created];
    setCustomEvents(next);
    saveCustomEvents(next);
    setFormNote('');
    setShowAddForm(false);
  };

  const removeCustom = (id: string) => {
    const next = customEvents.filter((c) => c.id !== id);
    setCustomEvents(next);
    saveCustomEvents(next);
  };

  // Cells for visual monthly calendar
  const monthCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(monthYear.year, monthYear.month0, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(monthYear.year, monthYear.month0 + 1, 0)).getUTCDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(toIsoDate(monthYear.year, monthYear.month0, d));
    }
    return cells;
  }, [monthYear]);

  const displayedList =
    viewMode === 'month' && selectedDayIso
      ? eventsByDate.get(selectedDayIso) ?? []
      : filteredEvents;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Top Bar */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <CalendarIcon className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Calendário de Eventos &amp; Catalisadores · B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                COPOM, FOMC, vencimentos mensais/semanais B3, Payroll, IPCA, CPI, balanços e dividendos que impactam IV, Theta e strikes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar Balanço / Dividendo
            </button>
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Radar className="w-3.5 h-3.5 text-blue-700" />
              Scanner
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              Montagem
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Radar KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#0F2440] text-white p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Próximo Evento Crítico
              </span>
              {radar.nextCritical && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 text-[10px] font-extrabold">
                  {countdownLabel(diffDaysIso(todayIso, radar.nextCritical.date))}
                </span>
              )}
            </div>
            <div className="text-sm font-extrabold mt-1.5 leading-snug space-y-1">
              {radar.nextCriticalDayEvents.length > 0 ? (
                radar.nextCriticalDayEvents.map((ev) => (
                  <div key={ev.id} className="leading-snug">
                    {ev.title}
                    {ev.timeBrt && radar.nextCriticalDayEvents.length > 1 && (
                      <span className="ml-1.5 font-mono text-[11px] font-semibold text-blue-200">
                        ({ev.timeBrt})
                      </span>
                    )}
                  </div>
                ))
              ) : (
                'Nenhum agendado'
              )}
            </div>
            <div className="text-xs font-mono text-blue-100/90 mt-1">
              {radar.nextCritical
                ? `${weekdayShort(radar.nextCritical.date)}, ${formatIsoBr(radar.nextCritical.date)}${
                    radar.nextCriticalDayEvents.length === 1 && radar.nextCritical.timeBrt
                      ? ` · ${radar.nextCritical.timeBrt}`
                      : ''
                  }`
                : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                Próximo Vencimento Mensal B3
              </span>
              {radar.nextMonthlyExp && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                  {countdownLabel(diffDaysIso(todayIso, radar.nextMonthlyExp.date))}
                </span>
              )}
            </div>
            <div className="text-xl font-mono font-extrabold text-dw-ink mt-1">
              {radar.nextMonthlyExp ? formatIsoBr(radar.nextMonthlyExp.date) : '—'}
            </div>
            <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
              3ª sexta-feira · atenção a Gamma Pin e rolagem
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
              Alto / Crítico (Próx. 30d)
            </div>
            <div className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1 flex items-center gap-1.5">
              <ShieldAlert className="w-5 h-5" />
              {radar.highNext30}
            </div>
            <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
              Catalisadores com risco de gap e IV Crush
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70">
                Eventos Corporativos (B3)
              </span>
              <button
                type="button"
                disabled={autoLoading}
                onClick={() => void fetchAutoEvents()}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${autoLoading ? 'animate-spin' : ''}`} />
                {autoLoading ? 'Buscando…' : 'Sincronizar'}
              </button>
            </div>
            <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
              {radar.futureAuto + radar.futureCustom}
            </div>
            <div className="text-[11px] font-medium text-dw-ink/75 mt-1">
              {radar.futureAuto} automático(s) · {radar.futureCustom} manual(is) futuros
            </div>
          </div>
        </section>

        {/* Busca automática de eventos corporativos de qualquer ativo B3 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-dw-ink">
            <Search className="w-4 h-4 text-blue-700" />
            Buscar balanço e data-ex de dividendos por ativo B3:
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const tk = lookupTicker.trim().toUpperCase();
              if (tk) void fetchAutoEvents(tk);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              value={lookupTicker}
              onChange={(e) => setLookupTicker(e.target.value.toUpperCase())}
              placeholder="Ex: ELET3, LREN3, CSNA3"
              className="h-8 w-48 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold uppercase text-dw-ink focus:bg-white focus:border-blue-500 outline-none"
            />
            <button
              type="submit"
              disabled={autoLoading || !lookupTicker.trim()}
              className="h-8 px-3 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${autoLoading ? 'animate-spin' : ''}`} />
              Buscar eventos
            </button>
            {lookupMsg && (
              <span className="text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                {lookupMsg}
              </span>
            )}
          </form>
        </section>

        {/* Form de Cadastro de Evento Corporativo */}
        {showAddForm && (
          <form
            onSubmit={handleAddCustom}
            className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-dw-ink flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-700" />
                Cadastrar Balanço, Dividendo (Data-Com) ou Evento Corporativo
              </h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 rounded hover:bg-slate-100 text-dw-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-dw-ink mb-1">Ticker B3</label>
                <input
                  value={formTicker}
                  onChange={(e) => setFormTicker(e.target.value.toUpperCase())}
                  placeholder="Ex: PETR4"
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs font-bold uppercase text-dw-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-dw-ink mb-1">Tipo</label>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value as typeof formKind)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
                >
                  <option value="Balanço">Balanço / Resultado</option>
                  <option value="Data-Com / Dividendo">Data-Com / Dividendo</option>
                  <option value="Evento Corporativo">Evento Corporativo</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-dw-ink mb-1">Data</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-dw-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-dw-ink mb-1">Impacto</label>
                <select
                  value={formImpact}
                  onChange={(e) => setFormImpact(e.target.value as EventImpact)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-dw-ink"
                >
                  <option value="critico">Crítico</option>
                  <option value="alto">Alto</option>
                  <option value="medio">Médio</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full h-9 rounded-lg bg-[#0F2440] hover:bg-[#1a365d] text-white text-xs font-bold"
                >
                  Salvar no Calendário
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-dw-ink mb-1">
                Observação operacional (opcional)
              </label>
              <input
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder="Ex: Resultado 4T após fechamento — evitar venda descoberta de vol."
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-dw-ink"
              />
            </div>
          </form>
        )}

        {/* Filter & View Controls */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="w-4 h-4 text-blue-700 mr-1" />
              {viewMode === 'list' ? (
                (
                  [
                    { id: 7 as const, label: 'Próximos 7d' },
                    { id: 30 as const, label: 'Próximos 30d' },
                    { id: 90 as const, label: 'Próximos 90d' },
                    { id: 'month' as const, label: 'Mês específico' },
                  ] as const
                ).map((r) => (
                  <button
                    key={String(r.id)}
                    type="button"
                    onClick={() => setRangeDays(r.id)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                      rangeDays === r.id
                        ? 'bg-[#0F2440] text-white border-[#0F2440]'
                        : 'bg-slate-50 text-dw-ink border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {r.label}
                  </button>
                ))
              ) : null}

              {(viewMode === 'month' || rangeDays === 'month') && (
                <div className="inline-flex items-center gap-1 ml-1 rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-0.5">
                  <button
                    type="button"
                    aria-label="Mês anterior"
                    onClick={() => shiftMonth(-1)}
                    className="p-1 hover:bg-white rounded"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-extrabold px-2 min-w-[120px] text-center">
                    {MONTH_NAMES[monthYear.month0]} {monthYear.year}
                  </span>
                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onClick={() => shiftMonth(1)}
                    className="p-1 hover:bg-white rounded"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition ${
                  viewMode === 'list' ? 'bg-[#0F2440] text-white' : 'text-dw-ink'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Linha do Tempo
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition ${
                  viewMode === 'month' ? 'bg-[#0F2440] text-white' : 'text-dw-ink'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Grade Mensal
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70 mr-1">
                Categoria:
              </span>
              {(
                [
                  { id: 'all' as const, label: 'Todas' },
                  { id: 'juros' as const, label: CATEGORY_LABEL.juros },
                  { id: 'vencimento' as const, label: CATEGORY_LABEL.vencimento },
                  { id: 'macro' as const, label: CATEGORY_LABEL.macro },
                  { id: 'corporativo' as const, label: CATEGORY_LABEL.corporativo },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                    catFilter === c.id
                      ? 'bg-[#0F2440] text-white border-[#0F2440]'
                      : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-dw-ink/70 mr-1">
                Impacto:
              </span>
              {(['all', 'critico', 'alto', 'medio'] as const).map((imp) => (
                <button
                  key={imp}
                  type="button"
                  onClick={() => setImpactFilter(imp)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                    impactFilter === imp
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-dw-ink border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {imp === 'all' ? 'Todos' : IMPACT_STYLE[imp].label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Visual Monthly Grid */}
        {viewMode === 'month' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm overflow-x-auto">
            <div className="min-w-[600px] space-y-3">
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-extrabold uppercase text-dw-ink/70">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((iso, idx) => {
                  if (!iso) {
                    return <div key={`empty-${idx}`} className="h-20 rounded-xl bg-slate-50/50" />;
                  }
                  const dayEvs = eventsByDate.get(iso) ?? [];
                  const isToday = iso === todayIso;
                  const isSelected = iso === selectedDayIso;
                  const dayNum = Number(iso.slice(8, 10));

                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedDayIso((prev) => (prev === iso ? null : iso))}
                      className={`h-20 p-2 rounded-xl border text-left flex flex-col justify-between transition ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20'
                          : isToday
                            ? 'border-[#0F2440] bg-slate-50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-extrabold tabular-nums ${
                            isToday ? 'text-blue-700' : 'text-dw-ink'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {isToday && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#0F2440] text-white">
                            Hoje
                          </span>
                        )}
                      </div>

                      <div className="space-y-0.5 overflow-hidden">
                        {dayEvs.slice(0, 2).map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center gap-1 text-[10px] font-bold text-dw-ink truncate"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${(IMPACT_STYLE[ev.impact] ?? IMPACT_STYLE.medio).dot}`} />
                            <span className="truncate">{ev.title}</span>
                          </div>
                        ))}
                        {dayEvs.length > 2 && (
                          <div className="text-[9px] font-bold text-blue-700">
                            +{dayEvs.length - 2} mais
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Events List / Details */}
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-dw-ink/75">
            <span>
              {viewMode === 'month' && selectedDayIso
                ? `Eventos em ${formatIsoBr(selectedDayIso)} (${displayedList.length})`
                : `Exibindo ${displayedList.length} evento(s) no período`}
            </span>
            {viewMode === 'month' && selectedDayIso && (
              <button
                type="button"
                onClick={() => setSelectedDayIso(null)}
                className="text-blue-700 hover:underline font-bold"
              >
                Mostrar mês inteiro
              </button>
            )}
          </div>

          {displayedList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs font-semibold text-dw-ink/70 shadow-sm">
              Nenhum evento encontrado para os filtros selecionados.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {displayedList.map((ev) => {
                const diff = diffDaysIso(todayIso, ev.date);
                const imp = IMPACT_STYLE[ev.impact];
                return (
                  <article
                    key={ev.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-[#0F2440] text-white font-mono text-xs font-extrabold tabular-nums">
                            {weekdayShort(ev.date)}, {formatIsoBr(ev.date)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              diff <= 3 && diff >= 0
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-dw-ink'
                            }`}
                          >
                            {countdownLabel(diff)}
                          </span>
                          {ev.timeBrt && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-dw-ink/75">
                              <Clock className="w-3 h-3" />
                              {ev.timeBrt}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-extrabold text-dw-ink">
                            {ev.region}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${imp.badge}`}>
                            {imp.label}
                          </span>
                          {ev.custom && (
                            <button
                              type="button"
                              aria-label="Remover evento personalizado"
                              onClick={() => removeCustom(ev.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className="text-sm font-extrabold text-dw-ink leading-snug">{ev.title}</h3>

                      <div className="flex flex-wrap gap-1">
                        {ev.affectedSectors.map((sec) => (
                          <span
                            key={sec}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold text-dw-ink/85"
                          >
                            {sec}
                          </span>
                        ))}
                      </div>

                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-dw-ink space-y-1">
                        <div className="font-extrabold text-amber-900 flex items-center gap-1.5 text-[11px]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Impacto em Ações &amp; Opções
                        </div>
                        <p className="leading-relaxed">{ev.optionsEffect}</p>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-50 border-l-2 border-[#0F2440] px-3 py-2 text-xs text-dw-ink/90">
                      <strong className="text-dw-ink">Ação recomendada:</strong> {ev.actionTip}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
