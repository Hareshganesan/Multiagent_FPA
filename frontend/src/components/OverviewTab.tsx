import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cleanText, formatCompactCurrency, formatPercent, api } from '../api';
import type { PortfolioResponse, RebalanceSimulationResult, StockItem } from '../types';

interface OverviewTabProps {
  portfolio: PortfolioResponse;
  onSelectStock: (stock: StockItem) => void;
  onNavigateTab: (tab: 'overview' | 'markets' | 'sentiment' | 'copilot' | 'pipeline') => void;
}

const REGION_PALETTE = ['#0E0E0E', '#D12C1A', '#0F7B3F', '#6B685E', '#A8A49B'];

export function OverviewTab({ portfolio, onSelectStock, onNavigateTab }: OverviewTabProps) {
  const { summary, allocation, risk_metrics, earnings_surprises, stocks } = portfolio;
  const [corrScope, setCorrScope] = useState<'top10' | 'all'>('top10');

  const initialRegionWeights: Record<string, number> = {};
  Object.entries(allocation.by_region ?? {}).forEach(([k, v]) => {
    initialRegionWeights[k] = Number((v.position_percentage ?? v.percentage ?? 25).toFixed(1));
  });

  const [simWeights, setSimWeights] = useState<Record<string, number>>(initialRegionWeights);
  const [simResult, setSimResult] = useState<RebalanceSimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const handleSimulate = async (weightsOverride?: Record<string, number>) => {
    const target = weightsOverride ?? simWeights;
    setSimLoading(true);
    try {
      const res = await api.simulateRebalance(target);
      setSimResult(res);
    } finally {
      setSimLoading(false);
    }
  };

  const hasPortfolioVal = (summary.total_portfolio_value_usd ?? 0) > 0;

  const regionEntries = Object.entries(allocation.by_region ?? {})
    .map(([name, val], idx) => ({
      name: name.toUpperCase(),
      rawName: name,
      percentage: Number((hasPortfolioVal ? (val.position_percentage ?? val.percentage) : val.percentage).toFixed(2)),
      avgChange: Number(val.avg_change.toFixed(2)),
      count: val.count,
      marketCap: val.market_cap,
      positionVal: val.position_value_usd ?? 0,
      color: REGION_PALETTE[idx % REGION_PALETTE.length],
    }))
    .sort((a, b) => b.percentage - a.percentage);

  const sectorEntries = Object.entries(allocation.by_sector ?? {})
    .map(([name, val]) => ({
      name: name.toUpperCase(),
      percentage: Number((hasPortfolioVal ? (val.position_percentage ?? val.percentage) : val.percentage).toFixed(2)),
      count: val.count,
    }))
    .sort((a, b) => b.percentage - a.percentage);

  const sortedByChange = [...stocks]
    .filter((s) => typeof s.change_percent === 'number')
    .sort((a, b) => (b.change_percent ?? 0) - (a.change_percent ?? 0));

  const topGainers = sortedByChange.slice(0, 4);
  const topLosers = [...sortedByChange].reverse().slice(0, 4);

  const beats = summary.earnings_beats ?? earnings_surprises.beats?.length ?? 0;
  const misses = summary.earnings_misses ?? earnings_surprises.misses?.length ?? 0;
  const totalEarnings = beats + misses;
  const beatRate = totalEarnings > 0 ? (beats / totalEarnings) * 100 : 0;

  const pnlUsd = summary.total_unrealized_pnl_usd ?? 0;
  const pnlPct = summary.total_unrealized_pnl_pct ?? 0;
  const annVol = summary.annualized_volatility_pct ?? risk_metrics.annualized_volatility_pct ?? summary.volatility ?? 0;
  const sharpe = summary.sharpe_ratio ?? risk_metrics.sharpe_ratio ?? 0;
  const sortino = summary.sortino_ratio ?? risk_metrics.sortino_ratio ?? 0;
  const signalText = cleanText(summary.recommendation) || 'HOLD';
  const riskLabel = cleanText(summary.concentration_risk ?? risk_metrics.concentration_risk ?? 'MONITORED');

  const equityCurve = risk_metrics.equity_curve ?? [];
  const corrAll = risk_metrics.correlation_matrix;
  const corrIndices = (() => {
    if (!corrAll || !corrAll.symbols.length) return [];
    const allIdx = corrAll.symbols.map((sym, i) => ({ sym, i }));
    if (corrScope === 'all' || allIdx.length <= 10) return allIdx;
    const posLookup = new Map(stocks.map((s) => [s.symbol, s.position_value_usd ?? 0]));
    return [...allIdx]
      .sort((a, b) => (posLookup.get(b.sym) ?? 0) - (posLookup.get(a.sym) ?? 0))
      .slice(0, 10);
  })();

  const corrCellStyle = (val: number, isDiag: boolean) => {
    if (isDiag) return { backgroundColor: '#0E0E0E', color: '#F3F1EC' };
    if (val >= 0.45) return { backgroundColor: 'rgba(15, 123, 63, 0.25)', color: '#0E0E0E' };
    if (val >= 0.2) return { backgroundColor: 'rgba(15, 123, 63, 0.10)', color: '#0E0E0E' };
    if (val <= -0.25) return { backgroundColor: 'rgba(209, 44, 26, 0.22)', color: '#0E0E0E' };
    if (val <= -0.1) return { backgroundColor: 'rgba(209, 44, 26, 0.09)', color: '#0E0E0E' };
    return { backgroundColor: '#F3F1EC', color: '#5C5A54' };
  };

  return (
    <div className="border-x border-[#0E0E0E]">
      {/* Signal Banner */}
      <div className="border-b border-[#0E0E0E] p-5 lg:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[#EAE7E0]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 flex-wrap text-[11px] font-mono-num uppercase tracking-widest">
            <span className="bg-[#0E0E0E] text-[#F3F1EC] px-2 py-0.5 font-medium">
              ANALYSIS SIGNAL
            </span>
            <span className="border border-[#0E0E0E] px-2 py-0.5 text-[#0E0E0E]">
              {riskLabel.toUpperCase()}
            </span>
            <span className="border border-[#0E0E0E] px-2 py-0.5 text-[#0E0E0E]">
              HHI {(summary.hhi_score ?? risk_metrics.hhi_score ?? 0).toFixed(3)}
            </span>
          </div>
          <h2 className="text-xl lg:text-2xl font-bold tracking-tight uppercase text-[#0E0E0E]">
            {signalText}
          </h2>
          <p className="text-xs font-mono-num text-[#4A4842] uppercase">
            PRIMARY EXPOSURE: {summary.top_region ?? 'EAST ASIA'} AT{' '}
            {(summary.top_region_allocation ?? 0).toFixed(1)}% WEIGHT /{' '}
            {risk_metrics.positive_stocks ?? 0} ADVANCING / {risk_metrics.negative_stocks ?? 0}{' '}
            DECLINING
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => onNavigateTab('copilot')}
            className="brutalist-btn-solid px-4 py-2.5 text-xs font-mono-num uppercase tracking-wider cursor-pointer"
          >
            OPEN COPILOT
          </button>
          <button
            onClick={() => onNavigateTab('pipeline')}
            className="brutalist-btn px-4 py-2.5 text-xs font-mono-num uppercase tracking-wider cursor-pointer"
          >
            RUN PIPELINE
          </button>
        </div>
      </div>

      {/* 4-Column Collapsed Metric Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-[#0E0E0E]">
        <div className="p-5 border-b sm:border-b-0 sm:border-r border-[#0E0E0E] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>01 PORTFOLIO VALUE</span>
            <span>{summary.total_stocks ?? stocks.length} EQ</span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0E0E0E]">
            {hasPortfolioVal
              ? formatCompactCurrency(summary.total_portfolio_value_usd)
              : formatCompactCurrency(summary.total_aum)}
          </div>
          <div className="text-[11px] font-mono-num uppercase">
            {hasPortfolioVal ? (
              <span className={pnlUsd >= 0 ? 'text-[#0F7B3F] font-semibold' : 'text-[#D12C1A] font-semibold'}>
                PNL {pnlUsd >= 0 ? '+' : ''}
                {formatCompactCurrency(pnlUsd)} ({formatPercent(pnlPct)})
              </span>
            ) : (
              <span className="text-[#5C5A54]">UNIVERSE CAP</span>
            )}
          </div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>02 ANNUALIZED VOL</span>
            <span>SHARPE {sharpe.toFixed(2)}</span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0E0E0E]">
            {annVol.toFixed(2)}%
          </div>
          <div className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
            SORTINO {sortino.toFixed(2)} / DAY {formatPercent(summary.mean_return ?? 0)}
          </div>
        </div>

        <div className="p-5 border-b sm:border-b-0 sm:border-r border-[#0E0E0E] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>03 EARNINGS BEAT RATE</span>
            <span>
              {beats}B / {misses}M
            </span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0E0E0E]">
            {beatRate.toFixed(1)}%
          </div>
          <div className="h-2 w-full border border-[#0E0E0E] bg-[#F3F1EC]">
            <div
              className="h-full bg-[#0E0E0E]"
              style={{ width: `${Math.min(100, beatRate)}%` }}
            />
          </div>
        </div>

        <div className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>04 UNIVERSE CAP USD</span>
            <span>POS {(summary.sentiment_positive_pct ?? 0).toFixed(0)}%</span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0E0E0E]">
            {formatCompactCurrency(summary.total_market_cap_usd ?? summary.total_aum)}
          </div>
          <div className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
            FX NORMALIZED ACROSS {regionEntries.length} REGIONS
          </div>
        </div>
      </div>

      {/* Equity Curve + Regional Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#0E0E0E]">
        <div className="lg:col-span-7 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E]">
          <div className="flex items-baseline justify-between mb-4">
            <h3 className="text-sm font-bold uppercase tracking-wider">
              {equityCurve.length ? 'PORTFOLIO EQUITY CURVE (BASE 100)' : 'REGIONAL PERFORMANCE (%)'}
            </h3>
            <span className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
              {equityCurve.length ? `${equityCurve.length} TRADING DAYS` : 'AVERAGE DAILY CHANGE'}
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {equityCurve.length ? (
                <LineChart data={equityCurve} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 2" stroke="#C9C6BE" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#5C5A54', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#0E0E0E' }}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: '#5C5A54', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#0E0E0E' }}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0E0E0E',
                      border: '1px solid #0E0E0E',
                      borderRadius: 0,
                      fontSize: '11px',
                      fontFamily: 'IBM Plex Mono',
                      color: '#F3F1EC',
                    }}
                    formatter={(value: unknown) => [Number(value).toFixed(2), 'INDEX']}
                  />
                  <Line
                    type="linear"
                    dataKey="portfolio_index"
                    stroke="#0E0E0E"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                    activeDot={{ r: 3, fill: '#D12C1A', stroke: '#0E0E0E' }}
                  />
                  {simResult && (
                    <Line
                      type="linear"
                      data={simResult.equity_curve}
                      dataKey="simulated_index"
                      stroke="#D12C1A"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </LineChart>
              ) : (
                <BarChart data={regionEntries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 2" stroke="#C9C6BE" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#0E0E0E', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#0E0E0E' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#5C5A54', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#0E0E0E' }}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(14,14,14,0.06)' }}
                    contentStyle={{
                      backgroundColor: '#0E0E0E',
                      border: '1px solid #0E0E0E',
                      borderRadius: 0,
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                      color: '#F3F1EC',
                    }}
                    formatter={(value: unknown) => [`${Number(value).toFixed(2)}%`, 'AVG CHANGE']}
                  />
                  <Bar dataKey="avgChange" radius={0} maxBarSize={52} isAnimationActive={false}>
                    {regionEntries.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.avgChange >= 0 ? '#0F7B3F' : '#D12C1A'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Regional Allocation */}
        <div className="lg:col-span-5 p-5 lg:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-baseline justify-between mb-4">
              <h3 className="text-sm font-bold uppercase tracking-wider">
                REGIONAL PORTFOLIO WEIGHT
              </h3>
              <span className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
                {hasPortfolioVal ? 'HOLDINGS USD' : 'MARKET CAP USD'}
              </span>
            </div>

            <div className="h-8 w-full flex border border-[#0E0E0E] mb-4">
              {regionEntries.map((reg) => (
                <div
                  key={reg.name}
                  style={{ width: `${Math.max(1.5, reg.percentage)}%`, backgroundColor: reg.color }}
                  title={`${reg.name}: ${reg.percentage}%`}
                  className="h-full border-r last:border-r-0 border-[#F3F1EC]"
                />
              ))}
            </div>

            <div className="divide-y divide-[#C9C6BE] border-y border-[#0E0E0E]">
              {regionEntries.map((reg) => (
                <div
                  key={reg.name}
                  className="py-2.5 flex items-center justify-between text-xs font-mono-num"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 shrink-0 border border-[#0E0E0E]"
                      style={{ backgroundColor: reg.color }}
                    />
                    <span className="font-medium text-[#0E0E0E]">{reg.name}</span>
                    <span className="text-[#5C5A54]">({reg.count})</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-[#5C5A54]">
                      {formatCompactCurrency(hasPortfolioVal ? reg.positionVal : reg.marketCap)}
                    </span>
                    <span className="font-semibold text-[#0E0E0E] w-14 text-right">
                      {reg.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Risk Telemetry + Leaders/Laggards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#0E0E0E]">
        <div className="lg:col-span-4 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] space-y-5">
          <h3 className="text-sm font-bold uppercase tracking-wider">
            QUANTITATIVE RISK TELEMETRY
          </h3>

          <div className="grid grid-cols-2 border border-[#0E0E0E]">
            <div className="p-3 border-b border-r border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">DAILY VAR 95%</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.value_at_risk_95, false)}
              </div>
            </div>
            <div className="p-3 border-b border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">DAILY VAR 99%</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.value_at_risk_99, false)}
              </div>
            </div>
            <div className="p-3 border-r border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">HIST MAX DD</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.historical_max_drawdown_pct ?? risk_metrics.max_drawdown, false)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">AVG PAIR CORR</div>
              <div className="text-base font-bold font-mono-num text-[#0E0E0E] mt-1">
                {(risk_metrics.avg_pairwise_correlation ?? risk_metrics.return_correlation ?? 0).toFixed(3)}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
              SECTOR EXPOSURE
            </div>
            {sectorEntries.slice(0, 4).map((sec) => (
              <div key={sec.name} className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono-num">
                  <span className="truncate pr-2 text-[#0E0E0E]">{sec.name}</span>
                  <span className="text-[#5C5A54]">
                    {sec.percentage.toFixed(1)}% ({sec.count})
                  </span>
                </div>
                <div className="h-2 border border-[#0E0E0E] bg-[#F3F1EC]">
                  <div
                    className="h-full bg-[#0E0E0E]"
                    style={{ width: `${Math.max(2, sec.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 p-5 lg:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider">
                SESSION LEADERS AND LAGGARDS
              </h3>
              <p className="text-[11px] font-mono-num text-[#5C5A54] uppercase mt-0.5">
                SELECT ANY ROW FOR FUNDAMENTALS AND SCRAPED NEWS
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('markets')}
              className="brutalist-btn px-3 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer"
            >
              VIEW ALL {stocks.length}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-[#0E0E0E]">
              <div className="px-3 py-2 border-b border-[#0E0E0E] bg-[#EAE7E0] text-[11px] font-mono-num font-semibold uppercase text-[#0F7B3F]">
                TOP PERFORMERS
              </div>
              <div className="divide-y divide-[#C9C6BE]">
                {topGainers.map((stock) => (
                  <button
                    key={stock.symbol}
                    onClick={() => onSelectStock(stock)}
                    className="w-full text-left px-3 py-2.5 flex items-center justify-between hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer group"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-xs font-bold font-mono-num flex items-center gap-2">
                        <span>{stock.symbol}</span>
                        <span className="text-[10px] font-normal opacity-70 uppercase">
                          {stock.region}
                        </span>
                      </div>
                      <div className="text-[11px] opacity-75 truncate">{stock.company_name}</div>
                    </div>
                    <span
                      className={`text-xs font-bold font-mono-num shrink-0 ${
                        (stock.change_percent ?? 0) >= 0
                          ? 'text-[#0F7B3F] group-hover:text-[#F3F1EC]'
                          : 'text-[#D12C1A] group-hover:text-[#F3F1EC]'
                      }`}
                    >
                      {formatPercent(stock.change_percent)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[#0E0E0E]">
              <div className="px-3 py-2 border-b border-[#0E0E0E] bg-[#EAE7E0] text-[11px] font-mono-num font-semibold uppercase text-[#D12C1A]">
                LARGEST DRAWDOWNS
              </div>
              <div className="divide-y divide-[#C9C6BE]">
                {topLosers.map((stock) => (
                  <button
                    key={stock.symbol}
                    onClick={() => onSelectStock(stock)}
                    className="w-full text-left px-3 py-2.5 flex items-center justify-between hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer group"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-xs font-bold font-mono-num flex items-center gap-2">
                        <span>{stock.symbol}</span>
                        <span className="text-[10px] font-normal opacity-70 uppercase">
                          {stock.region}
                        </span>
                      </div>
                      <div className="text-[11px] opacity-75 truncate">{stock.company_name}</div>
                    </div>
                    <span className="text-xs font-bold font-mono-num text-[#D12C1A] group-hover:text-[#F3F1EC] shrink-0">
                      {formatPercent(stock.change_percent)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cross-Stock Correlation Matrix */}
      {corrAll && corrIndices.length > 1 && (
        <div className="p-5 lg:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider">
                CROSS-STOCK RETURN CORRELATION MATRIX
              </h3>
              <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
                ALIGNED DAILY RETURN PEARSON CORRELATION / AVG{' '}
                {(risk_metrics.avg_pairwise_correlation ?? 0).toFixed(3)}
              </p>
            </div>
            {corrAll.symbols.length > 10 && (
              <div className="flex border border-[#0E0E0E] text-[11px] font-mono-num uppercase">
                <button
                  onClick={() => setCorrScope('top10')}
                  className={`px-3 py-1 cursor-pointer ${
                    corrScope === 'top10' ? 'bg-[#0E0E0E] text-[#F3F1EC]' : 'bg-[#F3F1EC]'
                  }`}
                >
                  TOP 10 POSITIONS
                </button>
                <button
                  onClick={() => setCorrScope('all')}
                  className={`px-3 py-1 border-l border-[#0E0E0E] cursor-pointer ${
                    corrScope === 'all' ? 'bg-[#0E0E0E] text-[#F3F1EC]' : 'bg-[#F3F1EC]'
                  }`}
                >
                  ALL {corrAll.symbols.length}
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto border border-[#0E0E0E]">
            <table className="w-full border-collapse text-[10px] font-mono-num">
              <thead>
                <tr className="bg-[#EAE7E0] border-b border-[#0E0E0E]">
                  <th className="p-2 text-left border-r border-[#0E0E0E] sticky left-0 bg-[#EAE7E0]">
                    TICKER
                  </th>
                  {corrIndices.map((col) => (
                    <th key={col.sym} className="p-2 text-center border-r last:border-r-0 border-[#C9C6BE]">
                      {col.sym}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {corrIndices.map((row) => (
                  <tr key={row.sym} className="border-b last:border-b-0 border-[#C9C6BE]">
                    <td className="p-2 font-bold border-r border-[#0E0E0E] bg-[#EAE7E0] sticky left-0">
                      {row.sym}
                    </td>
                    {corrIndices.map((col) => {
                      const val = corrAll.matrix[row.i]?.[col.i] ?? 0;
                      const isDiag = row.i === col.i;
                      return (
                        <td
                          key={`${row.sym}-${col.sym}`}
                          style={corrCellStyle(val, isDiag)}
                          className="p-2 text-center border-r last:border-r-0 border-[#C9C6BE]"
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* What-If Regional Rebalancer */}
      {Object.keys(simWeights).length > 1 && (
        <div className="p-5 lg:p-6 border-t border-[#0E0E0E] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider">
                WHAT-IF REGIONAL REBALANCER
              </h3>
              <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
                SIMULATE HISTORICAL SHARPE, VOLATILITY, DRAWDOWN AND HHI UNDER CUSTOM WEIGHTS
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  const keys = Object.keys(simWeights);
                  const eq: Record<string, number> = {};
                  keys.forEach((k) => {
                    eq[k] = Number((100 / keys.length).toFixed(1));
                  });
                  setSimWeights(eq);
                  handleSimulate(eq);
                }}
                className="brutalist-btn px-3 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer"
              >
                EQUAL WEIGHT
              </button>
              <button
                onClick={() => {
                  setSimWeights(initialRegionWeights);
                  setSimResult(null);
                }}
                className="brutalist-btn px-3 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer"
              >
                RESET
              </button>
              <button
                onClick={() => handleSimulate()}
                disabled={simLoading}
                className="brutalist-btn-solid px-4 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer disabled:opacity-50"
              >
                {simLoading ? 'SIMULATING' : 'SIMULATE'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#0E0E0E]">
            <div className="lg:col-span-5 p-4 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] space-y-3">
              {Object.entries(simWeights).map(([reg, val]) => (
                <div key={reg} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono-num uppercase">
                    <span className="font-semibold">{reg}</span>
                    <span>{val.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={val}
                    onChange={(e) =>
                      setSimWeights((prev) => ({ ...prev, [reg]: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0E0E0E] cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="lg:col-span-7 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono-num">
                <thead>
                  <tr className="bg-[#EAE7E0] border-b border-[#0E0E0E] text-[11px] uppercase">
                    <th className="py-2.5 px-4 border-r border-[#C9C6BE]">METRIC</th>
                    <th className="py-2.5 px-4 border-r border-[#C9C6BE] text-right">CURRENT</th>
                    <th className="py-2.5 px-4 border-r border-[#C9C6BE] text-right">SIMULATED</th>
                    <th className="py-2.5 px-4 text-right">DELTA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C9C6BE]">
                  {[
                    {
                      label: 'ANNUALIZED VOL',
                      curr: annVol,
                      sim: simResult?.annualized_volatility_pct,
                      unit: '%',
                      lowerBetter: true,
                    },
                    {
                      label: 'SHARPE RATIO',
                      curr: sharpe,
                      sim: simResult?.sharpe_ratio,
                      unit: '',
                      lowerBetter: false,
                    },
                    {
                      label: 'SORTINO RATIO',
                      curr: sortino,
                      sim: simResult?.sortino_ratio,
                      unit: '',
                      lowerBetter: false,
                    },
                    {
                      label: 'HIST MAX DRAWDOWN',
                      curr: risk_metrics.historical_max_drawdown_pct ?? risk_metrics.max_drawdown ?? 0,
                      sim: simResult?.historical_max_drawdown_pct,
                      unit: '%',
                      lowerBetter: false,
                    },
                    {
                      label: 'DAILY VAR 95%',
                      curr: risk_metrics.value_at_risk_95 ?? 0,
                      sim: simResult?.value_at_risk_95,
                      unit: '%',
                      lowerBetter: false,
                    },
                    {
                      label: 'HHI CONCENTRATION',
                      curr: summary.hhi_score ?? risk_metrics.hhi_score ?? 0,
                      sim: simResult?.hhi_score,
                      unit: '',
                      lowerBetter: true,
                    },
                  ].map((row) => {
                    const delta = row.sim !== undefined ? row.sim - row.curr : null;
                    const improved =
                      delta !== null && (row.lowerBetter ? delta < 0 : delta > 0);
                    return (
                      <tr key={row.label}>
                        <td className="py-2.5 px-4 border-r border-[#C9C6BE] font-semibold">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#C9C6BE] text-right">
                          {row.curr.toFixed(2)}
                          {row.unit}
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#C9C6BE] text-right font-bold">
                          {row.sim !== undefined ? `${row.sim.toFixed(2)}${row.unit}` : 'NA'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-semibold ${
                            delta === null
                              ? 'text-[#5C5A54]'
                              : improved
                              ? 'text-[#0F7B3F]'
                              : 'text-[#D12C1A]'
                          }`}
                        >
                          {delta !== null
                            ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}${row.unit}`
                            : 'NA'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
