export interface PipelineState {
  status: 'idle' | 'running' | 'completed' | 'failed';
  workflow: string | null;
  step: string | null;
  progress: number;
  logs: string[];
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface HealthResponse {
  status: string;
  timestamp: string;
  agents: Record<string, boolean>;
  env: {
    gemini_configured: boolean;
    firecrawl_configured: boolean;
    fmp_configured: boolean;
  };
  files: {
    market: { filename: string | null; updated_at: string | null };
    sentiment: { filename: string | null; updated_at: string | null };
    analysis: { filename: string | null; updated_at: string | null };
    vector_store: { ready: boolean; vectors: number };
  };
  pipeline: PipelineState;
}

export interface StockArticle {
  title: string;
  link: string;
  published: string;
  summary: string;
  source: string;
  symbol?: string;
  headline_sentiment?: string;
  headline_confidence?: number;
  content_sentiment?: string;
  content_confidence?: number;
  scraping_method?: string;
  key_phrases?: string[];
}

export interface NewsArticle extends StockArticle {
  symbol: string;
  region: string;
}

export interface StockItem {
  symbol: string;
  company_name: string;
  region: string;
  country: string;
  sector: string;
  current_price: number | null;
  previous_close: number | null;
  change: number | null;
  change_percent: number | null;
  volume: number | null;
  today_high: number | null;
  today_low: number | null;
  market_cap: number | null;
  data_date: string | null;
  shares: number | null;
  avg_cost: number | null;
  last_reported_eps: number | string | null;
  estimated_eps: number | string | null;
  pe_ratio: number | string | null;
  forward_pe: number | string | null;
  earnings_growth: number | null;
  revenue_growth: number | null;
  profit_margins: number | null;
  sentiment: string;
  sentiment_confidence: number;
  recommendation: string;
  article_count: number;
  articles: StockArticle[];
}

export interface RegionAllocation {
  count: number;
  market_cap: number;
  avg_change: number;
  symbols: string[];
  percentage: number;
}

export interface SectorAllocation {
  count: number;
  market_cap: number;
  symbols: string[];
  percentage: number;
}

export interface EarningsEntry {
  symbol: string;
  region: string;
  company_name: string;
  earnings_growth: number;
  eps: number | string;
  forward_pe: number | string;
  pe_ratio: number | string;
  revenue_growth: number;
  profit_margins: number;
}

export interface PortfolioSummary {
  total_aum?: number;
  total_stocks?: number;
  top_region?: string;
  top_region_allocation?: number;
  mean_return?: number;
  volatility?: number;
  sharpe_ratio?: number;
  concentration_risk?: string;
  earnings_beats?: number;
  earnings_misses?: number;
  sentiment_positive_pct?: number;
  sentiment_negative_pct?: number;
  recommendation?: string;
}

export interface RiskMetrics {
  volatility?: number;
  mean_return?: number;
  max_drawdown?: number;
  max_gain?: number;
  positive_stocks?: number;
  negative_stocks?: number;
  neutral_stocks?: number;
  total_stocks?: number;
  sharpe_ratio?: number;
  value_at_risk_95?: number;
  value_at_risk_99?: number;
  concentration_risk?: string;
  return_correlation?: number;
}

export interface PortfolioResponse {
  files: {
    market: string | null;
    sentiment: string | null;
    analysis: string | null;
  };
  timestamps: {
    market: string | null;
    sentiment: string | null;
    analysis: string | null;
  };
  summary: PortfolioSummary;
  allocation: {
    by_region?: Record<string, RegionAllocation>;
    by_sector?: Record<string, SectorAllocation>;
    total_market_cap?: number;
    total_stocks?: number;
  };
  risk_metrics: RiskMetrics;
  earnings_surprises: {
    beats?: EarningsEntry[];
    misses?: EarningsEntry[];
    in_line?: EarningsEntry[];
    total_analyzed?: number;
  };
  sentiment_trends: {
    by_region?: Record<
      string,
      {
        positive: number;
        negative: number;
        neutral: number;
        total: number;
        overall_trend: string;
        positive_pct: number;
        negative_pct: number;
        neutral_pct: number;
      }
    >;
    by_stock?: Record<
      string,
      {
        sentiment: string;
        confidence: number;
        region: string;
        article_count: number;
        recommendation: string;
      }
    >;
    overall?: {
      positive: number;
      negative: number;
      neutral: number;
      total: number;
      positive_pct: number;
      negative_pct: number;
      neutral_pct: number;
    };
  };
  stocks: StockItem[];
  news_articles: NewsArticle[];
}

export interface SearchResultItem {
  content: string;
  metadata?: Record<string, unknown>;
  distance?: number;
  relevance?: number;
}

export interface ChatResponse {
  success: boolean;
  answer?: string;
  brief_text?: string;
  documents_used?: number;
  cached?: boolean;
  model?: string;
  error?: string;
  needs_api_key?: boolean;
}
