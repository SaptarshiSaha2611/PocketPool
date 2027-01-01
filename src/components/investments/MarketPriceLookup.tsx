import { useState } from 'react';
import { Loader2, RefreshCw, Search, X } from 'lucide-react';
import {
  fetchLiveQuote,
  searchMarketSymbols,
  type MarketAssetType,
  type MarketQuoteResult,
  type MarketSearchResult,
} from '../../lib/marketClient';
import { MAX_AMOUNT } from '../../lib/constants';
import { formatDisplayDate } from '../../lib/accounting';

interface MarketPriceLookupProps {
  assetType: MarketAssetType;
  symbol: string;
  units: string;
  lastMarketPrice: number | null;
  lastPriceUpdatedAt: string;
  priceCurrency: string;
  onChangeSymbol: (val: string) => void;
  onChangeUnits: (val: string) => void;
  onQuoteFetched: (quote: MarketQuoteResult) => void;
  onClearMarketLink: () => void;
}

export function MarketPriceLookup({
  assetType,
  symbol,
  units,
  lastMarketPrice,
  lastPriceUpdatedAt,
  priceCurrency,
  onChangeSymbol,
  onChangeUnits,
  onQuoteFetched,
  onClearMarketLink,
}: MarketPriceLookupProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [fetchingQuote, setFetchingQuote] = useState(false);
  const [results, setResults] = useState<MarketSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const isSip = assetType === 'sip';

  const handleSearch = async () => {
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setStatusError(
        isSip ? 'Type at least 2 characters of the mutual fund name.' : 'Type at least 2 characters to search.'
      );
      return;
    }
    setStatusError(null);
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await searchMarketSymbols(assetType, clean);
      setResults(found);
    } catch (err) {
      setResults([]);
      setStatusError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleFetchQuote = async (targetSymbol?: string) => {
    const sym = (targetSymbol ?? symbol).trim();
    if (!sym) {
      setStatusError(isSip ? 'Search or enter an AMFI scheme code first.' : 'Search or enter a ticker symbol first.');
      return;
    }
    setStatusError(null);
    setFetchingQuote(true);
    try {
      const quote = await fetchLiveQuote(assetType, sym);
      onQuoteFetched(quote);
      setResults([]);
      setHasSearched(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not fetch live price.');
    } finally {
      setFetchingQuote(false);
    }
  };

  const handlePickResult = (item: MarketSearchResult) => {
    onChangeSymbol(item.symbol);
    setSearchQuery('');
    void handleFetchQuote(item.symbol);
  };

  const parsedUnits = units.trim() !== '' && Number.isFinite(Number(units)) ? Number(units) : null;

  return (
    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">
            Live market value <span className="text-slate-400 font-normal">(optional)</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {isSip
              ? 'Link an AMFI mutual fund scheme to pull daily NAV and compute value from your units.'
              : 'Link an NSE (.NS), BSE (.BO), or global stock ticker to fetch prices automatically.'}
          </p>
        </div>
        {(symbol || lastMarketPrice !== null) && (
          <button
            type="button"
            onClick={() => {
              setResults([]);
              setHasSearched(false);
              setStatusError(null);
              onClearMarketLink();
            }}
            aria-label="Clear live market link"
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-md cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Search bar */}
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder={
              isSip ? 'Search fund (e.g., Parag Parikh Flexi Cap)' : 'Search stock (e.g., TCS, Reliance, AAPL)'
            }
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearch()}
          disabled={searching}
          className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DCEEE9] border border-[#0D6E5C]/20 rounded-lg shrink-0 inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
        </button>
      </div>

      {/* Search results */}
      {results.length > 0 && (
        <ul className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {results.map((item) => (
            <li key={`${item.type}:${item.symbol}`}>
              <button
                type="button"
                onClick={() => handlePickResult(item)}
                className="w-full px-3 py-2 text-left hover:bg-[#ECF5F3]/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 truncate">{item.name}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    {item.symbol} · {item.exchange}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#0D6E5C] shrink-0">Use</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasSearched && !searching && results.length === 0 && !statusError && (
        <p className="text-[11px] text-slate-500">
          No matching {isSip ? 'mutual fund schemes' : 'tickers'} found. Try a shorter keyword or enter the{' '}
          {isSip ? 'scheme code' : 'ticker symbol'} directly below.
        </p>
      )}

      {/* Symbol & Units inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="rd-market-symbol" className="block text-[11px] font-medium text-slate-600 mb-1">
            {isSip ? 'AMFI scheme code' : 'Ticker symbol'}
          </label>
          <div className="flex gap-1.5">
            <input
              id="rd-market-symbol"
              type="text"
              value={symbol}
              onChange={(e) => onChangeSymbol(e.target.value)}
              maxLength={32}
              placeholder={isSip ? '122639' : 'TCS.NS'}
              className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleFetchQuote()}
              disabled={fetchingQuote || !symbol.trim()}
              title="Fetch latest price"
              aria-label="Fetch latest price"
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg shrink-0 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingQuote ? 'animate-spin' : ''}`} />
              <span>Fetch</span>
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="rd-market-units" className="block text-[11px] font-medium text-slate-600 mb-1">
            {isSip ? 'Units held' : 'Shares held'}
          </label>
          <input
            id="rd-market-units"
            type="number"
            min="0"
            step="0.0001"
            max={MAX_AMOUNT}
            value={units}
            onChange={(e) => onChangeUnits(e.target.value)}
            placeholder={isSip ? 'e.g., 145.325' : 'e.g., 25'}
            className="w-full px-2.5 py-1.5 text-xs font-mono font-tabular bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
          />
        </div>
      </div>

      {/* Latest fetched quote summary */}
      {lastMarketPrice !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
          <span className="font-mono font-tabular text-slate-700">
            Latest {isSip ? 'NAV' : 'price'}:{' '}
            <strong className="text-slate-900">
              {priceCurrency || 'INR'} {lastMarketPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })}
            </strong>
          </span>
          <span className="text-slate-500">
            {lastPriceUpdatedAt ? `As of ${formatDisplayDate(lastPriceUpdatedAt.slice(0, 10))}` : 'Live quote'}
            {parsedUnits !== null && parsedUnits > 0 ? ' · Auto-updates current value' : ''}
          </span>
        </div>
      )}

      {statusError && (
        <p role="alert" className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
          {statusError}
        </p>
      )}
    </div>
  );
}
