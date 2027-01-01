export type MarketAssetType = 'sip' | 'stock';

export interface MarketSearchResult {
  symbol: string;
  name: string;
  exchange: string;
  type: MarketAssetType;
}

export interface MarketQuoteResult {
  symbol: string;
  name: string;
  price: number;
  currency: string;
  exchange: string;
  asOf: string;
  source: 'mfapi' | 'yahoo';
  type: MarketAssetType;
}

export async function searchMarketSymbols(
  type: MarketAssetType,
  query: string
): Promise<MarketSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const params = new URLSearchParams({ type, q: clean });
  const response = await fetch(`/api/market/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  const data = (await response.json().catch(() => ({}))) as {
    results?: MarketSearchResult[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Could not search market symbols.');
  }
  return Array.isArray(data.results) ? data.results : [];
}

export async function fetchLiveQuote(
  type: MarketAssetType,
  symbol: string
): Promise<MarketQuoteResult> {
  const clean = symbol.trim();
  if (!clean) {
    throw new Error(
      type === 'sip'
        ? 'Enter a mutual fund scheme code first.'
        : 'Enter a stock ticker symbol first (e.g., TCS.NS).'
    );
  }
  const params = new URLSearchParams({ type, symbol: clean });
  const response = await fetch(`/api/market/quote?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  const data = (await response.json().catch(() => ({}))) as {
    quote?: MarketQuoteResult;
    error?: string;
  };
  if (!response.ok || !data.quote) {
    throw new Error(data.error || 'Could not fetch live price.');
  }
  return data.quote;
}
