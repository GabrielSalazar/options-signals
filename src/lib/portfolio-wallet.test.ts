import { describe, it, expect } from 'vitest';
import { createSimState, openOperation } from './montagem-state';
import { listExpiries, opToPos, pnlAt } from './montagem-engine';
import {
  applyLiveQuotesToWallet,
  closeOperationAtMarket,
  computeWalletStressMatrix,
  deleteOperationFromWallet,
  evaluateWallet,
  getWalletTickersToSync,
  parseLiveQuote,
  previewCloseOperation,
  renameOperationInWallet,
  updateOperationTrigger,
} from './portfolio-wallet';

describe('portfolio-wallet', () => {
  it('calcula P&L total idêntico ao da Montagem para todas as operações abertas', () => {
    const state = createSimState(Date.UTC(2026, 11, 7)); // 07/12/2026
    const exps = listExpiries(state.simDate, 4);
    openOperation(state, 'ITUB4', 'Bull Call Spread', [
      [1, 'C', 40, 100, exps[0]],
      [-1, 'C', 42, 100, exps[0]],
    ]);

    const wallet = evaluateWallet(state);
    expect(wallet.summary.openCount).toBe(3);
    expect(wallet.summary.closedCount).toBe(0);

    const expectedTotalPnl = state.ops.reduce((acc, op) => {
      const a = state.assets[op.tk];
      return acc + pnlAt(opToPos(op), a, state.cfg, a.spot, state.simDate);
    }, 0);

    expect(wallet.summary.openPnl).toBeCloseTo(expectedTotalPnl, 6);
    expect(wallet.summary.totalPnl).toBeCloseTo(expectedTotalPnl, 6);
    expect(wallet.byTicker.map((t) => t.ticker).sort()).toEqual(['BOVA11', 'ITUB4', 'PETR4']);
    expect(wallet.expiryBuckets.length).toBeGreaterThan(0);
  });

  it('encerra operação a mercado, move para encerradas e registra no histórico', () => {
    const state = createSimState(Date.UTC(2026, 11, 7));
    const targetId = state.ops[0].id;

    const preview = previewCloseOperation(state, targetId);
    expect(preview).not.toBeNull();
    expect(preview!.trades.length).toBeGreaterThan(0);

    const res = closeOperationAtMarket(state, targetId);
    expect(res).not.toBeNull();
    // Estado original não foi mutado
    expect(state.ops[0].status).toBe('open');

    const closedOp = res!.nextState.ops.find((o) => o.id === targetId);
    expect(closedOp?.status).toBe('closed');
    expect(closedOp?.realized).not.toBeNull();

    const walletAfter = evaluateWallet(res!.nextState);
    expect(walletAfter.summary.openCount).toBe(1);
    expect(walletAfter.summary.closedCount).toBe(1);
    expect(walletAfter.summary.realizedPnl).toBeCloseTo(res!.realized, 6);
  });

  it('arma e desarma alvo TP/SL e renomeia/exclui operação com sincronia de eventos', () => {
    const state = createSimState(Date.UTC(2026, 11, 7));
    const targetId = state.ops[1].id;

    const armed = updateOperationTrigger(state, targetId, { tp: 30, sl: 40 });
    expect(armed).not.toBeNull();
    const opArmed = armed!.nextState.ops.find((o) => o.id === targetId);
    expect(opArmed?.trigger).toEqual({ tp: 30, sl: 40 });

    const disarmed = updateOperationTrigger(armed!.nextState, targetId, null);
    expect(disarmed?.nextState.ops.find((o) => o.id === targetId)?.trigger).toBeNull();

    const renamed = renameOperationInWallet(disarmed!.nextState, targetId, 'Condor Dezembro');
    expect(renamed?.ops.find((o) => o.id === targetId)?.name).toBe('Condor Dezembro');
    expect(
      renamed?.events.filter((e) => e.op === targetId).every((e) => e.opName.startsWith('Condor Dezembro'))
    ).toBe(true);

    const deleted = deleteOperationFromWallet(renamed!, targetId);
    expect(deleted?.ops.some((o) => o.id === targetId)).toBe(false);
    expect(deleted?.events.some((e) => e.op === targetId)).toBe(false);
  });

  it('calcula matriz de estresse neutra em (Spot Atual, IV Atual, +0 DU) e soma hedges em ações', () => {
    const state = createSimState(Date.UTC(2026, 11, 7));
    const hedges = [
      { id: 'h1', ticker: 'PETR4', type: 'stock' as const, quantity: -300, S0: state.assets.PETR4.spot },
    ];

    const matrix = computeWalletStressMatrix(state, hedges, 0);
    expect(matrix).toHaveLength(3);
    // Linha central (Spot Atual), coluna central (IV Atual) deve ser exatamente 0
    expect(matrix[1].cells[1].pnl).toBe(0);

    const wallet = evaluateWallet(state, hedges);
    const stockBucket = wallet.expiryBuckets.find((b) => b.key === 'acoes');
    expect(stockBucket?.count).toBe(1);
    expect(stockBucket?.delta).toBe(-300);
  });

  it('aplica cotações reais da B3 na carteira e coleta tickers abertos para sync', () => {
    const state = createSimState(Date.UTC(2026, 11, 7));
    const tickers = getWalletTickersToSync(state, [
      { id: 'h1', ticker: 'VALE3', type: 'stock', quantity: 100, S0: 58 },
    ]);
    expect(tickers.sort()).toEqual(['BOVA11', 'PETR4', 'VALE3']);

    const { nextState, updatedCount } = applyLiveQuotesToWallet(state, {
      PETR4: { spot: 42.5, iv: 0.34, hv: 0.29 },
    });
    expect(updatedCount).toBe(1);
    expect(nextState.assets.PETR4.spot).toBe(42.5);
    expect(nextState.assets.PETR4.iv).toBe(0.34);
  });

  describe('data-base alinhada à data da cotação (A3)', () => {
    const D = (m0: number, d: number) => Date.UTC(2026, m0, d);
    /** Instante em horário de Brasília (UTC−3). */
    const BRT = (m0: number, d: number, h: number) => Date.UTC(2026, m0, d, h + 3);
    const petrQuote = (date: number, closes: Array<[number, number]>) => ({
      PETR4: { spot: 41, iv: 0.3, hv: 0.28, date, closes },
    });

    it('avança a data-base da carteira salva até o pregão da cotação', () => {
      const state = createSimState(D(11, 4)); // 04/12, carteira salva atrasada
      const { nextState } = applyLiveQuotesToWallet(state, {
        PETR4: { spot: 38, iv: 0.3, hv: 0.28, date: D(11, 7) },
      });
      expect(nextState.simDate).toBe(D(11, 7));
    });

    it('nunca avança além de hoje (BRT) mesmo se a cotação vier com data futura', () => {
      const state = createSimState(D(11, 4));
      const { nextState } = applyLiveQuotesToWallet(
        state,
        { BOVA11: { spot: 166, iv: 0.2, hv: 0.18, date: D(11, 8) } },
        BRT(11, 7, 22) // seg 07/12 22h BRT = 08/12 01h UTC
      );
      expect(nextState.simDate).toBe(D(11, 7));
    });

    it('não volta a data quando a simulação está à frente da cotação', () => {
      const state = createSimState(D(11, 10));
      const { nextState } = applyLiveQuotesToWallet(state, {
        PETR4: { spot: 38, iv: 0.3, hv: 0.28, date: D(11, 7) },
      });
      expect(nextState.simDate).toBe(D(11, 10));
    });

    it('liquida vencimento do intervalo pelo fechamento do dia do vencimento, não pelo spot de hoje', () => {
      const state = createSimState(D(11, 14)); // seg 14/12; vencimento de dezembro = sex 18/12
      const op = openOperation(state, 'PETR4', 'Call seca', [[1, 'C', 38, 100, D(11, 18)]]);
      const cashBefore = op.cash;

      const { nextState, toasts } = applyLiveQuotesToWallet(
        state,
        {
          PETR4: {
            spot: 36, // hoje (21/12) a call estaria virando pó
            iv: 0.3,
            hv: 0.28,
            date: D(11, 21),
            closes: [
              [D(11, 17), 39],
              [D(11, 18), 40],
              [D(11, 21), 36],
            ],
          },
        },
        BRT(11, 21, 20)
      );

      const settled = nextState.ops.find((o) => o.id === op.id)!;
      expect(settled.status).toBe('closed');
      expect(settled.cash - cashBefore).toBeCloseTo(100 * (40 - 38), 6);
      expect(toasts.some((t) => t.msg.includes('dentro do dinheiro'))).toBe(true);
      expect(nextState.simDate).toBe(D(11, 21));
      expect(nextState.assets.PETR4.spot).toBe(36);
    });

    it('não liquida no dia do vencimento com o pregão aberto (preço intradiário)', () => {
      const state = createSimState(D(11, 14));
      const op = openOperation(state, 'PETR4', 'Call seca', [[1, 'C', 38, 100, D(11, 18)]]);
      const quote = petrQuote(D(11, 18), [[D(11, 17), 39], [D(11, 18), 41]]);

      const durante = applyLiveQuotesToWallet(state, quote, BRT(11, 18, 11));
      expect(durante.nextState.ops.find((o) => o.id === op.id)!.status).toBe('open');

      const depois = applyLiveQuotesToWallet(state, quote, BRT(11, 18, 19));
      expect(depois.nextState.ops.find((o) => o.id === op.id)!.status).toBe('closed');
    });

    it('não liquida ticker sem cotação nova nem vencimento mais antigo que os fechamentos', () => {
      const state = createSimState(D(10, 2)); // 02/11; vencimentos 20/11 e 18/12
      const vale = openOperation(state, 'VALE3', 'Call seca', [[1, 'C', 58, 100, D(11, 18)]]);
      const petr = openOperation(state, 'PETR4', 'Call seca', [[1, 'C', 38, 100, D(10, 20)]]);

      const { nextState, toasts } = applyLiveQuotesToWallet(
        state,
        petrQuote(D(11, 21), [[D(11, 18), 40], [D(11, 21), 41]]),
        BRT(11, 21, 20)
      );

      expect(nextState.simDate).toBe(D(11, 21));
      expect(nextState.ops.find((o) => o.id === vale.id)!.status).toBe('open');
      expect(nextState.ops.find((o) => o.id === petr.id)!.status).toBe('open');
      expect(toasts.some((t) => t.msg.includes('VALE3') && t.msg.includes('Liquidar vencimentos'))).toBe(true);
    });

    it('interpreta o payload de /api/market/indicators com data e fechamentos', () => {
      expect(
        parseLiveQuote({
          preco_atual: 38.123,
          iv_atm: 0.31,
          hv_20: 0.27,
          data_cotacao: '2026-12-07',
          fechamentos: [['2026-12-04', 37.5], ['2026-12-07', 38.12], ['lixo', 1]],
        })
      ).toEqual({
        spot: 38.12,
        iv: 0.31,
        hv: 0.27,
        date: D(11, 7),
        closes: [
          [D(11, 4), 37.5],
          [D(11, 7), 38.12],
        ],
      });
      expect(parseLiveQuote({ preco_atual: 0 })).toBeNull();
      expect(parseLiveQuote({ preco_atual: 38, iv_atm: null, hv_20: 2 })).toEqual({
        spot: 38,
        iv: 0.25,
        hv: 0.25,
      });
    });
  });
});
