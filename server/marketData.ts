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

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MFAPI_BASE = 'https://api.mfapi.in';
const YAHOO_BASE = 'https://query1.finance.yahoo.com';
const FETCH_TIMEOUT_MS = 8000;
const QUOTE_TTL_MS = 5 * 60 * 1000;
const SEARCH_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MAX_SEARCH_RESULTS = 10;

const SIP_CODE_PATTERN = /^[0-9]{4,10}$/;
const STOCK_SYMBOL_PATTERN = /^[A-Z0-9._^-]{1,24}$/;

const USER_AGENT =
  'Mozilla/5.0 (compatible; PocketPool/1.0; +https://pocketpool.local)';

const searchCache = new Map<string, CacheEntry<MarketSearchResult[]>>();
const quoteCache = new Map<string, CacheEntry<MarketQuoteResult>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number
): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function sanitizeSearchQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[<>\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

export function validateMarketAssetType(raw: unknown): MarketAssetType | null {
  if (raw === 'sip' || raw === 'stock') return raw;
  return null;
}

export function sanitizeMarketSymbol(type: MarketAssetType, raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (type === 'sip') {
    return SIP_CODE_PATTERN.test(trimmed) ? trimmed : null;
  }
  const upper = trimmed.toUpperCase();
  return STOCK_SYMBOL_PATTERN.test(upper) ? upper : null;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function roundPrice(val: number): number {
  return Math.round(val * 10000) / 10000;
}

async function fetchJsonWithTimeout(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Upstream HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchMarketInstruments(
  type: MarketAssetType,
  rawQuery: string
): Promise<MarketSearchResult[]> {
  const query = sanitizeSearchQuery(rawQuery);
  if (query.length < 2) return [];

  const cacheKey = `${type}:${query.toLowerCase()}`;
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

  let results: MarketSearchResult[] = [];

  if (type === 'sip') {
    const url = `${MFAPI_BASE}/mf/search?q=${encodeURIComponent(query)}`;
    const payload = await fetchJsonWithTimeout(url);
    if (Array.isArray(payload)) {
      results = payload
        .slice(0, MAX_SEARCH_RESULTS)
        .map((item): MarketSearchResult | null => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const code = row.schemeCode !== undefined ? String(row.schemeCode).trim() : '';
          const name = clampString(row.schemeName, 140);
          if (!SIP_CODE_PATTERN.test(code) || !name) return null;
          return {
            symbol: code,
            name,
            exchange: 'AMFI',
            type: 'sip',
          };
        })
        .filter((x): x is MarketSearchResult => x !== null);
    }
  } else {
    const url = `${YAHOO_BASE}/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=${MAX_SEARCH_RESULTS}&newsCount=0&enableFuzzyQuery=false`;
    const payload = await fetchJsonWithTimeout(url);
    const quotes =
      payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).quotes)
        ? ((payload as Record<string, unknown>).quotes as unknown[])
        : [];
    results = quotes
      .slice(0, MAX_SEARCH_RESULTS)
      .map((item): MarketSearchResult | null => {
        if (!item || typeof item !== 'object') return null;
        const row = item as Record<string, unknown>;
        const rawSym = typeof row.symbol === 'string' ? row.symbol.trim().toUpperCase() : '';
        if (!STOCK_SYMBOL_PATTERN.test(rawSym)) return null;
        const name =
          clampString(row.longname, 140) ||
          clampString(row.shortname, 140) ||
          rawSym;
        const exchange =
          clampString(row.exchDisp, 32) ||
          clampString(row.exchange, 16) ||
          'Market';
        return {
          symbol: rawSym,
          name,
          exchange,
          type: 'stock',
        };
      })
      .filter((x): x is MarketSearchResult => x !== null);
  }

  setCached(searchCache, cacheKey, results, SEARCH_TTL_MS);
  return results;
}

function normalizeMfDate(rawDate: string): string {
  // MFapi returns dates as DD-MM-YYYY
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(rawDate.trim());
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return clampString(rawDate, 32);
}

export async function fetchMarketQuote(
  type: MarketAssetType,
  rawSymbol: string
): Promise<MarketQuoteResult> {
  const symbol = sanitizeMarketSymbol(type, rawSymbol);
  if (!symbol) {
    throw new Error(
      type === 'sip'
        ? 'Invalid mutual fund scheme code. Expected 4 to 10 digits.'
        : 'Invalid ticker symbol. Use letters, digits, dot, hyphen, or caret (e.g., TCS.NS, AAPL).'
    );
  }

  const cacheKey = `${type}:${symbol}`;
  const cached = getCached(quoteCache, cacheKey);
  if (cached) return cached;

  let quote: MarketQuoteResult;

  if (type === 'sip') {
    const url = `${MFAPI_BASE}/mf/${encodeURIComponent(symbol)}/latest`;
    const payload = await fetchJsonWithTimeout(url);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Unexpected response from AMFI mutual fund feed.');
    }
    const obj = payload as Record<string, unknown>;
    const meta = obj.meta && typeof obj.meta === 'object' ? (obj.meta as Record<string, unknown>) : {};
    const dataArr = Array.isArray(obj.data) ? (obj.data as unknown[]) : [];
    const latest =
      dataArr[0] && typeof dataArr[0] === 'object' ? (dataArr[0] as Record<string, unknown>) : null;
    const rawNav = latest ? Number(latest.nav) : NaN;
    if (!Number.isFinite(rawNav) || rawNav <= 0) {
      throw new Error(`No latest NAV found for scheme code ${symbol}.`);
    }
    const asOf = latest && typeof latest.date === 'string' ? normalizeMfDate(latest.date) : new Date().toISOString().slice(0, 10);
    quote = {
      symbol,
      name: clampString(meta.scheme_name, 140) || `Scheme ${symbol}`,
      price: roundPrice(rawNav),
      currency: 'INR',
      exchange: 'AMFI',
      asOf,
      source: 'mfapi',
      type: 'sip',
    };
  } else {
    const url = `${YAHOO_BASE}/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
    const payload = await fetchJsonWithTimeout(url);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Unexpected response from stock quote feed.');
    }
    const chart = (payload as Record<string, unknown>).chart;
    const resultArr =
      chart && typeof chart === 'object' && Array.isArray((chart as Record<string, unknown>).result)
        ? ((chart as Record<string, unknown>).result as unknown[])
        : [];
    const first =
      resultArr[0] && typeof resultArr[0] === 'object' ? (resultArr[0] as Record<string, unknown>) : null;
    const meta =
      first && first.meta && typeof first.meta === 'object'
        ? (first.meta as Record<string, unknown>)
        : null;
    if (!meta) {
      throw new Error(`No quote found for symbol ${symbol}.`);
    }
    const priceCandidates = [meta.regularMarketPrice, meta.chartPreviousClose, meta.previousClose];
    const validPrice = priceCandidates.find(
      (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0
    );
    if (validPrice === undefined) {
      throw new Error(`No valid price returned for symbol ${symbol}.`);
    }
    const rawTime = typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime : 0;
    const asOf =
      rawTime > 0
        ? new Date(rawTime * 1000).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

    quote = {
      symbol: clampString(meta.symbol, 32).toUpperCase() || symbol,
      name:
        clampString(meta.longName, 140) ||
        clampString(meta.shortName, 140) ||
        symbol,
      price: roundPrice(validPrice),
      currency: clampString(meta.currency, 8).toUpperCase() || 'INR',
      exchange: clampString(meta.fullExchangeName || meta.exchangeName, 32) || 'Market',
      asOf,
      source: 'yahoo',
      type: 'stock',
    };
  }

  setCached(quoteCache, cacheKey, quote, QUOTE_TTL_MS);
  return quote;
}
