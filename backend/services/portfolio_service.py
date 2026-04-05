import numpy as np
import pandas as pd
from scipy.optimize import minimize
from typing import List, Dict, Optional, Tuple
from sqlalchemy.orm import Session

from services.data_service import get_price_data


def _build_returns(tickers: List[str], start: str, end: str, db: Session) -> pd.DataFrame:
    frames = {}
    for t in tickers:
        data = get_price_data(t, start, end, db)
        if not data:
            continue
        s = pd.Series(
            {d["date"]: d["close"] for d in data}, name=t, dtype=float
        )
        frames[t] = s

    if not frames:
        return pd.DataFrame()

    prices = pd.DataFrame(frames).sort_index().dropna(how="all")
    returns = prices.pct_change(fill_method=None).dropna()
    return returns


def _portfolio_stats(weights: np.ndarray, mean_ret: np.ndarray, cov: np.ndarray) -> Tuple[float, float, float]:
    ret = float(np.dot(weights, mean_ret))
    vol = float(np.sqrt(weights @ cov @ weights))
    sharpe = ret / vol if vol > 0 else 0.0
    return ret, vol, sharpe


def optimize_portfolio(
    tickers: List[str],
    start: str,
    end: str,
    db: Session,
    risk_free_rate: float = 0.05,
    max_weight: float = 0.40,
    min_weight: float = 0.00,
) -> Dict:
    returns = _build_returns(tickers, start, end, db)
    if returns.empty or len(returns.columns) < 2:
        raise ValueError("Need at least 2 tickers with price data to optimize.")

    tickers = list(returns.columns)
    n = len(tickers)

    mean_ret = returns.mean().values * 252
    cov = returns.cov().values * 252

    bounds = [(min_weight, max_weight)] * n
    constraints = [{"type": "eq", "fun": lambda w: np.sum(w) - 1}]
    x0 = np.array([1.0 / n] * n)

    # ── Max Sharpe ────────────────────────────────────────────────────────────
    def neg_sharpe(w):
        ret, vol, _ = _portfolio_stats(w, mean_ret, cov)
        excess = ret - risk_free_rate
        return -excess / vol if vol > 0 else 0.0

    ms_res = minimize(neg_sharpe, x0, method="SLSQP", bounds=bounds, constraints=constraints,
                      options={"ftol": 1e-9, "maxiter": 1000})
    ms_weights = ms_res.x if ms_res.success else x0

    # ── Min Variance ──────────────────────────────────────────────────────────
    def portfolio_vol(w):
        return float(np.sqrt(w @ cov @ w))

    mv_res = minimize(portfolio_vol, x0, method="SLSQP", bounds=bounds, constraints=constraints,
                      options={"ftol": 1e-9, "maxiter": 1000})
    mv_weights = mv_res.x if mv_res.success else x0

    # ── Equal weight ──────────────────────────────────────────────────────────
    eq_weights = np.array([1.0 / n] * n)

    def stats_dict(w):
        r, v, s = _portfolio_stats(w, mean_ret, cov)
        sr = (r - risk_free_rate) / v if v > 0 else 0.0
        return {"annual_return": round(r, 4), "annual_volatility": round(v, 4), "sharpe_ratio": round(sr, 4)}

    # ── Efficient Frontier (500 simulated + optimised points) ─────────────────
    target_returns = np.linspace(mean_ret.min(), mean_ret.max(), 60)
    frontier = []

    for target in target_returns:
        c = constraints + [{"type": "eq", "fun": lambda w, t=target: np.dot(w, mean_ret) - t}]
        res = minimize(portfolio_vol, x0, method="SLSQP", bounds=bounds, constraints=c,
                       options={"ftol": 1e-9, "maxiter": 500})
        if res.success:
            r, v, _ = _portfolio_stats(res.x, mean_ret, cov)
            sr = (r - risk_free_rate) / v if v > 0 else 0.0
            frontier.append({"volatility": round(v, 4), "ret": round(r, 4), "sharpe": round(sr, 4)})

    # Add random simulation points for visual density
    rng = np.random.default_rng(42)
    for _ in range(300):
        w = rng.dirichlet(np.ones(n))
        # Clamp to bounds
        w = np.clip(w, min_weight, max_weight)
        w /= w.sum()
        r, v, _ = _portfolio_stats(w, mean_ret, cov)
        sr = (r - risk_free_rate) / v if v > 0 else 0.0
        frontier.append({"volatility": round(v, 4), "ret": round(r, 4), "sharpe": round(sr, 4)})

    def weights_list(w):
        return [{"ticker": t, "weight": round(float(w[i]), 4)} for i, t in enumerate(tickers)]

    return {
        "max_sharpe_weights": weights_list(ms_weights),
        "min_var_weights": weights_list(mv_weights),
        "equal_weights": weights_list(eq_weights),
        "max_sharpe_stats": stats_dict(ms_weights),
        "min_var_stats": stats_dict(mv_weights),
        "equal_stats": stats_dict(eq_weights),
        "efficient_frontier": frontier,
    }
