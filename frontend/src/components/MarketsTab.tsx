import { useMemo, useState } from 'react';
import { cleanText, formatCompactCurrency, formatPercent, formatPrice } from '../api';
import type { StockItem } from '../types';

interface MarketsTabProps {
  stocks: StockItem[];
  selectedStock: StockItem | null;
  onSelectStock: (stock: StockItem | null) => void;
}

type SortKey = 'market_cap' | 'change_percent' | 'volume' | 'symbol';

export function MarketsTab({ stocks, selectedStock, onSelectStock }: MarketsTabProps) {
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('market_cap');
  const [sortDesc, setSortDesc] = useState(true);

  const regions = useMemo(() => {
    const set = new Set<string>();
    stocks.forEach((s) => {
      if (s.region) set.add(s.region);
    });
    return ['All', ...Array.from(set)];
  }, [stocks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stocks
      .filter((s) => (regionFilter === 'All' ? true : s.region === regionFilter))
      .filter(
        (s) =>
          !q ||
          s.symbol.toLowerCase().includes(q) ||
          s.company_name.toLowerCase().includes(q) ||
          s.sector.toLowerCase().includes(q) ||
          s.country.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortKey === 'symbol') {
          return sortDesc
            ? b.symbol.localeCompare(a.symbol)
            : a.symbol.localeCompare(b.symbol);
        }
        const av = Number(a[sortKey] ?? 0);
        const bv = Number(b[sortKey] ?? 0);
        return sortDesc ? bv - av : av - bv;
      });
  }, [stocks, regionFilter, query, sortKey, sortDesc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDesc(!sortDesc);
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return '';
    return sortDesc ? ' DESC' : ' ASC';
  };

  return (
    <div className="border-x border-[#0E0E0E] relative">
      {/* Controls Bar */}
      <div className="p-4 border-b border-[#0E0E0E] bg-[#EAE7E0] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {regions.map((reg) => {
            const active = regionFilter === reg;
            return (
              <button
                key={reg}
                onClick={() => setRegionFilter(reg)}
                className={`px-3 py-1.5 text-[11px] font-mono-num uppercase border border-[#0E0E0E] cursor-pointer transition ${
                  active
                    ? 'bg-[#0E0E0E] text-[#F3F1EC]'
                    : 'bg-[#F3F1EC] text-[#0E0E0E] hover:bg-[#0E0E0E] hover:text-[#F3F1EC]'
                }`}
              >
                {reg}
              </button>
            );
          })}
        </div>
        <div className="w-full lg:w-72">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SEARCH TICKER, COMPANY, SECTOR"
            className="w-full px-3 py-2 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] placeholder:text-[#5C5A54] focus:outline-none focus:bg-white"
          />
        </div>
      </div>

      {/* Equities Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#0E0E0E] text-[11px] font-mono-num uppercase tracking-wider bg-[#EAE7E0] text-[#0E0E0E]">
              <th className="py-3 px-4 border-r border-[#C9C6BE]">
                <button
                  onClick={() => toggleSort('symbol')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  EQUITY{sortIndicator('symbol')}
                </button>
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE]">REGION / SECTOR</th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">PRICE</th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">
                <button
                  onClick={() => toggleSort('change_percent')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  CHANGE{sortIndicator('change_percent')}
                </button>
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] hidden md:table-cell">
                INTRADAY RANGE
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">
                <button
                  onClick={() => toggleSort('market_cap')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  RAW CAP{sortIndicator('market_cap')}
                </button>
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right hidden lg:table-cell">
                FWD P/E
              </th>
              <th className="py-3 px-4">SENTIMENT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0E0E0E] text-xs">
            {filtered.map((stock) => {
              const pos = (stock.change_percent ?? 0) >= 0;
              const low = stock.today_low ?? stock.current_price ?? 0;
              const high = stock.today_high ?? stock.current_price ?? 0;
              const curr = stock.current_price ?? 0;
              const rangePct =
                high > low ? Math.max(0, Math.min(100, ((curr - low) / (high - low)) * 100)) : 50;
              const sent = stock.sentiment.toUpperCase();

              return (
                <tr
                  key={stock.symbol}
                  onClick={() => onSelectStock(stock)}
                  className="hover:bg-[#EAE7E0] transition cursor-pointer"
                >
                  <td className="py-3 px-4 border-r border-[#C9C6BE]">
                    <div className="font-bold font-mono-num text-[#0E0E0E]">{stock.symbol}</div>
                    <div className="text-[11px] text-[#5C5A54] max-w-[190px] truncate">
                      {stock.company_name}
                    </div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE]">
                    <div className="text-[#0E0E0E] font-medium uppercase text-[11px]">
                      {stock.region}
                    </div>
                    <div className="text-[11px] text-[#5C5A54]">{stock.sector}</div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num font-medium">
                    {formatPrice(stock.current_price)}
                  </td>
                  <td
                    className={`py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num font-bold ${
                      pos ? 'text-[#0F7B3F]' : 'text-[#D12C1A]'
                    }`}
                  >
                    {formatPercent(stock.change_percent)}
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] hidden md:table-cell min-w-[160px]">
                    <div className="flex justify-between gap-2 text-[10px] text-[#5C5A54] font-mono-num mb-1.5">
                      <span>{formatPrice(low)}</span>
                      <span>{formatPrice(high)}</span>
                    </div>
                    <div className="h-[2px] bg-[#C9C6BE] relative">
                      <div
                        className="h-3 w-[3px] bg-[#0E0E0E] absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
                        style={{ left: `${rangePct}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num">
                    {formatCompactCurrency(stock.market_cap)}
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num text-[#5C5A54] hidden lg:table-cell">
                    {typeof stock.forward_pe === 'number' ? stock.forward_pe.toFixed(1) : 'NA'}
                  </td>
                  <td className="py-3 px-4 font-mono-num text-[11px]">
                    <span
                      className={`px-2 py-0.5 border font-semibold ${
                        sent === 'POSITIVE'
                          ? 'border-[#0F7B3F] text-[#0F7B3F]'
                          : sent === 'NEGATIVE'
                          ? 'border-[#D12C1A] text-[#D12C1A]'
                          : 'border-[#5C5A54] text-[#5C5A54]'
                      }`}
                    >
                      {sent}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length === 0 && (
        <div className="py-12 text-center text-xs font-mono-num uppercase text-[#5C5A54]">
          NO EQUITIES MATCH YOUR CURRENT FILTER.
        </div>
      )}

      {/* Stock Deep-Dive Sheet */}
      {selectedStock && (
        <div
          className="fixed inset-0 z-50 bg-[#0E0E0E]/60 flex justify-end"
          onClick={() => onSelectStock(null)}
        >
          <div
            className="w-full max-w-lg bg-[#F3F1EC] border-l-2 border-[#0E0E0E] h-full overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#0E0E0E]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-2xl font-bold font-mono-num text-[#0E0E0E]">
                    {selectedStock.symbol}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-mono-num uppercase border border-[#0E0E0E]">
                    {selectedStock.region}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-mono-num uppercase bg-[#0E0E0E] text-[#F3F1EC]">
                    {selectedStock.sentiment}
                  </span>
                </div>
                <p className="text-xs text-[#5C5A54] mt-1 uppercase font-mono-num">
                  {selectedStock.company_name}
                </p>
              </div>
              <button
                onClick={() => onSelectStock(null)}
                className="brutalist-btn px-3 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer"
              >
                CLOSE
              </button>
            </div>

            <div className="grid grid-cols-2 border border-[#0E0E0E]">
              <div className="p-4 border-r border-[#0E0E0E]">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  CURRENT PRICE
                </div>
                <div className="text-2xl font-bold font-mono-num mt-1">
                  {formatPrice(selectedStock.current_price)}
                </div>
                <div
                  className={`text-xs font-mono-num mt-1 font-semibold ${
                    (selectedStock.change_percent ?? 0) >= 0
                      ? 'text-[#0F7B3F]'
                      : 'text-[#D12C1A]'
                  }`}
                >
                  {formatPercent(selectedStock.change_percent)} VS PREV CLOSE
                </div>
              </div>
              <div className="p-4">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  MARKET CAP
                </div>
                <div className="text-2xl font-bold font-mono-num mt-1">
                  {formatCompactCurrency(selectedStock.market_cap)}
                </div>
                <div className="text-xs font-mono-num text-[#5C5A54] mt-1 uppercase">
                  {selectedStock.sector}
                </div>
              </div>
            </div>

            <div className="border border-[#0E0E0E]">
              <div className="px-4 py-2 border-b border-[#0E0E0E] bg-[#EAE7E0] text-[11px] font-mono-num font-semibold uppercase">
                FUNDAMENTALS AND EARNINGS
              </div>
              <div className="divide-y divide-[#C9C6BE] text-xs font-mono-num">
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">LAST REPORTED EPS</span>
                  <span>{selectedStock.last_reported_eps ?? 'NA'}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">ESTIMATED EPS</span>
                  <span>{selectedStock.estimated_eps ?? 'NA'}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">TRAILING / FWD P/E</span>
                  <span>
                    {typeof selectedStock.pe_ratio === 'number'
                      ? selectedStock.pe_ratio.toFixed(1)
                      : 'NA'}{' '}
                    /{' '}
                    {typeof selectedStock.forward_pe === 'number'
                      ? selectedStock.forward_pe.toFixed(1)
                      : 'NA'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">EARNINGS GROWTH</span>
                  <span>
                    {typeof selectedStock.earnings_growth === 'number'
                      ? formatPercent(selectedStock.earnings_growth * 100)
                      : 'NA'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">REVENUE GROWTH</span>
                  <span>
                    {typeof selectedStock.revenue_growth === 'number'
                      ? formatPercent(selectedStock.revenue_growth * 100)
                      : 'NA'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">PROFIT MARGINS</span>
                  <span>
                    {typeof selectedStock.profit_margins === 'number'
                      ? `${(selectedStock.profit_margins * 100).toFixed(1)}%`
                      : 'NA'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-[#5C5A54]">SCRAPER SIGNAL</span>
                  <span>{cleanText(selectedStock.recommendation)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-mono-num font-semibold uppercase tracking-wider">
                SCRAPED ARTICLES ({selectedStock.articles.length})
              </div>
              {selectedStock.articles.length === 0 ? (
                <div className="border border-[#0E0E0E] p-4 text-xs font-mono-num text-[#5C5A54]">
                  NO SCRAPED ARTICLES MATCHED THIS TICKER IN LATEST SENTIMENT RUN.
                </div>
              ) : (
                selectedStock.articles.map((art, i) => (
                  <a
                    key={i}
                    href={art.link}
                    target="_blank"
                    rel="noreferrer"
                    className="block border border-[#0E0E0E] p-3.5 hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition space-y-2 group"
                  >
                    <div className="text-xs font-medium leading-snug">{art.title}</div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num uppercase opacity-75">
                      <span>
                        {art.source || 'NEWS'} / HEADLINE {(art.headline_sentiment ?? 'NEUTRAL').toUpperCase()}
                      </span>
                      <span>OPEN SOURCE</span>
                    </div>
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
