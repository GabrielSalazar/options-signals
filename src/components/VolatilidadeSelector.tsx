'use client'

import {
    FILTROS_VOLATILIDADE,
    VOLATILIDADE_LABEL,
    type FiltroVolatilidade,
} from '@/lib/volatility-filter'

type Props = {
    valor: FiltroVolatilidade
    onChange: (valor: FiltroVolatilidade) => void
}

const ACTIVE_STYLE: Record<FiltroVolatilidade, { background: string; color: string }> = {
    TODAS: { background: 'var(--dw-blue)', color: '#fff' },
    BAIXISSIMA: { background: '#0E7490', color: '#fff' },
    BAIXA: { background: 'var(--dw-green)', color: '#fff' },
    ALTA: { background: '#B45309', color: '#fff' },
    ALTISSIMA: { background: 'var(--dw-red)', color: '#fff' },
}

export default function VolatilidadeSelector({ valor, onChange }: Props) {
    return (
        <div
            role="group"
            aria-label="Filtro de volatilidade"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-dw-rule p-1"
        >
            <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink-muted px-2">
                Vol
            </span>
            {FILTROS_VOLATILIDADE.map((opcao) => {
                const ativo = opcao === valor
                return (
                    <button
                        key={opcao}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => onChange(opcao)}
                        className="text-xs font-semibold px-2.5 py-1 rounded-md transition-colors"
                        style={ativo ? ACTIVE_STYLE[opcao] : { color: 'var(--dw-ink-mid)' }}
                    >
                        {VOLATILIDADE_LABEL[opcao]}
                    </button>
                )
            })}
        </div>
    )
}
