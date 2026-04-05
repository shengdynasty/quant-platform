import numpy as np
import pandas as pd
from typing import List, Dict, Any, Tuple
from sqlalchemy.orm import Session

from services.data_service import get_price_data


# ── Technical Indicators ──────────────────────────────────────────────────────

def _sma(series: pd.Series, window: int) -> pd.Series:
    return series.rolling(window=window, min_periods=window).mean()


def _rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0).rolling(period, min_periods=period).mean()
    loss = (-delta.clip(upper=0)).rolling(period, min_periods=period).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


# ── Strategy Implementations ──────────────────────────────────────────────────

def _run_sma_crossover(
    prices: pd.DataFrame,
    params: Dict,
    initial_capital: float,
    position_size: float,
    slippage_bps: float,
    commission: float,
) -> Tuple[List[Dict], List[Dict]]:
    short_w = int(params.get("short_window", 20))
    long_w = int(params.get("long_window", 50))

    close = prices["close"].astype(float)
    short_ma = _sma(close, short_w)
    long_ma = _sma(close, long_w)
    signal = (short_ma > long_ma).astype(int)
    pos_change = signal.diff().fillna(0)

    cash, shares = initial_capital, 0.0
    equity_curve, trades = [], []

    for i in range(len(close)):
        date = str(close.index[i].date())
        price = float(close.iloc[i])
        if np.isnan(price):
            equity_curve.append({"date": date, "value": cash + shares * (price if not np.isnan(price) else 0)})
            continue

        chg = pos_change.iloc[i]
        if chg == 1 and cash > commission * 2:  # Buy
            trade_cash = cash * position_size
            slip = price * slippage_bps / 10_000
            buy_px = price + slip
            shares_bought = max((trade_cash - commission) / buy_px, 0)
            shares += shares_bought
            cash -= shares_bought * buy_px + commission
            trades.append({"date": date, "type": "buy", "price": round(buy_px, 4), "shares": round(shares_bought, 4)})

        elif chg == -1 and shares > 0:  # Sell
            slip = price * slippage_bps / 10_000
            sell_px = price - slip
            proceeds = shares * sell_px - commission
            trades.append({"date": date, "type": "sell", "price": round(sell_px, 4), "shares": round(shares, 4), "proceeds": round(proceeds, 2)})
            cash += proceeds
            shares = 0.0

        equity_curve.append({"date": date, "value": round(cash + shares * price, 2)})

    return equity_curve, trades


def _run_rsi_mean_reversion(
    prices: pd.DataFrame,
    params: Dict,
    initial_capital: float,
    position_size: float,
    slippage_bps: float,
    commission: float,
) -> Tuple[List[Dict], List[Dict]]:
    period = int(params.get("period", 14))
    oversold = float(params.get("oversold", 30))
    overbought = float(params.get("overbought", 70))

    close = prices["close"].astype(float)
    rsi = _rsi(close, period)

    cash, shares = initial_capital, 0.0
    equity_curve, trades = [], []
    in_position = False

    for i in range(len(close)):
        date = str(close.index[i].date())
        price = float(close.iloc[i])
        rsi_val = rsi.iloc[i]

        if np.isnan(price):
            equity_curve.append({"date": date, "value": round(cash, 2)})
            continue

        if not np.isnan(rsi_val):
            if rsi_val < oversold and not in_position and cash > commission * 2:
                trade_cash = cash * position_size
                slip = price * slippage_bps / 10_000
                buy_px = price + slip
                shares_bought = max((trade_cash - commission) / buy_px, 0)
                shares += shares_bought
                cash -= shares_bought * buy_px + commission
                in_position = True
                trades.append({"date": date, "type": "buy", "price": round(buy_px, 4), "shares": round(shares_bought, 4)})

            elif rsi_val > overbought and in_position and shares > 0:
                slip = price * slippage_bps / 10_000
                sell_px = price - slip
                proceeds = shares * sell_px - commission
                trades.append({"date": date, "type": "sell", "price": round(sell_px, 4), "shares": round(shares, 4), "proceeds": round(proceeds, 2)})
                cash += proceeds
                shares = 0.0
                in_position = False

        equity_curve.append({"date": date, "value": round(cash + shares * price, 2)})

    return equity_curve, trades


def _run_momentum(
    tickers: List[str],
    start: str,
    end: str,
    db: Session,
    params: Dict,
    initial_capital: float,
    position_size: float,
    slippage_bps: float,
    commission: float,
) -> Tuple[List[Dict], List[Dict]]:
    lookback = int(params.get("lookback_days", 63))
    top_pct = float(params.get("top_n_pct", 0.3))

    # Build aligned price matrix
    all_data = {}
    for t in tickers:
        data = get_price_data(t, start, end, db)
        if data:
            s = pd.Series({d["date"]: d["close"] for d in data}, name=t, dtype=float)
            all_data[t] = s

    if not all_data:
        return [], []

    prices_df = pd.DataFrame(all_data).sort_index().dropna(how="all")
    prices_df.index = pd.to_datetime(prices_df.index)

    cash = initial_capital
    holdings = {}  # ticker → shares
    equity_curve, trades = [], []

    rebalance_dates = pd.date_range(prices_df.index[0], prices_df.index[-1], freq="MS")
    rebalance_set = set(rebalance_dates.strftime("%Y-%m-%d"))

    for i, date in enumerate(prices_df.index):
        date_str = str(date.date())
        row = prices_df.iloc[i]

        if i >= lookback and date_str in rebalance_set:
            # Calculate momentum scores
            past_prices = prices_df.iloc[i - lookback]
            momentum = {}
            for t in prices_df.columns:
                if not np.isnan(row.get(t, np.nan)) and not np.isnan(past_prices.get(t, np.nan)) and past_prices[t] > 0:
                    momentum[t] = (row[t] - past_prices[t]) / past_prices[t]

            if momentum:
                # Sell everything first
                for t, sh in holdings.items():
                    if sh > 0 and not np.isnan(row.get(t, np.nan)):
                        slip = row[t] * slippage_bps / 10_000
                        proceeds = sh * (row[t] - slip) - commission
                        cash += proceeds
                        trades.append({"date": date_str, "type": "sell", "ticker": t, "price": round(row[t] - slip, 4), "shares": round(sh, 4)})
                holdings = {}

                # Buy top performers
                ranked = sorted(momentum, key=momentum.get, reverse=True)
                top_n = max(1, int(len(ranked) * top_pct))
                top_tickers = ranked[:top_n]
                alloc_per = (cash * position_size) / top_n

                for t in top_tickers:
                    if not np.isnan(row.get(t, np.nan)) and alloc_per > commission * 2:
                        slip = row[t] * slippage_bps / 10_000
                        buy_px = row[t] + slip
                        sh = max((alloc_per - commission) / buy_px, 0)
                        holdings[t] = sh
                        cash -= sh * buy_px + commission
                        trades.append({"date": date_str, "type": "buy", "ticker": t, "price": round(buy_px, 4), "shares": round(sh, 4)})

        portfolio_value = cash + sum(
            holdings.get(t, 0) * float(row[t])
            for t in holdings
            if not np.isnan(row.get(t, np.nan))
        )
        equity_curve.append({"date": date_str, "value": round(portfolio_value, 2)})

    return equity_curve, trades


# ── Benchmark ─────────────────────────────────────────────────────────────────

def _build_benchmark(start: str, end: str, db: Session, initial_capital: float, equity_dates: List[str]) -> List[float]:
    data = get_price_data("SPY", start, end, db)
    if not data:
        return [initial_capital] * len(equity_dates)

    prices = {d["date"]: d["close"] for d in data}
    date_list = sorted(prices.keys())
    if not date_list:
        return [initial_capital] * len(equity_dates)

    base_price = prices[date_list[0]]
    price_map = {d: initial_capital * (prices[d] / base_price) for d in date_list}

    result = []
    last_val = initial_capital
    for d in equity_dates:
        val = price_map.get(d, last_val)
        last_val = val
        result.append(val)
    return result


# ── Metrics ───────────────────────────────────────────────────────────────────

def _compute_metrics(
    equity_curve: List[Dict],
    trades: List[Dict],
    initial_capital: float,
    benchmark_values: List[float],
    risk_free_rate: float,
) -> Dict:
    if not equity_curve:
        return {}

    values = np.array([p["value"] for p in equity_curve], dtype=float)
    dates = pd.to_datetime([p["date"] for p in equity_curve])

    eq = pd.Series(values, index=dates)
    daily_ret = eq.pct_change().dropna()

    total_ret = values[-1] / initial_capital - 1
    years = (dates[-1] - dates[0]).days / 365.25
    cagr = (1 + total_ret) ** (1 / years) - 1 if years > 0.1 else total_ret

    ann_vol = daily_ret.std() * np.sqrt(252)
    sharpe = (cagr - risk_free_rate) / ann_vol if ann_vol > 0 else 0.0

    downside = daily_ret[daily_ret < 0].std() * np.sqrt(252)
    sortino = (cagr - risk_free_rate) / downside if downside > 0 else 0.0

    running_max = eq.cummax()
    dd_series = (eq - running_max) / running_max
    max_dd = float(dd_series.min())
    max_dd_date = str(dd_series.idxmin().date()) if not dd_series.empty else ""

    drawdown_curve = [
        {"date": str(d.date()), "drawdown": round(float(v) * 100, 3)}
        for d, v in dd_series.items()
    ]

    # Win/Loss analysis
    buy_prices = []
    wins, losses = [], []
    for t in trades:
        if t["type"] == "buy":
            buy_prices.append(t["price"])
        elif t["type"] == "sell" and buy_prices:
            bp = buy_prices.pop(0)
            ret = (t["price"] - bp) / bp
            (wins if ret > 0 else losses).append(ret)

    total_trades = len(wins) + len(losses)
    win_rate = len(wins) / total_trades if total_trades > 0 else 0.0
    avg_win = float(np.mean(wins)) if wins else 0.0
    avg_loss = float(np.mean(losses)) if losses else 0.0

    # Benchmark metrics
    bench = np.array(benchmark_values, dtype=float)
    bench_ret = np.diff(bench) / bench[:-1]
    bench_total = bench[-1] / bench[0] - 1
    bench_cagr = (1 + bench_total) ** (1 / years) - 1 if years > 0.1 else bench_total
    bench_vol = bench_ret.std() * np.sqrt(252)
    bench_sharpe = (bench_cagr - risk_free_rate) / bench_vol if bench_vol > 0 else 0.0

    return {
        "cagr": round(cagr, 4),
        "sharpe_ratio": round(sharpe, 4),
        "sortino_ratio": round(sortino, 4),
        "max_drawdown": round(max_dd, 4),
        "max_drawdown_date": max_dd_date,
        "win_rate": round(win_rate, 4),
        "avg_win": round(avg_win, 4),
        "avg_loss": round(avg_loss, 4),
        "total_trades": total_trades,
        "total_return": round(total_ret, 4),
        "annual_volatility": round(ann_vol, 4),
        "benchmark_cagr": round(bench_cagr, 4),
        "benchmark_sharpe": round(bench_sharpe, 4),
        "drawdown_curve": drawdown_curve,
    }


# ── Main Entry Point ──────────────────────────────────────────────────────────

def run_backtest(
    tickers: List[str],
    start_date: str,
    end_date: str,
    strategy_type: str,
    parameters: Dict,
    initial_capital: float,
    position_size: float,
    slippage_bps: float,
    commission_per_trade: float,
    db: Session,
    risk_free_rate: float = 0.05,
) -> Dict:
    tickers = [t.upper().strip() for t in tickers]
    primary_ticker = tickers[0]

    if strategy_type in ("sma_crossover", "rsi_mean_reversion"):
        prices_data = get_price_data(primary_ticker, start_date, end_date, db)
        if not prices_data:
            raise ValueError(f"No price data for {primary_ticker}")

        prices_df = pd.DataFrame(prices_data)
        prices_df.index = pd.to_datetime(prices_df["date"])
        prices_df = prices_df.sort_index()

        if strategy_type == "sma_crossover":
            equity_curve, trades = _run_sma_crossover(
                prices_df, parameters, initial_capital, position_size, slippage_bps, commission_per_trade
            )
        else:
            equity_curve, trades = _run_rsi_mean_reversion(
                prices_df, parameters, initial_capital, position_size, slippage_bps, commission_per_trade
            )

    elif strategy_type == "momentum":
        equity_curve, trades = _run_momentum(
            tickers, start_date, end_date, db, parameters,
            initial_capital, position_size, slippage_bps, commission_per_trade
        )
    else:
        raise ValueError(f"Unknown strategy type: {strategy_type}")

    if not equity_curve:
        raise ValueError("Strategy produced no equity curve. Check ticker and date range.")

    equity_dates = [p["date"] for p in equity_curve]
    benchmark_values = _build_benchmark(start_date, end_date, db, initial_capital, equity_dates)

    metrics = _compute_metrics(equity_curve, trades, initial_capital, benchmark_values, risk_free_rate)

    # Merge benchmark into equity curve
    combined_equity = [
        {
            "date": equity_curve[i]["date"],
            "value": equity_curve[i]["value"],
            "benchmark": round(benchmark_values[i], 2),
        }
        for i in range(len(equity_curve))
    ]

    return {
        "equity_curve": combined_equity,
        "trades": trades,
        "metrics": metrics,
    }
