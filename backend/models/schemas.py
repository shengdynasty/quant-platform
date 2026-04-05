from typing import Optional, List, Dict, Any
from pydantic import BaseModel
from datetime import datetime


# ── Data ──────────────────────────────────────────────────────────────────────

class PriceBar(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class MacroPoint(BaseModel):
    date: str
    value: float


# ── Backtest ──────────────────────────────────────────────────────────────────

class BacktestRequest(BaseModel):
    tickers: List[str]
    start_date: str
    end_date: str
    strategy_type: str  # sma_crossover | rsi_mean_reversion | momentum
    parameters: Dict[str, Any] = {}
    initial_capital: float = 100000.0
    position_size: float = 0.95
    slippage_bps: float = 5.0
    commission_per_trade: float = 1.0


class EquityPoint(BaseModel):
    date: str
    value: float
    benchmark: float


class DrawdownPoint(BaseModel):
    date: str
    drawdown: float


class BacktestMetrics(BaseModel):
    cagr: float
    sharpe_ratio: float
    sortino_ratio: float
    max_drawdown: float
    max_drawdown_date: str
    win_rate: float
    avg_win: float
    avg_loss: float
    total_trades: int
    total_return: float
    annual_volatility: float
    benchmark_cagr: float
    benchmark_sharpe: float


class BacktestResponse(BaseModel):
    run_id: int
    strategy_name: str
    tickers: List[str]
    start_date: str
    end_date: str
    equity_curve: List[EquityPoint]
    drawdown_curve: List[DrawdownPoint]
    metrics: BacktestMetrics
    trades: List[Dict[str, Any]]


class BacktestSummary(BaseModel):
    id: int
    timestamp: str
    strategy_name: str
    tickers: str
    sharpe_ratio: Optional[float]
    cagr: Optional[float]
    max_drawdown: Optional[float]


# ── Factors ───────────────────────────────────────────────────────────────────

class PortfolioHolding(BaseModel):
    ticker: str
    weight: float


class FactorAnalysisRequest(BaseModel):
    holdings: List[PortfolioHolding]
    start_date: str = "2019-01-01"
    end_date: Optional[str] = None


class FactorLoading(BaseModel):
    factor: str
    beta: float
    tstat: float
    pvalue: float


class FactorAnalysisResponse(BaseModel):
    alpha_annualized: float
    alpha_tstat: float
    alpha_pvalue: float
    r_squared: float
    adj_r_squared: float
    loadings: List[FactorLoading]
    interpretation: str


# ── Options ───────────────────────────────────────────────────────────────────

class OptionsPriceRequest(BaseModel):
    spot: float
    strike: float
    days_to_expiry: float
    risk_free_rate: float = 0.05
    implied_vol: float = 0.25
    option_type: str = "call"


class Greeks(BaseModel):
    delta: float
    gamma: float
    theta: float
    vega: float
    rho: float


class OptionsPriceResponse(BaseModel):
    price: float
    greeks: Greeks


class PayoffPoint(BaseModel):
    spot: float
    payoff: float


class OptionsPayoffRequest(BaseModel):
    strategy: str  # long_call|long_put|covered_call|protective_put|straddle|strangle|iron_condor
    spot: float
    strike: float
    strike2: Optional[float] = None
    strike3: Optional[float] = None
    strike4: Optional[float] = None
    days_to_expiry: float
    risk_free_rate: float = 0.05
    implied_vol: float = 0.25
    premium_paid: Optional[float] = None


# ── Portfolio ─────────────────────────────────────────────────────────────────

class PortfolioOptimizeRequest(BaseModel):
    tickers: List[str]
    start_date: str = "2019-01-01"
    end_date: Optional[str] = None
    risk_free_rate: float = 0.05
    max_weight: float = 0.4
    min_weight: float = 0.0


class FrontierPoint(BaseModel):
    volatility: float
    ret: float
    sharpe: float


class WeightEntry(BaseModel):
    ticker: str
    weight: float


class PortfolioStats(BaseModel):
    annual_return: float
    annual_volatility: float
    sharpe_ratio: float


class PortfolioOptimizeResponse(BaseModel):
    max_sharpe_weights: List[WeightEntry]
    min_var_weights: List[WeightEntry]
    equal_weights: List[WeightEntry]
    max_sharpe_stats: PortfolioStats
    min_var_stats: PortfolioStats
    equal_stats: PortfolioStats
    efficient_frontier: List[FrontierPoint]


# ── AI ────────────────────────────────────────────────────────────────────────

class AIRequest(BaseModel):
    mode: str  # backtest_critic|factor_interpreter|portfolio_advisor|free_chat
    message: str
    context: Optional[Dict[str, Any]] = None


# ── Notebook ──────────────────────────────────────────────────────────────────

class NoteCreate(BaseModel):
    title: str
    body: str = ""
    tags: str = ""
    linked_analysis_id: Optional[int] = None
    linked_analysis_type: Optional[str] = None


class NoteResponse(BaseModel):
    id: int
    title: str
    body: str
    tags: str
    timestamp: str
    linked_analysis_id: Optional[int]
    linked_analysis_type: Optional[str]
