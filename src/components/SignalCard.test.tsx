import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import SignalCard from './SignalCard';
import { Signal } from '@/types/signals';

const baseSignal: Signal = {
  ticker: 'PETR4',
  nome: 'Petrobras PN',
  tipo_sinal: 'CALL',
  direcao: 'alta',
  preco_acao: 38.5,
  ticker_opcao: 'PETRG400',
  strike_ref: 40,
  dist_otm_pct: 4,
  hv_20d: 32.1,
  dte: 15,
  mes_venc: 7,
  ano_venc: 2026,
  premio_est: 0.85,
  preco_tela: null,
  entrada_min: 0.8,
  entrada_max: 0.9,
  alvo1: 1.2,
  alvo2: 1.6,
  alvo_final: 2.0,
  stop: 0.5,
  rr_alvo1: 1.5,
  rr_alvo2: 2.5,
  rr_final: 3.0,
  score: 7.5,
  stoch_k: 25.3,
  rsi: 42.1,
  vol_ratio: 1.8,
  gatilhos: ['Stoch cruzou para cima'],
};

describe('SignalCard — Matriz v2 (executabilidade, classe, evento)', () => {
  it('não renderiza seção Executabilidade nem badges quando campos v2 ausentes', () => {
    render(<SignalCard signal={baseSignal} />);
    expect(screen.queryByText('Executabilidade')).not.toBeInTheDocument();
    expect(screen.queryByText(/Classe/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Liquidez/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sizing sugerido/)).not.toBeInTheDocument();
  });

  it('exibe OI, bid/ask, spread e VXBR formatados', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          oi: 12500,
          bid: 0.82,
          ask: 0.88,
          spread_pct: 7.3,
          vxbr: 22.4,
        }}
      />
    );
    expect(screen.getByText('Executabilidade')).toBeInTheDocument();
    expect(screen.getByText('fech. anterior')).toBeInTheDocument();
    expect(screen.getByText((12500).toLocaleString('pt-BR'))).toBeInTheDocument();
    expect(screen.getByText('0.82 / 0.88')).toBeInTheDocument();
    expect(screen.getByText('7.3%')).toBeInTheDocument();
    expect(screen.getByText('22.4')).toBeInTheDocument();
  });

  it('mostra "—" para campos de executabilidade nulos (nunca 0/NaN)', () => {
    render(
      <SignalCard
        signal={{ ...baseSignal, oi: null, bid: null, ask: null, spread_pct: null, vxbr: 18.2 }}
      />
    );
    expect(screen.getByText('Executabilidade')).toBeInTheDocument();
    expect(screen.queryByText('NaN')).not.toBeInTheDocument();
    // OI, Bid/Ask e Spread nulos → 3 traços na seção
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('badge de liquidez "bloquear" com motivo em tooltip', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          filtro_liquidez_decisao: 'bloquear',
          filtro_liquidez_motivo: 'OI abaixo do mínimo',
        }}
      />
    );
    const badge = screen.getByText('Liquidez: bloqueado (shadow)');
    expect(badge).toHaveAttribute('title', 'OI abaixo do mínimo');
  });

  it('badge de evento e classe v2 com razões de downgrade', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          evento_label: 'COPOM',
          classe_v2: 'B',
          razoes_downgrade_classe: ['spread alto', 'OI baixo'],
        }}
      />
    );
    expect(screen.getByText(/COPOM/)).toBeInTheDocument();
    const classeBadge = screen.getByText('Classe B');
    expect(classeBadge).toHaveAttribute('title', 'Notas de classe: spread alto; OI baixo');
  });

  it('sizing sugerido e divergência de prêmio > 15% destacada', () => {
    render(
      <SignalCard
        signal={{ ...baseSignal, sizing_sugerido_pct: 2.3, divergencia_premio_pct: 18.7 }}
      />
    );
    expect(screen.getByText(/Sizing sugerido/)).toBeInTheDocument();
    expect(screen.getByText('2.3% do capital')).toBeInTheDocument();
    expect(screen.getByText('18.7%')).toBeInTheDocument();
    expect(screen.getByText(/Divergência de prêmio/)).toHaveClass('font-semibold');
  });

  it('divergência <= 15% não destacada', () => {
    render(<SignalCard signal={{ ...baseSignal, divergencia_premio_pct: 8.0 }} />);
    expect(screen.getByText(/Divergência de prêmio/)).not.toHaveClass('font-semibold');
  });

  it('exibe níveis no ativo quando presentes na mesma ordem Alvo 1 · Alvo 2 · Stop', () => {
    const { container } = render(
      <SignalCard signal={{ ...baseSignal, ativo_entrada: 36.42, ativo_stop: 35.1, ativo_tp1: 37.74, ativo_tp2: 39.06 }} />
    )
    expect(screen.getByText(/Zona de Entrada \(Opção\)/i)).toBeInTheDocument()
    expect(screen.getByText(/Níveis no Ativo/i)).toBeInTheDocument()
    const html = container.innerHTML
    expect(html.indexOf('37.74')).toBeLessThan(html.indexOf('39.06'))
    expect(html.indexOf('39.06')).toBeLessThan(html.indexOf('35.10'))
  })

  it('omite níveis no ativo quando null', () => {
    render(<SignalCard signal={{ ...baseSignal, ativo_stop: null }} />)
    expect(screen.queryByText(/Níveis no ativo/i)).not.toBeInTheDocument()
  })

  it('exibe badge de absorção quando true', () => {
    render(<SignalCard signal={{ ...baseSignal, absorcao: true }} />)
    expect(screen.getByText(/Absorção/i)).toBeInTheDocument()
  })

  it('tooltip da classe usa rótulo neutro (não "Downgrade:")', () => {
    render(<SignalCard signal={{ ...baseSignal, classe_v2: 'C', razoes_downgrade_classe: ['candidato a upgrade C→B: fluxo persistente 4d'] }} />)
    const badge = screen.getByText(/Classe C/i)
    expect(badge.getAttribute('title')).toMatch(/Notas de classe:/)
    expect(badge.getAttribute('title')).not.toMatch(/^Downgrade:/)
  })

  it('exibe indicadores de fluxo PUCK (Z-Fluxo, Intensidade, Persistência)', () => {
    render(<SignalCard signal={{ ...baseSignal, cmf_z: 1.8, cmf_norm: 1.5, fluxo_persistencia_dias: 4 }} />)
    expect(screen.getByText(/Z-Fluxo/i)).toBeInTheDocument()
    expect(screen.getByText(/\+1\.8/)).toBeInTheDocument()
    expect(screen.getByText(/Persistência/i)).toBeInTheDocument()
    expect(screen.getByText(/4d/)).toBeInTheDocument()
  })

  it('omite o bloco de fluxo PUCK quando todos os campos são null', () => {
    render(<SignalCard signal={{ ...baseSignal, cmf_z: null, cmf_norm: null, fluxo_persistencia_dias: null }} />)
    expect(screen.queryByText(/Z-Fluxo/i)).not.toBeInTheDocument()
  })

  it('lista gatilhos v2/PUCK ao expandir os detalhes', () => {
    render(<SignalCard signal={{ ...baseSignal, gatilhos_v2: ['📈 Rompimento do HC institucional (z-fluxo 1.8)'] }} />)
    // Colapsado: seção v2 não aparece
    expect(screen.queryByText(/Gatilhos v2 \/ PUCK/i)).not.toBeInTheDocument()
    // Expande
    fireEvent.click(screen.getByText(/Ver Detalhes/i))
    expect(screen.getByText(/Gatilhos v2 \/ PUCK/i)).toBeInTheDocument()
    expect(screen.getByText(/Rompimento do HC institucional/i)).toBeInTheDocument()
  })
});

describe('SignalCard — perfis de risco e liquidez sem dados', () => {
  const comPerfis: Signal = {
    ...baseSignal,
    perfis_risco: {
      CONSERVADOR: { elegivel: false, motivos: ['spread 8.0% acima de 5.0%'], ressalvas: [] },
      MODERADO: { elegivel: true, motivos: [], ressalvas: [] },
      AGRESSIVO: { elegivel: true, motivos: [], ressalvas: [] },
    },
  };

  it('mostra um selo por perfil com ✓ ou ✗', () => {
    render(<SignalCard signal={comPerfis} />);
    expect(screen.getByText('Conservador ✗')).toBeInTheDocument();
    expect(screen.getByText('Moderado ✓')).toBeInTheDocument();
    expect(screen.getByText('Agressivo ✓')).toBeInTheDocument();
  });

  it('explica a reprovação no title do selo', () => {
    render(<SignalCard signal={comPerfis} />);
    expect(screen.getByText('Conservador ✗')).toHaveAttribute(
      'title',
      'Não enquadra: spread 8.0% acima de 5.0%',
    );
  });

  it('não mostra selos de perfil quando o sinal não foi avaliado', () => {
    render(<SignalCard signal={baseSignal} />);
    expect(screen.queryByText(/Conservador/)).not.toBeInTheDocument();
  });

  it('omite selo "Liquidez normal" quando não há dados de OI nem spread', () => {
    render(
      <SignalCard
        signal={{ ...baseSignal, filtro_liquidez_decisao: 'normal', oi: null, spread_pct: null }}
      />
    );
    expect(screen.queryByText('Liquidez normal')).not.toBeInTheDocument();
  });

  it('exibe selo "Liquidez normal" quando há dados de OI ou spread', () => {
    render(
      <SignalCard
        signal={{ ...baseSignal, filtro_liquidez_decisao: 'normal', oi: 12000, spread_pct: 3.5 }}
      />
    );
    expect(screen.getByText('Liquidez normal')).toBeInTheDocument();
  });

  it('exibe selo ITM/ATM, rótulo de strike e stop calibrado por moneyness', () => {
    const { rerender } = render(
      <SignalCard
        signal={{ ...baseSignal, moneyness: 'ITM', dist_otm_pct: -4, stop_pct: -20 }}
      />
    );
    expect(screen.getByText('ITM')).toBeInTheDocument();
    expect(screen.getByText('Strike (4% ITM)')).toBeInTheDocument();
    expect(screen.getByText('-20%')).toBeInTheDocument();

    rerender(
      <SignalCard
        signal={{ ...baseSignal, moneyness: 'ATM', dist_otm_pct: 0, stop_pct: -30 }}
      />
    );
    expect(screen.getByText('ATM')).toBeInTheDocument();
    expect(screen.getByText('Strike (ATM)')).toBeInTheDocument();
    expect(screen.getByText('-30%')).toBeInTheDocument();
  });

  it('exibe badge de volatilidade (Baixíssima, Baixa, Alta, Altíssima) com tooltip', () => {
    const { rerender } = render(<SignalCard signal={{ ...baseSignal, iv_rank: 12, hv_20d: 19.4 }} />);
    const baixissima = screen.getByText('Vol: Baixíssima (19%)');
    expect(baixissima).toBeInTheDocument();
    expect(baixissima.getAttribute('title')).toContain('IV Rank 12');

    rerender(<SignalCard signal={{ ...baseSignal, hv_20d: 64.2 }} />);
    const altissima = screen.getByText('Vol: Altíssima (64%)');
    expect(altissima).toBeInTheDocument();
    expect(altissima.getAttribute('title')).toContain('HV 20d 64.2%');
  });

  it('exibe selos anti-ruído (Qualidade, Semanal MTF, Squeeze, Vetos) e Breakeven/EM', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          mtf_tendencia: 'ALTA',
          mtf_alinhado: true,
          squeeze_release: true,
          vetos_v2: [{ id: 'VETO_ADX', modo: 'shadow', motivo: 'ADX 12 lateral' }],
          breakeven_preco: 41.2,
          breakeven_dist_pct: 7.0,
          expected_move_pct: 9.5,
          breakeven_em_sigmas: 0.74,
          qualidade_sinal: {
            nivel: 'MEDIA',
            alertas: ['1 veto(s) técnico(s) em alerta'],
            confirmacoes: ['TTM Squeeze disparado'],
            sem_vetos: false,
          },
        }}
      />
    );
    expect(screen.getByText('Atenção (1)')).toBeInTheDocument();
    expect(screen.getByText('Semanal ✓')).toBeInTheDocument();
    expect(screen.getByText('⚡ Squeeze')).toBeInTheDocument();
    expect(screen.getByText('⚠ 1 veto')).toHaveAttribute('title', 'Vetos técnicos: ADX 12 lateral');
    expect(screen.getByText(/R\$ 41\.20/)).toBeInTheDocument();
    expect(screen.getByText(/EM ±9\.5% · 0\.7σ/)).toBeInTheDocument();
  });

  it('exibe setup operacional, prêmio % da ação, plano de gestão e alerta de rolagem', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          setup_operacional: 'REVERSAO_EXAUSTAO',
          setup_operacional_label: 'Reversão de Exaustão',
          premio_pct_spot: 9.5,
          plano_gestao: 'Parcial 25–50% no Alvo 1 · Escada 75% → 50% · Rolar se DTE < 12',
          alerta_rolagem: true,
        }}
      />
    );
    expect(screen.getByText('Reversão de Exaustão')).toBeInTheDocument();
    expect(screen.getByText('9.5%')).toBeInTheDocument();
    expect(screen.getByText(/Escada 75% → 50%/)).toBeInTheDocument();
    expect(screen.getByText(/Rolar \(DTE < 12\)/)).toBeInTheDocument();
  });

  it('exibe badge RS vs IBOV e ROC 10d nos detalhes expandidos', () => {
    render(
      <SignalCard
        signal={{
          ...baseSignal,
          rs_ibov_20d: 6.4,
          rs_ibov_alinhado: true,
          roc_10: 8.2,
          ker: 0.61,
          chop: 35.4,
          atr_stretch: 1.2,
          greeks: { delta: 0.42, gamma: 0.05, theta: -0.04, vega: 0.03, rho: 0.01, prob_profit: 0.38 },
        }}
      />
    );
    const rsBadge = screen.getByText('RS +6.4% IBOV');
    expect(rsBadge).toBeInTheDocument();
    expect(rsBadge.getAttribute('title')).toContain('a favor do sinal');

    fireEvent.click(screen.getByText(/Ver Detalhes/i));
    expect(screen.getByText('ROC 10d')).toBeInTheDocument();
    expect(screen.getByText('+8.2%')).toBeInTheDocument();
  });

  it('exibe selo de vencimento Semanal e Mensal com data formatada', () => {
    const { rerender } = render(
      <SignalCard
        signal={{
          ...baseSignal,
          vencimento_data: '2026-12-11',
          tipo_vencimento: 'SEMANAL',
          codigo_semana: 'W2',
          dte: 4,
        }}
      />
    );
    expect(screen.getByText('Semanal W2 · 11/Dez')).toBeInTheDocument();
    expect(screen.getByText('11/Dez')).toBeInTheDocument();

    rerender(
      <SignalCard
        signal={{
          ...baseSignal,
          vencimento_data: '2027-01-15',
          tipo_vencimento: 'MENSAL',
          dte: 25,
        }}
      />
    );
    expect(screen.getByText('Mensal · 15/Jan')).toBeInTheDocument();
    expect(screen.getByText('15/Jan')).toBeInTheDocument();
  });

  it('exibe mini-tabela comparativa quando há 2+ séries e oculta quando filtrada para 1 série', () => {
    const comparativo = [
      { moneyness: 'ITM' as const, ticker_opcao: 'BOVAX171W2', strike_ref: 171, premio: 3.86, cotacao_real: true, delta: -0.73, stop_pct: -20 },
      { moneyness: 'ATM' as const, ticker_opcao: 'BOVAX168W2', strike_ref: 168, premio: 2.15, cotacao_real: true, delta: -0.5, stop_pct: -30 },
      { moneyness: 'OTM' as const, ticker_opcao: 'BOVAX165W2', strike_ref: 165, premio: 1.03, cotacao_real: true, delta: -0.29, stop_pct: -43 },
    ];
    const bovaSignal: Signal = {
      ...baseSignal,
      ticker: 'BOVA11',
      tipo_sinal: 'PUT',
      moneyness: 'OTM',
      ticker_opcao: 'BOVAX165W2',
      vencimento_data: '2026-12-11',
      tipo_vencimento: 'SEMANAL',
      codigo_semana: 'W2',
      series_comparativo: comparativo,
    };

    const { rerender } = render(<SignalCard signal={bovaSignal} seriesComparativo={comparativo} />);
    expect(screen.getByText('Séries no mesmo vencimento')).toBeInTheDocument();
    expect(screen.getByText('BOVAX171W2')).toBeInTheDocument();
    expect(screen.getByText('BOVAX168W2')).toBeInTheDocument();
    expect(screen.getAllByText('BOVAX165W2').length).toBeGreaterThanOrEqual(2);

    // Quando os filtros deixam apenas 1 série visível, oculta a mini-tabela e mantém apenas o selo SÉRIE BOVAX165W2
    rerender(<SignalCard signal={bovaSignal} seriesComparativo={[comparativo[2]]} />);
    expect(screen.queryByText('Séries no mesmo vencimento')).not.toBeInTheDocument();
    expect(screen.getByText('BOVAX165W2')).toBeInTheDocument();
  });
});
