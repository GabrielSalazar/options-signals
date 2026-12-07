'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, Clock } from 'lucide-react';
import {
  type EventImpact,
  type MarketCalendarEvent,
  diffDaysIso,
  formatIsoBr,
  generateMarketCalendarEvents,
  todayIsoLocal,
  weekdayShort,
} from '@/lib/calendario-eventos';

const CUSTOM_EVENTS_KEY = 'b3_custom_calendar_events_v1';

interface AutoEventDto {
  id: string;
  date: string;
  ticker: string;
  kind: 'balanco' | 'dividendo';
  title: string;
  impact: EventImpact;
}

const IMPACT_WEIGHT: Record<EventImpact, number> = {
  critico: 0,
  alto: 1,
  medio: 2,
};

const IMPACT_DOT: Record<EventImpact, string> = {
  critico: 'bg-rose-600',
  alto: 'bg-amber-500',
  medio: 'bg-blue-600',
};

const IMPACT_BADGE: Record<EventImpact, string> = {
  critico: 'bg-rose-50 text-rose-800 border-rose-200',
  alto: 'bg-amber-50 text-amber-800 border-amber-200',
  medio: 'bg-blue-50 text-blue-800 border-blue-200',
};

function countdownText(days: number): string {
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  return `Em ${days}d`;
}

function isValidImpact(val: unknown): val is EventImpact {
  return val === 'critico' || val === 'alto' || val === 'medio';
}

function loadCustomSafe(): MarketCalendarEvent[] {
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

export default function DashboardEventsWidget() {
  const [todayIso, setTodayIso] = useState<string>(() => todayIsoLocal());
  const [customEvents, setCustomEvents] = useState<MarketCalendarEvent[]>([]);
  const [autoEvents, setAutoEvents] = useState<MarketCalendarEvent[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTodayIso(todayIsoLocal());
      setCustomEvents(loadCustomSafe());
    }, 0);

    const controller = new AbortController();
    fetch('/api/market/events', { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { events?: AutoEventDto[] } | null) => {
        if (!Array.isArray(data?.events)) return;
        const mapped: MarketCalendarEvent[] = data.events
          .filter((dto) => dto && typeof dto.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dto.date))
          .map((dto) => ({
            id: dto.id,
            date: dto.date,
            title: dto.title,
            category: 'corporativo',
            impact: isValidImpact(dto.impact) ? dto.impact : 'alto',
            region: 'B3',
            ticker: dto.ticker,
            affectedSectors: [dto.ticker],
            optionsEffect:
              dto.kind === 'dividendo'
                ? 'Ajuste de strike na Data-Ex e risco de exercício em Calls ITM.'
                : 'Expansão de IV pré-resultado seguida de IV Crush.',
            actionTip: '',
          }));
        setAutoEvents(mapped);
      })
      .catch(() => {
        // fail-safe: mantém eventos determinísticos B3/Macro
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const upcoming = useMemo(() => {
    const year = Number(todayIso.slice(0, 4)) || 2026;
    const base = generateMarketCalendarEvents([year, year + 1]);
    const merged = [...base, ...autoEvents, ...customEvents]
      .filter((e) => e.date >= todayIso)
      .sort((a, b) => {
        const dCmp = a.date.localeCompare(b.date);
        if (dCmp !== 0) return dCmp;
        const impCmp = (IMPACT_WEIGHT[a.impact] ?? 2) - (IMPACT_WEIGHT[b.impact] ?? 2);
        if (impCmp !== 0) return impCmp;
        return (a.timeBrt ?? '99h').localeCompare(b.timeBrt ?? '99h');
      });
    return merged.slice(0, 6);
  }, [autoEvents, customEvents, todayIso]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#0F2440] text-white flex items-center justify-center">
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-dw-ink">
              Próximos Eventos B3
            </h2>
            <p className="text-[11px] text-dw-ink/70">
              Catalisadores de IV, juros e vencimentos
            </p>
          </div>
        </div>
        <Link
          href="/calendario"
          className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900"
        >
          Ver todos
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {upcoming.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-dw-ink/75">
          Nenhum evento futuro encontrado para o período atual.
        </div>
      ) : (
        <div className="space-y-2">
          {upcoming.map((ev) => {
            const days = diffDaysIso(todayIso, ev.date);
            const dotCls = IMPACT_DOT[ev.impact] ?? IMPACT_DOT.medio;
            const badgeCls = days <= 3 ? IMPACT_BADGE.critico : (IMPACT_BADGE[ev.impact] ?? IMPACT_BADGE.medio);
            return (
              <Link
                key={ev.id}
                href="/calendario"
                className="block rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-white p-2.5 transition space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
                    <span className="font-mono text-[11px] font-extrabold text-dw-ink whitespace-nowrap">
                      {weekdayShort(ev.date)}, {formatIsoBr(ev.date).slice(0, 5)}
                    </span>
                    {ev.timeBrt && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-dw-ink/70 truncate">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        {ev.timeBrt}
                      </span>
                    )}
                  </div>

                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold ${badgeCls}`}
                  >
                    {countdownText(days)}
                  </span>
                </div>

                <div className="text-xs font-extrabold text-dw-ink leading-snug truncate">
                  {ev.title}
                </div>
                <div className="text-[11px] text-dw-ink/75 line-clamp-1">{ev.optionsEffect}</div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
