import { NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/config';

export async function GET() {
  try {
    const response = await fetch(`${BACKEND_URL}/market`, {
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: 'Dados de mercado indisponíveis', indices: [], acoes: [] },
        { status: response.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const data = await response.json();
    const hasQuotes =
      (Array.isArray(data?.indices) && data.indices.length > 0) ||
      (Array.isArray(data?.acoes) && data.acoes.length > 0);

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': hasQuotes
          ? 'public, s-maxage=60, stale-while-revalidate=120'
          : 'no-store',
      },
    });
  } catch (error) {
    console.error('Error proxying /market:', error);
    return NextResponse.json(
      { error: 'Backend indisponível', indices: [], acoes: [] },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
