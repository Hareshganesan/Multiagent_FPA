import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cleanText, formatCompactCurrency, formatPercent } from '../api';
import type { PortfolioResponse, StockItem } from '../types';

interface OverviewTabProps {
  portfolio: PortfolioResponse;
  onSelectStock: (stock: StockItem) => void;
  onNavigateTab: (tab: 'overview' | 'markets' | 'sentiment' | 'copilot' | 'pipeline') => void;
}

const REGION_PALETTE = ['#0E0E0E', '#D12C1A', '#0F7B3F', '#6B685E', '#A8A49B'];

export function OverviewTab({ portfolio, onSelectStock, onNavigateTab }: OverviewTabProps) {
  const { summary, allocation, risk_metrics, earnings_surprises, stocks } = portfolio;

  const regionEntries = Object.entries(allocation.by_region ?? {})
    .map(([name, val], idx) => ({
      name: name.toUpperCase(),
      rawName: name,
      percentage: Number(val.percentage.toFixed(2)),
      avgChange: Number(val.avg_change.toFixed(2)),
      count: val.count,
      marketCap: val.market_cap,
      color: REGION_PALETTE[idx % REGION_PALETTE.length],
    }))
    .sort((a, b) => b.percentage - a.percentage);

  const sectorEntries = Object.entries(allocation.by_sector ?? {})
    .map(([name, val]) => ({
      name: name.toUpperCase(),
      percentage: Number(val.percentage.toFixed(2)),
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

  const meanReturn = summary.mean_return ?? risk_metrics.mean_return ?? 0;
  const signalText = cleanText(summary.recommendation) || 'HOLD';
  const riskLabel = cleanText(summary.concentration_risk ?? risk_metrics.concentration_risk ?? 'MONITORED');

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
        <div className="p-5 border-b sm:border-b-0 sm:border-r border-[#0E0E0E] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>01 RAW AGGREGATE CAP</span>
            <span>{summary.total_stocks ?? stocks.length} EQ</span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0E0E0E]">
            {formatCompactCurrency(summary.total_aum)}
          </div>
          <div className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
            LOCAL-CCY SUM ACROSS {regionEntries.length} REGIONS
          </div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>02 MEAN RETURN</span>
            <span>VOL {(summary.volatility ?? 0).toFixed(2)}%</span>
          </div>
          <div
            className={`text-3xl font-bold font-mono-num tracking-tight ${
              meanReturn >= 0 ? 'text-[#0F7B3F]' : 'text-[#D12C1A]'
            }`}
          >
            {formatPercent(meanReturn)}
          </div>
          <div className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
            SHARPE RATIO {(summary.sharpe_ratio ?? 0).toFixed(2)}
          </div>
        </div>

        <div className="p-5 border-b sm:border-b-0 sm:border-r border-[#0E0E0E] flex flex-col justify-between gap-4">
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

        <div className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-[#5C5A54]">
            <span>04 POSITIVE SENTIMENT</span>
            <span>NEWS</span>
          </div>
          <div className="text-3xl font-bold font-mono-num tracking-tight text-[#0F7B3F]">
            {(summary.sentiment_positive_pct ?? 0).toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
            NEGATIVE SHARE {(summary.sentiment_negative_pct ?? 0).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Charts & Capital Weight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#0E0E0E]">
        {/* Regional Performance Bar Chart */}
        <div className="lg:col-span-7 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E]">
          <div className="flex items-baseline justify-between mb-5">
            <h3 className="text-sm font-bold uppercase tracking-wider">
              REGIONAL PERFORMANCE (%)
            </h3>
            <span className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
              AVERAGE DAILY CHANGE
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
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
                <Bar dataKey="avgChange" radius={0} maxBarSize={52}>
                  {regionEntries.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={entry.avgChange >= 0 ? '#0F7B3F' : '#D12C1A'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Brutalist Proportional Allocation Block */}
        <div className="lg:col-span-5 p-5 lg:p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-baseline justify-between mb-4">
              <h3 className="text-sm font-bold uppercase tracking-wider">
                REGIONAL CAPITAL WEIGHT
              </h3>
              <span className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
                SHARE OF CAP
              </span>
            </div>

            {/* Stacked Proportional Strip */}
            <div className="h-8 w-full flex border border-[#0E0E0E] mb-5">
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
                    <span className="text-[#5C5A54]">{formatCompactCurrency(reg.marketCap)}</span>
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
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-4 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] space-y-5">
          <h3 className="text-sm font-bold uppercase tracking-wider">
            QUANTITATIVE RISK TELEMETRY
          </h3>

          <div className="grid grid-cols-2 border border-[#0E0E0E]">
            <div className="p-3 border-b border-r border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">VAR 95%</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.value_at_risk_95, false)}
              </div>
            </div>
            <div className="p-3 border-b border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">VAR 99%</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.value_at_risk_99, false)}
              </div>
            </div>
            <div className="p-3 border-r border-[#0E0E0E]">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">MAX GAIN</div>
              <div className="text-base font-bold font-mono-num text-[#0F7B3F] mt-1">
                {formatPercent(risk_metrics.max_gain)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-mono-num uppercase text-[#5C5A54]">MAX DRAWDOWN</div>
              <div className="text-base font-bold font-mono-num text-[#D12C1A] mt-1">
                {formatPercent(risk_metrics.max_drawdown, false)}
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
    </div>
  );
}
