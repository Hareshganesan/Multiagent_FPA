"""
Analysis Agent - Quantitative Portfolio & Risk Engine
Computes USD-normalized allocation, real holdings P&L, historical time-series
risk metrics (Sharpe, Sortino, VaR, Max Drawdown, HHI), and N x N correlation.
"""

from collections import defaultdict
from datetime import datetime
import json
import logging
import math
from pathlib import Path
from typing import TYPE_CHECKING, Dict, List, Optional

from dotenv import load_dotenv
import numpy as np
import pandas as pd

load_dotenv()

if TYPE_CHECKING:
    from retriever_agent import FinancialRetrieverAgent

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


class FinancialAnalysisAgent:
    """
    Quantitative portfolio analysis engine using FX-normalized structured JSON
    and 90-day daily return time series.
    """

    def __init__(
        self,
        retriever: Optional["FinancialRetrieverAgent"] = None,
        api_data: Optional[Dict] = None,
        sentiment_data: Optional[Dict] = None,
    ):
        self.retriever = retriever
        self.api_data = api_data if api_data is not None else self._load_api_data()
        self.sentiment_data = (
            sentiment_data if sentiment_data is not None else self._load_sentiment_data()
        )
        logger.info("Analysis Agent initialized")

    def _load_api_data(self) -> Optional[Dict]:
        try:
            api_files = sorted(Path(".").glob("multi_region_results_*.json"))
            if not api_files:
                return None
            with open(api_files[-1], "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"Failed to load API data: {e}")
            return None

    def _load_sentiment_data(self) -> Optional[Dict]:
        try:
            sentiment_files = sorted(Path(".").glob("regional_sentiment_*.json"))
            if not sentiment_files:
                return None
            with open(sentiment_files[-1], "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"Failed to load sentiment data: {e}")
            return None

    @staticmethod
    def _safe_float(
        value: object,
        default: float = 0.0,
        min_val: Optional[float] = None,
    ) -> float:
        """Convert numeric input to a finite float, rejecting bools, NaN, and Inf."""
        if value is None or isinstance(value, bool):
            return default
        try:
            num = float(value)
        except (TypeError, ValueError):
            return default
        if not math.isfinite(num):
            return default
        if min_val is not None and num < min_val:
            return min_val
        return num

    @classmethod
    def _usd_market_cap(cls, market_data: Dict) -> float:
        mcap = cls._safe_float(market_data.get("market_cap_usd"), default=-1.0)
        if mcap >= 0.0:
            return mcap
        return cls._safe_float(market_data.get("market_cap"), default=0.0, min_val=0.0)

    def calculate_portfolio_allocation(self, region: Optional[str] = None) -> Dict:
        """Calculate USD-normalized allocation by region, sector, and actual holdings."""
        if not self.api_data:
            return {"error": "No API data available"}

        allocation = {
            "by_region": {},
            "by_sector": defaultdict(
                lambda: {"count": 0, "market_cap": 0.0, "position_value_usd": 0.0, "symbols": []}
            ),
            "total_market_cap": 0.0,
            "total_portfolio_value_usd": 0.0,
            "total_cost_basis_usd": 0.0,
            "total_unrealized_pnl_usd": 0.0,
            "total_unrealized_pnl_pct": 0.0,
            "total_stocks": 0,
            "stocks": [],
        }

        for region_name, region_data in self.api_data.get("regions", {}).items():
            if region and region != region_name:
                continue

            region_mcap = 0.0
            region_pos_val = 0.0
            region_cost = 0.0
            region_changes: List[float] = []
            region_symbols: List[str] = []

            for symbol, m in region_data.get("market_data", {}).items():
                if not isinstance(m, dict) or "error" in m:
                    continue

                mcap_usd = self._usd_market_cap(m)
                pos_val = self._safe_float(m.get("position_value_usd"), min_val=0.0)
                cost_basis = self._safe_float(m.get("cost_basis_usd"), min_val=0.0)
                raw_pnl = self._safe_float(m.get("unrealized_pnl_usd"), default=math.nan)
                pnl_usd = raw_pnl if math.isfinite(raw_pnl) else (pos_val - cost_basis)
                sector = m.get("sector", "Unknown")
                chg = self._safe_float(m.get("change_percent"))

                region_mcap += mcap_usd
                region_pos_val += pos_val
                region_cost += cost_basis
                region_changes.append(chg)
                region_symbols.append(symbol)

                allocation["by_sector"][sector]["count"] += 1
                allocation["by_sector"][sector]["market_cap"] += mcap_usd
                allocation["by_sector"][sector]["position_value_usd"] += pos_val
                allocation["by_sector"][sector]["symbols"].append(symbol)

                allocation["total_market_cap"] += mcap_usd
                allocation["total_portfolio_value_usd"] += pos_val
                allocation["total_cost_basis_usd"] += cost_basis
                allocation["total_stocks"] += 1

                allocation["stocks"].append(
                    {
                        "symbol": symbol,
                        "region": region_name,
                        "sector": sector,
                        "currency": m.get("currency", "USD"),
                        "market_cap": round(mcap_usd, 2),
                        "market_cap_usd": round(mcap_usd, 2),
                        "current_price": self._safe_float(m.get("current_price"), min_val=0.0),
                        "current_price_usd": self._safe_float(
                            m.get("current_price_usd"),
                            default=self._safe_float(m.get("current_price"), min_val=0.0),
                            min_val=0.0,
                        ),
                        "change_percent": chg,
                        "volume": int(self._safe_float(m.get("volume"), min_val=0.0)),
                        "position_value_usd": round(pos_val, 2),
                        "cost_basis_usd": round(cost_basis, 2),
                        "unrealized_pnl_usd": round(pnl_usd, 2),
                        "company_name": m.get("company_name", symbol),
                    }
                )

            avg_chg = float(np.mean(region_changes)) if region_changes else 0.0
            allocation["by_region"][region_name] = {
                "count": len(region_symbols),
                "market_cap": round(region_mcap, 2),
                "position_value_usd": round(region_pos_val, 2),
                "cost_basis_usd": round(region_cost, 2),
                "avg_change": round(avg_chg, 2),
                "symbols": region_symbols,
                "percentage": 0.0,
                "position_percentage": 0.0,
            }

        total_cap = allocation["total_market_cap"]
        total_pos = allocation["total_portfolio_value_usd"]
        total_cost = allocation["total_cost_basis_usd"]
        allocation["total_unrealized_pnl_usd"] = round(total_pos - total_cost, 2)
        allocation["total_unrealized_pnl_pct"] = (
            round(((total_pos - total_cost) / total_cost) * 100.0, 2) if total_cost > 0 else 0.0
        )

        for data in allocation["by_region"].values():
            data["percentage"] = round((data["market_cap"] / total_cap) * 100.0, 2) if total_cap > 0 else 0.0
            data["position_percentage"] = (
                round((data["position_value_usd"] / total_pos) * 100.0, 2) if total_pos > 0 else 0.0
            )

        for data in allocation["by_sector"].values():
            data["market_cap"] = round(data["market_cap"], 2)
            data["position_value_usd"] = round(data["position_value_usd"], 2)
            data["percentage"] = round((data["market_cap"] / total_cap) * 100.0, 2) if total_cap > 0 else 0.0
            data["position_percentage"] = (
                round((data["position_value_usd"] / total_pos) * 100.0, 2) if total_pos > 0 else 0.0
            )

        allocation["by_sector"] = dict(allocation["by_sector"])
        allocation["total_market_cap"] = round(total_cap, 2)
        allocation["total_portfolio_value_usd"] = round(total_pos, 2)
        allocation["total_cost_basis_usd"] = round(total_cost, 2)
        return allocation

    def _build_returns_frame(self, stocks: List[Dict], raw_market_map: Dict[str, Dict]) -> pd.DataFrame:
        """Align 90d daily decimal returns by date across all stocks that have history."""
        series_map: Dict[str, pd.Series] = {}
        for s in stocks:
            sym = s["symbol"]
            hist = raw_market_map.get(sym, {}).get("history_90d") or []
            if len(hist) < 5:
                continue
            dates = []
            rets = []
            for pt in hist:
                if not isinstance(pt, dict):
                    continue
                r = pt.get("return_pct")
                dt_raw = pt.get("date")
                if r is None or isinstance(r, bool) or not dt_raw:
                    continue
                try:
                    val = float(r) / 100.0
                except (TypeError, ValueError):
                    continue
                if not math.isfinite(val):
                    continue
                dt = pd.to_datetime(dt_raw, errors="coerce")
                if pd.isna(dt):
                    continue
                dates.append(dt)
                rets.append(val)
            if len(rets) >= 5:
                series = pd.Series(rets, index=pd.DatetimeIndex(dates))
                series = series[~series.index.duplicated(keep="last")]
                if len(series) >= 5:
                    series_map[sym] = series
        if not series_map:
            return pd.DataFrame()
        df = pd.DataFrame(series_map).sort_index()
        return df.dropna(how="all").fillna(0.0)

    @classmethod
    def _compute_return_stats(cls, port_daily: np.ndarray, risk_free_rate: float = 0.04) -> Dict:
        """Compute annualized return/volatility, Sharpe, Sortino, drawdown, VaR, and cumulative curve."""
        daily_rf = cls._safe_float(risk_free_rate, default=0.04) / 252.0
        excess = port_daily - daily_rf

        daily_std = float(np.std(port_daily, ddof=1)) if len(port_daily) > 1 else 0.0
        ann_vol = daily_std * np.sqrt(252) * 100.0
        ann_ret = float(np.mean(port_daily)) * 252 * 100.0
        sharpe = float((np.mean(excess) / daily_std) * np.sqrt(252)) if daily_std > 0 else 0.0

        downside = excess[excess < 0]
        downside_std = float(np.sqrt(np.mean(downside ** 2))) if len(downside) > 0 else 0.0
        sortino = float((np.mean(excess) / downside_std) * np.sqrt(252)) if downside_std > 0 else 0.0

        cum = np.cumprod(1.0 + port_daily)
        running_max = np.maximum.accumulate(cum)
        max_dd = float(np.min((cum / running_max - 1.0) * 100.0))
        var_95 = float(np.percentile(port_daily * 100.0, 5))
        var_99 = float(np.percentile(port_daily * 100.0, 1))

        return {
            "ann_ret": ann_ret,
            "ann_vol": ann_vol,
            "sharpe": sharpe,
            "sortino": sortino,
            "max_dd": max_dd,
            "var_95": var_95,
            "var_99": var_99,
            "cum": cum,
        }

    def calculate_risk_metrics(self, region: Optional[str] = None, risk_free_rate: float = 0.04) -> Dict:
        """
        Compute historical annualized Volatility, Sharpe, Sortino, Max Drawdown,
        Historical VaR (95/99), HHI concentration, equity curve, and N x N correlation.
        """
        if not self.api_data:
            return {"error": "No API data available"}

        stocks: List[Dict] = []
        raw_market_map: Dict[str, Dict] = {}
        session_changes: List[float] = []

        for region_name, region_data in self.api_data.get("regions", {}).items():
            if region and region != region_name:
                continue
            for symbol, m in region_data.get("market_data", {}).items():
                if not isinstance(m, dict) or "error" in m:
                    continue
                chg = self._safe_float(m.get("change_percent"))
                session_changes.append(chg)
                raw_market_map[symbol] = m
                stocks.append(
                    {
                        "symbol": symbol,
                        "region": region_name,
                        "change": chg,
                        "volume": int(self._safe_float(m.get("volume"), min_val=0.0)),
                        "market_cap": self._usd_market_cap(m),
                        "position_value_usd": self._safe_float(m.get("position_value_usd"), min_val=0.0),
                    }
                )

        if not stocks:
            return {"error": "No data available for risk calculation"}

        changes_arr = np.array(session_changes, dtype=float)
        hhi_score, concentration_label = self._calculate_concentration_risk(stocks)

        returns_df = self._build_returns_frame(stocks, raw_market_map)
        if not returns_df.empty and len(returns_df) >= 10:
            # Weight portfolio by actual position_value_usd if available, else equal weight
            pos_vals = np.array(
                [self._safe_float(raw_market_map[col].get("position_value_usd"), min_val=0.0) for col in returns_df.columns],
                dtype=float,
            )
            if pos_vals.sum() > 0:
                weights = pos_vals / pos_vals.sum()
            else:
                weights = np.ones(len(returns_df.columns)) / len(returns_df.columns)

            port_daily = returns_df.values @ weights
            stats = self._compute_return_stats(port_daily, risk_free_rate=risk_free_rate)
            ann_vol = stats["ann_vol"]
            ann_ret = stats["ann_ret"]
            sharpe = stats["sharpe"]
            sortino = stats["sortino"]
            cum = stats["cum"]
            hist_max_dd = stats["max_dd"]
            var_95 = stats["var_95"]
            var_99 = stats["var_99"]

            equity_curve = [
                {
                    "date": dt.strftime("%Y-%m-%d"),
                    "portfolio_index": round(float(cum_val) * 100.0, 2),
                    "daily_return_pct": round(float(r_val) * 100.0, 3),
                }
                for dt, cum_val, r_val in zip(returns_df.index, cum, port_daily)
            ]

            corr_df = returns_df.corr().fillna(0.0)
            corr_values = corr_df.values.copy()
            np.fill_diagonal(corr_values, 1.0)
            corr_symbols = list(corr_df.columns)
            corr_matrix = [
                [round(float(val), 3) for val in row] for row in corr_values
            ]
            n_sym = len(corr_symbols)
            if n_sym > 1:
                off_diag = corr_values[~np.eye(n_sym, dtype=bool)]
                avg_corr = float(np.mean(off_diag))
            else:
                avg_corr = 1.0
        else:
            # Fallback if running on legacy JSON without 90d history
            ann_vol = float(np.std(changes_arr))
            ann_ret = float(np.mean(changes_arr))
            sharpe = 0.0
            sortino = 0.0
            hist_max_dd = float(np.min(changes_arr))
            var_95 = float(np.percentile(changes_arr, 5))
            var_99 = float(np.percentile(changes_arr, 1))
            equity_curve = []
            corr_symbols = []
            corr_matrix = []
            avg_corr = 0.0

        return {
            "mean_return": round(float(np.mean(changes_arr)), 2),
            "annualized_return_pct": round(ann_ret, 2),
            "volatility": round(ann_vol, 2),
            "annualized_volatility_pct": round(ann_vol, 2),
            "sharpe_ratio": round(sharpe, 2),
            "sortino_ratio": round(sortino, 2),
            "max_drawdown": round(hist_max_dd, 2),
            "historical_max_drawdown_pct": round(hist_max_dd, 2),
            "max_gain": round(float(np.max(changes_arr)), 2),
            "session_worst": round(float(np.min(changes_arr)), 2),
            "positive_stocks": int(np.sum(changes_arr > 0)),
            "negative_stocks": int(np.sum(changes_arr < 0)),
            "neutral_stocks": int(np.sum(changes_arr == 0)),
            "total_stocks": len(changes_arr),
            "value_at_risk_95": round(var_95, 2),
            "value_at_risk_99": round(var_99, 2),
            "hhi_score": round(hhi_score, 4),
            "concentration_risk": concentration_label,
            "return_correlation": round(avg_corr, 3),
            "avg_pairwise_correlation": round(avg_corr, 3),
            "correlation_matrix": {"symbols": corr_symbols, "matrix": corr_matrix},
            "equity_curve": equity_curve,
            "stocks": stocks,
        }

    def analyze_earnings_surprises(self, threshold: float = 5.0) -> Dict:
        """Identify earnings growth leaders/laggards using structured data."""
        if not self.api_data:
            return {"error": "No API data available"}

        surprises = {"beats": [], "misses": [], "in_line": [], "total_analyzed": 0}
        for region_name, region_data in self.api_data.get("regions", {}).items():
            for symbol, earnings in region_data.get("earnings_data", {}).items():
                if not isinstance(earnings, dict) or "error" in earnings:
                    continue
                earnings_growth = self._safe_float(earnings.get("earnings_growth"), default=math.nan)
                if not math.isfinite(earnings_growth):
                    continue

                growth_pct = float(earnings_growth) * 100.0
                surprise_info = {
                    "symbol": symbol,
                    "region": region_name,
                    "company_name": earnings.get("company_name", symbol),
                    "earnings_growth": round(growth_pct, 2),
                    "eps": earnings.get("last_reported_eps", "N/A"),
                    "forward_pe": earnings.get("forward_pe", "N/A"),
                    "pe_ratio": earnings.get("pe_ratio", "N/A"),
                    "revenue_growth": earnings.get("revenue_growth", "N/A"),
                    "profit_margins": earnings.get("profit_margins", "N/A"),
                }

                if growth_pct > threshold:
                    surprises["beats"].append(surprise_info)
                elif growth_pct < -threshold:
                    surprises["misses"].append(surprise_info)
                else:
                    surprises["in_line"].append(surprise_info)
                surprises["total_analyzed"] += 1

        surprises["beats"].sort(key=lambda x: x["earnings_growth"], reverse=True)
        surprises["misses"].sort(key=lambda x: x["earnings_growth"])
        return surprises

    def analyze_sentiment_trends(self, region: Optional[str] = None) -> Dict:
        """Analyze sentiment trends using structured scraping data."""
        if not self.sentiment_data:
            return {"error": "No sentiment data available"}

        trends = {
            "by_region": {},
            "by_stock": {},
            "overall": {"positive": 0, "negative": 0, "neutral": 0, "total": 0},
        }

        for region_name, region_data in self.sentiment_data.get("regions", {}).items():
            if region and region != region_name:
                continue
            regional_sentiment = region_data.get("regional_sentiment", {})
            trends["by_region"][region_name] = {
                "positive": regional_sentiment.get("positive_stocks", 0),
                "negative": regional_sentiment.get("negative_stocks", 0),
                "neutral": regional_sentiment.get("neutral_stocks", 0),
                "total": region_data.get("total_stocks", 0),
                "overall_trend": regional_sentiment.get("overall_trend", "neutral"),
            }

            for symbol, stock_data in region_data.get("stocks", {}).items():
                if not isinstance(stock_data, dict) or "error" in stock_data:
                    continue
                analysis = stock_data.get("analysis_summary", {})
                sentiment = analysis.get("overall_sentiment", "neutral")
                if sentiment not in trends["overall"]:
                    sentiment = "neutral"
                trends["by_stock"][symbol] = {
                    "sentiment": sentiment,
                    "confidence": analysis.get("confidence", 0),
                    "region": region_name,
                    "article_count": analysis.get("article_count", analysis.get("total_articles", 0)),
                    "recommendation": stock_data.get("recommendation", "HOLD"),
                }
                trends["overall"][sentiment] += 1
                trends["overall"]["total"] += 1

        for data in trends["by_region"].values():
            if data["total"] > 0:
                data["positive_pct"] = data["positive"] / data["total"] * 100
                data["negative_pct"] = data["negative"] / data["total"] * 100
                data["neutral_pct"] = data["neutral"] / data["total"] * 100

        if trends["overall"]["total"] > 0:
            tot = trends["overall"]["total"]
            trends["overall"]["positive_pct"] = trends["overall"]["positive"] / tot * 100
            trends["overall"]["negative_pct"] = trends["overall"]["negative"] / tot * 100
            trends["overall"]["neutral_pct"] = trends["overall"]["neutral"] / tot * 100

        return trends

    def generate_morning_brief(self) -> Dict:
        """Generate comprehensive quantitative morning brief."""
        allocation = self.calculate_portfolio_allocation()
        risk = self.calculate_risk_metrics()
        earnings = self.analyze_earnings_surprises()
        sentiment = self.analyze_sentiment_trends()

        top_region = "N/A"
        top_region_pct = 0.0
        if allocation.get("by_region"):
            use_pos = allocation.get("total_portfolio_value_usd", 0) > 0
            key_field = "position_value_usd" if use_pos else "market_cap"
            denom = allocation["total_portfolio_value_usd"] if use_pos else allocation["total_market_cap"]
            top_name, top_data = max(
                allocation["by_region"].items(), key=lambda x: x[1].get(key_field, 0)
            )
            top_region = top_name
            top_region_pct = (top_data.get(key_field, 0) / denom * 100.0) if denom > 0 else 0.0

        sentiment_overall = sentiment.get("overall", {}) if "error" not in sentiment else {}
        summary = {
            "total_aum": allocation.get("total_market_cap", 0),
            "total_market_cap_usd": allocation.get("total_market_cap", 0),
            "total_portfolio_value_usd": allocation.get("total_portfolio_value_usd", 0),
            "total_cost_basis_usd": allocation.get("total_cost_basis_usd", 0),
            "total_unrealized_pnl_usd": allocation.get("total_unrealized_pnl_usd", 0),
            "total_unrealized_pnl_pct": allocation.get("total_unrealized_pnl_pct", 0),
            "total_stocks": allocation.get("total_stocks", 0),
            "top_region": top_region,
            "top_region_allocation": round(top_region_pct, 2),
            "mean_return": risk.get("mean_return", 0),
            "annualized_return_pct": risk.get("annualized_return_pct", 0),
            "volatility": risk.get("volatility", 0),
            "annualized_volatility_pct": risk.get("annualized_volatility_pct", 0),
            "sharpe_ratio": risk.get("sharpe_ratio", 0),
            "sortino_ratio": risk.get("sortino_ratio", 0),
            "historical_max_drawdown_pct": risk.get("historical_max_drawdown_pct", 0),
            "hhi_score": risk.get("hhi_score", 0),
            "avg_pairwise_correlation": risk.get("avg_pairwise_correlation", 0),
            "concentration_risk": risk.get("concentration_risk", "Unknown"),
            "earnings_beats": len(earnings.get("beats", [])),
            "earnings_misses": len(earnings.get("misses", [])),
            "sentiment_positive_pct": round(sentiment_overall.get("positive_pct", 0), 2),
            "sentiment_negative_pct": round(sentiment_overall.get("negative_pct", 0), 2),
            "recommendation": self._generate_recommendation(risk, sentiment),
        }

        return {
            "timestamp": datetime.now().isoformat(),
            "allocation": allocation,
            "risk_metrics": risk,
            "earnings_surprises": earnings,
            "sentiment_trends": sentiment,
            "summary": summary,
        }

    def simulate_rebalance(
        self,
        target_region_weights: Dict[str, float],
        risk_free_rate: float = 0.04,
    ) -> Dict:
        """
        Simulate counterfactual portfolio risk/return under custom regional weights
        using aligned historical daily returns.
        """
        if not self.api_data:
            return {"error": "No API data available"}

        stocks: List[Dict] = []
        raw_market_map: Dict[str, Dict] = {}
        region_of: Dict[str, str] = {}
        for region_name, region_data in self.api_data.get("regions", {}).items():
            for symbol, m in region_data.get("market_data", {}).items():
                if not isinstance(m, dict) or "error" in m:
                    continue
                raw_market_map[symbol] = m
                region_of[symbol] = region_name
                stocks.append(
                    {
                        "symbol": symbol,
                        "region": region_name,
                        "position_value_usd": self._safe_float(m.get("position_value_usd"), min_val=0.0),
                        "market_cap": self._usd_market_cap(m),
                    }
                )

        returns_df = self._build_returns_frame(stocks, raw_market_map)
        if returns_df.empty:
            return {"error": "Insufficient historical return series for simulation"}

        # Normalize positive finite target weights across regions present in returns_df
        present_regions = sorted({region_of[s] for s in returns_df.columns})
        cleaned_targets: Dict[str, float] = {}
        for r in present_regions:
            try:
                w = float(target_region_weights.get(r, 0.0))
            except (TypeError, ValueError):
                w = 0.0
            cleaned_targets[r] = max(0.0, w) if math.isfinite(w) else 0.0
        total_target = sum(cleaned_targets.values())
        if total_target <= 0:
            cleaned_targets = {r: 1.0 / len(present_regions) for r in present_regions}
        else:
            cleaned_targets = {r: v / total_target for r, v in cleaned_targets.items()}

        # Distribute each region's target weight across its tickers proportionally
        sim_weights = np.zeros(len(returns_df.columns), dtype=float)
        for r in present_regions:
            cols_idx = [i for i, sym in enumerate(returns_df.columns) if region_of[sym] == r]
            reg_vals = np.array(
                [
                    self._safe_float(raw_market_map[returns_df.columns[i]].get("position_value_usd"), min_val=0.0)
                    for i in cols_idx
                ],
                dtype=float,
            )
            if reg_vals.sum() > 0:
                inner = reg_vals / reg_vals.sum()
            else:
                inner = np.ones(len(cols_idx)) / len(cols_idx)
            for idx_pos, w_in in zip(cols_idx, inner):
                sim_weights[idx_pos] = cleaned_targets[r] * w_in

        port_daily = returns_df.values @ sim_weights
        stats = self._compute_return_stats(port_daily, risk_free_rate=risk_free_rate)
        ann_vol = stats["ann_vol"]
        ann_ret = stats["ann_ret"]
        sharpe = stats["sharpe"]
        sortino = stats["sortino"]
        cum = stats["cum"]
        max_dd = stats["max_dd"]
        var_95 = stats["var_95"]
        hhi = float(np.sum(sim_weights ** 2))

        equity_curve = [
            {"date": dt.strftime("%Y-%m-%d"), "simulated_index": round(float(c) * 100.0, 2)}
            for dt, c in zip(returns_df.index, cum)
        ]

        return {
            "normalized_region_weights_pct": {r: round(v * 100.0, 2) for r, v in cleaned_targets.items()},
            "annualized_return_pct": round(ann_ret, 2),
            "annualized_volatility_pct": round(ann_vol, 2),
            "sharpe_ratio": round(sharpe, 2),
            "sortino_ratio": round(sortino, 2),
            "historical_max_drawdown_pct": round(max_dd, 2),
            "value_at_risk_95": round(var_95, 2),
            "hhi_score": round(hhi, 4),
            "equity_curve": equity_curve,
        }

    def semantic_stock_search(self, query: str, top_k: int = 5) -> List[Dict]:
        if not self.retriever:
            return [{"error": "Retriever not available."}]
        try:
            results = self.retriever.retrieve(query, top_k=top_k)
            return [
                r
                for r in results
                if r.get("metadata", {}).get("type") in ["stock_data", "stock_sentiment"]
            ]
        except Exception as e:
            return [{"error": str(e)}]

    def _calculate_concentration_risk(self, stocks: List[Dict]) -> tuple[float, str]:
        """Compute HHI concentration on actual USD position values (or USD market caps)."""
        if not stocks:
            return 0.0, "Unknown"
        pos_vals = [self._safe_float(s.get("position_value_usd"), min_val=0.0) for s in stocks]
        pos_total = sum(pos_vals)
        if pos_total > 0:
            hhi = sum((v / pos_total) ** 2 for v in pos_vals)
        else:
            cap_vals = [self._safe_float(s.get("market_cap"), min_val=0.0) for s in stocks]
            cap_total = sum(cap_vals)
            if cap_total == 0:
                return 0.0, "Unknown"
            hhi = sum((v / cap_total) ** 2 for v in cap_vals)

        if hhi < 0.15:
            return hhi, "Low (Diversified)"
        if hhi < 0.25:
            return hhi, "Moderate"
        return hhi, "High (Concentrated)"

    def _generate_recommendation(self, risk: Dict, sentiment: Dict) -> str:
        sharpe = risk.get("sharpe_ratio", 0)
        mean_return = risk.get("mean_return", 0)
        vol = risk.get("volatility", 0)
        overall = sentiment.get("overall", {}) if "error" not in sentiment else {}
        positive_pct = overall.get("positive_pct", 0)
        negative_pct = overall.get("negative_pct", 0)

        if sharpe > 1.2 and positive_pct >= 50:
            return "STRONG BUY - High risk-adjusted momentum with positive sentiment"
        if (sharpe > 0.5 or mean_return > 0.5) and positive_pct >= 45:
            return "BUY - Constructive risk-adjusted trend with supportive sentiment"
        if sharpe < -0.5 and negative_pct > 50:
            return "SELL - Negative risk-adjusted trend with bearish sentiment"
        if vol > 28:
            return "HOLD - Elevated annualized volatility, maintain risk limits"
        return "HOLD - Balanced regional exposure, monitor earnings catalysts"

    def save_brief(self, brief: Dict, filename: Optional[str] = None):
        if filename is None:
            filename = f"morning_brief_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        try:
            with open(filename, "w", encoding="utf-8") as f:
                json.dump(brief, f, indent=2, ensure_ascii=False, default=str)
            logger.info(f"Brief saved to: {filename}")
            return filename
        except Exception as e:
            logger.error(f"Failed to save brief: {e}")
            return None

    def print_morning_brief(self, brief: Dict):
        summary = brief["summary"]
        print(
            f"\nPORTFOLIO: ${summary['total_portfolio_value_usd']:,.2f} USD | "
            f"PNL: ${summary['total_unrealized_pnl_usd']:,.2f} ({summary['total_unrealized_pnl_pct']:+.2f}%) | "
            f"VOL: {summary['annualized_volatility_pct']:.2f}% | SHARPE: {summary['sharpe_ratio']:.2f} | "
            f"SIGNAL: {summary['recommendation']}\n"
        )


def main():
    analyst = FinancialAnalysisAgent()
    if not analyst.api_data:
        print("No API data found. Run api_agent.py first.")
        return
    brief = analyst.generate_morning_brief()
    analyst.print_morning_brief(brief)
    analyst.save_brief(brief)


if __name__ == "__main__":
    main()
