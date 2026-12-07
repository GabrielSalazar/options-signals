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
});
