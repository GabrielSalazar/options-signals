'use client'

import { FILTROS_PERFIL, FILTRO_LABEL, type FiltroPerfil } from '@/lib/risk-profile'

type Props = {
    valor: FiltroPerfil
    onChange: (valor: FiltroPerfil) => void
}

export default function PerfilSelector({ valor, onChange }: Props) {
    return (
        <div role="group" aria-label="Perfil de risco" className="flex items-center gap-1 rounded-lg border border-dw-rule p-1">
            {FILTROS_PERFIL.map((opcao) => {
                const ativo = opcao === valor
                return (
                    <button
                        key={opcao}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => onChange(opcao)}
                        className="text-xs font-semibold px-3 py-1 rounded-md transition-colors"
                        style={ativo ? { background: 'var(--dw-blue)', color: '#fff' } : { color: 'var(--dw-ink-mid)' }}
                    >
                        {FILTRO_LABEL[opcao]}
                    </button>
                )
            })}
        </div>
    )
}
