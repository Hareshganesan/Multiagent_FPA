# Multi-Agent Financial Portfolio Assistant (Multiagent_FPA)

A multi-agent Asian technology portfolio intelligence system combining live multi-currency FX normalization, historical quantitative risk analytics, local FinBERT news sentiment, FAISS semantic retrieval (RAG), Bull/Bear/Risk consensus debate, and a minimalist brutalist React + FastAPI web terminal.

Coverage: 19 equities across 4 Asian regions (East Asia, South Asia, Southeast Asia, Western Asia) and 7 exchanges (`TWSE`, `KRX`, `TSE`, `HKEX`, `NSE`, `SGX`, `TADAWUL`).

---

## Interface Previews

### 01 Overview — Live Sessions, USD Valuation, Equity Curve & Risk Telemetry

![Command Overview](docs/screenshots/01-overview.png)

### Cross-Stock Return Correlation Matrix & What-If Regional Rebalancer

![Correlation Matrix and Rebalancer](docs/screenshots/02-rebalancer-correlation.png)

### 02 Equities — Stock Deep-Dive & Multi-Agent Bull / Bear / Risk Debate

![Equities and Multi-Agent Debate](docs/screenshots/03-equities-debate.png)

---

## Architecture

```mermaid
flowchart LR
    API["API Agent (yfinance + Live FX)"] --> AN["Analysis Agent (90d Risk, Sharpe, Corr, Rebalance)"]
    API --> RET["Retriever Agent (MiniLM + FAISS)"]
    SCR["Scraping Agent (RSS + FinBERT)"] --> AN
    SCR --> RET
    AN --> GW["FastAPI Gateway (backend/main.py)"]
    RET --> GW
    LANG["Language Agent (google-genai + Bull/Bear/Risk Debate)"] --> GW
    VOX["Voice Agent (SpeechRecognition + gTTS)"] --> GW
    GW --> UI["React + Tailwind v4 Brutalist Terminal (frontend/)"]
```

### Agent Modules

| Module | File | Responsibility |
| :--- | :--- | :--- |
| API Agent | `agents/api_agent.py` | Batched 6-month Yahoo Finance download, concurrent earnings fetch, live USD FX conversion across 11 currencies, and persistent `agents/holdings.json` CRUD |
| Scraping Agent | `agents/scraping_agent.py` | Google News RSS ingestion, HTML cleanup, Firecrawl/BeautifulSoup extraction, and `ProsusAI/finbert` sentiment scoring with keyword fallback |
| Retriever Agent | `agents/retriever_agent.py` | Chunks market and sentiment outputs, generates `all-MiniLM-L6-v2` embeddings, and serves similarity search over FAISS (`agents/vector_store/`) |
| Analysis Agent | `agents/analysis_agent.py` | Computes FX-normalized portfolio P&L, annualized Volatility, Sharpe, Sortino, Historical Max Drawdown, Daily VaR (95%/99%), HHI concentration, N x N correlation matrix, and counterfactual rebalance simulation |
| Language Agent | `agents/language_agent.py` | Uses `google-genai` (`gemini-2.5-flash`) with SHA-256 response caching for RAG Q&A, morning briefs, and 3-role Bull/Bear/Risk debate (with deterministic quant fallback when offline) |
| Voice Agent | `agents/voice_agent.py` | Speech-to-text recognition and `gTTS` audio synthesis |
| Orchestrator | `orchestrator/orchestrator.py` | CLI coordinator for full pipeline, morning brief, quick analysis, sentiment check, and voice query workflows |

---

## Key Capabilities

* **Live Multi-Currency FX Normalization:** Converts local-currency quotes and market caps (`KRW`, `JPY`, `HKD`, `TWD`, `INR`, `IDR`, `SGD`, `THB`, `MYR`, `AED`, `SAR`, `USD`) into USD via live Yahoo Finance FX rates.
* **Historical Quantitative Risk Engine:** Aligns 90d+ daily return time series weighted by actual USD holdings (`shares * current_price_usd`) to compute annualized Volatility, Sharpe, Sortino, Max Drawdown, VaR (95%/99%), HHI, equity curve, and a cross-stock N x N Pearson correlation matrix.
* **Interactive What-If Rebalancer:** Adjust regional target allocation sliders or run `EQUAL WEIGHT` to simulate counterfactual volatility, Sharpe, drawdown, VaR, and HHI side-by-side against current positioning.
* **Editable Holdings Manager:** Add, update, or remove tickers (`shares`, `avg_cost`, `region`, `country`, `sector`) directly from the `02 EQUITIES` view (`agents/holdings.json`).
* **Multi-Agent Thesis Debate:** Generates structured Bull Analyst, Bear Analyst, and Risk Judge verdicts per equity—grounded in fundamentals and news citations—working with zero API keys via deterministic quant rules or upgraded via Gemini.
* **Live Asian Exchange Sessions:** Displays local market clocks and `OPEN` / `LUNCH` / `CLOSED` state for `TWSE`, `KRX`, `TSE`, `HKEX`, `NSE`, `SGX`, and `TADAWUL`.
* **Zero-Key Instant Usability:** Market sync, quantitative analytics, FAISS semantic search, FinBERT sentiment, holdings editing, rebalance simulation, and deterministic stock debate all run locally without requiring any external LLM API key.

---

## Tech Stack

* **Backend:** Python 3.10+, FastAPI, Uvicorn, Pydantic, Pandas, NumPy, yfinance
* **ML / RAG / LLM:** `transformers` (`ProsusAI/finbert`), `sentence-transformers` (`all-MiniLM-L6-v2`), `faiss-cpu`, `langchain<1.0`, `google-genai` (`gemini-2.5-flash`)
* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts
* **Testing:** `pytest`, FastAPI `TestClient` (`httpx`)
* **Legacy Interface:** Streamlit + Plotly (`streamlit_app/app.py`)

---

## Installation & Quick Start

### Prerequisites

* Python 3.10+
* Node.js 18+ and npm

### 1. Clone & Install Python Dependencies

```bash
git clone https://github.com/Hareshganesan/Multiagent_FPA.git
cd Multiagent_FPA

python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Build Frontend

```bash
cd frontend
npm install
npm run build
cd ..
```

### 3. Configure Environment Variables (Optional)

Create a `.env` file in the project root (or configure keys inside `05 AGENTS AND PIPELINE` in the UI):

```env
# Required only for Gemini Copilot, Morning Brief, and LLM Debate mode
GEMINI_API_KEY=your_gemini_api_key_here

# Optional
GEMINI_MODEL=gemini-2.5-flash
FIRECRAWL_API_KEY=your_firecrawl_api_key_here
FMP_API_KEY=your_fmp_api_key_here
```

### 4. Launch the Application

```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Or on Windows PowerShell:

```powershell
.\start_modern_ui.ps1
```

Open **http://127.0.0.1:8000** in your browser.

### Alternative Interfaces

* **CLI Orchestrator:** `python orchestrator/orchestrator.py`
* **Legacy Streamlit App:** `streamlit run streamlit_app/app.py`

---

## Testing

Run the unit and FastAPI integration test suite (requires `pytest` and `httpx`):

```bash
pytest -v
```

Covers currency inference, FX-normalized USD allocation/P&L math, historical Sharpe/VaR/drawdown/correlation calculations, and FastAPI endpoints (`/api/health`, `/api/portfolio`, `/api/holdings`, `/api/sessions`, `/api/debate/{symbol}`, `/api/rebalance/simulate`).

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Agent readiness, `.env` status, FAISS vector count, and live exchange sessions |
| `GET` | `/api/portfolio` | Consolidated FX-normalized holdings, market data, risk metrics, equity curve, correlation matrix, and news |
| `GET` | `/api/sessions` | Live local clock and `OPEN` / `LUNCH` / `CLOSED` state for 7 Asian exchanges |
| `GET` | `/api/holdings` | Read persistent portfolio holdings (`agents/holdings.json`) |
| `POST` | `/api/holdings` | Add or update a portfolio position |
| `DELETE` | `/api/holdings/{symbol}` | Remove a position |
| `POST` | `/api/holdings/reset` | Restore default 19-stock Asian tech portfolio |
| `GET` | `/api/search?q=...` | Semantic RAG search against FAISS vector store |
| `POST` | `/api/chat` | RAG-augmented portfolio Q&A (`google-genai`) |
| `POST` | `/api/brief` | Generate comprehensive morning brief (`google-genai`) |
| `POST` | `/api/debate/{symbol}` | Run 3-role Bull / Bear / Risk Manager consensus debate |
| `POST` | `/api/rebalance/simulate` | Simulate counterfactual risk/return under custom regional weights |
| `POST` | `/api/pipeline/run` | Trigger `quick_analysis`, `sentiment_check`, `rebuild_index`, or `full_pipeline` |
| `GET` | `/api/pipeline/status` | Poll background workflow progress and logs |
| `POST` | `/api/voice/tts` | Stream `gTTS` MP3 audio response |

---

## Project Structure

```text
Multiagent_FPA/
├── agents/                          # 6 specialized AI & quant agents + persisted data
│   ├── api_agent.py
│   ├── scraping_agent.py
│   ├── retriever_agent.py
│   ├── analysis_agent.py
│   ├── language_agent.py
│   ├── voice_agent.py
│   ├── holdings.json
│   └── vector_store/
├── backend/
│   └── main.py                      # FastAPI API gateway & SPA static server
├── docs/
│   └── screenshots/                 # README UI previews
├── frontend/                        # React 19 + TypeScript + Vite + Tailwind v4 UI
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
├── orchestrator/
│   └── orchestrator.py              # CLI workflow coordinator
├── streamlit_app/
│   └── app.py                       # Legacy Streamlit UI
├── tests/
│   └── test_quant_and_api.py        # pytest unit & API tests
├── requirements.txt
├── start_modern_ui.ps1
└── README.md
```

---

## Author

Ganesan P V — [@Hareshganesan](https://github.com/Hareshganesan)
