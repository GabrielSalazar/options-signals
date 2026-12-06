import { NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/config';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tickers = searchParams.get('tickers');
    const qs = tickers ? `?tickers=${encodeURIComponent(tickers)}` : '';
    const response = await fetch(`${BACKEND_URL}/market/events${qs}`, {
      signal: AbortSignal.timeout(25000),
      cache: 'no-store',
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      return NextResponse.json(body, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching corporate events:', error);
    return NextResponse.json({ tickers_checked: 0, events: [] }, { status: 200 });
  }
}
