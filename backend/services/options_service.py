import numpy as np
from scipy.stats import norm
from typing import List, Dict


def black_scholes(
    spot: float,
    strike: float,
    days_to_expiry: float,
    risk_free_rate: float,
    implied_vol: float,
    option_type: str = "call",
) -> Dict:
    T = days_to_expiry / 365.0

    if T <= 0:
        intrinsic = max(spot - strike, 0) if option_type == "call" else max(strike - spot, 0)
        return {
            "price": intrinsic,
            "greeks": {"delta": 1.0 if intrinsic > 0 else 0.0, "gamma": 0.0, "theta": 0.0, "vega": 0.0, "rho": 0.0},
        }

    d1 = (np.log(spot / strike) + (risk_free_rate + 0.5 * implied_vol ** 2) * T) / (
        implied_vol * np.sqrt(T)
    )
    d2 = d1 - implied_vol * np.sqrt(T)

    if option_type == "call":
        price = spot * norm.cdf(d1) - strike * np.exp(-risk_free_rate * T) * norm.cdf(d2)
        delta = norm.cdf(d1)
        rho = strike * T * np.exp(-risk_free_rate * T) * norm.cdf(d2) / 100
    else:
        price = strike * np.exp(-risk_free_rate * T) * norm.cdf(-d2) - spot * norm.cdf(-d1)
        delta = norm.cdf(d1) - 1.0
        rho = -strike * T * np.exp(-risk_free_rate * T) * norm.cdf(-d2) / 100

    gamma = norm.pdf(d1) / (spot * implied_vol * np.sqrt(T))
    vega = spot * norm.pdf(d1) * np.sqrt(T) / 100

    if option_type == "call":
        theta = (
            -(spot * norm.pdf(d1) * implied_vol) / (2 * np.sqrt(T))
            - risk_free_rate * strike * np.exp(-risk_free_rate * T) * norm.cdf(d2)
        ) / 365
    else:
        theta = (
            -(spot * norm.pdf(d1) * implied_vol) / (2 * np.sqrt(T))
            + risk_free_rate * strike * np.exp(-risk_free_rate * T) * norm.cdf(-d2)
        ) / 365

    return {
        "price": round(price, 4),
        "greeks": {
            "delta": round(delta, 4),
            "gamma": round(gamma, 6),
            "theta": round(theta, 4),
            "vega": round(vega, 4),
            "rho": round(rho, 4),
        },
    }


def _option_price(spot, strike, T_days, r, sigma, otype):
    return black_scholes(spot, strike, T_days, r, sigma, otype)["price"]


def payoff_diagram(
    strategy: str,
    spot: float,
    strike: float,
    days_to_expiry: float,
    risk_free_rate: float,
    implied_vol: float,
    strike2: float = None,
    strike3: float = None,
    strike4: float = None,
    premium_paid: float = None,
) -> List[Dict]:
    """Return (spot_price, pnl_at_expiry) points across a range of spot prices."""
    lo = spot * 0.6
    hi = spot * 1.4
    spots = np.linspace(lo, hi, 200)
    result = []

    if strategy == "long_call":
        prem = premium_paid or _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "call")
        for s in spots:
            payoff = max(s - strike, 0) - prem
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "long_put":
        prem = premium_paid or _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "put")
        for s in spots:
            payoff = max(strike - s, 0) - prem
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "covered_call":
        # Long 100 shares + short call
        call_prem = premium_paid or _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "call")
        cost_basis = spot - call_prem
        for s in spots:
            payoff = s - cost_basis - max(s - strike, 0)
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "protective_put":
        put_prem = premium_paid or _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "put")
        for s in spots:
            payoff = s - spot + max(strike - s, 0) - put_prem
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "straddle":
        call_prem = _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "call")
        put_prem = _option_price(spot, strike, days_to_expiry, risk_free_rate, implied_vol, "put")
        total_prem = premium_paid or (call_prem + put_prem)
        for s in spots:
            payoff = max(s - strike, 0) + max(strike - s, 0) - total_prem
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "strangle":
        k_call = strike2 or strike * 1.05
        k_put = strike
        call_prem = _option_price(spot, k_call, days_to_expiry, risk_free_rate, implied_vol, "call")
        put_prem = _option_price(spot, k_put, days_to_expiry, risk_free_rate, implied_vol, "put")
        total_prem = premium_paid or (call_prem + put_prem)
        for s in spots:
            payoff = max(s - k_call, 0) + max(k_put - s, 0) - total_prem
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    elif strategy == "iron_condor":
        # Sell OTM call spread + sell OTM put spread
        # Strikes: k1 < k2 < k3 < k4 (put spread: k1/k2, call spread: k3/k4)
        k1 = strike or spot * 0.90
        k2 = strike2 or spot * 0.95
        k3 = strike3 or spot * 1.05
        k4 = strike4 or spot * 1.10
        # Net credit received
        credit = (
            _option_price(spot, k2, days_to_expiry, risk_free_rate, implied_vol, "put")
            - _option_price(spot, k1, days_to_expiry, risk_free_rate, implied_vol, "put")
            + _option_price(spot, k3, days_to_expiry, risk_free_rate, implied_vol, "call")
            - _option_price(spot, k4, days_to_expiry, risk_free_rate, implied_vol, "call")
        )
        for s in spots:
            short_put = -max(k2 - s, 0) + max(k1 - s, 0)
            short_call = -max(s - k3, 0) + max(s - k4, 0)
            payoff = credit + short_put + short_call
            result.append({"spot": round(s, 2), "payoff": round(payoff, 4)})

    return result
