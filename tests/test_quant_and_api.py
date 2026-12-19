import sys
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent
AGENTS_DIR = PROJECT_ROOT / "agents"
if str(AGENTS_DIR) not in sys.path:
    sys.path.insert(0, str(AGENTS_DIR))
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import api_agent
from analysis_agent import FinancialAnalysisAgent
from backend.main import app


def _make_synthetic_api_data():
    """Build deterministic multi-currency 30-day dataset for quant unit tests."""
    dates = [f"2026-01-{day:02d}" for day in range(1, 31)]
    # Opposite daily moves with realistic variance so correlation is negative and Sharpe is finite
    rets_a = [1.8 if i % 2 == 0 else -1.5 for i in range(30)]
    rets_b = [-1.4 if i % 2 == 0 else 1.7 for i in range(30)]

    hist_a = [
        {"date": d, "close": 100.0, "close_usd": 100.0, "return_pct": r}
        for d, r in zip(dates, rets_a)
    ]
    hist_b = [
        {"date": d, "close": 1000.0, "close_usd": 10.0, "return_pct": r}
        for d, r in zip(dates, rets_b)
    ]

    return {
        "timestamp": "2026-02-01T00:00:00",
        "base_currency": "USD",
        "regions": {
            "East Asia": {
                "portfolio_size": 2,
                "market_data": {
                    "TSM": {
                        "current_price": 200.0,
                        "current_price_usd": 200.0,
                        "change_percent": 1.0,
                        "currency": "USD",
                        "market_cap": 1_000_000_000_000,
                        "market_cap_usd": 1_000_000_000_000,
                        "sector": "Technology",
                        "volume": 10_000_000,
                        "position_value_usd": 20_000.0,
                        "cost_basis_usd": 10_000.0,
                        "unrealized_pnl_usd": 10_000.0,
                        "history_90d": hist_a,
                    },
                    "005930.KS": {
                        "current_price": 100_000.0,
                        "current_price_usd": 75.0,
                        "change_percent": -0.8,
                        "currency": "KRW",
                        "market_cap": 500_000_000_000_000,
                        "market_cap_usd": 375_000_000_000,
                        "sector": "Technology",
                        "volume": 5_000_000,
                        "position_value_usd": 15_000.0,
                        "cost_basis_usd": 12_000.0,
                        "unrealized_pnl_usd": 3_000.0,
                        "history_90d": hist_b,
                    },
                },
                "earnings_data": {
                    "TSM": {"company_name": "TSMC", "earnings_growth": 0.35},
                    "005930.KS": {"company_name": "Samsung", "earnings_growth": -0.10},
                },
            }
        },
    }


def test_infer_currency_suffixes():
    assert api_agent.infer_currency("TSM") == "USD"
    assert api_agent.infer_currency("005930.KS") == "KRW"
    assert api_agent.infer_currency("6758.T") == "JPY"
    assert api_agent.infer_currency("TCS.BO") == "INR"
    assert api_agent.infer_currency("TLKM.JK") == "IDR"
    assert api_agent.infer_currency("2222.SR") == "SAR"
    assert api_agent.infer_currency("CUSTOM", {"currency": "hkd"}) == "HKD"


def test_quant_allocation_and_pnl_usd():
    analyst = FinancialAnalysisAgent(api_data=_make_synthetic_api_data(), sentiment_data={})
    alloc = analyst.calculate_portfolio_allocation()

    assert alloc["total_stocks"] == 2
    assert alloc["total_market_cap"] == 1_375_000_000_000.0
    assert alloc["total_portfolio_value_usd"] == 35_000.0
    assert alloc["total_cost_basis_usd"] == 22_000.0
    assert alloc["total_unrealized_pnl_usd"] == 13_000.0
    assert round(alloc["total_unrealized_pnl_pct"], 2) == 59.09


def test_quant_risk_and_correlation_math():
    analyst = FinancialAnalysisAgent(api_data=_make_synthetic_api_data(), sentiment_data={})
    risk = analyst.calculate_risk_metrics()

    assert risk["annualized_volatility_pct"] > 0
    assert -10.0 < risk["sharpe_ratio"] < 15.0
    assert risk["historical_max_drawdown_pct"] <= 0
    assert risk["value_at_risk_99"] <= risk["value_at_risk_95"]
    assert len(risk["equity_curve"]) == 30

    corr = risk["correlation_matrix"]
    assert corr["symbols"] == ["TSM", "005930.KS"]
    mat = np.array(corr["matrix"])
    assert np.allclose(np.diag(mat), [1.0, 1.0])
    # Synthetic series move inversely, so off-diagonal correlation must be strongly negative
    assert mat[0, 1] < -0.9
    assert risk["avg_pairwise_correlation"] < -0.9


def test_fastapi_endpoints():
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    body = r_health.json()
    assert all(body["agents"].values())

    r_port = client.get("/api/portfolio")
    assert r_port.status_code == 200
    pdata = r_port.json()
    assert "summary" in pdata
    assert len(pdata["stocks"]) >= 1

    r_hold = client.get("/api/holdings")
    assert r_hold.status_code == 200
    assert "TSM" in r_hold.json()["holdings"]

    r_sess = client.get("/api/sessions")
    assert r_sess.status_code == 200
    codes = {s["code"] for s in r_sess.json()["sessions"]}
    assert {"TWSE", "KRX", "TSE", "HKEX", "NSE", "SGX", "TADAWUL"}.issubset(codes)

    r_deb = client.post("/api/debate/TSM")
    assert r_deb.status_code == 200
    deb = r_deb.json()
    assert deb["symbol"] == "TSM"
    assert deb["action"] in {"ACCUMULATE", "HOLD", "TRIM"}
    assert 0 <= deb["conviction_score"] <= 100
    assert deb["bull_case"] and deb["bear_case"] and deb["risk_verdict"]

    r_sim = client.post(
        "/api/rebalance/simulate",
        json={
            "region_weights": {
                "East Asia": 25,
                "South Asia": 25,
                "Southeast Asia": 25,
                "Western Asia": 25,
            }
        },
    )
    assert r_sim.status_code == 200
    sim = r_sim.json()
    assert sim["hhi_score"] < 0.25
    assert len(sim["equity_curve"]) >= 10


def test_quant_edge_cases_and_rebalance_zero_weights():
    empty_analyst = FinancialAnalysisAgent(api_data={}, sentiment_data={})
    assert "error" in empty_analyst.calculate_portfolio_allocation()
    assert "error" in empty_analyst.calculate_risk_metrics()
    assert "error" in empty_analyst.simulate_rebalance({"East Asia": 100})

    analyst = FinancialAnalysisAgent(api_data=_make_synthetic_api_data(), sentiment_data={})
    sim_zero = analyst.simulate_rebalance({"East Asia": 0.0})
    assert sim_zero["normalized_region_weights_pct"]["East Asia"] == 100.0
    assert len(sim_zero["equity_curve"]) == 30


def test_analysis_agent_avoids_eager_retriever_import_and_filters_search():
    # Importing analysis_agent for quant math must not eagerly load retriever_agent/ML stack
    assert "retriever_agent" not in sys.modules

    analyst_no_rag = FinancialAnalysisAgent(api_data={}, sentiment_data={})
    assert "error" in analyst_no_rag.semantic_stock_search("TSMC")[0]

    class _StubRetriever:
        def retrieve(self, query: str, top_k: int = 5):
            return [
                {"metadata": {"type": "stock_data"}, "text": "TSMC market cap"},
                {"metadata": {"type": "macro_news"}, "text": "Unrelated macro"},
                {"metadata": {"type": "stock_sentiment"}, "text": "TSMC sentiment"},
            ]

    analyst_with_rag = FinancialAnalysisAgent(
        retriever=_StubRetriever(), api_data={}, sentiment_data={}
    )
    hits = analyst_with_rag.semantic_stock_search("TSMC", top_k=5)
    assert [h["metadata"]["type"] for h in hits] == ["stock_data", "stock_sentiment"]


def test_quant_handles_duplicate_dates_nonfinite_returns_and_flat_series():
    data = _make_synthetic_api_data()
    # Inject duplicate date, NaN, inf, and bad date into TSM history
    hist_tsm = data["regions"]["East Asia"]["market_data"]["TSM"]["history_90d"]
    hist_tsm.insert(2, {"date": hist_tsm[1]["date"], "return_pct": 9.9})
    hist_tsm.append({"date": "2026-02-01", "return_pct": float("nan")})
    hist_tsm.append({"date": "2026-02-02", "return_pct": float("inf")})
    hist_tsm.append({"date": "not-a-date", "return_pct": 1.0})

    # Add a flat (zero-variance) stock to ensure correlation diagonal remains 1.0
    dates = [f"2026-01-{day:02d}" for day in range(1, 31)]
    data["regions"]["East Asia"]["market_data"]["FLAT.HK"] = {
        "current_price": 50.0,
        "current_price_usd": 6.4,
        "change_percent": 0.0,
        "currency": "HKD",
        "market_cap_usd": 10_000_000_000,
        "sector": "Technology",
        "volume": 100_000,
        "position_value_usd": 5_000.0,
        "cost_basis_usd": 5_000.0,
        "history_90d": [{"date": d, "close": 50.0, "return_pct": 0.0} for d in dates],
    }

    analyst = FinancialAnalysisAgent(api_data=data, sentiment_data={})
    risk = analyst.calculate_risk_metrics()
    assert np.isfinite(risk["sharpe_ratio"])
    assert np.isfinite(risk["annualized_volatility_pct"])

    corr = risk["correlation_matrix"]
    assert corr["symbols"] == ["TSM", "005930.KS", "FLAT.HK"]
    mat = np.array(corr["matrix"])
    assert np.allclose(np.diag(mat), [1.0, 1.0, 1.0])

    # Non-finite / negative rebalance weights should normalize cleanly without NaNs
    sim = analyst.simulate_rebalance({"East Asia": float("nan")})
    assert sim["normalized_region_weights_pct"]["East Asia"] == 100.0
    assert np.isfinite(sim["sharpe_ratio"])


def test_fastapi_error_responses():
    client = TestClient(app)

    r_missing = client.post("/api/debate/NONEXISTENT_TICKER_XYZ")
    assert r_missing.status_code == 404

    r_empty_tts = client.post("/api/voice/tts", json={"text": "   "})
    assert r_empty_tts.status_code == 400

    r_bad_wf = client.post("/api/pipeline/run", json={"workflow": "unknown_workflow"})
    assert r_bad_wf.status_code == 400
    assert client.get("/api/pipeline/status").json()["status"] == "idle"


def test_holdings_validation_and_crud(tmp_path, monkeypatch):
    monkeypatch.setattr(api_agent, "HOLDINGS_FILE", tmp_path / "holdings.json")
    client = TestClient(app)

    invalid_payloads = [
        {"symbol": "   ", "shares": 10, "avg_cost": 50.0, "region": "East Asia"},
        {"symbol": "TSM", "shares": 10, "avg_cost": 50.0, "region": "   "},
        {"symbol": "TSM", "shares": 0, "avg_cost": 50.0, "region": "East Asia"},
        {"symbol": "TSM", "shares": -5, "avg_cost": 50.0, "region": "East Asia"},
        {"symbol": "TSM", "shares": 10, "avg_cost": -1.0, "region": "East Asia"},
        {"symbol": "TSM", "shares": float("nan"), "avg_cost": 50.0, "region": "East Asia"},
        {"symbol": "TSM", "shares": 10, "avg_cost": float("inf"), "region": "East Asia"},
    ]
    for payload in invalid_payloads:
        if any(isinstance(v, float) and (v != v or v == float("inf")) for v in payload.values()):
            # Standard JSON rejects NaN/Inf, so send raw JSON payload to test server-side validation too
            import json as _json

            raw = _json.dumps(payload)
            resp = client.post(
                "/api/holdings",
                content=raw,
                headers={"Content-Type": "application/json"},
            )
        else:
            resp = client.post("/api/holdings", json=payload)
        assert resp.status_code == 422

    # Holdings file should not have been created by rejected requests
    assert not (tmp_path / "holdings.json").exists()

    # Valid upsert + delete round-trip
    r_add = client.post(
        "/api/holdings",
        json={
            "symbol": " 2330.tw ",
            "shares": 100,
            "avg_cost": 950.0,
            "region": "East Asia",
            "country": "Taiwan",
            "sector": "Semiconductors",
        },
    )
    assert r_add.status_code == 200
    holdings = r_add.json()["holdings"]
    assert "2330.TW" in holdings
    assert holdings["2330.TW"]["shares"] == 100.0

    r_del = client.delete("/api/holdings/2330.TW")
    assert r_del.status_code == 200
    assert "2330.TW" not in r_del.json()["holdings"]


def test_quant_sanitizes_nonfinite_null_and_bool_market_fields():
    import json

    data = _make_synthetic_api_data()
    # Breakeven position with explicit 0.0 unrealized PnL must preserve 0.0, not NaN/fallback
    data["regions"]["East Asia"]["market_data"]["TSM"]["unrealized_pnl_usd"] = 0.0
    # Inject NaN, Inf, None, and bool fields in a noisy ticker
    data["regions"]["East Asia"]["market_data"]["NOISY.HK"] = {
        "current_price": float("nan"),
        "current_price_usd": None,
        "change_percent": float("inf"),
        "currency": "HKD",
        "market_cap": 2_000_000_000,
        "market_cap_usd": float("nan"),
        "sector": "Technology",
        "volume": True,
        "position_value_usd": None,
        "cost_basis_usd": float("nan"),
        "unrealized_pnl_usd": float("-inf"),
    }
    data["regions"]["East Asia"]["earnings_data"]["NOISY.HK"] = {
        "company_name": "Noisy Corp",
        "earnings_growth": float("nan"),
    }
    data["regions"]["East Asia"]["earnings_data"]["BOOL.HK"] = {
        "company_name": "Bool Corp",
        "earnings_growth": True,
    }

    analyst = FinancialAnalysisAgent(api_data=data, sentiment_data={})
    brief = analyst.generate_morning_brief()

    # Strict JSON serialization fails if any NaN/Inf leaked into allocation, risk, or earnings
    serialized = json.dumps(brief, allow_nan=False)
    assert serialized

    alloc = brief["allocation"]
    assert alloc["total_stocks"] == 3
    assert alloc["total_market_cap"] == 1_377_000_000_000.0
    assert alloc["total_portfolio_value_usd"] == 35_000.0

    surprises = brief["earnings_surprises"]
    analyzed_symbols = {
        item["symbol"]
        for bucket in ("beats", "misses", "in_line")
        for item in surprises[bucket]
    }
    assert analyzed_symbols == {"TSM", "005930.KS"}

    hhi, label = analyst._calculate_concentration_risk(
        [
            {"position_value_usd": None, "market_cap": 100.0},
            {"position_value_usd": float("nan"), "market_cap": 100.0},
        ]
    )
    assert hhi == 0.5
    assert label == "High (Concentrated)"


def test_deterministic_debate_sanitizes_nonfinite_na_and_bool_inputs():
    import json
    from language_agent import run_deterministic_debate

    noisy_stock = {
        "region": "East Asia",
        "sector": "Technology",
        "earnings_growth": True,
        "revenue_growth": "N/A",
        "profit_margins": float("nan"),
        "forward_pe": float("inf"),
        "pe_ratio": None,
        "change_percent": "N/A",
        "unrealized_pnl_pct": float("nan"),
        "position_value_usd": float("inf"),
        "sentiment": "neutral",
    }
    noisy_summary = {
        "total_portfolio_value_usd": None,
        "annualized_volatility_pct": "N/A",
        "hhi_score": float("nan"),
    }

    res = run_deterministic_debate(
        "NOISY.HK",
        noisy_stock,
        [{"title": "Valid headline"}, None, {"title": ""}],
        noisy_summary,
    )

    assert json.dumps(res, allow_nan=False)
    assert res["symbol"] == "NOISY.HK"
    assert res["action"] in {"ACCUMULATE", "HOLD", "TRIM"}
    assert "nan" not in res["risk_verdict"].lower()
    # Boolean True must not be treated as +100.0% earnings growth
    assert "+100.0%" not in res["bull_case"]
    assert res["citations"] == ["Valid headline"]


def test_portfolio_and_debate_sanitize_nonfinite_snapshot_json(tmp_path, monkeypatch):
    import json
    import backend.main as backend_main

    # Write a snapshot containing bare NaN / Infinity tokens (valid in Python json.dump)
    market_payload = {
        "timestamp": "2026-02-01T00:00:00",
        "base_currency": "USD",
        "regions": {
            "East Asia": {
                "market_data": {
                    "NOISY.TW": {
                        "company_name": "Noisy Semi",
                        "current_price": 100.0,
                        "current_price_usd": 3.1,
                        "change_percent": float("nan"),
                        "currency": "TWD",
                        "market_cap": 1_000_000_000,
                        "market_cap_usd": float("inf"),
                        "position_value_usd": 5_000.0,
                        "unrealized_pnl_pct": float("nan"),
                    }
                },
                "earnings_data": {
                    "NOISY.TW": {
                        "earnings_growth": "N/A",
                        "pe_ratio": float("nan"),
                        "forward_pe": True,
                    }
                },
            }
        },
    }
    brief_payload = {
        "timestamp": "2026-02-01T00:00:00",
        "summary": {
            "total_portfolio_value_usd": 5_000.0,
            "annualized_volatility_pct": float("nan"),
            "hhi_score": None,
        },
        "allocation": {},
        "risk_metrics": {},
        "earnings_surprises": {},
        "sentiment_trends": {},
    }

    (tmp_path / "multi_region_results_20260201_000000.json").write_text(
        json.dumps(market_payload), encoding="utf-8"
    )
    (tmp_path / "morning_brief_20260201_000000.json").write_text(
        json.dumps(brief_payload), encoding="utf-8"
    )

    monkeypatch.setattr(backend_main, "AGENTS_DIR", tmp_path)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    client = TestClient(app)
    r_port = client.get("/api/portfolio")
    assert r_port.status_code == 200
    port_json = r_port.json()
    assert len(port_json["stocks"]) == 1
    assert port_json["stocks"][0]["change_percent"] is None
    assert port_json["stocks"][0]["market_cap_usd"] is None
    assert port_json["summary"]["annualized_volatility_pct"] is None

    r_deb = client.post("/api/debate/NOISY.TW")
    assert r_deb.status_code == 200
    deb = r_deb.json()
    assert deb["symbol"] == "NOISY.TW"
    assert deb["mode"] == "deterministic_quant"
    assert "nan" not in deb["risk_verdict"].lower()




