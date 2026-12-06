import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchScan } from '@/lib/api';
import { ALL_B3_TICKERS } from '@/lib/tickers';
import type { Signal } from '@/types/signals';
import ScannerPage from './page';

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchScan: vi.fn(),
  getBackendUrl: () => 'http://backend.test',
}));

// Renderiza a página inteira (filtros, cards, inspetor); sob carga o padrão de 5s é apertado.
vi.setConfig({ testTimeout: 20000 });

const SCANNER_CACHE_KEY = 'options_signals_scanner_cache_v2';
const TOTAL = ALL_B3_TICKERS.length;

// EventSource controlável: o teste decide quando chegam mensagens e quando a conexão cai.
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  closed = false;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }

  emit(payload: unknown) {
    act(() => this.onmessage?.({ data: JSON.stringify(payload) }));
  }

  fail() {
    act(() => this.onerror?.());
  }
}

const makeSignal = (overrides: Partial<Signal> = {}): Signal => ({
  ticker: 'PETR4',
  nome: 'Petrobras PN',
  tipo_sinal: 'CALL',
  direcao: 'COMPRA DE CALL',
  preco_acao: 38.5,
  ticker_opcao: 'PETRL390W2',
  moneyness: 'OTM',
  strike_ref: 39.0,
  dist_otm_pct: 2,
  hv_20d: 32.1,
  dte: 4,
  mes_venc: 12,
  ano_venc: 2026,
  vencimento_data: '2026-12-11',
  tipo_vencimento: 'SEMANAL',
  codigo_semana: 'W2',
  premio_est: 0.45,
  preco_tela: 0.45,
  entrada_min: 0.43,
  entrada_max: 0.47,
  alvo1: 0.56,
  alvo2: 1.12,
  alvo_final: 2.25,
  stop: 0.26,
  rr_alvo1: 0.6,
  rr_alvo2: 3.5,
  rr_final: 9.0,
  score: 8,
  stoch_k: 25,
  rsi: 45,
  vol_ratio: 1.6,
  gatilhos: ['Rompimento Donchian 20D'],
  greeks: { delta: 0.32, gamma: 0.05, theta: -0.04, vega: 0.03, rho: 0.01, prob_profit: 0.34 },
  ...overrides,
});

const progresso = (completed: number, signals: Signal[] = []) => ({
  type: 'progress',
  completed,
  total: TOTAL,
  ticker: 'PETR4',
  signals,
});

const ultimoStream = () => FakeEventSource.instances[FakeEventSource.instances.length - 1];

async function renderizarOnline() {
  render(<ScannerPage />);
  await screen.findByText('Market data online');
}

const clicarExecutarScan = () =>
  fireEvent.click(screen.getByRole('button', { name: /Executar scan/ }));

const campoTicker = () => screen.getByLabelText('Ticker para escanear');

describe('ScannerPage — scan em lote (SSE)', () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    vi.mocked(fetchScan).mockReset();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scan completo (progress + done) mostra os resultados sem o aviso de interrupção', async () => {
    await renderizarOnline();
    clicarExecutarScan();

    const stream = ultimoStream();
    expect(stream.url).toContain('http://backend.test/signals/scan/stream');
    stream.emit(progresso(5, [makeSignal()]));
    stream.emit({ type: 'done' });

    expect(await screen.findByText('Oportunidades encontradas')).toBeInTheDocument();
    expect(screen.queryByText(/Scan interrompido/)).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(SCANNER_CACHE_KEY)).not.toBeNull();
  });

  it('conexão cai com resultados parciais: mostra o aviso "X de N" e não grava cache', async () => {
    await renderizarOnline();
    clicarExecutarScan();

    const stream = ultimoStream();
    stream.emit(progresso(37, [makeSignal()]));
    stream.fail();

    expect(
      await screen.findByText(`Scan interrompido em 37 de ${TOTAL} ativos — os resultados abaixo são parciais.`)
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Oportunidades encontradas')).toBeInTheDocument();
    expect(stream.closed).toBe(true);
    expect(window.sessionStorage.getItem(SCANNER_CACHE_KEY)).toBeNull();
  });

  it('conexão cai sem nenhum resultado: mostra o erro padrão e nenhum aviso de interrupção', async () => {
    await renderizarOnline();
    clicarExecutarScan();

    ultimoStream().fail();

    expect(await screen.findByText('Erro na conexão com o backend. Tente novamente.')).toBeInTheDocument();
    expect(screen.queryByText(/Scan interrompido/)).not.toBeInTheDocument();
  });

  it('"Tentar novamente" abre um novo stream completo e limpa o aviso', async () => {
    await renderizarOnline();
    clicarExecutarScan();
    ultimoStream().emit(progresso(10, [makeSignal()]));
    ultimoStream().fail();
    await screen.findByText(/Scan interrompido em 10 de/);

    // Mesmo com um ticker digitado depois, o retry refaz o scan em lote.
    fireEvent.change(campoTicker(), { target: { value: 'vale3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(FakeEventSource.instances).toHaveLength(2);
    expect(FakeEventSource.instances[1].closed).toBe(false);
    expect(screen.queryByText(/Scan interrompido/)).not.toBeInTheDocument();
    expect(campoTicker()).toHaveValue('');
    expect(fetchScan).not.toHaveBeenCalled();
  });

  it('esconde a data da última execução antiga quando o scan é interrompido', async () => {
    window.sessionStorage.setItem(
      SCANNER_CACHE_KEY,
      JSON.stringify({
        results: [makeSignal({ ticker: 'VALE3', nome: 'Vale' })],
        searchedTicker: '150 ativos B3',
        savedAt: '2026-01-02T12:34:00.000Z',
      })
    );
    await renderizarOnline();
    expect(screen.getByText(/Última execução:/)).toBeInTheDocument();

    clicarExecutarScan();
    ultimoStream().emit(progresso(20, [makeSignal()]));
    ultimoStream().fail();

    await screen.findByText(/Scan interrompido em 20 de/);
    expect(screen.queryByText(/Última execução:/)).not.toBeInTheDocument();
  });
});

describe('ScannerPage — scan de um único ticker', () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    vi.mocked(fetchScan).mockReset();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['ABC', 'PETR4.SA', 'ABCDEFGHI'])(
    'ticker inválido "%s": mostra a mensagem de validação e não chama a API',
    async (digitado) => {
      await renderizarOnline();
      fireEvent.change(campoTicker(), { target: { value: digitado } });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`Executar ${digitado}`) }));

      expect(
        await screen.findByText('Ticker inválido: use de 4 a 8 letras ou números (ex.: PETR4).')
      ).toBeInTheDocument();
      expect(fetchScan).not.toHaveBeenCalled();
      expect(FakeEventSource.instances).toHaveLength(0);
    }
  );

  it('422 do FastAPI (detail em array) vira texto e não derruba a página', async () => {
    vi.mocked(fetchScan).mockRejectedValue({
      message: 'Request failed with status code 422',
      response: {
        data: {
          detail: [
            { type: 'string_pattern_mismatch', loc: ['path', 'ticker'], msg: 'String should match pattern', input: 'XXXX' },
          ],
        },
      },
    });
    await renderizarOnline();
    fireEvent.change(campoTicker(), { target: { value: 'xxxx' } });
    fireEvent.click(screen.getByRole('button', { name: /Executar XXXX/ }));

    await waitFor(() => expect(fetchScan).toHaveBeenCalledWith('XXXX', { moneyness: 'ALL' }));
    expect(await screen.findByText('ticker: String should match pattern')).toBeInTheDocument();
    expect(campoTicker()).toBeInTheDocument();
  });

  it('ticker válido chama fetchScan com o ticker e exibe os resultados', async () => {
    vi.mocked(fetchScan).mockResolvedValue({ sinais: [makeSignal()] });
    await renderizarOnline();
    fireEvent.change(campoTicker(), { target: { value: 'petr4' } });
    fireEvent.click(screen.getByRole('button', { name: /Executar PETR4/ }));

    expect(await screen.findByText('Oportunidades encontradas')).toBeInTheDocument();
    expect(fetchScan).toHaveBeenCalledWith('PETR4', { moneyness: 'ALL' });
  });
});
