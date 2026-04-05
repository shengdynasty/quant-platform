# Quant Research Platform

A local, full-stack quantitative research terminal that runs entirely on your machine — no cloud subscriptions, no API keys required beyond a free FRED key. Styled after a Bloomberg Terminal with a dark teal-on-navy color scheme, it brings institutional-grade analysis tools to your desktop.

---

## What It Does

Seven integrated modules in one web app:

| Module | What you can do |
|---|---|
| **Dashboard** | Live market snapshot — price charts for any ticker, macro indicators (CPI, GDP, unemployment) from FRED |
| **Backtester** | Run SMA crossover, RSI mean reversion, or momentum strategies on real historical price data with full performance metrics and SPY benchmark comparison |
| **Factor Explorer** | Fama-French 4-factor regression (Market, SMB, HML, Momentum) on any portfolio — plain-English interpretation of factor loadings and alpha |
| **Options Pricing** | Black-Scholes calculator with all 5 Greeks, plus at-expiry payoff diagrams for 7 option strategies |
| **Portfolio Optimizer** | Mean-variance optimization (max Sharpe, min variance, equal weight) with an efficient frontier chart and 300 Monte Carlo simulations |
| **AI Analyst** | Local AI (Ollama llama3.2) streaming commentary on your backtest results, factor exposures, portfolio allocations, or any open question |
| **Research Notebook** | Markdown note-taking with PDF export — save your analysis alongside the data |

---

## Tech Stack

### Backend
- **FastAPI** — async REST API with auto-generated OpenAPI docs at `/docs`
- **SQLAlchemy 2.0** — ORM with SQLite for local persistence (price cache, macro cache, factor data, backtest history, notes)
- **APScheduler** — refreshes price data every 24 hours and factor data every 7 days automatically
- **yfinance** — OHLCV price data for any ticker (stocks, ETFs, indices)
- **FRED REST API** — macroeconomic time series (CPI, GDP, unemployment, etc.)
- **statsmodels** — OLS regression for Fama-French factor analysis
- **scipy** — SLSQP optimization for portfolio construction
- **reportlab** — PDF generation for research notebook exports
- **httpx** — async HTTP client for streaming Ollama responses

### Frontend
- **React 18 + TypeScript** — component-based UI
- **Vite** — fast dev server and build tool
- **Tailwind CSS** — utility-first styling with a custom terminal color palette
- **Recharts** — LineChart, AreaChart, BarChart, ScatterChart, PieChart for all visualizations

### Data
- **Price data**: yfinance → cached in SQLite (24h TTL)
- **Macro data**: FRED REST API → cached in SQLite
- **Factor data**: Ken French Data Library (Dartmouth) → downloaded as ZIP, parsed, stored in SQLite (7-day TTL)
- **No database server required** — SQLite file lives in `data/quant.db`

---

## Project Structure

```
quant-platform/
├── backend/
│   ├── main.py                  # FastAPI app, CORS, lifespan (scheduler start/stop)
│   ├── scheduler.py             # APScheduler: price refresh (24h), factor refresh (7d)
│   ├── models/
│   │   ├── database.py          # SQLAlchemy engine, ORM models, create_tables()
│   │   └── schemas.py           # Pydantic v2 request/response models
│   ├── routers/
│   │   ├── data.py              # GET /data/prices, /data/macro
│   │   ├── backtest.py          # POST /backtest/run, GET /backtest/history
│   │   ├── factors.py           # POST /factors/analyze, POST /factors/refresh
│   │   ├── options.py           # POST /options/price, POST /options/payoff
│   │   ├── portfolio.py         # POST /portfolio/optimize
│   │   ├── ai.py                # POST /ai/analyze (streaming SSE)
│   │   └── notebook.py          # CRUD /notebook/notes, GET /notebook/notes/{id}/pdf
│   └── services/
│       ├── data_service.py      # yfinance fetch + SQLite cache logic
│       ├── backtest_engine.py   # Strategy implementations + metrics computation
│       ├── factor_service.py    # Ken French data download, OLS regression
│       ├── options_service.py   # Black-Scholes pricing + payoff diagrams
│       └── portfolio_service.py # Mean-variance optimization, efficient frontier
├── frontend/
│   ├── src/
│   │   ├── App.tsx              # Root component, keyboard shortcuts (1-7), page routing
│   │   ├── lib/api.ts           # All typed API calls, streamAI() SSE client
│   │   └── components/
│   │       ├── Sidebar.tsx
│   │       ├── Dashboard.tsx
│   │       ├── Backtester.tsx
│   │       ├── FactorExplorer.tsx
│   │       ├── OptionsModule.tsx
│   │       ├── PortfolioOptimizer.tsx
│   │       ├── AIAnalyst.tsx
│   │       └── ResearchNotebook.tsx
│   ├── tailwind.config.js       # Custom `t-*` color namespace
│   └── vite.config.ts
├── data/                        # SQLite database (auto-created on first run)
├── .env                         # FRED_API_KEY
└── requirements.txt
```

---

## Setup

### Prerequisites

- Python 3.10+
- Node.js 18+
- [Ollama](https://ollama.com/) installed and running locally (for the AI Analyst module)
- A free [FRED API key](https://fred.stlouisfed.org/docs/api/api_key.html) (takes ~30 seconds to register)

### 1. Clone the repo

```bash
git clone https://github.com/YOUR_USERNAME/quant-platform.git
cd quant-platform
```

### 2. Set your FRED API key

Edit `.env` in the project root:

```
FRED_API_KEY=your_key_here
```

### 3. Install Python dependencies

```bash
pip install -r requirements.txt
```

> **Note:** Dependencies use `>=` constraints to avoid conflicts with other installed packages (e.g. gradio).

### 4. Pull the AI model

```bash
ollama pull llama3.2
```

Any other Ollama model works too — edit the model name in `backend/routers/ai.py` at the `"model"` key in the Ollama request payload.

### 5. Install frontend dependencies

```bash
cd frontend
npm install
```

### 6. Start both servers

**Terminal 1 — Backend:**
```bash
cd backend
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## API Reference

All endpoints are documented interactively at [http://localhost:8000/docs](http://localhost:8000/docs).

### Data

| Method | Endpoint | Description |
|---|---|---|
| GET | `/data/prices?ticker=AAPL&start=2023-01-01&end=2024-01-01` | OHLCV price data (cached 24h) |
| GET | `/data/macro?series=CPIAUCSL` | FRED macro series (cached) |
| GET | `/data/macro/snapshot` | Latest value for CPI, GDP, UNRATE |

### Backtester

| Method | Endpoint | Description |
|---|---|---|
| POST | `/backtest/run` | Run a strategy, returns equity curve + metrics |
| GET | `/backtest/history` | Past backtest runs stored in SQLite |

**Strategies:**

- `sma_crossover` — params: `short_window` (default 20), `long_window` (default 50)
- `rsi_mean_reversion` — params: `period` (default 14), `oversold` (default 30), `overbought` (default 70)
- `momentum` — params: `lookback_days` (default 63), `top_n_pct` (default 0.3). Requires multiple tickers.

**Metrics returned:** CAGR, Sharpe ratio, Sortino ratio, max drawdown (with date), win rate, avg win/loss, annual volatility, total return, benchmark CAGR and Sharpe (vs SPY), full drawdown curve, trade log.

**Example request body:**
```json
{
  "tickers": ["AAPL"],
  "start_date": "2020-01-01",
  "end_date": "2024-01-01",
  "strategy_type": "sma_crossover",
  "parameters": {"short_window": 20, "long_window": 50},
  "initial_capital": 10000,
  "position_size": 0.95,
  "slippage_bps": 5,
  "commission_per_trade": 1.0
}
```

### Factor Analysis

| Method | Endpoint | Description |
|---|---|---|
| POST | `/factors/analyze` | Fama-French 4-factor OLS regression on a portfolio |
| POST | `/factors/refresh` | Force re-download of Ken French factor data |

**Returns:** Alpha (annualized, t-stat, p-value), R², adjusted R², and loadings for Market-RF, SMB, HML, UMD with t-stats and p-values, plus a plain-English interpretation string.

**Example request body:**
```json
{
  "holdings": [
    {"ticker": "AAPL", "weight": 0.5},
    {"ticker": "MSFT", "weight": 0.5}
  ],
  "start_date": "2020-01-01",
  "end_date": "2024-01-01"
}
```

### Options

| Method | Endpoint | Description |
|---|---|---|
| POST | `/options/price` | Black-Scholes price + all 5 Greeks |
| POST | `/options/payoff` | At-expiry payoff diagram (200 spot price points) |

**Greeks:** Delta, Gamma, Theta (per day), Vega (per 1% IV move), Rho (per 1% rate move)

**Payoff strategies:** `long_call`, `long_put`, `covered_call`, `protective_put`, `straddle`, `strangle`, `iron_condor`

### Portfolio Optimization

| Method | Endpoint | Description |
|---|---|---|
| POST | `/portfolio/optimize` | Max Sharpe, min variance, equal weight + efficient frontier |

**Returns:** Weights and stats (annual return, volatility, Sharpe) for each of the three portfolio types, 60 optimized efficient frontier points, and 300 random Monte Carlo simulation points for the scatter chart.

### AI Analyst

| Method | Endpoint | Description |
|---|---|---|
| POST | `/ai/analyze` | Streaming SSE — tokens stream as they generate |

**Modes:** `backtest_critic`, `factor_interpreter`, `portfolio_advisor`, `free_chat`

The AI receives structured context (your actual backtest results, factor loadings, or portfolio weights) and streams a response from Ollama. If Ollama is not running, returns a clear error message.

### Research Notebook

| Method | Endpoint | Description |
|---|---|---|
| GET | `/notebook/notes` | List all notes |
| POST | `/notebook/notes` | Create a note |
| GET | `/notebook/notes/{id}` | Get a single note |
| PUT | `/notebook/notes/{id}` | Update a note |
| DELETE | `/notebook/notes/{id}` | Delete a note |
| GET | `/notebook/notes/{id}/pdf` | Download note as PDF |

---

## How Each Module Works Internally

### Backtester

Price data is fetched via yfinance and cached in SQLite. On cache hit (< 24h old), no network call is made. Each strategy produces an equity curve (list of `{date, value}` points) and a trade log. SPY is fetched separately as a benchmark and normalized to the same initial capital. Metrics are computed in `_compute_metrics()`:

- **CAGR**: `(final / initial)^(1/years) - 1`
- **Sharpe**: `(CAGR - risk_free_rate) / annualized_volatility`
- **Sortino**: Uses only downside standard deviation in the denominator
- **Max Drawdown**: `min((equity - running_max) / running_max)` across all days
- **Win Rate**: Computed from paired buy→sell trades in the trade log

### Factor Explorer

Downloads Ken French's FF3 and momentum factor CSVs from Dartmouth (ZIP format) on first use, parses the `YYYYMMDD` date format, divides values by 100 (raw data is in percent), and caches daily factor returns in SQLite with a 7-day TTL. Portfolio returns are a weighted sum of individual ticker daily returns. OLS regression runs:

```
portfolio_excess_return = α + β₁(Mkt-RF) + β₂(SMB) + β₃(HML) + β₄(UMD) + ε
```

Alpha is the intercept, annualized by multiplying by 252. The `_interpret_loadings()` function generates plain-English commentary (e.g., "high-beta," "small-cap tilt," "value tilt").

### Options Pricing

Pure Black-Scholes closed-form implementation. Key math:

```
d1 = [ln(S/K) + (r + σ²/2)T] / (σ√T)
d2 = d1 - σ√T

Call price = S·N(d1) - K·e^(-rT)·N(d2)
Put price  = K·e^(-rT)·N(-d2) - S·N(-d1)
```

Greeks are derived analytically (not numerically). Theta is divided by 365 to give a per-calendar-day value. Vega and Rho are normalized to per-1%-change units for intuitive interpretation. Payoff diagrams sweep 200 spot prices from 60% to 140% of current spot.

### Portfolio Optimizer

Uses `scipy.optimize.minimize` with the SLSQP method. Two objectives:

1. **Max Sharpe**: Minimizes negative Sharpe ratio `-(return - rf) / volatility`
2. **Min Variance**: Minimizes `sqrt(w' Σ w)`

Constraints: weights sum to 1.0; each weight between `min_weight` and `max_weight` (configurable, defaults 0–40%). The efficient frontier traces 60 points by adding a return-equality constraint and sweeping across target return levels. 300 additional random Dirichlet-sampled portfolios provide visual density in the scatter chart.

### AI Analyst

Builds a structured prompt containing your real data (e.g., backtest metrics dict, factor regression output, portfolio weights) and streams tokens from Ollama's `/api/generate` endpoint via httpx async streaming. The frontend reads the SSE stream via `ReadableStream` and appends each token to the display in real time.

---

## Keyboard Shortcuts

| Key | Module |
|---|---|
| `1` | Dashboard |
| `2` | Backtester |
| `3` | Factor Explorer |
| `4` | Options Pricing |
| `5` | Portfolio Optimizer |
| `6` | AI Analyst |
| `7` | Research Notebook |

---

## Configuration

All configuration is in `.env` at the project root:

```env
FRED_API_KEY=your_fred_api_key_here
# DATABASE_URL is intentionally omitted — the backend computes an absolute path
# to quant-platform/data/quant.db automatically. Do not set DATABASE_URL here.
```

CORS is configured in `backend/main.py` to allow `localhost:5173` and `localhost:5174` (Vite's automatic fallback port). If you run the frontend on a different port, add it to the `allow_origins` list.

---

## Data Sources

| Source | What's used | Cost |
|---|---|---|
| Yahoo Finance (yfinance) | Stock/ETF OHLCV price history | Free |
| FRED (Federal Reserve) | Macroeconomic indicators (CPI, GDP, UNRATE, etc.) | Free, requires API key |
| Ken French Data Library | Fama-French 3-factor + momentum daily returns | Free, academic |
| Ollama | Local LLM inference | Free, runs on your hardware |

All data stays on your machine. Nothing is sent to external servers except the specific data requests (FRED API, yfinance, Ken French website).

---

## Troubleshooting

**SQLite / "unable to open database" error:**
Do not set `DATABASE_URL` in `.env`. The backend computes the correct absolute path automatically based on its own file location.

**"No price data" in Backtester:**
Check the ticker symbol — must be a valid Yahoo Finance ticker (e.g. `AAPL`, `SPY`, `BTC-USD`, `^GSPC`). Try a shorter date range first.

**Macro data shows `—` on Dashboard:**
Call `/data/macro?series=CPIAUCSL` once to seed each series in the cache. The snapshot endpoint only reads cached data and won't auto-fetch on first load.

**AI Analyst: "Ollama is not running":**
Make sure `ollama serve` is running in a terminal and you have pulled a model (`ollama pull llama3.2`).

**Frontend blank / CORS error:**
Ensure the backend is running on port 8000 before opening the frontend. If Vite grabbed port 5174 instead of 5173, both ports are whitelisted in the CORS config.

---

## Future Ideas

- More strategies: pairs trading, MACD, Bollinger Bands mean reversion
- Rolling Sharpe and rolling beta charts in Factor Explorer
- Correlation matrix and covariance heatmap in Portfolio Optimizer
- Volatility surface (implied vol across strikes and maturities) in Options
- Export backtest results and equity curves to CSV
- Multi-portfolio comparison in Backtester
