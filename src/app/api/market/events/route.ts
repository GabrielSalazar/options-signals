import { NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/config';

const B3_TICKER_RE = /^[A-Z]{4}\d{1,2}$/;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawTickers = searchParams.get('tickers');
    let qs = '';

    if (rawTickers != null && rawTickers.trim() !== '') {
      const cleaned = rawTickers
        .split(',')
        .map((t) => t.trim().toUpperCase())
        .filter((t) => B3_TICKER_RE.test(t))
        .slice(0, 20);

      if (cleaned.length === 0) {
        return NextResponse.json(
          { error: 'Ticker inválido. Use padrão B3 (ex.: PETR4, VALE3).', tickers_checked: 0, events: [] },
          { status: 400, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      qs = `?tickers=${encodeURIComponent(cleaned.join(','))}`;
    }

    const response = await fetch(`${BACKEND_URL}/market/events${qs}`, {
      signal: AbortSignal.timeout(25000),
      cache: 'no-store',
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      return NextResponse.json(body, {
        status: response.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const data = await response.json();
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('Error fetching corporate events:', error);
    return NextResponse.json(
      { error: 'Backend indisponível no momento', tickers_checked: 0, events: [] },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
