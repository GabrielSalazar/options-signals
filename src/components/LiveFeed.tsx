'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Radar, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSignals } from '@/hooks/useSignals';
import { getBackendUrl } from '@/lib/api';
import SignalCard from '@/components/SignalCard';
import type { Signal } from '@/types/signals';

const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';

function loadCachedScannerSignals(): Signal[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SCANNER_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { results?: Signal[] };
    return Array.isArray(parsed.results) ? parsed.results : [];
  } catch {
    return [];
  }
}

export interface LiveFeedProps {
  externalSignals?: Signal[];
  externalLoading?: boolean;
  externalError?: unknown;
  externalCached?: Signal[];
  onRefresh?: () => void;
}

export default function LiveFeed({
  externalSignals,
  externalLoading,
  externalError,
  externalCached,
  onRefresh,
}: LiveFeedProps = {}) {
  const managedExternally = externalSignals !== undefined || onRefresh !== undefined;
  const hook = useSignals(!managedExternally);

  const [localCached, setLocalCached] = useState<Signal[]>([]);
  useEffect(() => {
    if (externalCached !== undefined) return;
    const timer = setTimeout(() => {
      setLocalCached(loadCachedScannerSignals());
    }, 0);
    return () => clearTimeout(timer);
  }, [externalCached]);

  const signals = managedExternally ? externalSignals : hook.signals;
  const isLoading = managedExternally ? Boolean(externalLoading) : hook.isLoading;
  const isError = managedExternally ? Boolean(externalError) : Boolean(hook.isError);
  const mutate = onRefresh ?? hook.mutate;
  const cachedSignals = externalCached ?? localCached;

  useEffect(() => {
    const baseUrl = getBackendUrl().replace(/\/+$/, '');
    let ev: EventSource | null = null;
    try {
      ev = new EventSource(`${baseUrl}/signals/alerts/stream`);
      ev.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as { ticker?: string; tipo_sinal?: string };
          if (!data?.ticker || !data?.tipo_sinal) return;
          toast.success(`Novo Sinal de ${data.tipo_sinal}: ${data.ticker}`, {
            duration: 5000,
            style: {
              background: '#FFFFFF',
              color: '#111218',
              border: '1px solid #E2E8F0',
            },
          });
          mutate();
        } catch {
          // ignore malformed SSE payloads
        }
      };
      ev.onerror = () => {
        ev?.close();
      };
    } catch {
      // ignore SSE connection failures silently
    }

    return () => ev?.close();
  }, [mutate]);

  const liveList = signals && signals.length > 0 ? signals : [];
  const displaySignals = liveList.length > 0 ? liveList : cachedSignals;
  const usingCache = liveList.length === 0 && cachedSignals.length > 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            {!isError && !usingCache && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                isError && !usingCache
                  ? 'bg-amber-500'
                  : usingCache
                    ? 'bg-blue-600'
                    : 'bg-emerald-600'
              }`}
            />
          </span>
          <span className="text-xs font-extrabold uppercase tracking-wider text-dw-ink">
            {usingCache ? 'Última Varredura do Scanner' : 'Feed de Sinais B3'}
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-full text-dw-ink/75">
            {usingCache
              ? 'Cache local'
              : isError
                ? 'Sem conexão ao banco'
                : 'Tempo real (Supabase)'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => mutate()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {isLoading && displaySignals.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 bg-slate-100 rounded-xl border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : displaySignals.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displaySignals.slice(0, 6).map((signal, idx) => (
            <SignalCard
              key={`${signal.ticker}-${signal.tipo_sinal}-${signal.ticker_opcao ?? 'est'}-${signal.strike_ref ?? 0}-${idx}`}
              signal={signal}
            />
          ))}
        </div>
      ) : (
        <div className="py-10 px-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 space-y-2.5">
          <Activity className="w-8 h-8 mx-auto text-slate-400" />
          <div className="text-sm font-extrabold text-dw-ink">
            Nenhum sinal recente carregado ainda
          </div>
          <p className="text-xs text-dw-ink/75 max-w-md mx-auto">
            Execute uma varredura no Scanner para mapear oportunidades em tempo real nos ativos da B3.
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition"
            >
              <Radar className="w-3.5 h-3.5" />
              Executar Scanner
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
