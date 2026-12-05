from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
import json
import logging
import os
from pathlib import Path
import time
from typing import Dict, List, Optional

try:
    from crewai.tools import tool
except ImportError:
    def tool(*args, **kwargs):
        def decorator(func):
            return func
        return decorator

from dotenv import load_dotenv
import numpy as np
import pandas as pd
import requests
import yfinance as yf

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

AGENTS_DIR = Path(__file__).parent.resolve()
HOLDINGS_FILE = AGENTS_DIR / "holdings.json"
env_path = AGENTS_DIR.parent / ".env"
load_dotenv(dotenv_path=env_path)
fmp_api_key = os.getenv("FMP_API_KEY")

# ============================================================================
# REGIONAL & CURRENCY DEFINITIONS
# ============================================================================

ASIAN_REGIONS = {
    "east_asia": {
        "name": "East Asia",
        "countries": ["China", "Japan", "South Korea", "Taiwan", "Hong Kong", "Mongolia"],
        "major_exchanges": ["SSE", "TSE", "KRX", "TWSE", "HKEX", "MNX"],
        "timezone": "Asia/Shanghai",
    },
    "south_asia": {
        "name": "South Asia",
        "countries": ["India", "Pakistan", "Bangladesh", "Sri Lanka", "Nepal"],
        "major_exchanges": ["NSE", "BSE", "PSX", "DSE", "CSE", "NEPSE"],
        "timezone": "Asia/Kolkata",
    },
    "southeast_asia": {
        "name": "Southeast Asia",
        "countries": ["Singapore", "Malaysia", "Indonesia", "Thailand", "Vietnam", "Philippines"],
        "major_exchanges": ["SGX", "KLSE", "IDX", "SET", "HNX", "PSE"],
        "timezone": "Asia/Bangkok",
    },
    "central_asia": {
        "name": "Central Asia",
        "countries": ["Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan"],
        "major_exchanges": ["KASE", "UZX", "TMSX", "KGX", "TJX"],
        "timezone": "Asia/Almaty",
    },
    "west_asia": {
        "name": "Western Asia (Middle East)",
        "countries": ["Saudi Arabia", "UAE", "Israel", "Turkey", "Iran", "Qatar"],
        "major_exchanges": ["TASI", "ADX", "TASE", "BIST", "TSE", "QSE"],
        "timezone": "Asia/Riyadh",
    },
}

ASIAN_TECH_COMPANIES = {
    "east_asia": {
        "China": {"symbols": ["BABA", "9888.HK", "TCEHY", "0700.HK", "BIDU", "JD", "PDD"], "names": ["Alibaba", "Baidu HK", "Tencent ADR", "Tencent HK", "Baidu ADR", "JD.com", "Pinduoduo"]},
        "Japan": {"symbols": ["6758.T", "6501.T", "9984.T", "7974.T", "6861.T"], "names": ["Sony", "Hitachi", "SoftBank", "Nintendo", "Keyence"]},
        "South Korea": {"symbols": ["005930.KS", "000660.KS", "035720.KS", "035420.KS"], "names": ["Samsung Electronics", "SK Hynix", "Kakao", "NAVER"]},
        "Taiwan": {"symbols": ["TSM", "2330.TW", "2454.TW", "2357.TW"], "names": ["TSMC", "MediaTek", "Acer", "ASUS"]},
        "Hong Kong": {"symbols": ["0700.HK", "1211.HK", "9888.HK", "9618.HK"], "names": ["Tencent", "BYD", "Baidu", "JD.com"]},
    },
    "south_asia": {
        "India": {"symbols": ["TCS.BO", "INFY.BO", "WIPRO.BO", "HCLTECH.BO", "TECHM.BO"], "names": ["Tata Consultancy", "Infosys", "Wipro", "HCL Technologies", "Tech Mahindra"]},
        "Pakistan": {"symbols": ["PTCL.KA"], "names": ["PTCL (Pakistan Telecom)"]},
    },
    "southeast_asia": {
        "Singapore": {"symbols": ["U11.SI", "D05.SI", "S58.SI"], "names": ["UOB", "DBS Group", "SATS"]},
        "Malaysia": {"symbols": ["5185.KL", "1295.KL"], "names": ["AFFIN Bank", "Public Bank"]},
        "Thailand": {"symbols": ["ADVANC.BK", "TRUEIT.BK"], "names": ["AIS", "True Corporation"]},
        "Indonesia": {"symbols": ["TLKM.JK"], "names": ["Telkom Indonesia"]},
        "Vietnam": {"symbols": ["VNM"], "names": ["Vinamilk"]},
    },
    "central_asia": {"Kazakhstan": {"symbols": ["KZRYO.KZ"], "names": ["Kazakhtelecom"]}, "Uzbekistan": {"symbols": ["UZINDEX.UZ"], "names": ["Uzbekistan Index"]}},
    "west_asia": {
        "Saudi Arabia": {"symbols": ["2222.SR"], "names": ["Saudi Aramco"]},
        "UAE": {"symbols": ["EMAAR.AE"], "names": ["Emaar Properties"]},
        "Israel": {"symbols": ["CHKP"], "names": ["Check Point Software"]},
    },
}

SUFFIX_TO_CURRENCY = {
    ".KS": "KRW",
    ".KQ": "KRW",
    ".T": "JPY",
    ".HK": "HKD",
    ".TW": "TWD",
    ".TWO": "TWD",
    ".BO": "INR",
    ".NS": "INR",
    ".SI": "SGD",
    ".BK": "THB",
    ".JK": "IDR",
    ".KL": "MYR",
    ".AE": "AED",
    ".SR": "SAR",
    ".KA": "PKR",
    ".SS": "CNY",
    ".SZ": "CNY",
}

# Fallback units of local currency per 1 USD (used only if live Yahoo FX fails)
FALLBACK_FX_PER_USD = {
    "USD": 1.0,
    "KRW": 1390.0,
    "JPY": 153.0,
    "HKD": 7.78,
    "TWD": 32.4,
    "INR": 84.5,
    "SGD": 1.34,
    "THB": 34.5,
    "IDR": 15850.0,
    "MYR": 4.45,
    "AED": 3.6725,
    "SAR": 3.75,
    "PKR": 278.0,
    "CNY": 7.25,
    "ILS": 3.70,
}

DEFAULT_PORTFOLIO: Dict[str, Dict] = {
    "TSM": {"shares": 1000, "avg_cost": 95.50, "region": "East Asia", "country": "Taiwan", "sector": "Technology"},
    "005930.KS": {"shares": 500, "avg_cost": 71000, "region": "East Asia", "country": "South Korea", "sector": "Technology"},
    "0700.HK": {"shares": 200, "avg_cost": 400.00, "region": "East Asia", "country": "Hong Kong", "sector": "Technology"},
    "6758.T": {"shares": 300, "avg_cost": 4500.00, "region": "East Asia", "country": "Japan", "sector": "Technology"},
    "9888.HK": {"shares": 400, "avg_cost": 120.00, "region": "East Asia", "country": "Hong Kong", "sector": "Technology"},
    "BABA": {"shares": 250, "avg_cost": 85.00, "region": "East Asia", "country": "China", "sector": "Technology"},
    "9984.T": {"shares": 150, "avg_cost": 5800.00, "region": "East Asia", "country": "Japan", "sector": "Technology"},
    "000660.KS": {"shares": 300, "avg_cost": 128000, "region": "East Asia", "country": "South Korea", "sector": "Technology"},
    "TCS.BO": {"shares": 100, "avg_cost": 3500.00, "region": "South Asia", "country": "India", "sector": "Technology"},
    "INFY.BO": {"shares": 150, "avg_cost": 1800.00, "region": "South Asia", "country": "India", "sector": "Technology"},
    "WIPRO.BO": {"shares": 200, "avg_cost": 450.00, "region": "South Asia", "country": "India", "sector": "Technology"},
    "HCLTECH.BO": {"shares": 120, "avg_cost": 1200.00, "region": "South Asia", "country": "India", "sector": "Technology"},
    "ADVANC.BK": {"shares": 1000, "avg_cost": 200.00, "region": "Southeast Asia", "country": "Thailand", "sector": "Telecommunications"},
    "U11.SI": {"shares": 500, "avg_cost": 3.50, "region": "Southeast Asia", "country": "Singapore", "sector": "Technology"},
    "TLKM.JK": {"shares": 2000, "avg_cost": 3500.00, "region": "Southeast Asia", "country": "Indonesia", "sector": "Telecommunications"},
    "5185.KL": {"shares": 800, "avg_cost": 4.20, "region": "Southeast Asia", "country": "Malaysia", "sector": "Telecommunications"},
    "EMAAR.AE": {"shares": 500, "avg_cost": 8.50, "region": "Western Asia", "country": "UAE", "sector": "Real Estate/Tech"},
    "2222.SR": {"shares": 100, "avg_cost": 28.50, "region": "Western Asia", "country": "Saudi Arabia", "sector": "Energy/Tech"},
    "CHKP": {"shares": 120, "avg_cost": 165.00, "region": "Western Asia", "country": "Israel", "sector": "Technology"},
}


def convert_numpy(obj):
    """Convert NumPy types to Python native types for JSON serialization."""
    if isinstance(obj, dict):
        return {k: convert_numpy(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [convert_numpy(item) for item in obj]
    if isinstance(obj, np.ndarray):
        return obj.tolist()
    if isinstance(obj, np.floating):
        return float(obj)
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def infer_currency(symbol: str, info: Optional[Dict] = None) -> str:
    """Determine trading currency from ticker info or exchange suffix."""
    if info and isinstance(info.get("currency"), str) and info["currency"].strip():
        return info["currency"].strip().upper()
    sym_upper = symbol.upper()
    for suffix, ccy in SUFFIX_TO_CURRENCY.items():
        if sym_upper.endswith(suffix):
            return ccy
    return "USD"


def load_portfolio_holdings() -> Dict[str, Dict]:
    """Load editable portfolio holdings from holdings.json (seeding defaults on first run)."""
    if not HOLDINGS_FILE.exists():
        save_portfolio_holdings(DEFAULT_PORTFOLIO)
        return {k: dict(v) for k, v in DEFAULT_PORTFOLIO.items()}
    try:
        with open(HOLDINGS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and data:
            return data
    except Exception as e:
        logger.warning(f"Failed to read holdings.json, falling back to defaults: {e}")
    return {k: dict(v) for k, v in DEFAULT_PORTFOLIO.items()}


def save_portfolio_holdings(holdings: Dict[str, Dict]) -> Dict[str, Dict]:
    """Persist portfolio holdings cleanly to agents/holdings.json."""
    HOLDINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(HOLDINGS_FILE, "w", encoding="utf-8") as f:
        json.dump(holdings, f, indent=2, ensure_ascii=False)
    return holdings


def upsert_holding(
    symbol: str,
    shares: float,
    avg_cost: float,
    region: str,
    country: str = "",
    sector: str = "Technology",
) -> Dict[str, Dict]:
    """Add or update a single position in holdings.json."""
    holdings = load_portfolio_holdings()
    sym = symbol.strip().upper()
    holdings[sym] = {
        "shares": float(shares),
        "avg_cost": float(avg_cost),
        "region": region.strip(),
        "country": country.strip() or "Other",
        "sector": sector.strip() or "Technology",
    }
    return save_portfolio_holdings(holdings)


def delete_holding(symbol: str) -> Dict[str, Dict]:
    """Remove a symbol from holdings.json."""
    holdings = load_portfolio_holdings()
    sym = symbol.strip().upper()
    holdings.pop(sym, None)
    return save_portfolio_holdings(holdings)


def reset_holdings() -> Dict[str, Dict]:
    """Reset holdings.json back to the default 19 Asian tech positions."""
    return save_portfolio_holdings({k: dict(v) for k, v in DEFAULT_PORTFOLIO.items()})


def get_regional_portfolio(region: Optional[str] = None) -> Dict[str, Dict]:
    """Get portfolio filtered by region from persistent holdings."""
    portfolio = load_portfolio_holdings()
    if region:
        return {k: v for k, v in portfolio.items() if v.get("region") == region}
    return portfolio


# ============================================================================
# LIVE FX & BATCHED MARKET DATA FETCHING
# ============================================================================

def fetch_fx_rates_to_usd(currencies: List[str]) -> Dict[str, float]:
    """
    Fetch live units-per-USD FX rates for the given currency codes in one batched call.
    Example: {'JPY': 153.2, 'KRW': 1395.0, 'USD': 1.0} meaning 1 USD = rate * local_ccy.
    """
    rates: Dict[str, float] = {"USD": 1.0}
    needed = sorted({c.upper() for c in currencies if c and c.upper() != "USD"})
    if not needed:
        return rates

    fx_tickers = [f"{ccy}=X" for ccy in needed]
    try:
        df = yf.download(
            tickers=fx_tickers,
            period="5d",
            group_by="ticker",
            threads=True,
            progress=False,
        )
        for ccy in needed:
            pair = f"{ccy}=X"
            val = None
            try:
                if len(fx_tickers) == 1:
                    series = df["Close"].dropna()
                elif pair in df.columns.get_level_values(0):
                    series = df[pair]["Close"].dropna()
                else:
                    series = pd.Series(dtype=float)
                if not series.empty:
                    val = float(series.iloc[-1])
            except Exception:
                val = None
            if val and val > 0:
                rates[ccy] = round(val, 6)
            else:
                rates[ccy] = FALLBACK_FX_PER_USD.get(ccy, 1.0)
    except Exception as e:
        logger.warning(f"Live FX batch fetch failed, using fallbacks: {e}")
        for ccy in needed:
            rates[ccy] = FALLBACK_FX_PER_USD.get(ccy, 1.0)

    return rates


def _extract_ticker_history(df: pd.DataFrame, symbol: str, multi: bool) -> pd.DataFrame:
    if df is None or df.empty:
        return pd.DataFrame()
    try:
        if not multi:
            return df.dropna(subset=["Close"])
        if symbol in df.columns.get_level_values(0):
            return df[symbol].dropna(subset=["Close"])
    except Exception:
        return pd.DataFrame()
    return pd.DataFrame()


def _fetch_single_info(symbol: str) -> Dict:
    try:
        return yf.Ticker(symbol).info or {}
    except Exception:
        return {}


def fetch_market_data_yahoo(
    symbols: List[str],
    force_fresh: bool = True,
    holdings: Optional[Dict[str, Dict]] = None,
    fx_rates: Optional[Dict[str, float]] = None,
) -> Dict:
    """
    Fetch batched historical + current market data from Yahoo Finance and normalize to USD.
    Includes ~90d daily return history for downstream quantitative risk & correlation math.
    """
    results: Dict[str, Dict] = {}
    if not symbols:
        return results

    period = "6mo" if force_fresh else "3mo"
    try:
        hist_df = yf.download(
            tickers=symbols,
            period=period,
            group_by="ticker",
            threads=True,
            progress=False,
        )
    except Exception as e:
        logger.error(f"Batch yf.download failed: {e}")
        hist_df = pd.DataFrame()

    # Fetch metadata (company name, market cap, sector, currency) concurrently
    info_map: Dict[str, Dict] = {}
    with ThreadPoolExecutor(max_workers=min(8, max(1, len(symbols)))) as pool:
        futures = {pool.submit(_fetch_single_info, sym): sym for sym in symbols}
        for fut in as_completed(futures):
            sym = futures[fut]
            info_map[sym] = fut.result()

    # Determine currencies & fetch live FX once if not provided
    currencies = [infer_currency(sym, info_map.get(sym)) for sym in symbols]
    if fx_rates is None:
        fx_rates = fetch_fx_rates_to_usd(currencies)

    multi = len(symbols) > 1
    holdings = holdings or load_portfolio_holdings()

    for sym in symbols:
        hist = _extract_ticker_history(hist_df, sym, multi)
        info = info_map.get(sym, {})
        if hist.empty:
            results[sym] = {"error": "No data available", "timestamp": datetime.now().isoformat()}
            continue

        try:
            current_price = float(hist["Close"].iloc[-1])
            prev_price = float(hist["Close"].iloc[-2]) if len(hist) > 1 else current_price
            today_high = float(hist["High"].iloc[-1])
            today_low = float(hist["Low"].iloc[-1])
            volume = int(hist["Volume"].iloc[-1]) if pd.notna(hist["Volume"].iloc[-1]) else 0

            currency = infer_currency(sym, info)
            fx_per_usd = fx_rates.get(currency, FALLBACK_FX_PER_USD.get(currency, 1.0))
            usd_mult = 1.0 / fx_per_usd if fx_per_usd > 0 else 1.0

            raw_mcap = info.get("marketCap", "N/A")
            mcap_usd = round(float(raw_mcap) * usd_mult, 2) if isinstance(raw_mcap, (int, float)) else "N/A"

            pos = holdings.get(sym, {})
            shares = float(pos.get("shares", 0))
            avg_cost = float(pos.get("avg_cost", 0))
            current_price_usd = round(current_price * usd_mult, 4)
            position_value_usd = round(shares * current_price_usd, 2)
            cost_basis_usd = round(shares * avg_cost * usd_mult, 2)
            unrealized_pnl_usd = round(position_value_usd - cost_basis_usd, 2)
            unrealized_pnl_pct = (
                round((unrealized_pnl_usd / cost_basis_usd) * 100, 2) if cost_basis_usd > 0 else 0.0
            )

            # Build compact 90-day daily price & return history for risk/correlation math
            tail_hist = hist.tail(95).copy()
            tail_hist["ret"] = tail_hist["Close"].pct_change() * 100.0
            history_90d = []
            for dt_idx, row in tail_hist.iterrows():
                c_val = float(row["Close"])
                r_val = float(row["ret"]) if pd.notna(row["ret"]) else None
                history_90d.append(
                    {
                        "date": dt_idx.strftime("%Y-%m-%d"),
                        "close": round(c_val, 4),
                        "close_usd": round(c_val * usd_mult, 4),
                        "return_pct": round(r_val, 4) if r_val is not None else None,
                    }
                )

            change = current_price - prev_price
            change_pct = ((change / prev_price) * 100.0) if prev_price else 0.0

            results[sym] = {
                "current_price": round(current_price, 2),
                "previous_close": round(prev_price, 2),
                "change": round(change, 2),
                "change_percent": round(change_pct, 2),
                "currency": currency,
                "fx_rate_to_usd": fx_per_usd,
                "current_price_usd": current_price_usd,
                "volume": volume,
                "today_high": round(today_high, 2),
                "today_low": round(today_low, 2),
                "company_name": info.get("longName") or info.get("shortName") or sym,
                "market_cap": raw_mcap,
                "market_cap_usd": mcap_usd,
                "sector": info.get("sector") or pos.get("sector", "Technology"),
                "shares": shares,
                "avg_cost": avg_cost,
                "position_value_usd": position_value_usd,
                "cost_basis_usd": cost_basis_usd,
                "unrealized_pnl_usd": unrealized_pnl_usd,
                "unrealized_pnl_pct": unrealized_pnl_pct,
                "history_90d": history_90d,
                "source": "Yahoo Finance",
                "fetch_timestamp": datetime.now().isoformat(),
                "data_date": hist.index[-1].strftime("%Y-%m-%d"),
            }
        except Exception as e:
            logger.warning(f"Failed processing {sym}: {e}")
            results[sym] = {"error": str(e), "timestamp": datetime.now().isoformat()}

    return results


def fetch_earnings_data(symbols: List[str], force_fresh: bool = True) -> Dict:
    """Fetch earnings and valuation metrics concurrently from Yahoo Finance."""
    results: Dict[str, Dict] = {}
    if not symbols:
        return results

    def _get(sym: str) -> Dict:
        try:
            info = yf.Ticker(sym).info or {}
            return {
                "company_name": info.get("longName") or info.get("shortName") or sym,
                "last_reported_eps": info.get("trailingEps", "N/A"),
                "estimated_eps": info.get("forwardEps", "N/A"),
                "pe_ratio": info.get("trailingPE", "N/A"),
                "forward_pe": info.get("forwardPE", "N/A"),
                "earnings_growth": info.get("earningsGrowth", "N/A"),
                "revenue_growth": info.get("revenueGrowth", "N/A"),
                "profit_margins": info.get("profitMargins", "N/A"),
                "fetch_timestamp": datetime.now().isoformat(),
            }
        except Exception as e:
            return {"error": str(e), "timestamp": datetime.now().isoformat()}

    with ThreadPoolExecutor(max_workers=min(8, max(1, len(symbols)))) as pool:
        futures = {pool.submit(_get, sym): sym for sym in symbols}
        for fut in as_completed(futures):
            sym = futures[fut]
            results[sym] = fut.result()
    return results


# ============================================================================
# CREWAI TOOLS (Optional wrappers)
# ============================================================================

@tool("Fetches regional market summary")
def regional_market_summary_tool(region: str) -> Dict:
    """Fetch market data for all tech stocks in a specific Asian region."""
    portfolio = get_regional_portfolio(region)
    symbols = list(portfolio.keys())
    if not symbols:
        return {"error": f"No stocks found for region: {region}"}
    market_data = fetch_market_data_yahoo(symbols, force_fresh=True, holdings=portfolio)
    return {
        "region": region,
        "stocks_analyzed": len(symbols),
        "market_data": market_data,
        "portfolio": portfolio,
        "fetch_timestamp": datetime.now().isoformat(),
    }


@tool("Fetches cross-regional comparison")
def cross_regional_comparison_tool(regions: str) -> Dict:
    """Compare market performance across multiple Asian regions."""
    region_list = [r.strip() for r in regions.split(",")]
    comparison = {}
    for region in region_list:
        portfolio = get_regional_portfolio(region)
        symbols = list(portfolio.keys())
        if symbols:
            market_data = fetch_market_data_yahoo(symbols, force_fresh=True, holdings=portfolio)
            successful = sum(1 for d in market_data.values() if "error" not in d)
            avg_change = np.mean([d["change_percent"] for d in market_data.values() if "error" not in d]) if successful else 0.0
            comparison[region] = {
                "stocks_analyzed": len(symbols),
                "successful_fetches": successful,
                "avg_change_percent": round(float(avg_change), 2),
                "data": market_data,
                "fetch_timestamp": datetime.now().isoformat(),
            }
    return comparison


@tool("Fetches earnings analysis for a region")
def regional_earnings_analysis_tool(region: str) -> Dict:
    """Analyze earnings data for tech stocks in a specific region."""
    portfolio = get_regional_portfolio(region)
    symbols = list(portfolio.keys())
    if not symbols:
        return {"error": f"No stocks found for region: {region}"}
    earnings_data = fetch_earnings_data(symbols, force_fresh=True)
    return {
        "region": region,
        "stocks_analyzed": len(symbols),
        "earnings_data": earnings_data,
        "portfolio": portfolio,
        "fetch_timestamp": datetime.now().isoformat(),
    }


# ============================================================================
# ANALYSIS FUNCTIONS
# ============================================================================

def analyze_regional_performance(force_fresh: bool = True) -> Dict:
    """Analyze performance across all configured regions with FX normalization."""
    all_holdings = load_portfolio_holdings()
    all_symbols = list(all_holdings.keys())

    # Batch fetch ALL symbols + live FX rates once
    all_currencies = [infer_currency(sym) for sym in all_symbols]
    fx_rates = fetch_fx_rates_to_usd(all_currencies)
    all_market = fetch_market_data_yahoo(
        all_symbols, force_fresh=force_fresh, holdings=all_holdings, fx_rates=fx_rates
    )
    all_earnings = fetch_earnings_data(all_symbols, force_fresh=force_fresh)

    results = {
        "timestamp": datetime.now().isoformat(),
        "data_freshness": "fresh" if force_fresh else "cached",
        "base_currency": "USD",
        "fx_rates_to_usd": fx_rates,
        "total_stocks": len(all_symbols),
        "regions": {},
    }

    regions_present = sorted({v.get("region", "Other") for v in all_holdings.values()})
    for region_name in regions_present:
        portfolio = {k: v for k, v in all_holdings.items() if v.get("region") == region_name}
        symbols = list(portfolio.keys())
        market_data = {s: all_market[s] for s in symbols if s in all_market}
        earnings_data = {s: all_earnings[s] for s in symbols if s in all_earnings}

        successful_markets = sum(1 for d in market_data.values() if "error" not in d)
        successful_earnings = sum(1 for d in earnings_data.values() if "error" not in d)

        if successful_markets > 0:
            avg_change = float(np.mean([d["change_percent"] for d in market_data.values() if "error" not in d]))
            mcap_usd_total = sum(
                d["market_cap_usd"]
                for d in market_data.values()
                if "error" not in d and isinstance(d.get("market_cap_usd"), (int, float))
            )
            position_val_total = sum(
                d["position_value_usd"]
                for d in market_data.values()
                if "error" not in d and isinstance(d.get("position_value_usd"), (int, float))
            )
        else:
            avg_change = 0.0
            mcap_usd_total = 0.0
            position_val_total = 0.0

        results["regions"][region_name] = {
            "portfolio_size": len(symbols),
            "successful_market_fetches": successful_markets,
            "successful_earnings_fetches": successful_earnings,
            "average_change_percent": round(avg_change, 2),
            "total_market_cap": round(mcap_usd_total, 2),
            "total_market_cap_usd": round(mcap_usd_total, 2),
            "total_position_value_usd": round(position_val_total, 2),
            "market_data": market_data,
            "earnings_data": earnings_data,
            "portfolio": portfolio,
            "fetch_timestamp": datetime.now().isoformat(),
        }

    return results


def main():
    results = analyze_regional_performance(force_fresh=True)
    output_file = AGENTS_DIR / f"multi_region_results_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    results_clean = convert_numpy(results)
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(results_clean, f, indent=2, ensure_ascii=False, default=str)
    logger.info(f"Saved results to {output_file.name}")


if __name__ == "__main__":
    main()
