"""
FastAPI backend bridging the 6 Multiagent_FPA agents to the modern React frontend.
"""

from contextlib import contextmanager
from datetime import datetime
import io
import json
import math
import os
from pathlib import Path
import sys
import threading
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from dotenv import load_dotenv, set_key
from fastapi import FastAPI, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

BACKEND_DIR = Path(__file__).parent.resolve()
PROJECT_ROOT = BACKEND_DIR.parent
AGENTS_DIR = PROJECT_ROOT / "agents"
ORCHESTRATOR_DIR = PROJECT_ROOT / "orchestrator"
ENV_PATH = PROJECT_ROOT / ".env"
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

if str(AGENTS_DIR) not in sys.path:
    sys.path.insert(0, str(AGENTS_DIR))
if str(ORCHESTRATOR_DIR) not in sys.path:
    sys.path.insert(0, str(ORCHESTRATOR_DIR))

load_dotenv(ENV_PATH, override=True)

app = FastAPI(
    title="Multiagent FPA API",
    description="Modern API gateway for the 6-agent Asian Tech Portfolio Assistant",
    version="2.0.0",
)


def _sanitize_nonfinite(obj: Any, *, stringify: bool = True) -> Any:
    if isinstance(obj, float) and not math.isfinite(obj):
        return str(obj) if stringify else None
    if isinstance(obj, dict):
        return {k: _sanitize_nonfinite(v, stringify=stringify) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_nonfinite(v, stringify=stringify) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def _validation_exception_handler(request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": _sanitize_nonfinite(jsonable_encoder(exc.errors()))},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_cwd_lock = threading.Lock()
_agent_lock = threading.Lock()
_retriever_instance = None
_language_instance = None

_pipeline_state: Dict[str, Any] = {
    "status": "idle",
    "workflow": None,
    "step": None,
    "progress": 0,
    "logs": [],
    "started_at": None,
    "finished_at": None,
    "error": None,
}


@contextmanager
def in_agents_dir():
    """Run agent calls with AGENTS_DIR as cwd under a lock."""
    with _cwd_lock:
        original = os.getcwd()
        os.chdir(AGENTS_DIR)
        try:
            yield
        finally:
            os.chdir(original)


def _find_latest(pattern: str) -> Optional[Path]:
    files = sorted(AGENTS_DIR.glob(pattern))
    return files[-1] if files else None


def _load_json(path: Optional[Path]) -> Optional[Dict[str, Any]]:
    if not path or not path.exists():
        return None
    with open(path, "r", encoding="utf-8") as f:
        return _sanitize_nonfinite(json.load(f), stringify=False)


def _get_retriever():
    global _retriever_instance
    with _agent_lock:
        if _retriever_instance is None:
            with in_agents_dir():
                from retriever_agent import FinancialRetrieverAgent

                retriever = FinancialRetrieverAgent()
                if not retriever.load_index():
                    raise RuntimeError("Vector index not found. Run Rebuild Index first.")
                _retriever_instance = retriever
        return _retriever_instance


def _get_language_agent():
    global _language_instance
    load_dotenv(ENV_PATH, override=True)
    with _agent_lock:
        if _language_instance is None:
            with in_agents_dir():
                from language_agent import EnhancedLanguageAgent

                _language_instance = EnhancedLanguageAgent(max_requests=2)
        return _language_instance


def _append_log(msg: str, progress: Optional[int] = None, step: Optional[str] = None):
    ts = datetime.now().strftime("%H:%M:%S")
    _pipeline_state["logs"].append(f"[{ts}] {msg}")
    if len(_pipeline_state["logs"]) > 100:
        _pipeline_state["logs"] = _pipeline_state["logs"][-100:]
    if progress is not None:
        _pipeline_state["progress"] = progress
    if step is not None:
        _pipeline_state["step"] = step


class ChatRequest(BaseModel):
    query: str
    use_rag: bool = True


class TTSRequest(BaseModel):
    text: str


class PipelineRequest(BaseModel):
    workflow: str
    region: Optional[str] = None
    symbol: Optional[str] = None


class EnvSettingsRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    firecrawl_api_key: Optional[str] = None
    fmp_api_key: Optional[str] = None


class HoldingUpsertRequest(BaseModel):
    symbol: str
    shares: float
    avg_cost: float
    region: str
    country: str = ""
    sector: str = "Technology"

    @field_validator("symbol", "region")
    @classmethod
    def _must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be empty")
        return cleaned

    @field_validator("shares")
    @classmethod
    def _shares_must_be_positive_finite(cls, value: float) -> float:
        if not math.isfinite(value) or value <= 0:
            raise ValueError("shares must be a finite number greater than 0")
        return value

    @field_validator("avg_cost")
    @classmethod
    def _avg_cost_must_be_nonnegative_finite(cls, value: float) -> float:
        if not math.isfinite(value) or value < 0:
            raise ValueError("avg_cost must be a finite non-negative number")
        return value


class RebalanceRequest(BaseModel):
    region_weights: Dict[str, float]


EXCHANGE_SCHEDULES = [
    {"code": "TWSE", "tz": "Asia/Taipei", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 0), (13, 30))]},
    {"code": "KRX", "tz": "Asia/Seoul", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 0), (15, 30))]},
    {"code": "TSE", "tz": "Asia/Tokyo", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 0), (11, 30)), ((12, 30), (15, 0))]},
    {"code": "HKEX", "tz": "Asia/Hong_Kong", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 30), (12, 0)), ((13, 0), (16, 0))]},
    {"code": "NSE", "tz": "Asia/Kolkata", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 15), (15, 30))]},
    {"code": "SGX", "tz": "Asia/Singapore", "days": {0, 1, 2, 3, 4}, "sessions": [((9, 0), (12, 0)), ((13, 0), (17, 0))]},
    {"code": "TADAWUL", "tz": "Asia/Riyadh", "days": {6, 0, 1, 2, 3}, "sessions": [((10, 0), (15, 0))]},
]


def _get_asian_sessions() -> List[Dict[str, str]]:
    results = []
    for ex in EXCHANGE_SCHEDULES:
        now_local = datetime.now(ZoneInfo(ex["tz"]))
        wd = now_local.weekday()
        hhmm = (now_local.hour, now_local.minute)
        status = "CLOSED"
        if wd in ex["days"]:
            in_open = any(start <= hhmm < end for start, end in ex["sessions"])
            if in_open:
                status = "OPEN"
            elif len(ex["sessions"]) > 1 and ex["sessions"][0][1] <= hhmm < ex["sessions"][1][0]:
                status = "LUNCH"
        results.append(
            {
                "code": ex["code"],
                "local_time": now_local.strftime("%H:%M"),
                "status": status,
            }
        )
    return results


@app.get("/api/health")
def health_check():
    load_dotenv(ENV_PATH, override=True)
    api_file = _find_latest("multi_region_results_*.json")
    sentiment_file = _find_latest("regional_sentiment_*.json")
    analysis_file = _find_latest("morning_brief_*.json")
    metadata_file = AGENTS_DIR / "vector_store" / "metadata.json"

    vector_count = 0
    if metadata_file.exists():
        try:
            with open(metadata_file, "r", encoding="utf-8") as f:
                meta = json.load(f)
                if isinstance(meta, list):
                    vector_count = len(meta)
                elif isinstance(meta, dict):
                    docs = meta.get("documents") or meta.get("metadata")
                    vector_count = len(docs) if isinstance(docs, list) else meta.get("total_chunks", 0)
        except Exception:
            vector_count = 0

    agents_status = {
        "api_agent": (AGENTS_DIR / "api_agent.py").exists(),
        "scraping_agent": (AGENTS_DIR / "scraping_agent.py").exists(),
        "retriever_agent": (AGENTS_DIR / "retriever_agent.py").exists(),
        "analysis_agent": (AGENTS_DIR / "analysis_agent.py").exists(),
        "language_agent": (AGENTS_DIR / "language_agent.py").exists(),
        "voice_agent": (AGENTS_DIR / "voice_agent.py").exists(),
    }

    return {
        "status": "ok",
        "timestamp": datetime.now().isoformat(),
        "agents": agents_status,
        "env": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
            "firecrawl_configured": bool(os.getenv("FIRECRAWL_API_KEY")),
            "fmp_configured": bool(os.getenv("FMP_API_KEY")),
        },
        "files": {
            "market": {
                "filename": api_file.name if api_file else None,
                "updated_at": datetime.fromtimestamp(api_file.stat().st_mtime).isoformat() if api_file else None,
            },
            "sentiment": {
                "filename": sentiment_file.name if sentiment_file else None,
                "updated_at": datetime.fromtimestamp(sentiment_file.stat().st_mtime).isoformat() if sentiment_file else None,
            },
            "analysis": {
                "filename": analysis_file.name if analysis_file else None,
                "updated_at": datetime.fromtimestamp(analysis_file.stat().st_mtime).isoformat() if analysis_file else None,
            },
            "vector_store": {
                "ready": (AGENTS_DIR / "vector_store" / "faiss_index.bin").exists(),
                "vectors": vector_count,
            },
        },
        "sessions": _get_asian_sessions(),
        "pipeline": _pipeline_state,
    }


@app.get("/api/sessions")
def get_market_sessions():
    return {"sessions": _get_asian_sessions()}


@app.get("/api/portfolio")
def get_portfolio():
    api_file = _find_latest("multi_region_results_*.json")
    sentiment_file = _find_latest("regional_sentiment_*.json")
    analysis_file = _find_latest("morning_brief_*.json")

    api_data = _load_json(api_file)
    sentiment_data = _load_json(sentiment_file)
    analysis_data = _load_json(analysis_file)

    # Index sentiment by symbol across all regions
    sentiment_by_symbol: Dict[str, Dict[str, Any]] = {}
    news_articles: List[Dict[str, Any]] = []

    if sentiment_data and "regions" in sentiment_data:
        for region_name, region_obj in sentiment_data["regions"].items():
            for sym, stock_sent in region_obj.get("stocks", {}).items():
                summary = stock_sent.get("analysis_summary", {})
                sentiment_by_symbol[sym] = {
                    "region": region_name,
                    "overall_sentiment": summary.get("overall_sentiment", "neutral"),
                    "confidence": summary.get("confidence", 0),
                    "article_count": summary.get("total_articles", len(stock_sent.get("articles", []))),
                    "recommendation": stock_sent.get("recommendation", "HOLD"),
                    "sentiment_breakdown": stock_sent.get("sentiment_breakdown", {}),
                    "articles": stock_sent.get("articles", []),
                }
                for art in stock_sent.get("articles", []):
                    news_articles.append(
                        {
                            "symbol": sym,
                            "region": region_name,
                            "title": art.get("title", ""),
                            "link": art.get("link", ""),
                            "published": art.get("published", ""),
                            "source": art.get("source", ""),
                            "summary": art.get("summary", ""),
                            "headline_sentiment": art.get("headline_sentiment", "neutral"),
                            "headline_confidence": art.get("headline_confidence", 0),
                            "content_sentiment": art.get("content_sentiment", "neutral"),
                            "content_confidence": art.get("content_confidence", 0),
                            "scraping_method": art.get("scraping_method", "rss"),
                            "key_phrases": art.get("key_phrases", []),
                        }
                    )

    # Build unified stock records
    stocks: List[Dict[str, Any]] = []
    if api_data and "regions" in api_data:
        for region_name, region_obj in api_data["regions"].items():
            market_map = region_obj.get("market_data", {})
            earnings_map = region_obj.get("earnings_data", {})
            portfolio_map = region_obj.get("portfolio", {})

            for sym, m in market_map.items():
                if not isinstance(m, dict) or "error" in m:
                    continue
                e = earnings_map.get(sym, {}) if isinstance(earnings_map.get(sym), dict) else {}
                p = portfolio_map.get(sym, {}) if isinstance(portfolio_map.get(sym), dict) else {}
                s = sentiment_by_symbol.get(sym, {})

                stocks.append(
                    {
                        "symbol": sym,
                        "company_name": m.get("company_name") or e.get("company_name") or sym,
                        "region": region_name,
                        "country": p.get("country", ""),
                        "sector": m.get("sector") or p.get("sector", "Technology"),
                        "current_price": m.get("current_price"),
                        "previous_close": m.get("previous_close"),
                        "change": m.get("change"),
                        "change_percent": m.get("change_percent"),
                        "volume": m.get("volume"),
                        "today_high": m.get("today_high"),
                        "today_low": m.get("today_low"),
                        "market_cap": m.get("market_cap"),
                        "market_cap_usd": m.get("market_cap_usd"),
                        "currency": m.get("currency", "USD"),
                        "fx_rate_to_usd": m.get("fx_rate_to_usd", 1.0),
                        "current_price_usd": m.get("current_price_usd"),
                        "position_value_usd": m.get("position_value_usd"),
                        "cost_basis_usd": m.get("cost_basis_usd"),
                        "unrealized_pnl_usd": m.get("unrealized_pnl_usd"),
                        "unrealized_pnl_pct": m.get("unrealized_pnl_pct"),
                        "data_date": m.get("data_date"),
                        "shares": p.get("shares", m.get("shares")),
                        "avg_cost": p.get("avg_cost", m.get("avg_cost")),
                        "last_reported_eps": e.get("last_reported_eps"),
                        "estimated_eps": e.get("estimated_eps"),
                        "pe_ratio": e.get("pe_ratio"),
                        "forward_pe": e.get("forward_pe"),
                        "earnings_growth": e.get("earnings_growth"),
                        "revenue_growth": e.get("revenue_growth"),
                        "profit_margins": e.get("profit_margins"),
                        "sentiment": s.get("overall_sentiment", "neutral"),
                        "sentiment_confidence": s.get("confidence", 0),
                        "recommendation": s.get("recommendation", "🟡 HOLD"),
                        "article_count": s.get("article_count", 0),
                        "articles": s.get("articles", []),
                    }
                )

    return {
        "files": {
            "market": api_file.name if api_file else None,
            "sentiment": sentiment_file.name if sentiment_file else None,
            "analysis": analysis_file.name if analysis_file else None,
        },
        "timestamps": {
            "market": api_data.get("timestamp") if api_data else None,
            "sentiment": sentiment_data.get("timestamp") if sentiment_data else None,
            "analysis": analysis_data.get("timestamp") if analysis_data else None,
        },
        "base_currency": (api_data or {}).get("base_currency", "USD"),
        "fx_rates_to_usd": (api_data or {}).get("fx_rates_to_usd", {}),
        "summary": (analysis_data or {}).get("summary", {}),
        "allocation": (analysis_data or {}).get("allocation", {}),
        "risk_metrics": (analysis_data or {}).get("risk_metrics", {}),
        "earnings_surprises": (analysis_data or {}).get("earnings_surprises", {}),
        "sentiment_trends": (analysis_data or {}).get("sentiment_trends", {}),
        "regions_market": (api_data or {}).get("regions", {}),
        "regions_sentiment": (sentiment_data or {}).get("regions", {}),
        "stocks": stocks,
        "news_articles": news_articles,
    }


@app.get("/api/holdings")
def list_holdings():
    from api_agent import load_portfolio_holdings

    return {"holdings": load_portfolio_holdings()}


@app.post("/api/holdings")
def save_holding(req: HoldingUpsertRequest):
    from api_agent import upsert_holding

    holdings = upsert_holding(
        symbol=req.symbol,
        shares=req.shares,
        avg_cost=req.avg_cost,
        region=req.region,
        country=req.country,
        sector=req.sector,
    )
    return {"success": True, "holdings": holdings}


@app.delete("/api/holdings/{symbol}")
def remove_holding(symbol: str):
    from api_agent import delete_holding

    holdings = delete_holding(symbol)
    return {"success": True, "holdings": holdings}


@app.post("/api/holdings/reset")
def reset_all_holdings():
    from api_agent import reset_holdings

    holdings = reset_holdings()
    return {"success": True, "holdings": holdings}


@app.get("/api/search")
def semantic_search(q: str = Query(..., min_length=1), top_k: int = Query(5, ge=1, le=20)):
    try:
        retriever = _get_retriever()
        with in_agents_dir():
            results = retriever.retrieve(q, top_k=top_k)
        return {"query": q, "count": len(results), "results": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/chat")
def chat_with_copilot(req: ChatRequest):
    load_dotenv(ENV_PATH, override=True)
    if not os.getenv("GEMINI_API_KEY"):
        return {
            "success": False,
            "needs_api_key": True,
            "error": "GEMINI_API_KEY is not configured. Add it in Settings or .env to use Gemini Q&A.",
        }

    try:
        lang = _get_language_agent()
        retriever = None
        if req.use_rag:
            try:
                retriever = _get_retriever()
            except Exception:
                retriever = None

        with in_agents_dir():
            all_data = lang.load_all_agent_data()
            result = lang.answer_with_rag(req.query, retriever, all_data)
        return result
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/api/brief")
def generate_brief():
    load_dotenv(ENV_PATH, override=True)
    if not os.getenv("GEMINI_API_KEY"):
        return {
            "success": False,
            "needs_api_key": True,
            "error": "GEMINI_API_KEY is not configured. Add it in Settings or .env to generate an AI Morning Brief.",
        }

    try:
        lang = _get_language_agent()
        with in_agents_dir():
            all_data = lang.load_all_agent_data()
            result = lang.generate_comprehensive_brief(all_data)
        return result
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/api/debate/{symbol}")
def run_stock_debate(symbol: str):
    load_dotenv(ENV_PATH, override=True)
    portfolio = get_portfolio()
    target = next((s for s in portfolio["stocks"] if s["symbol"].upper() == symbol.upper()), None)
    if not target:
        raise HTTPException(status_code=404, detail=f"Symbol '{symbol}' not found in latest market snapshot")

    articles = target.get("articles", [])
    summary = portfolio.get("summary", {})

    if os.getenv("GEMINI_API_KEY"):
        try:
            lang = _get_language_agent()
            with in_agents_dir():
                return _sanitize_nonfinite(
                    lang.debate_stock(target["symbol"], target, articles, summary),
                    stringify=False,
                )
        except Exception as e:
            # Graceful fallback to deterministic quant debate if Gemini fails/rate-limits
            from language_agent import run_deterministic_debate

            res = run_deterministic_debate(target["symbol"], target, articles, summary)
            res["fallback_reason"] = str(e)
            return _sanitize_nonfinite(res, stringify=False)

    from language_agent import run_deterministic_debate

    return _sanitize_nonfinite(
        run_deterministic_debate(target["symbol"], target, articles, summary),
        stringify=False,
    )


@app.post("/api/rebalance/simulate")
def simulate_portfolio_rebalance(req: RebalanceRequest):
    with in_agents_dir():
        from analysis_agent import FinancialAnalysisAgent

        analyst = FinancialAnalysisAgent()
        result = analyst.simulate_rebalance(req.region_weights)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@app.post("/api/voice/tts")
def text_to_speech_endpoint(req: TTSRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    try:
        from gtts import gTTS

        buf = io.BytesIO()
        tts = gTTS(text=req.text[:2500], lang="en", slow=False)
        tts.write_to_fp(buf)
        buf.seek(0)
        return StreamingResponse(buf, media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/settings/env")
def save_env_settings(req: EnvSettingsRequest):
    global _language_instance
    if not ENV_PATH.exists():
        ENV_PATH.write_text("", encoding="utf-8")

    updated = []
    if req.gemini_api_key is not None and req.gemini_api_key.strip():
        set_key(str(ENV_PATH), "GEMINI_API_KEY", req.gemini_api_key.strip())
        updated.append("GEMINI_API_KEY")
    if req.firecrawl_api_key is not None and req.firecrawl_api_key.strip():
        set_key(str(ENV_PATH), "FIRECRAWL_API_KEY", req.firecrawl_api_key.strip())
        updated.append("FIRECRAWL_API_KEY")
    if req.fmp_api_key is not None and req.fmp_api_key.strip():
        set_key(str(ENV_PATH), "FMP_API_KEY", req.fmp_api_key.strip())
        updated.append("FMP_API_KEY")

    load_dotenv(ENV_PATH, override=True)
    with _agent_lock:
        _language_instance = None

    return {
        "success": True,
        "updated": updated,
        "env": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
            "firecrawl_configured": bool(os.getenv("FIRECRAWL_API_KEY")),
            "fmp_configured": bool(os.getenv("FMP_API_KEY")),
        },
    }


def _run_pipeline_worker(workflow: str, region: Optional[str], symbol: Optional[str]):
    global _retriever_instance
    try:
        _pipeline_state.update(
            {
                "status": "running",
                "workflow": workflow,
                "step": "Initializing",
                "progress": 5,
                "logs": [],
                "started_at": datetime.now().isoformat(),
                "finished_at": None,
                "error": None,
            }
        )
        _append_log(f"Starting workflow: {workflow}", progress=10, step="Starting")

        with in_agents_dir():
            if workflow == "quick_analysis":
                _append_log("Fetching live Yahoo Finance data via API Agent...", progress=25, step="API Agent")
                import api_agent

                api_results = api_agent.analyze_regional_performance(force_fresh=True)
                api_out = f"multi_region_results_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                with open(api_out, "w", encoding="utf-8") as f:
                    json.dump(api_results, f, indent=2, default=str)
                _append_log(f"Saved market data: {api_out}", progress=65, step="Analysis Agent")

                from analysis_agent import FinancialAnalysisAgent

                analyst = FinancialAnalysisAgent()
                brief = analyst.generate_morning_brief()
                brief_out = f"morning_brief_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                analyst.save_brief(brief, brief_out)
                _append_log(f"Saved analysis brief: {brief_out}", progress=100, step="Completed")

            elif workflow == "sentiment_check":
                _append_log("Scraping regional news sentiment...", progress=30, step="Scraping Agent")
                from scraping_agent import EnhancedMultiRegionScrapingAgent

                scraper = EnhancedMultiRegionScrapingAgent(use_firecrawl=bool(os.getenv("FIRECRAWL_API_KEY")))
                regions = [region] if region else ["East Asia", "South Asia", "Southeast Asia"]
                all_sentiment = {"timestamp": datetime.now().isoformat(), "regions": {}}
                for idx, reg in enumerate(regions):
                    _append_log(f"Analyzing sentiment for {reg}...", progress=30 + int((idx + 1) / len(regions) * 55))
                    all_sentiment["regions"][reg] = scraper.analyze_regional_sentiment(reg)
                sent_out = f"regional_sentiment_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                scraper.save_results(all_sentiment, sent_out)
                _append_log(f"Saved sentiment report: {sent_out}", progress=100, step="Completed")

            elif workflow == "rebuild_index":
                _append_log("Rebuilding FAISS vector index from latest agent JSONs...", progress=35, step="Retriever Agent")
                from retriever_agent import FinancialRetrieverAgent

                retriever = FinancialRetrieverAgent()
                api_file = _find_latest("multi_region_results_*.json")
                sent_file = _find_latest("regional_sentiment_*.json")
                stats = retriever.build_index_from_files(
                    api_file.name if api_file else "",
                    sent_file.name if sent_file else "",
                )
                retriever.save_index()
                with _agent_lock:
                    _retriever_instance = retriever
                _append_log(f"Rebuilt FAISS index ({stats.get('total_chunks', 0)} chunks)", progress=100, step="Completed")

            elif workflow == "full_pipeline":
                _append_log("Step 1/4: Fetching live market data (API Agent)...", progress=15, step="API Agent")
                import api_agent

                api_results = api_agent.analyze_regional_performance(force_fresh=True)
                api_out = f"multi_region_results_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                with open(api_out, "w", encoding="utf-8") as f:
                    json.dump(api_results, f, indent=2, default=str)
                _append_log(f"Saved {api_out}", progress=35, step="Scraping Agent")

                _append_log("Step 2/4: Scraping news sentiment...", progress=40, step="Scraping Agent")
                from scraping_agent import EnhancedMultiRegionScrapingAgent

                scraper = EnhancedMultiRegionScrapingAgent(use_firecrawl=bool(os.getenv("FIRECRAWL_API_KEY")))
                regions = [region] if region else ["East Asia", "South Asia", "Southeast Asia"]
                all_sentiment = {"timestamp": datetime.now().isoformat(), "regions": {}}
                for reg in regions:
                    _append_log(f"Scraping {reg}...")
                    all_sentiment["regions"][reg] = scraper.analyze_regional_sentiment(reg)
                sent_out = f"regional_sentiment_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                scraper.save_results(all_sentiment, sent_out)
                _append_log(f"Saved {sent_out}", progress=70, step="Retriever Agent")

                _append_log("Step 3/4: Building FAISS index...", progress=75, step="Retriever Agent")
                from retriever_agent import FinancialRetrieverAgent

                retriever = FinancialRetrieverAgent()
                stats = retriever.build_index_from_files(api_out, sent_out)
                retriever.save_index()
                with _agent_lock:
                    _retriever_instance = retriever
                _append_log(f"Indexed {stats.get('total_chunks', 0)} chunks", progress=88, step="Analysis Agent")

                _append_log("Step 4/4: Running quantitative analysis...", progress=92, step="Analysis Agent")
                from analysis_agent import FinancialAnalysisAgent

                analyst = FinancialAnalysisAgent(retriever)
                brief = analyst.generate_morning_brief()
                brief_out = f"morning_brief_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                analyst.save_brief(brief, brief_out)
                _append_log(f"Saved {brief_out}", progress=100, step="Completed")
            else:
                raise ValueError(f"Unknown workflow: {workflow}")

        _pipeline_state["status"] = "completed"
        _pipeline_state["finished_at"] = datetime.now().isoformat()
    except Exception as e:
        _append_log(f"Error: {e}")
        _pipeline_state["status"] = "failed"
        _pipeline_state["error"] = str(e)
        _pipeline_state["finished_at"] = datetime.now().isoformat()


VALID_WORKFLOWS = {"quick_analysis", "sentiment_check", "rebuild_index", "full_pipeline"}


@app.post("/api/pipeline/run")
def run_pipeline(req: PipelineRequest):
    if req.workflow not in VALID_WORKFLOWS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown workflow: {req.workflow}. Expected one of {sorted(VALID_WORKFLOWS)}",
        )
    if _pipeline_state["status"] == "running":
        raise HTTPException(status_code=409, detail="A pipeline job is already running")
    thread = threading.Thread(
        target=_run_pipeline_worker,
        args=(req.workflow, req.region, req.symbol),
        daemon=True,
    )
    thread.start()
    return {"started": True, "workflow": req.workflow}


@app.get("/api/pipeline/status")
def pipeline_status():
    return _pipeline_state


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        dist_root = FRONTEND_DIST.resolve()
        target = (dist_root / full_path).resolve()
        if full_path and target.is_relative_to(dist_root) and target.is_file():
            return FileResponse(target)
        return FileResponse(dist_root / "index.html")
