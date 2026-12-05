'use client'

import type { Moneyness } from '@/types/signals'

export const MONEYNESS_OPCOES: readonly {
    valor: Moneyness
    label: string
    detalhe: string
}[] = [
    { valor: 'ITM', label: 'ITM', detalhe: 'Dentro do dinheiro · Δ ~0,72 · stop -20%' },
    { valor: 'ATM', label: 'ATM', detalhe: 'No dinheiro · Δ ~0,50 · stop -30%' },
    { valor: 'OTM', label: 'OTM', detalhe: 'Fora do dinheiro · Δ ~0,30 · stop -43%' },
]

type Props = {
    valor: Moneyness
    onChange: (valor: Moneyness) => void
    disabled?: boolean
}

export default function MoneynessSelector({ valor, onChange, disabled = false }: Props) {
    return (
        <div
            role="group"
            aria-label="Série da opção (moneyness)"
            className="inline-flex items-center gap-1 rounded-lg border border-dw-rule p-1 bg-dw-bg-soft"
        >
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
                        className="text-xs font-semibold px-3 py-1.5 rounded-md transition-colors disabled:opacity-50"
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
