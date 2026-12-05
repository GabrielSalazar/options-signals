'use client'

import type { Moneyness } from '@/types/signals'

export type FiltroMoneyness = Moneyness | 'TODAS'

export const MONEYNESS_OPCOES: readonly {
    valor: FiltroMoneyness
    label: string
    detalhe: string
}[] = [
    { valor: 'TODAS', label: 'Todas', detalhe: 'Mostrar todas as séries (ITM, ATM e OTM)' },
    { valor: 'ITM', label: 'ITM', detalhe: 'Dentro do dinheiro · Δ ~0,72 · stop -20%' },
    { valor: 'ATM', label: 'ATM', detalhe: 'No dinheiro · Δ ~0,50 · stop -30%' },
    { valor: 'OTM', label: 'OTM', detalhe: 'Fora do dinheiro · Δ ~0,30 · stop -43%' },
]

type Props = {
    valor: FiltroMoneyness
    onChange: (valor: FiltroMoneyness) => void
    disabled?: boolean
}

export default function MoneynessSelector({ valor, onChange, disabled = false }: Props) {
    return (
        <div
            role="group"
            aria-label="Série da opção (moneyness)"
            className="inline-flex items-center gap-1 rounded-lg border border-dw-rule p-1 bg-dw-bg-soft"
        >
            <span className="text-[10px] font-bold uppercase tracking-wider text-dw-ink-muted px-2">
                Série
            </span>
            {MONEYNESS_OPCOES.map((op) => {
                const ativo = op.valor === valor
                return (
                    <button
                        key={op.valor}
                        type="button"
                        disabled={disabled}
                        aria-pressed={ativo}
                        title={op.detalhe}
                        onClick={() => onChange(op.valor)}
                        className="text-xs font-semibold px-2.5 py-1 rounded-md transition-colors disabled:opacity-50"
                        style={
                            ativo
                                ? { background: 'var(--dw-blue)', color: '#fff' }
                                : { color: 'var(--dw-ink-mid)' }
                        }
                    >
                        {op.label}
                    </button>
                )
            })}
        </div>
    )
}
