import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cleanText } from '../api';
import type { PortfolioResponse } from '../types';

interface SentimentTabProps {
  portfolio: PortfolioResponse;
}

export function SentimentTab({ portfolio }: SentimentTabProps) {
  const [regionFilter, setRegionFilter] = useState('All');
  const [sentimentFilter, setSentimentFilter] = useState('all');

  const regionalChartData = Object.entries(portfolio.sentiment_trends.by_region ?? {}).map(
    ([region, stats]) => ({
      region: region.toUpperCase(),
      Positive: stats.positive,
      Neutral: stats.neutral,
      Negative: stats.negative,
    })
  );

  const stockSignals = Object.entries(portfolio.sentiment_trends.by_stock ?? {}).map(
    ([symbol, info]) => ({
      symbol,
      ...info,
    })
  );

  const regions = useMemo(() => {
    const s = new Set(portfolio.news_articles.map((a) => a.region));
    return ['All', ...Array.from(s)];
  }, [portfolio.news_articles]);

  const filteredArticles = useMemo(() => {
    return portfolio.news_articles.filter((art) => {
      if (regionFilter !== 'All' && art.region !== regionFilter) return false;
      if (
        sentimentFilter !== 'all' &&
        (art.headline_sentiment ?? 'neutral').toLowerCase() !== sentimentFilter
      ) {
        return false;
      }
      return true;
    });
  }, [portfolio.news_articles, regionFilter, sentimentFilter]);

  return (
    <div className="border-x border-[#0E0E0E]">
      {/* Top Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#0E0E0E]">
        <div className="lg:col-span-7 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E]">
          <div className="flex items-baseline justify-between mb-4">
            <h3 className="text-sm font-bold uppercase tracking-wider">
              REGIONAL SENTIMENT DISTRIBUTION
            </h3>
            <span className="text-[11px] font-mono-num text-[#5C5A54] uppercase">
              STOCK-LEVEL COUNTS
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regionalChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#C9C6BE" vertical={false} />
                <XAxis
                  dataKey="region"
                  tick={{ fill: '#0E0E0E', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#0E0E0E' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#5C5A54', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#0E0E0E' }}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E0E0E',
                    border: '1px solid #0E0E0E',
                    borderRadius: 0,
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                    color: '#F3F1EC',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'IBM Plex Mono' }} />
                <Bar dataKey="Positive" stackId="a" fill="#0F7B3F" radius={0} isAnimationActive={false} />
                <Bar dataKey="Neutral" stackId="a" fill="#0E0E0E" radius={0} isAnimationActive={false} />
                <Bar dataKey="Negative" stackId="a" fill="#D12C1A" radius={0} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Signal Matrix */}
        <div className="lg:col-span-5 p-5 lg:p-6 flex flex-col">
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-sm font-bold uppercase tracking-wider">SCRAPER SIGNAL MATRIX</h3>
            <span className="text-[11px] font-mono-num text-[#5C5A54]">
              {stockSignals.length} TICKERS
            </span>
          </div>
          <div className="grid grid-cols-2 border border-[#0E0E0E] overflow-y-auto max-h-64">
            {stockSignals.map((item) => {
              const rec = cleanText(item.recommendation).toUpperCase();
              const isBuy = rec.includes('BUY');
              return (
                <div
                  key={item.symbol}
                  className="p-2.5 border-b border-r border-[#C9C6BE] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold font-mono-num text-[#0E0E0E]">{item.symbol}</div>
                    <div className="text-[10px] font-mono-num text-[#5C5A54] uppercase truncate">
                      {item.region}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono-num font-semibold px-1.5 py-0.5 border shrink-0 ${
                      isBuy
                        ? 'border-[#0F7B3F] text-[#0F7B3F]'
                        : 'border-[#5C5A54] text-[#0E0E0E]'
                    }`}
                  >
                    {rec}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* News Intelligence Feed */}
      <div className="p-5 lg:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              NEWS INTELLIGENCE FEED ({filteredArticles.length})
            </h3>
            <p className="text-[11px] font-mono-num text-[#5C5A54] uppercase mt-0.5">
              GOOGLE NEWS RSS AND ARTICLE CONTENT SCORING
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono-num uppercase bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] focus:outline-none"
            >
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono-num uppercase bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] focus:outline-none"
            >
              <option value="all">ALL SENTIMENTS</option>
              <option value="positive">POSITIVE</option>
              <option value="neutral">NEUTRAL</option>
              <option value="negative">NEGATIVE</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 border-t border-l border-[#0E0E0E] max-h-[540px] overflow-y-auto">
          {filteredArticles.slice(0, 40).map((art, idx) => {
            const sent = (art.headline_sentiment ?? 'neutral').toUpperCase();
            return (
              <a
                key={`${art.symbol}-${idx}`}
                href={art.link}
                target="_blank"
                rel="noreferrer"
                className="p-4 border-r border-b border-[#0E0E0E] hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition flex flex-col justify-between gap-3 group"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 bg-[#0E0E0E] text-[#F3F1EC] group-hover:bg-[#F3F1EC] group-hover:text-[#0E0E0E] font-bold">
                        {art.symbol}
                      </span>
                      <span className="uppercase opacity-75">{art.region}</span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 border font-semibold ${
                        sent === 'POSITIVE'
                          ? 'border-[#0F7B3F] text-[#0F7B3F] group-hover:border-[#F3F1EC] group-hover:text-[#F3F1EC]'
                          : sent === 'NEGATIVE'
                          ? 'border-[#D12C1A] text-[#D12C1A] group-hover:border-[#F3F1EC] group-hover:text-[#F3F1EC]'
                          : 'border-[#5C5A54] text-[#5C5A54] group-hover:border-[#F3F1EC] group-hover:text-[#F3F1EC]'
                      }`}
                    >
                      {sent}
                    </span>
                  </div>
                  <h4 className="text-xs font-medium leading-relaxed">{art.title}</h4>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-num uppercase opacity-75">
                  <span className="truncate pr-2">
                    {art.source || 'NEWS'} / {art.scraping_method || 'RSS'}
                  </span>
                  <span>OPEN</span>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}
