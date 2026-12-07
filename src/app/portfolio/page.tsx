import Link from 'next/link';
import { ArrowRight, Briefcase, Layers, Radar } from 'lucide-react';
import PortfolioDashboard from '@/components/PortfolioDashboard';

export default function PortfolioPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-dw-ink pb-16">
      {/* Institutional Top Bar */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F2440] text-white flex items-center justify-center shadow-sm">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-dw-ink leading-tight">
                Carteira &amp; Gestão de Operações · B3
              </h1>
              <p className="text-[11px] font-medium text-dw-ink/75">
                Acompanhamento das operações montadas, risco consolidado por Gregas, alvos TP/SL e cenários de estresse
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/montagem?tab=build"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2440] text-white text-xs font-bold hover:bg-[#1a365d] transition shadow-sm"
            >
              <Layers className="w-3.5 h-3.5" />
              Nova Operação
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/montagem"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              Abrir Montagem
            </Link>
            <Link
              href="/scanner"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-dw-ink hover:bg-slate-50 transition"
            >
              <Radar className="w-3.5 h-3.5 text-blue-700" />
              Scanner
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-5">
        <PortfolioDashboard />
      </div>
    </div>
  );
}
