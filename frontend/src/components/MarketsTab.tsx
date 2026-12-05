import { useEffect, useMemo, useState } from 'react';
import { api, cleanText, formatCompactCurrency, formatPercent, formatPrice } from '../api';
import type { DebateResult, HoldingEntry, StockItem } from '../types';

interface MarketsTabProps {
  stocks: StockItem[];
  selectedStock: StockItem | null;
  onSelectStock: (stock: StockItem | null) => void;
  onHoldingsChanged: () => Promise<void>;
}

type SortKey = 'position_value_usd' | 'market_cap_usd' | 'change_percent' | 'symbol';

export function MarketsTab({
  stocks,
  selectedStock,
  onSelectStock,
  onHoldingsChanged,
}: MarketsTabProps) {
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('position_value_usd');
  const [sortDesc, setSortDesc] = useState(true);

  // Holdings Editor State
  const [showEditor, setShowEditor] = useState(false);
  const [holdingsMap, setHoldingsMap] = useState<Record<string, HoldingEntry>>({});
  const [formSymbol, setFormSymbol] = useState('');
  const [formShares, setFormShares] = useState('100');
  const [formAvgCost, setFormAvgCost] = useState('100');
  const [formRegion, setFormRegion] = useState('East Asia');
  const [formCountry, setFormCountry] = useState('Taiwan');
  const [formSector, setFormSector] = useState('Technology');
  const [savingHolding, setSavingHolding] = useState(false);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [debate, setDebate] = useState<DebateResult | null>(null);
  const [debateLoading, setDebateLoading] = useState(false);

  useEffect(() => {
    setDebate(null);
  }, [selectedStock?.symbol]);

  const handleRunDebate = async (symbol: string) => {
    setDebateLoading(true);
    try {
      const res = await api.debateStock(symbol);
      setDebate(res);
    } finally {
      setDebateLoading(false);
    }
  };

  useEffect(() => {
    if (!showEditor) return;
    api.getHoldings().then((res) => setHoldingsMap(res.holdings)).catch(() => {});
  }, [showEditor]);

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
        const getVal = (item: StockItem) => {
          if (sortKey === 'market_cap_usd') return Number(item.market_cap_usd ?? item.market_cap ?? 0);
          return Number(item[sortKey] ?? 0);
        };
        return sortDesc ? getVal(b) - getVal(a) : getVal(a) - getVal(b);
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

  const handleSaveHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSymbol.trim()) return;
    setSavingHolding(true);
    setEditorNotice(null);
    try {
      const res = await api.saveHolding({
        symbol: formSymbol.trim().toUpperCase(),
        shares: Number(formShares) || 0,
        avg_cost: Number(formAvgCost) || 0,
        region: formRegion,
        country: formCountry,
        sector: formSector,
      });
      setHoldingsMap(res.holdings);
      setEditorNotice(`SAVED ${formSymbol.trim().toUpperCase()} — RUN QUICK ANALYSIS TO REFRESH PRICES`);
      setFormSymbol('');
      await onHoldingsChanged();
    } catch (err) {
      setEditorNotice(err instanceof Error ? err.message : 'FAILED TO SAVE POSITION');
    } finally {
      setSavingHolding(false);
    }
  };

  const handleDeleteHolding = async (sym: string) => {
    const res = await api.deleteHolding(sym);
    setHoldingsMap(res.holdings);
    setEditorNotice(`REMOVED ${sym}`);
    await onHoldingsChanged();
  };

  const handleResetHoldings = async () => {
    const res = await api.resetHoldings();
    setHoldingsMap(res.holdings);
    setEditorNotice('RESET TO DEFAULT 19 ASIAN TECH HOLDINGS');
    await onHoldingsChanged();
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
        <div className="flex items-center gap-2 flex-wrap">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SEARCH TICKER, COMPANY, SECTOR"
            className="w-full sm:w-64 px-3 py-2 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] placeholder:text-[#5C5A54] focus:outline-none focus:bg-white"
          />
          <button
            onClick={() => setShowEditor(!showEditor)}
            className={`px-3.5 py-2 text-[11px] font-mono-num uppercase border border-[#0E0E0E] cursor-pointer ${
              showEditor ? 'bg-[#0E0E0E] text-[#F3F1EC]' : 'brutalist-btn'
            }`}
          >
            {showEditor ? 'HIDE HOLDINGS EDITOR' : 'EDIT HOLDINGS'}
          </button>
        </div>
      </div>

      {/* Collapsible Holdings Editor */}
      {showEditor && (
        <div className="p-5 border-b border-[#0E0E0E] bg-[#F3F1EC] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold font-mono-num uppercase">
                PORTFOLIO HOLDINGS MANAGER ({Object.keys(holdingsMap).length} POSITIONS)
              </h3>
              <p className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
                ADD, UPDATE, OR REMOVE TICKERS IN AGENTS/HOLDINGS.JSON
              </p>
            </div>
            <button
              onClick={handleResetHoldings}
              className="brutalist-btn px-3 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer"
            >
              RESET DEFAULTS
            </button>
          </div>

          <form
            onSubmit={handleSaveHolding}
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2"
          >
            <input
              value={formSymbol}
              onChange={(e) => setFormSymbol(e.target.value)}
              placeholder="TICKER (E.G. 2330.TW)"
              required
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white uppercase"
            />
            <input
              type="number"
              step="any"
              value={formShares}
              onChange={(e) => setFormShares(e.target.value)}
              placeholder="SHARES"
              required
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white"
            />
            <input
              type="number"
              step="any"
              value={formAvgCost}
              onChange={(e) => setFormAvgCost(e.target.value)}
              placeholder="AVG COST (LOCAL CCY)"
              required
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white"
            />
            <select
              value={formRegion}
              onChange={(e) => setFormRegion(e.target.value)}
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white"
            >
              <option value="East Asia">East Asia</option>
              <option value="South Asia">South Asia</option>
              <option value="Southeast Asia">Southeast Asia</option>
              <option value="Western Asia">Western Asia</option>
            </select>
            <input
              value={formCountry}
              onChange={(e) => setFormCountry(e.target.value)}
              placeholder="COUNTRY"
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white"
            />
            <input
              value={formSector}
              onChange={(e) => setFormSector(e.target.value)}
              placeholder="SECTOR"
              className="px-2.5 py-2 text-xs font-mono-num border border-[#0E0E0E] bg-white"
            />
            <button
              type="submit"
              disabled={savingHolding}
              className="brutalist-btn-solid px-3 py-2 text-xs font-mono-num uppercase cursor-pointer"
            >
              {savingHolding ? 'SAVING' : 'UPSERT'}
            </button>
          </form>

          {editorNotice && (
            <div className="text-[11px] font-mono-num uppercase text-[#0F7B3F]">{editorNotice}</div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {Object.entries(holdingsMap).map(([sym, h]) => (
              <div
                key={sym}
                className="border border-[#0E0E0E] bg-[#EAE7E0] px-2.5 py-1 flex items-center gap-2 text-[11px] font-mono-num"
              >
                <button
                  type="button"
                  onClick={() => {
                    setFormSymbol(sym);
                    setFormShares(String(h.shares));
                    setFormAvgCost(String(h.avg_cost));
                    setFormRegion(h.region);
                    setFormCountry(h.country);
                    setFormSector(h.sector);
                  }}
                  className="font-bold hover:underline cursor-pointer"
                >
                  {sym}
                </button>
                <span className="text-[#5C5A54]">
                  {h.shares} @ {h.avg_cost}
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteHolding(sym)}
                  className="text-[#D12C1A] font-bold hover:underline cursor-pointer"
                >
                  DEL
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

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
              <th className="py-3 px-4 border-r border-[#C9C6BE]">REGION / CCY</th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">PRICE (LOCAL / USD)</th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">
                <button
                  onClick={() => toggleSort('change_percent')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  CHANGE{sortIndicator('change_percent')}
                </button>
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">
                <button
                  onClick={() => toggleSort('position_value_usd')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  POSITION USD{sortIndicator('position_value_usd')}
                </button>
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] hidden md:table-cell">
                INTRADAY RANGE
              </th>
              <th className="py-3 px-4 border-r border-[#C9C6BE] text-right">
                <button
                  onClick={() => toggleSort('market_cap_usd')}
                  className="hover:underline cursor-pointer uppercase"
                >
                  CAP USD{sortIndicator('market_cap_usd')}
                </button>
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
              const pnl = stock.unrealized_pnl_usd ?? 0;

              return (
                <tr
                  key={stock.symbol}
                  onClick={() => onSelectStock(stock)}
                  className="hover:bg-[#EAE7E0] transition cursor-pointer"
                >
                  <td className="py-3 px-4 border-r border-[#C9C6BE]">
                    <div className="font-bold font-mono-num text-[#0E0E0E]">{stock.symbol}</div>
                    <div className="text-[11px] text-[#5C5A54] max-w-[180px] truncate">
                      {stock.company_name}
                    </div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE]">
                    <div className="text-[#0E0E0E] font-medium uppercase text-[11px]">
                      {stock.region}
                    </div>
                    <div className="text-[11px] font-mono-num text-[#5C5A54]">
                      {stock.currency ?? 'USD'} / {stock.sector}
                    </div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num">
                    <div className="font-medium">{formatPrice(stock.current_price)}</div>
                    <div className="text-[10px] text-[#5C5A54]">
                      USD {formatPrice(stock.current_price_usd)}
                    </div>
                  </td>
                  <td
                    className={`py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num font-bold ${
                      pos ? 'text-[#0F7B3F]' : 'text-[#D12C1A]'
                    }`}
                  >
                    {formatPercent(stock.change_percent)}
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] text-right font-mono-num">
                    <div className="font-medium">
                      {formatCompactCurrency(stock.position_value_usd)}
                    </div>
                    <div
                      className={`text-[10px] ${
                        pnl >= 0 ? 'text-[#0F7B3F]' : 'text-[#D12C1A]'
                      }`}
                    >
                      {pnl >= 0 ? '+' : ''}
                      {formatCompactCurrency(pnl)} ({formatPercent(stock.unrealized_pnl_pct)})
                    </div>
                  </td>
                  <td className="py-3 px-4 border-r border-[#C9C6BE] hidden md:table-cell min-w-[140px]">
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
                    {formatCompactCurrency(stock.market_cap_usd ?? stock.market_cap)}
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
                    {selectedStock.currency ?? 'USD'}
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
              <div className="p-4 border-r border-b border-[#0E0E0E]">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  PRICE ({selectedStock.currency ?? 'USD'} / USD)
                </div>
                <div className="text-xl font-bold font-mono-num mt-1">
                  {formatPrice(selectedStock.current_price)}
                </div>
                <div className="text-xs font-mono-num text-[#5C5A54] mt-0.5">
                  USD {formatPrice(selectedStock.current_price_usd)} ({formatPercent(selectedStock.change_percent)})
                </div>
              </div>
              <div className="p-4 border-b border-[#0E0E0E]">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  POSITION VALUE / PNL
                </div>
                <div className="text-xl font-bold font-mono-num mt-1">
                  {formatCompactCurrency(selectedStock.position_value_usd)}
                </div>
                <div
                  className={`text-xs font-mono-num mt-0.5 font-semibold ${
                    (selectedStock.unrealized_pnl_usd ?? 0) >= 0
                      ? 'text-[#0F7B3F]'
                      : 'text-[#D12C1A]'
                  }`}
                >
                  {(selectedStock.unrealized_pnl_usd ?? 0) >= 0 ? '+' : ''}
                  {formatCompactCurrency(selectedStock.unrealized_pnl_usd)} ({formatPercent(selectedStock.unrealized_pnl_pct)})
                </div>
              </div>
              <div className="p-4 border-r border-[#0E0E0E]">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  MARKET CAP USD
                </div>
                <div className="text-base font-bold font-mono-num mt-1">
                  {formatCompactCurrency(selectedStock.market_cap_usd ?? selectedStock.market_cap)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">
                  SHARES / AVG COST
                </div>
                <div className="text-base font-bold font-mono-num mt-1">
                  {selectedStock.shares ?? 0} @ {formatPrice(selectedStock.avg_cost)}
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

            <div className="border border-[#0E0E0E]">
              <div className="px-4 py-2.5 border-b border-[#0E0E0E] bg-[#EAE7E0] flex items-center justify-between">
                <span className="text-[11px] font-mono-num font-semibold uppercase">
                  MULTI-AGENT DEBATE (BULL / BEAR / RISK)
                </span>
                <button
                  onClick={() => handleRunDebate(selectedStock.symbol)}
                  disabled={debateLoading}
                  className="brutalist-btn-solid px-3 py-1 text-[10px] font-mono-num uppercase cursor-pointer disabled:opacity-50"
                >
                  {debateLoading ? 'DEBATING' : 'RUN DEBATE'}
                </button>
              </div>
              {debate ? (
                <div className="p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span className="bg-[#0E0E0E] text-[#F3F1EC] px-2 py-0.5 font-bold">
                      {debate.action} / CONVICTION {debate.conviction_score}/100
                    </span>
                    <span className="text-[#5C5A54] uppercase">{debate.mode}</span>
                  </div>
                  <div className="border-l-2 border-[#0F7B3F] pl-3 space-y-0.5">
                    <div className="text-[10px] font-mono-num font-bold uppercase text-[#0F7B3F]">
                      BULL ANALYST
                    </div>
                    <p className="leading-relaxed text-[#0E0E0E]">{debate.bull_case}</p>
                  </div>
                  <div className="border-l-2 border-[#D12C1A] pl-3 space-y-0.5">
                    <div className="text-[10px] font-mono-num font-bold uppercase text-[#D12C1A]">
                      BEAR ANALYST
                    </div>
                    <p className="leading-relaxed text-[#0E0E0E]">{debate.bear_case}</p>
                  </div>
                  <div className="border-l-2 border-[#0E0E0E] pl-3 space-y-0.5">
                    <div className="text-[10px] font-mono-num font-bold uppercase text-[#0E0E0E]">
                      RISK JUDGE VERDICT
                    </div>
                    <p className="leading-relaxed text-[#0E0E0E]">{debate.risk_verdict}</p>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-[11px] font-mono-num uppercase text-[#5C5A54]">
                  CLICK RUN DEBATE TO SYNTHESIZE BULL, BEAR, AND RISK MANAGER POSITIONS.
                </div>
              )}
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
                        {art.source || 'NEWS'} / HEADLINE{' '}
                        {(art.headline_sentiment ?? 'NEUTRAL').toUpperCase()}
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
