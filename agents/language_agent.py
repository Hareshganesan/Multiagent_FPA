"""
Enhanced Language Agent - Modern google-genai SDK, SHA-256 caching,
and Multi-Agent Bull / Bear / Risk Manager Consensus Debate.
"""

from collections import deque
from datetime import datetime, timedelta
import hashlib
import json
import logging
import math
import os
from pathlib import Path
import time
from typing import Dict, List, Optional

from dotenv import load_dotenv

load_dotenv()

try:
    from google import genai
    from google.genai import types as genai_types
    NEW_GENAI_AVAILABLE = True
except ImportError:
    NEW_GENAI_AVAILABLE = False

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


class RateLimiter:
    """Rate limiter for Gemini API requests."""

    def __init__(self, max_requests: int = 4, time_window: int = 60):
        self.max_requests = max_requests
        self.time_window = time_window
        self.requests = deque()

    def wait_if_needed(self):
        now = time.time()
        while self.requests and self.requests[0] < now - self.time_window:
            self.requests.popleft()
        if len(self.requests) >= self.max_requests:
            wait_time = self.time_window - (now - self.requests[0]) + 1
            if wait_time > 0:
                time.sleep(wait_time)
                self.requests.popleft()
        self.requests.append(time.time())


def _finite_float(
    value: object,
    default: Optional[float] = None,
    min_val: Optional[float] = None,
) -> Optional[float]:
    """Parse a finite float, rejecting None, bools, NaN/Inf, and non-numeric strings."""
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


def run_deterministic_debate(
    symbol: str,
    stock_data: Dict,
    articles: List[Dict],
    portfolio_summary: Dict,
) -> Dict:
    """
    Deterministic multi-perspective Bull vs Bear vs Risk Manager synthesis
    grounded in actual FX-normalized fundamentals and news sentiment.
    Works with zero external API keys.
    """
    eg = _finite_float(stock_data.get("earnings_growth"))
    rg = _finite_float(stock_data.get("revenue_growth"))
    pm = _finite_float(stock_data.get("profit_margins"))
    fwd_pe = _finite_float(stock_data.get("forward_pe"))
    pe = _finite_float(stock_data.get("pe_ratio"))
    chg = _finite_float(stock_data.get("change_percent"), default=0.0) or 0.0
    pnl_pct = _finite_float(stock_data.get("unrealized_pnl_pct"), default=0.0) or 0.0
    pos_val = _finite_float(stock_data.get("position_value_usd"), default=0.0, min_val=0.0) or 0.0
    total_val = (
        _finite_float(portfolio_summary.get("total_portfolio_value_usd"), default=0.0, min_val=0.0)
        or 0.0
    )
    ann_vol = (
        _finite_float(portfolio_summary.get("annualized_volatility_pct"), default=0.0, min_val=0.0)
        or 0.0
    )
    hhi_score = _finite_float(portfolio_summary.get("hhi_score"), default=0.0, min_val=0.0) or 0.0
    weight_pct = (pos_val / total_val * 100.0) if total_val > 0 else 0.0
    sent = str(stock_data.get("sentiment") or "neutral").lower()
    safe_articles = [a for a in (articles or []) if isinstance(a, dict)]

    bull_points = []
    if eg is not None and eg > 0:
        bull_points.append(f"Earnings growth is +{eg * 100:.1f}% YoY.")
    if rg is not None and rg > 0:
        bull_points.append(f"Top-line revenue expanding +{rg * 100:.1f}%.")
    if pm is not None and pm > 0.15:
        bull_points.append(f"Healthy profit margin at {pm * 100:.1f}%.")
    if sent == "positive":
        bull_points.append(f"News sentiment skews positive across {len(safe_articles)} recent articles.")
    if pnl_pct > 10:
        bull_points.append(f"Position is profitable (+{pnl_pct:.1f}% unrealized gain).")
    if not bull_points:
        bull_points.append(
            f"Provides regional diversification in {stock_data.get('region', 'Asia')} ({stock_data.get('sector', 'Tech')})."
        )

    bear_points = []
    if chg < -1.5:
        bear_points.append(f"Session drawdown of {chg:.2f}% indicates short-term selling pressure.")
    if eg is not None and eg < 0:
        bear_points.append(f"Earnings contraction of {eg * 100:.1f}% weighs on momentum.")
    if fwd_pe is not None and fwd_pe > 30:
        bear_points.append(f"Elevated forward P/E multiple ({fwd_pe:.1f}x) leaves slim valuation margin.")
    elif pe is not None and pe > 35:
        bear_points.append(f"Trailing P/E ({pe:.1f}x) trades at a growth premium.")
    if weight_pct > 25:
        bear_points.append(f"Single-name concentration is high at {weight_pct:.1f}% of USD portfolio.")
    if sent == "negative":
        bear_points.append("Recent headlines reflect negative news flow.")
    if not bear_points:
        bear_points.append("Exposed to cross-currency FX swings and regional semiconductor/macro cycles.")

    score = 50
    if eg is not None:
        score += 15 if eg > 0.1 else (-12 if eg < -0.05 else 0)
    if rg is not None:
        score += 10 if rg > 0.08 else (-8 if rg < 0 else 0)
    if sent == "positive":
        score += 10
    elif sent == "negative":
        score -= 12
    if weight_pct > 30:
        score -= 10
    if chg < -3:
        score -= 6
    score = max(15, min(92, score))

    if score >= 68 and weight_pct <= 25:
        action = "ACCUMULATE"
    elif score < 42 or weight_pct > 35:
        action = "TRIM"
    else:
        action = "HOLD"

    risk_verdict = (
        f"Portfolio weight is {weight_pct:.1f}% (${pos_val:,.0f} USD). "
        f"Portfolio annualized vol is {ann_vol:.1f}% "
        f"with HHI {hhi_score:.3f}. "
        f"Recommended stance: {action} (conviction {score}/100)."
    )

    return {
        "symbol": symbol,
        "mode": "deterministic_quant",
        "model": "quant-rules-v1",
        "bull_case": " ".join(bull_points),
        "bear_case": " ".join(bear_points),
        "risk_verdict": risk_verdict,
        "conviction_score": score,
        "action": action,
        "citations": [a.get("title", "") for a in safe_articles[:3] if a.get("title")],
    }


class EnhancedLanguageAgent:
    """
    Modern Gemini Language Agent with deterministic SHA-256 caching
    and Bull/Bear/Risk multi-agent consensus debate.
    """

    def __init__(self, api_key: Optional[str] = None, max_requests: int = 4):
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY not found in environment variables")
        if not NEW_GENAI_AVAILABLE:
            raise ImportError("google-genai package is not installed")

        self.model_name = DEFAULT_MODEL
        self.client = genai.Client(api_key=self.api_key)
        self.rate_limiter = RateLimiter(max_requests=max_requests, time_window=60)
        self.cache: Dict[str, Dict] = {}
        self.cache_file = "llm_cache.json"
        self._load_cache()
        logger.info(f"Enhanced Language Agent initialized ({self.model_name})")

    def _load_cache(self):
        if os.path.exists(self.cache_file):
            try:
                with open(self.cache_file, "r", encoding="utf-8") as f:
                    self.cache = json.load(f)
            except Exception:
                self.cache = {}

    def _save_cache(self):
        try:
            with open(self.cache_file, "w", encoding="utf-8") as f:
                json.dump(self.cache, f, indent=2, ensure_ascii=False)
        except Exception as e:
            logger.error(f"Failed to save cache: {e}")

    @staticmethod
    def _get_cache_key(prompt: str) -> str:
        return hashlib.sha256(prompt.encode("utf-8")).hexdigest()

    def _check_cache(self, prompt: str) -> Optional[str]:
        key = self._get_cache_key(prompt)
        if key in self.cache:
            try:
                cached = self.cache[key]
                cache_time = datetime.fromisoformat(cached["timestamp"])
                if datetime.now() - cache_time < timedelta(hours=1):
                    return cached["response"]
            except Exception:
                return None
        return None

    def _cache_response(self, prompt: str, response: str):
        key = self._get_cache_key(prompt)
        self.cache[key] = {
            "timestamp": datetime.now().isoformat(),
            "response": response,
        }
        self._save_cache()

    def _generate_text(self, prompt: str, json_mode: bool = False) -> tuple[str, bool]:
        cached = self._check_cache(prompt)
        if cached:
            return cached, True

        self.rate_limiter.wait_if_needed()
        config = genai_types.GenerateContentConfig(
            temperature=0.4 if json_mode else 0.7,
            max_output_tokens=2048,
            response_mime_type="application/json" if json_mode else "text/plain",
        )
        resp = self.client.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=config,
        )
        text = resp.text or ""
        self._cache_response(prompt, text)
        return text, False

    def load_all_agent_data(self) -> Dict:
        data = {
            "api_agent": None,
            "scraping_agent": None,
            "analysis_agent": None,
            "retriever_available": os.path.exists("vector_store/faiss_index.bin"),
            "timestamp": datetime.now().isoformat(),
        }
        for key, pattern in [
            ("api_agent", "multi_region_results_*.json"),
            ("scraping_agent", "regional_sentiment_*.json"),
            ("analysis_agent", "morning_brief_*.json"),
        ]:
            files = sorted(Path(".").glob(pattern))
            if files:
                try:
                    with open(files[-1], "r", encoding="utf-8") as f:
                        data[key] = json.load(f)
                except Exception as e:
                    logger.error(f"Failed to load {key}: {e}")
        return data

    def _build_comprehensive_context(self, all_data: Dict) -> str:
        context = "COMPREHENSIVE PORTFOLIO DATA:\n\n"
        if all_data.get("api_agent"):
            api_data = all_data["api_agent"]
            context += "1. REGIONAL MARKET DATA (USD NORMALIZED):\n"
            for region, region_data in api_data.get("regions", {}).items():
                context += (
                    f"- {region}: Avg Change {region_data.get('average_change_percent', 0):.2f}%, "
                    f"Market Cap USD ${region_data.get('total_market_cap_usd', region_data.get('total_market_cap', 0)):,.0f}, "
                    f"Position Value USD ${region_data.get('total_position_value_usd', 0):,.2f}\n"
                )
        if all_data.get("scraping_agent"):
            scrape_data = all_data["scraping_agent"]
            context += "\n2. SENTIMENT ANALYSIS:\n"
            for region, region_data in scrape_data.get("regions", {}).items():
                s = region_data.get("regional_sentiment", {})
                context += (
                    f"- {region}: Positive {s.get('positive_stocks', 0)}, "
                    f"Negative {s.get('negative_stocks', 0)}, Trend {s.get('overall_trend', 'neutral').upper()}\n"
                )
        if all_data.get("analysis_agent"):
            s = all_data["analysis_agent"].get("summary", {})
            context += (
                "\n3. QUANTITATIVE RISK AND PNL:\n"
                f"- Portfolio Value USD: ${s.get('total_portfolio_value_usd', 0):,.2f}\n"
                f"- Unrealized P&L USD: ${s.get('total_unrealized_pnl_usd', 0):,.2f} ({s.get('total_unrealized_pnl_pct', 0):.2f}%)\n"
                f"- Annualized Volatility: {s.get('annualized_volatility_pct', s.get('volatility', 0)):.2f}%\n"
                f"- Sharpe Ratio: {s.get('sharpe_ratio', 0):.2f} | Sortino: {s.get('sortino_ratio', 0):.2f}\n"
                f"- Historical Max Drawdown: {s.get('historical_max_drawdown_pct', 0):.2f}%\n"
                f"- HHI Concentration: {s.get('hhi_score', 0):.3f} ({s.get('concentration_risk', 'N/A')})\n"
                f"- Earnings Beats/Misses: {s.get('earnings_beats', 0)} / {s.get('earnings_misses', 0)}\n"
                f"- Signal: {s.get('recommendation', 'HOLD')}\n"
            )
        return context

    def generate_comprehensive_brief(self, all_data: Dict) -> Dict:
        try:
            context = self._build_comprehensive_context(all_data)
            prompt = (
                "You are a senior Asian tech portfolio strategist. Deliver a concise, data-driven "
                "morning brief (3-4 paragraphs, plain text, no emojis) covering USD portfolio value "
                "and P&L, regional performance, sentiment signals, risk metrics (volatility, Sharpe, "
                "drawdown, concentration), and actionable positioning.\n\n"
                f"{context}"
            )
            text, cached = self._generate_text(prompt)
            return {
                "timestamp": datetime.now().isoformat(),
                "query_type": "comprehensive_brief",
                "brief_text": text,
                "model": self.model_name,
                "cached": cached,
                "success": True,
            }
        except Exception as e:
            return {"timestamp": datetime.now().isoformat(), "error": str(e), "success": False}

    def answer_with_rag(self, query: str, retriever=None, all_data: Optional[Dict] = None) -> Dict:
        try:
            retrieved_docs = retriever.retrieve(query, top_k=4) if retriever else []
            rag_context = "\n\n".join(
                f"Document {i + 1} (Relevance {doc.get('relevance', 0):.2f}):\n{doc.get('content', '')[:400]}"
                for i, doc in enumerate(retrieved_docs)
            )
            structured_context = self._build_comprehensive_context(all_data or {})
            prompt = (
                "Answer the portfolio question concisely using the retrieved context and quantitative "
                "metrics below. Cite exact numbers and tickers. Use plain text without emojis.\n\n"
                f"QUESTION: {query}\n\nRETRIEVED CONTEXT:\n{rag_context}\n\n"
                f"STRUCTURED PORTFOLIO DATA:\n{structured_context}"
            )
            text, cached = self._generate_text(prompt)
            return {
                "timestamp": datetime.now().isoformat(),
                "query": query,
                "answer": text,
                "model": self.model_name,
                "documents_used": len(retrieved_docs),
                "cached": cached,
                "success": True,
            }
        except Exception as e:
            return {"timestamp": datetime.now().isoformat(), "query": query, "error": str(e), "success": False}

    def debate_stock(
        self,
        symbol: str,
        stock_data: Dict,
        articles: List[Dict],
        portfolio_summary: Dict,
    ) -> Dict:
        """
        Run structured Bull Analyst vs Bear Analyst vs Risk Judge debate via Gemini,
        returning JSON with citations and conviction score.
        """
        headlines = [a.get("title", "") for a in articles[:5] if a.get("title")]
        fact_sheet = {
            "symbol": symbol,
            "company_name": stock_data.get("company_name"),
            "region": stock_data.get("region"),
            "sector": stock_data.get("sector"),
            "currency": stock_data.get("currency"),
            "price_usd": stock_data.get("current_price_usd"),
            "session_change_pct": stock_data.get("change_percent"),
            "position_value_usd": stock_data.get("position_value_usd"),
            "unrealized_pnl_pct": stock_data.get("unrealized_pnl_pct"),
            "pe_ratio": stock_data.get("pe_ratio"),
            "forward_pe": stock_data.get("forward_pe"),
            "earnings_growth": stock_data.get("earnings_growth"),
            "revenue_growth": stock_data.get("revenue_growth"),
            "profit_margins": stock_data.get("profit_margins"),
            "sentiment": stock_data.get("sentiment"),
            "portfolio_hhi": portfolio_summary.get("hhi_score"),
            "portfolio_vol_pct": portfolio_summary.get("annualized_volatility_pct"),
            "recent_headlines": headlines,
        }
        prompt = (
            "Simulate a concise 3-agent investment committee debate on this equity.\n"
            "Roles: (1) Bull Analyst, (2) Bear Analyst, (3) Risk Manager Judge.\n"
            "Return STRICT JSON with keys: "
            "bull_case (string, 2-3 sentences citing numbers), "
            "bear_case (string, 2-3 sentences citing risks/valuation), "
            "risk_verdict (string, 2-3 sentences on position sizing & portfolio fit), "
            "conviction_score (integer 0-100), "
            "action ('ACCUMULATE' | 'HOLD' | 'TRIM'), "
            "citations (array of up to 3 headline or metric strings).\n\n"
            f"DATA:\n{json.dumps(fact_sheet, default=str)}"
        )
        text, cached = self._generate_text(prompt, json_mode=True)
        parsed = json.loads(text)
        return {
            "symbol": symbol,
            "mode": "gemini_multi_agent",
            "model": self.model_name,
            "cached": cached,
            "bull_case": parsed.get("bull_case", ""),
            "bear_case": parsed.get("bear_case", ""),
            "risk_verdict": parsed.get("risk_verdict", ""),
            "conviction_score": int(parsed.get("conviction_score", 50)),
            "action": str(parsed.get("action", "HOLD")).upper(),
            "citations": parsed.get("citations", headlines[:3]),
        }

    def save_response(self, response: Dict, filename: Optional[str] = None):
        if filename is None:
            filename = f"llm_response_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(filename, "w", encoding="utf-8") as f:
            json.dump(response, f, indent=2, ensure_ascii=False)
        return filename
