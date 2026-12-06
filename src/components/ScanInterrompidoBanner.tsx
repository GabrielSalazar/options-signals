import { AlertTriangle, RefreshCw } from 'lucide-react';

type Props = {
  concluidos: number;
  total: number;
  onRetry: () => void;
};

// Aviso exibido quando o stream SSE do scan em lote cai no meio: sem ele, os
// ativos que não chegaram a ser analisados parecem "sem oportunidade".
export default function ScanInterrompidoBanner({ concluidos, total, onRetry }: Props) {
  return (
    <div
      role="alert"
      className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-center gap-3 text-amber-900"
    >
      <AlertTriangle className="w-5 h-5 shrink-0 text-amber-700" aria-hidden="true" />
      <p className="flex-1 min-w-0 text-sm font-semibold">
        Scan interrompido em {concluidos} de {total} ativos — os resultados abaixo são parciais.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold transition-colors"
      >
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        Tentar novamente
      </button>
    </div>
  );
}
