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

export interface MarketSession {
  code: string;
  local_time: string;
  status: 'OPEN' | 'LUNCH' | 'CLOSED';
}

export interface DebateResult {
  symbol: string;
  mode: string;
  model: string;
  bull_case: string;
  bear_case: string;
  risk_verdict: string;
  conviction_score: number;
  action: string;
  citations: string[];
  cached?: boolean;
  fallback_reason?: string;
}

export interface RebalanceSimulationResult {
  normalized_region_weights_pct: Record<string, number>;
  annualized_return_pct: number;
  annualized_volatility_pct: number;
  sharpe_ratio: number;
  sortino_ratio: number;
  historical_max_drawdown_pct: number;
  value_at_risk_95: number;
  hhi_score: number;
  equity_curve: { date: string; simulated_index: number }[];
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
  sessions?: MarketSession[];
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
  market_cap_usd?: number | null;
  currency?: string;
  fx_rate_to_usd?: number;
  current_price_usd?: number | null;
  position_value_usd?: number | null;
  cost_basis_usd?: number | null;
  unrealized_pnl_usd?: number | null;
  unrealized_pnl_pct?: number | null;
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
  position_value_usd?: number;
  cost_basis_usd?: number;
  avg_change: number;
  symbols: string[];
  percentage: number;
  position_percentage?: number;
}

export interface SectorAllocation {
  count: number;
  market_cap: number;
  position_value_usd?: number;
  symbols: string[];
  percentage: number;
  position_percentage?: number;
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
  total_market_cap_usd?: number;
  total_portfolio_value_usd?: number;
  total_cost_basis_usd?: number;
  total_unrealized_pnl_usd?: number;
  total_unrealized_pnl_pct?: number;
  total_stocks?: number;
  top_region?: string;
  top_region_allocation?: number;
  mean_return?: number;
  annualized_return_pct?: number;
  volatility?: number;
  annualized_volatility_pct?: number;
  sharpe_ratio?: number;
  sortino_ratio?: number;
  historical_max_drawdown_pct?: number;
  hhi_score?: number;
  avg_pairwise_correlation?: number;
  concentration_risk?: string;
  earnings_beats?: number;
  earnings_misses?: number;
  sentiment_positive_pct?: number;
  sentiment_negative_pct?: number;
  recommendation?: string;
}

export interface EquityCurvePoint {
  date: string;
  portfolio_index: number;
  daily_return_pct: number;
}

export interface CorrelationMatrixData {
  symbols: string[];
  matrix: number[][];
}

export interface RiskMetrics {
  volatility?: number;
  annualized_volatility_pct?: number;
  mean_return?: number;
  annualized_return_pct?: number;
  max_drawdown?: number;
  historical_max_drawdown_pct?: number;
  max_gain?: number;
  session_worst?: number;
  positive_stocks?: number;
  negative_stocks?: number;
  neutral_stocks?: number;
  total_stocks?: number;
  sharpe_ratio?: number;
  sortino_ratio?: number;
  value_at_risk_95?: number;
  value_at_risk_99?: number;
  hhi_score?: number;
  concentration_risk?: string;
  return_correlation?: number;
  avg_pairwise_correlation?: number;
  correlation_matrix?: CorrelationMatrixData;
  equity_curve?: EquityCurvePoint[];
}

export interface HoldingEntry {
  shares: number;
  avg_cost: number;
  region: string;
  country: string;
  sector: string;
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
  base_currency?: string;
  fx_rates_to_usd?: Record<string, number>;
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
